import nunjucks from 'nunjucks';
import { PromptConfig } from '../types/index.js';

export class PromptEngine {
  private env: nunjucks.Environment;

  constructor() {
    this.env = nunjucks.configure({ autoescape: false, throwOnUndefined: true });
    this.registerCustomFilters();
  }

  private registerCustomFilters(): void {
    this.env.addFilter('json', (val: unknown) => JSON.stringify(val, null, 2));
    this.env.addFilter('trim', (val: string) => val.trim());
    this.env.addFilter('upper', (val: string) => val.toUpperCase());
    this.env.addFilter('lower', (val: string) => val.toLowerCase());
    this.env.addFilter('first', (val: unknown[]) => val[0]);
    this.env.addFilter('last', (val: unknown[]) => val[val.length - 1]);
    this.env.addFilter('length', (val: unknown[]) => val.length);
    this.env.addFilter('join', (val: unknown[], sep: string) => val.join(sep));
  }

  resolvePrompt(prompt: PromptConfig, vars: Record<string, unknown>): string {
    const template = this.getTemplateString(prompt);
    try {
      return this.env.renderString(template, vars);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`Template rendering failed: ${msg}`);
    }
  }

  private getTemplateString(prompt: PromptConfig): string {
    if (typeof prompt === 'string') {
      return prompt;
    }
    if (typeof prompt === 'object' && prompt !== null) {
      if ('raw' in prompt && prompt.raw) {
        return prompt.raw;
      }
    }
    return String(prompt);
  }

  getPromptLabel(prompt: PromptConfig): string {
    if (typeof prompt === 'string') {
      return prompt.length > 50 ? prompt.substring(0, 50) + '...' : prompt;
    }
    if (typeof prompt === 'object' && prompt !== null) {
      return (prompt as { label?: string }).label || 'Unnamed prompt';
    }
    return 'Unknown prompt';
  }

  extractVariables(prompt: PromptConfig): string[] {
    const template = this.getTemplateString(prompt);
    const regex = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_.]*)\s*.*?\}\}/g;
    const vars = new Set<string>();
    let match: RegExpExecArray | null;

    while ((match = regex.exec(template)) !== null) {
      const varName = match[1].split('.')[0];
      vars.add(varName);
    }

    return Array.from(vars);
  }
}
