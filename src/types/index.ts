// Core types for PromptLab - compatible with promptfoo config format

export interface PromptLabConfig {
  description?: string;
  prompts: PromptConfig[];
  providers: ProviderConfig[];
  tests: TestCase[];
  defaultTest?: Partial<TestCase>;
  outputPath?: string;
  evaluateOptions?: {
    maxConcurrency?: number;
    repeat?: number;
    delay?: number;
  };
}

export type PromptConfig = string | PromptFileConfig;

export interface PromptFileConfig {
  id?: string;
  label?: string;
  raw?: string;
  file?: string;
}

export type ProviderConfig = string | ProviderObjectConfig;

export interface ProviderObjectConfig {
  id: string;
  label?: string;
  config?: {
    apiKey?: string;
    apiBaseUrl?: string;
    temperature?: number;
    maxTokens?: number;
    topP?: number;
    frequencyPenalty?: number;
    presencePenalty?: number;
    headers?: Record<string, string>;
    body?: Record<string, unknown>;
  };
  prompts?: string[];
}

export interface TestCase {
  vars?: Record<string, unknown>;
  assert?: Assertion[];
  options?: TestCaseOptions;
  description?: string;
  only?: boolean;
  skip?: boolean;
  label?: string;
}

export interface TestCaseOptions {
  provider?: string | ProviderObjectConfig;
  transform?: string;
  transformVars?: string;
  prefix?: string;
  suffix?: string;
}

export type Assertion = BaseAssertion | LatencyAssertion;

export interface BaseAssertion {
  type: string;
  value?: string | number | boolean | unknown[];
  threshold?: number;
  weight?: number;
  provider?: string | ProviderObjectConfig;
  rubricPrompt?: string;
  description?: string;
}

export interface LatencyAssertion {
  type: 'latency';
  value?: number;
  threshold?: number;
}

export interface EvalResult {
  prompt: string;
  provider: string;
  testCase: TestCase;
  output: string;
  success: boolean;
  score: number;
  assertionResults: AssertionResult[];
  latency: number;
  cost?: number;
  error?: string;
  tokenUsage?: TokenUsage;
}

export interface AssertionResult {
  type: string;
  success: boolean;
  score: number;
  message?: string;
  actual?: string | number;
}

export interface TokenUsage {
  prompt: number;
  completion: number;
  total: number;
}

export interface EvalSummary {
  config: PromptLabConfig;
  results: EvalResult[];
  timestamp: string;
  totalTests: number;
  passed: number;
  failed: number;
  skipped: number;
  totalLatency: number;
  avgScore: number;
}

export interface ProviderResponse {
  output: string;
  tokenUsage?: TokenUsage;
  cost?: number;
  latency: number;
  cached?: boolean;
}
