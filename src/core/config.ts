import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { PromptLabConfig, ProviderConfig, TestCase, PromptConfig } from '../types/index.js';

export class ConfigLoader {
  static load(configPath: string): PromptLabConfig {
    const resolvedPath = path.resolve(configPath);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`Config file not found: ${resolvedPath}`);
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    let rawConfig: Record<string, unknown>;

    if (ext === '.yaml' || ext === '.yml') {
      const content = fs.readFileSync(resolvedPath, 'utf-8');
      rawConfig = yaml.load(content) as Record<string, unknown>;
    } else if (ext === '.json') {
      const content = fs.readFileSync(resolvedPath, 'utf-8');
      rawConfig = JSON.parse(content);
    } else {
      throw new Error(`Unsupported config format: ${ext}. Use .yaml, .yml, or .json`);
    }

    const configDir = path.dirname(resolvedPath);
    return ConfigLoader.normalize(rawConfig, configDir);
  }

  private static normalize(raw: Record<string, unknown>, configDir: string): PromptLabConfig {
    const prompts = ConfigLoader.normalizePrompts(raw.prompts, configDir);
    const providers = ConfigLoader.normalizeProviders(raw.providers);
    const tests = ConfigLoader.normalizeTests(raw.tests, configDir);
    const defaultTest = raw.defaultTest
      ? ConfigLoader.normalizeTestCase(raw.defaultTest as Record<string, unknown>, configDir)
      : undefined;

    return {
      description: raw.description as string | undefined,
      prompts,
      providers,
      tests,
      defaultTest,
      outputPath: raw.outputPath as string | undefined,
      evaluateOptions: raw.evaluateOptions as PromptLabConfig['evaluateOptions'],
    };
  }

  private static normalizePrompts(prompts: unknown, configDir: string): PromptConfig[] {
    if (!prompts) return [];
    const arr = Array.isArray(prompts) ? prompts : [prompts];

    return arr.map((p) => {
      if (typeof p === 'string') {
        if (p.startsWith('file://')) {
          const filePath = p.slice(7);
          const resolvedPath = path.resolve(configDir, filePath);
          const content = fs.readFileSync(resolvedPath, 'utf-8');
          return { raw: content.trim(), label: path.basename(filePath) };
        }
        return p;
      }
      if (typeof p === 'object' && p !== null) {
        const obj = p as Record<string, unknown>;
        if (obj.file) {
          const resolvedPath = path.resolve(configDir, obj.file as string);
          const content = fs.readFileSync(resolvedPath, 'utf-8');
          return { raw: content.trim(), label: obj.label as string || path.basename(obj.file as string) };
        }
        if (obj.raw) {
          return { raw: obj.raw as string, label: obj.label as string, id: obj.id as string };
        }
      }
      return String(p);
    });
  }

  private static normalizeProviders(providers: unknown): ProviderConfig[] {
    if (!providers) return [];
    const arr = Array.isArray(providers) ? providers : [providers];

    return arr.map((p) => {
      if (typeof p === 'string') {
        if (p.startsWith('file://')) {
          return p;
        }
        return p;
      }
      if (typeof p === 'object' && p !== null) {
        return p as ProviderConfig;
      }
      return String(p);
    });
  }

  private static normalizeTests(tests: unknown, configDir: string): TestCase[] {
    if (!tests) return [];
    const arr = Array.isArray(tests) ? tests : [tests];

    return arr.map((t) => {
      if (typeof t === 'string') {
        if (t.startsWith('file://')) {
          return ConfigLoader.loadExternalTests(t.slice(7), configDir);
        }
        return { vars: {}, assert: [] };
      }
      return ConfigLoader.normalizeTestCase(t as Record<string, unknown>, configDir);
    }).flat();
  }

  private static normalizeTestCase(raw: Record<string, unknown>, configDir: string): TestCase {
    const vars: Record<string, unknown> = {};

    if (raw.vars && typeof raw.vars === 'object') {
      for (const [key, val] of Object.entries(raw.vars as Record<string, unknown>)) {
        if (typeof val === 'string' && val.startsWith('file://')) {
          const filePath = val.slice(7);
          const resolvedPath = path.resolve(configDir, filePath);
          vars[key] = fs.readFileSync(resolvedPath, 'utf-8');
        } else {
          vars[key] = val;
        }
      }
    }

    return {
      vars,
      assert: (raw.assert as TestCase['assert']) || [],
      options: raw.options as TestCase['options'],
      description: raw.description as string,
      only: raw.only as boolean,
      skip: raw.skip as boolean,
      label: raw.label as string,
    };
  }

  private static loadExternalTests(filePath: string, configDir: string): TestCase[] {
    const resolvedPath = path.resolve(configDir, filePath);
    const ext = path.extname(resolvedPath).toLowerCase();

    if (ext === '.yaml' || ext === '.yml') {
      const content = fs.readFileSync(resolvedPath, 'utf-8');
      const data = yaml.load(content);
      if (Array.isArray(data)) {
        return data.map((t) => ConfigLoader.normalizeTestCase(t as Record<string, unknown>, configDir));
      }
      return [ConfigLoader.normalizeTestCase(data as Record<string, unknown>, configDir)];
    }

    if (ext === '.json') {
      const content = fs.readFileSync(resolvedPath, 'utf-8');
      const data = JSON.parse(content);
      if (Array.isArray(data)) {
        return data.map((t) => ConfigLoader.normalizeTestCase(t as Record<string, unknown>, configDir));
      }
      return [ConfigLoader.normalizeTestCase(data as Record<string, unknown>, configDir)];
    }

    if (ext === '.csv') {
      return ConfigLoader.loadCsvTests(resolvedPath);
    }

    throw new Error(`Unsupported test file format: ${ext}`);
  }

  private static loadCsvTests(filePath: string): TestCase[] {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.trim().split('\n');
    if (lines.length < 2) return [];

    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    return lines.slice(1).map((line) => {
      const values = ConfigLoader.parseCsvLine(line);
      const vars: Record<string, unknown> = {};
      headers.forEach((header, i) => {
        vars[header] = values[i] || '';
      });
      return { vars };
    });
  }

  private static parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  }
}
