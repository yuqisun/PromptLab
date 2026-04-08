import { ProviderConfig, ProviderObjectConfig, ProviderResponse } from '../types/index.js';

export interface LLMProvider {
  id: string;
  label: string;
  callApi(prompt: string, vars?: Record<string, unknown>): Promise<ProviderResponse>;
}

export class ProviderRegistry {
  private providers: Map<string, LLMProvider> = new Map();

  register(provider: LLMProvider): void {
    this.providers.set(provider.id, provider);
  }

  get(id: string): LLMProvider | undefined {
    return this.providers.get(id);
  }

  resolve(config: ProviderConfig): LLMProvider {
    if (typeof config === 'string') {
      if (config.startsWith('file://')) {
        throw new Error(`External provider config not yet supported: ${config}. Use inline config instead.`);
      }

      const parsed = this.parseProviderString(config);
      const provider = this.providers.get(parsed.id);
      if (provider) return provider;

      return this.createBuiltinProvider(parsed.id, parsed.config);
    }

    if (typeof config === 'object' && config !== null) {
      const objConfig = config as ProviderObjectConfig;
      const parsed = this.parseProviderString(objConfig.id);
      const mergedConfig = { ...parsed.config, ...objConfig.config };

      if (objConfig.label || parsed.label) {
        mergedConfig.label = objConfig.label || parsed.label;
      }

      return this.createBuiltinProvider(parsed.id, mergedConfig, objConfig);
    }

    throw new Error(`Invalid provider config: ${JSON.stringify(config)}`);
  }

  private parseProviderString(providerStr: string): { id: string; label: string; config: Record<string, unknown> } {
    const [providerType, ...modelParts] = providerStr.split(':');
    const model = modelParts.join(':') || undefined;
    const label = model || providerType;

    return { id: providerStr, label, config: { providerType, model } };
  }

  private createBuiltinProvider(
    id: string,
    config: Record<string, unknown>,
    objConfig?: ProviderObjectConfig
  ): LLMProvider {
    const providerType = (config.providerType as string) || id.split(':')[0];
    const model = (config.model as string) || id.split(':').slice(1).join(':');

    switch (providerType) {
      case 'openai':
        return new OpenAIProvider(model, config, objConfig);
      case 'anthropic':
        return new AnthropicProvider(model, config, objConfig);
      case 'ollama':
        return new OllamaProvider(model, config, objConfig);
      case 'custom':
        return new CustomAPIProvider(model, config, objConfig);
      default:
        // Try OpenAI-compatible as fallback
        return new OpenAICompatibleProvider(providerType, model, config, objConfig);
    }
  }
}

// ─── OpenAI Provider ───────────────────────────────────────────────
class OpenAIProvider implements LLMProvider {
  id: string;
  label: string;
  private model: string;
  private apiKey: string;
  private baseUrl: string;
  private config: Record<string, unknown>;

  constructor(model: string, config: Record<string, unknown>, objConfig?: ProviderObjectConfig) {
    this.model = model || 'gpt-4';
    this.apiKey = (config.apiKey as string) || process.env.OPENAI_API_KEY || '';
    this.baseUrl = (config.apiBaseUrl as string) || 'https://api.openai.com/v1';
    this.config = config;
    this.id = `openai:${this.model}`;
    this.label = (objConfig?.label) || `OpenAI ${this.model}`;
  }

  async callApi(prompt: string): Promise<ProviderResponse> {
    if (!this.apiKey) {
      throw new Error('OpenAI API key not set. Set OPENAI_API_KEY environment variable or pass in config.');
    }

    const startTime = Date.now();
    const body = {
      model: this.model,
      messages: [{ role: 'user', content: prompt }],
      temperature: this.config.temperature ?? 0.7,
      max_tokens: this.config.maxTokens ?? 1024,
      top_p: this.config.topP,
      frequency_penalty: this.config.frequencyPenalty,
      presence_penalty: this.config.presencePenalty,
      ...this.config.body,
    };

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        ...(this.config.headers as Record<string, string> || {}),
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`OpenAI API error (${response.status}): ${err}`);
    }

    const data = await response.json() as Record<string, unknown>;
    const choices = data.choices as Array<{ message: { content: string } }>;
    const usage = data.usage as { prompt_tokens: number; completion_tokens: number; total_tokens: number };

    return {
      output: choices[0]?.message?.content || '',
      tokenUsage: usage ? {
        prompt: usage.prompt_tokens,
        completion: usage.completion_tokens,
        total: usage.total_tokens,
      } : undefined,
      latency: Date.now() - startTime,
    };
  }
}

// ─── Anthropic Provider ────────────────────────────────────────────
class AnthropicProvider implements LLMProvider {
  id: string;
  label: string;
  private model: string;
  private apiKey: string;
  private baseUrl: string;
  private config: Record<string, unknown>;

  constructor(model: string, config: Record<string, unknown>, objConfig?: ProviderObjectConfig) {
    this.model = model || 'claude-3-5-sonnet-20241022';
    this.apiKey = (config.apiKey as string) || process.env.ANTHROPIC_API_KEY || '';
    this.baseUrl = (config.apiBaseUrl as string) || 'https://api.anthropic.com/v1';
    this.config = config;
    this.id = `anthropic:${this.model}`;
    this.label = objConfig?.label || `Anthropic ${this.model}`;
  }

  async callApi(prompt: string): Promise<ProviderResponse> {
    if (!this.apiKey) {
      throw new Error('Anthropic API key not set. Set ANTHROPIC_API_KEY environment variable or pass in config.');
    }

    const startTime = Date.now();
    const body = {
      model: this.model,
      max_tokens: this.config.maxTokens ?? 1024,
      messages: [{ role: 'user', content: prompt }],
      ...this.config.body,
    };

    const response = await fetch(`${this.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        ...(this.config.headers as Record<string, string> || {}),
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Anthropic API error (${response.status}): ${err}`);
    }

    const data = await response.json() as Record<string, unknown>;
    const content = data.content as Array<{ type: string; text: string }>;

    return {
      output: content?.[0]?.text || '',
      tokenUsage: data.usage ? {
        prompt: (data.usage as Record<string, number>).input_tokens || 0,
        completion: (data.usage as Record<string, number>).output_tokens || 0,
        total: ((data.usage as Record<string, number>).input_tokens || 0) + ((data.usage as Record<string, number>).output_tokens || 0),
      } : undefined,
      latency: Date.now() - startTime,
    };
  }
}

// ─── Ollama Provider ───────────────────────────────────────────────
class OllamaProvider implements LLMProvider {
  id: string;
  label: string;
  private model: string;
  private baseUrl: string;
  private config: Record<string, unknown>;

  constructor(model: string, config: Record<string, unknown>, objConfig?: ProviderObjectConfig) {
    this.model = model || 'llama2';
    this.baseUrl = (config.apiBaseUrl as string) || 'http://localhost:11434';
    this.config = config;
    this.id = `ollama:${this.model}`;
    this.label = objConfig?.label || `Ollama ${this.model}`;
  }

  async callApi(prompt: string): Promise<ProviderResponse> {
    const startTime = Date.now();
    const body = {
      model: this.model,
      messages: [{ role: 'user', content: prompt }],
      stream: false,
      options: {
        temperature: this.config.temperature ?? 0.7,
        num_predict: this.config.maxTokens ?? 1024,
      },
    };

    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Ollama API error (${response.status}): ${err}`);
    }

    const data = await response.json() as Record<string, unknown>;
    const message = data.message as { content: string };

    return {
      output: message?.content || '',
      latency: Date.now() - startTime,
    };
  }
}

// ─── OpenAI-Compatible Provider (Generic) ──────────────────────────
class OpenAICompatibleProvider implements LLMProvider {
  id: string;
  label: string;
  private providerType: string;
  private model: string;
  private apiKey: string;
  private baseUrl: string;
  private config: Record<string, unknown>;

  constructor(providerType: string, model: string, config: Record<string, unknown>, objConfig?: ProviderObjectConfig) {
    this.providerType = providerType;
    this.model = model;
    this.config = config;
    this.id = `${providerType}:${model}`;
    this.label = objConfig?.label || `${providerType} ${model}`;

    // Try to find API key and base URL from environment
    const envKey = `${providerType.toUpperCase()}_API_KEY`;
    const envBase = `${providerType.toUpperCase()}_API_BASE`;
    this.apiKey = (config.apiKey as string) || process.env[envKey] || process.env.OPENAI_API_KEY || '';
    this.baseUrl = (config.apiBaseUrl as string) || process.env[envBase] || 'https://api.openai.com/v1';
  }

  async callApi(prompt: string): Promise<ProviderResponse> {
    const startTime = Date.now();
    const body = {
      model: this.model,
      messages: [{ role: 'user', content: prompt }],
      temperature: this.config.temperature ?? 0.7,
      max_tokens: this.config.maxTokens ?? 1024,
      ...this.config.body,
    };

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.config.headers as Record<string, string> || {}),
    };

    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`${this.providerType} API error (${response.status}): ${err}`);
    }

    const data = await response.json() as Record<string, unknown>;
    const choices = data.choices as Array<{ message: { content: string } }>;

    return {
      output: choices[0]?.message?.content || '',
      latency: Date.now() - startTime,
    };
  }
}

// ─── Custom API Provider ───────────────────────────────────────────
class CustomAPIProvider implements LLMProvider {
  id: string;
  label: string;
  private model: string;
  private config: Record<string, unknown>;

  constructor(model: string, config: Record<string, unknown>, objConfig?: ProviderObjectConfig) {
    this.model = model;
    this.config = config;
    this.id = `custom:${model}`;
    this.label = objConfig?.label || `Custom ${model}`;
  }

  async callApi(prompt: string): Promise<ProviderResponse> {
    const url = this.config.apiBaseUrl as string;
    if (!url) {
      throw new Error('Custom provider requires apiBaseUrl in config');
    }

    const startTime = Date.now();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.config.headers as Record<string, string> || {}),
    };

    if (this.config.apiKey) {
      headers['Authorization'] = `Bearer ${this.config.apiKey}`;
    }

    const body = {
      model: this.model,
      prompt,
      ...this.config.body,
    };

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Custom API error (${response.status}): ${err}`);
    }

    const data = await response.json() as Record<string, unknown>;

    // Try common response formats
    const output = (data.output || data.text || data.content || data.response || data.result || JSON.stringify(data)) as string;

    return {
      output: String(output),
      latency: Date.now() - startTime,
    };
  }
}
