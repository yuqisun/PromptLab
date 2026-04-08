import {
  PromptLabConfig,
  EvalResult,
  EvalSummary,
  TestCase,
  AssertionResult,
} from '../types/index.js';
import { ConfigLoader } from './config.js';
import { PromptEngine } from './template.js';
import { ProviderRegistry, LLMProvider } from './provider.js';
import { AssertionRunner } from './assertions.js';

export interface EvalProgress {
  current: number;
  total: number;
  promptLabel: string;
  providerLabel: string;
  testLabel: string;
}

export type ProgressCallback = (progress: EvalProgress) => void;

export class EvalEngine {
  private config: PromptLabConfig;
  private promptEngine: PromptEngine;
  private providerRegistry: ProviderRegistry;
  private assertionRunner: AssertionRunner;
  private onProgress?: ProgressCallback;

  constructor(configPath: string, onProgress?: ProgressCallback) {
    this.config = ConfigLoader.load(configPath);
    this.promptEngine = new PromptEngine();
    this.providerRegistry = new ProviderRegistry();
    this.onProgress = onProgress;

    // Set up LLM judge for rubric assertions using first provider
    const firstProvider = this.config.providers[0];
    if (firstProvider) {
      const provider = this.providerRegistry.resolve(firstProvider);
      this.assertionRunner = new AssertionRunner(async (prompt: string) => {
        const response = await provider.callApi(prompt);
        return response.output;
      });
    } else {
      this.assertionRunner = new AssertionRunner();
    }
  }

  static fromConfig(config: PromptLabConfig, onProgress?: ProgressCallback): EvalEngine {
    const engine = Object.create(EvalEngine.prototype) as EvalEngine;
    engine.config = config;
    engine.promptEngine = new PromptEngine();
    engine.providerRegistry = new ProviderRegistry();
    engine.onProgress = onProgress;

    const firstProvider = config.providers[0];
    if (firstProvider) {
      const provider = engine.providerRegistry.resolve(firstProvider);
      engine.assertionRunner = new AssertionRunner(async (prompt: string) => {
        const response = await provider.callApi(prompt);
        return response.output;
      });
    } else {
      engine.assertionRunner = new AssertionRunner();
    }
    return engine;
  }

  async run(): Promise<EvalSummary> {
    const results: EvalResult[] = [];
    const tests = this.filterTests(this.config.tests);
    const providers = this.resolveProviders();
    const prompts = this.config.prompts;

    const totalCombinations = tests.length * providers.length * prompts.length;
    let current = 0;

    const maxConcurrency = this.config.evaluateOptions?.maxConcurrency ?? 1;
    const delay = this.config.evaluateOptions?.delay ?? 0;
    const repeat = this.config.evaluateOptions?.repeat ?? 1;

    for (let r = 0; r < repeat; r++) {
      for (const test of tests) {
        const mergedTest = this.mergeDefaultTest(test);

        for (const promptConfig of prompts) {
          try {
            const renderedPrompt = this.promptEngine.resolvePrompt(promptConfig, mergedTest.vars || {});
            const promptLabel = this.promptEngine.getPromptLabel(promptConfig);

            // Apply transformVars if specified
            let finalPrompt = renderedPrompt;
            if (mergedTest.options?.transformVars) {
              // vars are already resolved, transform is for post-processing
            }

            // Apply prefix/suffix
            if (mergedTest.options?.prefix) {
              finalPrompt = mergedTest.options.prefix + finalPrompt;
            }
            if (mergedTest.options?.suffix) {
              finalPrompt = finalPrompt + mergedTest.options.suffix;
            }

            for (const providerConfig of providers) {
              current++;
              const providerLabel = providerConfig.label;

              if (this.onProgress) {
                this.onProgress({
                  current,
                  total: totalCombinations * repeat,
                  promptLabel,
                  providerLabel,
                  testLabel: mergedTest.label || mergedTest.description || `Test ${current}`,
                });
              }

              try {
                const response = await providerConfig.callApi(finalPrompt, mergedTest.vars);

                // Apply transform if specified
                let transformedOutput = response.output;
                if (mergedTest.options?.transform) {
                  try {
                    const fn = new Function('output', 'vars', `return (function() { ${mergedTest.options.transform} })()`);
                    transformedOutput = fn(response.output, mergedTest.vars) || response.output;
                  } catch {
                    // Keep original output if transform fails
                  }
                }

                const assertionResults = await this.runAssertions(
                  mergedTest.assert || [],
                  transformedOutput,
                  { ...mergedTest.vars, __latency: response.latency, __cost: response.cost }
                );

                const score = this.calculateScore(assertionResults);
                const success = assertionResults.length === 0 || assertionResults.every((r) => r.success);

                results.push({
                  prompt: promptLabel,
                  provider: providerLabel,
                  testCase: mergedTest,
                  output: transformedOutput,
                  success,
                  score,
                  assertionResults,
                  latency: response.latency,
                  cost: response.cost,
                  tokenUsage: response.tokenUsage,
                });
              } catch (error) {
                results.push({
                  prompt: promptLabel,
                  provider: providerLabel,
                  testCase: mergedTest,
                  output: '',
                  success: false,
                  score: 0,
                  assertionResults: [],
                  latency: 0,
                  error: error instanceof Error ? error.message : String(error),
                });
              }

              if (delay > 0) {
                await new Promise((resolve) => setTimeout(resolve, delay));
              }
            }
          } catch (error) {
            // Template rendering error - skip this combination
            results.push({
              prompt: this.promptEngine.getPromptLabel(promptConfig),
              provider: 'N/A',
              testCase: mergedTest,
              output: '',
              success: false,
              score: 0,
              assertionResults: [],
              latency: 0,
              error: `Template error: ${error instanceof Error ? error.message : String(error)}`,
            });
          }
        }
      }
    }

    return this.buildSummary(results);
  }

  private filterTests(tests: TestCase[]): TestCase[] {
    const hasOnly = tests.some((t) => t.only);
    if (hasOnly) {
      return tests.filter((t) => t.only && !t.skip);
    }
    return tests.filter((t) => !t.skip);
  }

  private mergeDefaultTest(test: TestCase): TestCase {
    if (!this.config.defaultTest) return test;

    const defaultTest = this.config.defaultTest;
    return {
      vars: { ...defaultTest.vars, ...test.vars },
      assert: [...(defaultTest.assert || []), ...(test.assert || [])],
      options: { ...defaultTest.options, ...test.options },
      description: test.description || defaultTest.description,
      label: test.label || defaultTest.label,
    };
  }

  private resolveProviders(): LLMProvider[] {
    return this.config.providers.map((p) => this.providerRegistry.resolve(p));
  }

  private async runAssertions(
    assertions: TestCase['assert'],
    output: string,
    vars?: Record<string, unknown>
  ): Promise<AssertionResult[]> {
    if (!assertions || assertions.length === 0) return [];

    const results: AssertionResult[] = [];
    for (const assertion of assertions) {
      const result = await this.assertionRunner.run(assertion, output, vars);
      results.push(result);
    }
    return results;
  }

  private calculateScore(results: AssertionResult[]): number {
    if (results.length === 0) return 1;

    let totalWeight = 0;
    let weightedScore = 0;

    for (const result of results) {
      const weight = 1; // Could be extended to support per-assertion weights
      totalWeight += weight;
      weightedScore += result.score * weight;
    }

    return totalWeight > 0 ? weightedScore / totalWeight : 0;
  }

  private buildSummary(results: EvalResult[]): EvalSummary {
    const passed = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;
    const skipped = results.filter((r) => r.error?.includes('skip')).length;
    const totalLatency = results.reduce((sum, r) => sum + r.latency, 0);
    const avgScore = results.length > 0 ? results.reduce((sum, r) => sum + r.score, 0) / results.length : 0;

    return {
      config: this.config,
      results,
      timestamp: new Date().toISOString(),
      totalTests: results.length,
      passed,
      failed,
      skipped,
      totalLatency,
      avgScore,
    };
  }
}
