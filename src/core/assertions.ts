import { Assertion, AssertionResult } from '../types/index.js';

export class AssertionRunner {
  private llmJudgeFn?: (prompt: string) => Promise<string>;

  constructor(llmJudgeFn?: (prompt: string) => Promise<string>) {
    this.llmJudgeFn = llmJudgeFn;
  }

  async run(assertion: Assertion, output: string, vars?: Record<string, unknown>): Promise<AssertionResult> {
    try {
      switch (assertion.type) {
        case 'equals':
          return this.assertEquals(output, String(assertion.value));
        case 'contains':
          return this.assertContains(output, String(assertion.value));
        case 'not-contains':
          return this.assertNotContains(output, String(assertion.value));
        case 'contains-json':
          return this.assertContainsJson(output);
        case 'contains-any':
          return this.assertContainsAny(output, assertion.value as string[]);
        case 'icontains':
          return this.assertIContains(output, String(assertion.value));
        case 'not-icontains':
          return this.assertNotIContains(output, String(assertion.value));
        case 'regex':
          return this.assertRegex(output, String(assertion.value));
        case 'not-regex':
          return this.assertNotRegex(output, String(assertion.value));
        case 'starts-with':
          return this.assertStartsWith(output, String(assertion.value));
        case 'contains-all':
          return this.assertContainsAll(output, assertion.value as string[]);
        case 'javascript':
          return this.assertJavascript(output, String(assertion.value), vars);
        case 'similar':
          return this.assertSimilar(output, String(assertion.value), assertion.threshold ?? 0.7);
        case 'llm-rubric':
          return await this.assertLlmRubric(output, String(assertion.value), assertion.rubricPrompt);
        case 'is-json':
          return this.assertIsJson(output);
        case 'is-valid-url':
          return this.assertIsValidUrl(output);
        case 'latency':
          return this.assertLatency(vars?.__latency as number, assertion.threshold ?? (assertion.value as number) ?? 5000);
        case 'cost':
          return this.assertCost(vars?.__cost as number, assertion.threshold ?? (assertion.value as number) ?? Infinity);
        case 'length':
          return this.assertLength(output, assertion);
        default:
          return {
            type: assertion.type,
            success: false,
            score: 0,
            message: `Unknown assertion type: ${assertion.type}`,
          };
      }
    } catch (error) {
      return {
        type: assertion.type,
        success: false,
        score: 0,
        message: `Assertion error: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  private assertEquals(output: string, expected: string): AssertionResult {
    const success = output === expected;
    return {
      type: 'equals',
      success,
      score: success ? 1 : 0,
      message: success ? 'Output matches expected value' : `Expected "${expected}", got "${output}"`,
      actual: output,
    };
  }

  private assertContains(output: string, expected: string): AssertionResult {
    const success = output.includes(expected);
    return {
      type: 'contains',
      success,
      score: success ? 1 : 0,
      message: success ? `Output contains "${expected}"` : `Output does not contain "${expected}"`,
      actual: output,
    };
  }

  private assertNotContains(output: string, expected: string): AssertionResult {
    const success = !output.includes(expected);
    return {
      type: 'not-contains',
      success,
      score: success ? 1 : 0,
      message: success ? `Output does not contain "${expected}"` : `Output contains "${expected}"`,
      actual: output,
    };
  }

  private assertContainsJson(output: string): AssertionResult {
    const jsonMatch = output.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!jsonMatch) {
      return { type: 'contains-json', success: false, score: 0, message: 'Output does not contain JSON', actual: output };
    }
    try {
      JSON.parse(jsonMatch[0]);
      return { type: 'contains-json', success: true, score: 1, message: 'Output contains valid JSON' };
    } catch {
      return { type: 'contains-json', success: false, score: 0, message: 'Output contains invalid JSON', actual: output };
    }
  }

  private assertContainsAny(output: string, values: string[]): AssertionResult {
    const found = values.find((v) => output.includes(v));
    return {
      type: 'contains-any',
      success: !!found,
      score: found ? 1 : 0,
      message: found ? `Output contains "${found}"` : `Output does not contain any of: ${values.join(', ')}`,
    };
  }

  private assertIContains(output: string, expected: string): AssertionResult {
    const success = output.toLowerCase().includes(expected.toLowerCase());
    return {
      type: 'icontains',
      success,
      score: success ? 1 : 0,
      message: success ? `Output contains "${expected}" (case-insensitive)` : `Output does not contain "${expected}" (case-insensitive)`,
    };
  }

  private assertNotIContains(output: string, expected: string): AssertionResult {
    const success = !output.toLowerCase().includes(expected.toLowerCase());
    return {
      type: 'not-icontains',
      success,
      score: success ? 1 : 0,
      message: success ? `Output does not contain "${expected}"` : `Output contains "${expected}" (case-insensitive)`,
    };
  }

  private assertRegex(output: string, pattern: string): AssertionResult {
    const regex = new RegExp(pattern);
    const success = regex.test(output);
    return {
      type: 'regex',
      success,
      score: success ? 1 : 0,
      message: success ? `Output matches pattern /${pattern}/` : `Output does not match pattern /${pattern}/`,
    };
  }

  private assertNotRegex(output: string, pattern: string): AssertionResult {
    const regex = new RegExp(pattern);
    const success = !regex.test(output);
    return {
      type: 'not-regex',
      success,
      score: success ? 1 : 0,
      message: success ? `Output does not match pattern /${pattern}/` : `Output matches pattern /${pattern}/`,
    };
  }

  private assertStartsWith(output: string, expected: string): AssertionResult {
    const success = output.startsWith(expected);
    return {
      type: 'starts-with',
      success,
      score: success ? 1 : 0,
      message: success ? `Output starts with "${expected}"` : `Output does not start with "${expected}"`,
    };
  }

  private assertContainsAll(output: string, values: string[]): AssertionResult {
    const missing = values.filter((v) => !output.includes(v));
    const success = missing.length === 0;
    return {
      type: 'contains-all',
      success,
      score: 1 - missing.length / values.length,
      message: success ? 'Output contains all expected values' : `Output missing: ${missing.join(', ')}`,
    };
  }

  private assertJavascript(output: string, code: string, vars?: Record<string, unknown>): AssertionResult {
    try {
      const fn = new Function('output', 'vars', `return (function() { ${code} })()`);
      const result = fn(output, vars || {});

      if (typeof result === 'boolean') {
        return { type: 'javascript', success: result, score: result ? 1 : 0, message: result ? 'JavaScript assertion passed' : 'JavaScript assertion failed' };
      }
      if (typeof result === 'number') {
        const success = result >= (vars?.__threshold as number ?? 0.5);
        return { type: 'javascript', success, score: result, message: `JavaScript assertion score: ${result}` };
      }
      if (typeof result === 'object' && result !== null) {
        const r = result as { pass?: boolean; score?: number; message?: string };
        return {
          type: 'javascript',
          success: r.pass ?? (r.score ?? 0) >= 0.5,
          score: r.score ?? (r.pass ? 1 : 0),
          message: r.message || 'JavaScript assertion completed',
        };
      }

      return { type: 'javascript', success: !!result, score: result ? 1 : 0, message: 'JavaScript assertion completed' };
    } catch (error) {
      return {
        type: 'javascript',
        success: false,
        score: 0,
        message: `JavaScript assertion error: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  private assertSimilar(output: string, expected: string, threshold: number): AssertionResult {
    const similarity = this.cosineSimilarity(output, expected);
    const success = similarity >= threshold;
    return {
      type: 'similar',
      success,
      score: similarity,
      message: success
        ? `Similarity ${similarity.toFixed(3)} >= ${threshold}`
        : `Similarity ${similarity.toFixed(3)} < ${threshold}`,
      actual: similarity,
    };
  }

  private async assertLlmRubric(output: string, rubric: string, rubricPrompt?: string): Promise<AssertionResult> {
    if (!this.llmJudgeFn) {
      return { type: 'llm-rubric', success: false, score: 0, message: 'LLM judge function not configured' };
    }

    const prompt = rubricPrompt || `You are an expert evaluator. Rate the following output on a scale of 0 to 1 based on this rubric:

RUBRIC:
${rubric}

OUTPUT TO EVALUATE:
${output}

Respond with ONLY a number between 0 and 1, followed by a brief explanation on a new line.`;

    try {
      const response = await this.llmJudgeFn(prompt);
      const scoreMatch = response.match(/(\d+\.?\d*)/);
      const score = scoreMatch ? parseFloat(scoreMatch[1]) : 0;
      const clampedScore = Math.max(0, Math.min(1, score));
      const success = clampedScore >= 0.5;

      return {
        type: 'llm-rubric',
        success,
        score: clampedScore,
        message: `LLM rubric score: ${clampedScore.toFixed(2)}. ${response.split('\n').slice(1).join(' ').trim()}`,
      };
    } catch (error) {
      return {
        type: 'llm-rubric',
        success: false,
        score: 0,
        message: `LLM rubric error: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  private assertIsJson(output: string): AssertionResult {
    try {
      JSON.parse(output);
      return { type: 'is-json', success: true, score: 1, message: 'Output is valid JSON' };
    } catch {
      return { type: 'is-json', success: false, score: 0, message: 'Output is not valid JSON' };
    }
  }

  private assertIsValidUrl(output: string): AssertionResult {
    try {
      new URL(output.trim());
      return { type: 'is-valid-url', success: true, score: 1, message: 'Output is a valid URL' };
    } catch {
      return { type: 'is-valid-url', success: false, score: 0, message: 'Output is not a valid URL' };
    }
  }

  private assertLatency(latency: number, threshold: number): AssertionResult {
    const success = latency <= threshold;
    return {
      type: 'latency',
      success,
      score: success ? 1 : Math.max(0, threshold / latency),
      message: success ? `Latency ${latency}ms <= ${threshold}ms` : `Latency ${latency}ms > ${threshold}ms`,
      actual: latency,
    };
  }

  private assertCost(cost: number, threshold: number): AssertionResult {
    const success = cost <= threshold;
    return {
      type: 'cost',
      success,
      score: success ? 1 : 0,
      message: success ? `Cost $${cost.toFixed(6)} <= $${threshold}` : `Cost $${cost.toFixed(6)} > $${threshold}`,
      actual: cost,
    };
  }

  private assertLength(output: string, assertion: Assertion): AssertionResult {
    const len = output.length;
    const min = (assertion.value as { min?: number })?.min ?? 0;
    const max = (assertion.value as { max?: number })?.max ?? Infinity;
    const success = len >= min && len <= max;
    return {
      type: 'length',
      success,
      score: success ? 1 : 0,
      message: success ? `Length ${len} is within range [${min}, ${max}]` : `Length ${len} is outside range [${min}, ${max}]`,
      actual: len,
    };
  }

  private cosineSimilarity(a: string, b: string): number {
    // Simple character-level cosine similarity for basic text comparison
    const getCharFreq = (str: string): Map<string, number> => {
      const freq = new Map<string, number>();
      for (const char of str.toLowerCase()) {
        freq.set(char, (freq.get(char) || 0) + 1);
      }
      return freq;
    };

    const freqA = getCharFreq(a);
    const freqB = getCharFreq(b);
    const allChars = new Set([...freqA.keys(), ...freqB.keys()]);

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (const char of allChars) {
      const fa = freqA.get(char) || 0;
      const fb = freqB.get(char) || 0;
      dotProduct += fa * fb;
      normA += fa * fa;
      normB += fb * fb;
    }

    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }
}
