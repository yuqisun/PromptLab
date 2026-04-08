import chalk from 'chalk';
import Table from 'cli-table3';
import { EvalSummary, EvalResult, AssertionResult } from '../types/index.js';

const SUCCESS_ICON = '✓';
const FAIL_ICON = '✗';
const WARN_ICON = '!';
const ROCKET_ICON = '🚀';
const SPARKLE_ICON = '✨';

export class UIFormatter {
  static printBanner(): void {
    console.log('');
    console.log(chalk.cyan.bold(`  ${SPARKLE_ICON} PromptLab — LLM Prompt Evaluation Tool`));
    console.log(chalk.dim('  Compatible with promptfoo config format | No gcc required'));
    console.log('');
  }

  static printConfigSummary(config: Record<string, unknown>): void {
    const prompts = config.prompts as unknown[];
    const providers = config.providers as unknown[];
    const tests = config.tests as unknown[];

    console.log(chalk.bold('  Configuration:'));
    console.log(`    Prompts:   ${chalk.cyan(prompts?.length || 0)}`);
    console.log(`    Providers: ${chalk.cyan(providers?.length || 0)}`);
    console.log(`    Tests:     ${chalk.cyan(tests?.length || 0)}`);
    console.log('');
  }

  static printProgress(current: number, total: number, label: string): void {
    const percent = Math.round((current / total) * 100);
    const barWidth = 30;
    const filled = Math.round((current / total) * barWidth);
    const empty = barWidth - filled;
    const bar = chalk.cyan('█'.repeat(filled)) + chalk.dim('░'.repeat(empty));

    process.stdout.write(`\r  ${bar} ${chalk.bold(`${percent}%`)} ${chalk.dim(label)}    `);
  }

  static printResult(result: EvalResult, index: number): void {
    const icon = result.success ? chalk.green(SUCCESS_ICON) : chalk.red(FAIL_ICON);
    const scoreColor = result.score >= 0.8 ? chalk.green : result.score >= 0.5 ? chalk.yellow : chalk.red;

    console.log(`  ${icon} [${index + 1}] ${chalk.bold(result.prompt)} → ${chalk.dim(result.provider)}`);
    console.log(`      Score: ${scoreColor(result.score.toFixed(2))} | Latency: ${chalk.dim(result.latency + 'ms')}`);

    if (result.error) {
      console.log(`      ${chalk.red('Error:')} ${result.error}`);
    }

    if (result.output) {
      const preview = result.output.length > 120 ? result.output.substring(0, 120) + '...' : result.output;
      console.log(`      Output: ${chalk.dim(preview.replace(/\n/g, '\\n'))}`);
    }

    if (result.assertionResults.length > 0) {
      for (const ar of result.assertionResults) {
        const arIcon = ar.success ? chalk.green(SUCCESS_ICON) : chalk.red(FAIL_ICON);
        console.log(`      ${arIcon} ${chalk.dim(ar.type)}: ${ar.message || (ar.success ? 'passed' : 'failed')}`);
      }
    }

    console.log('');
  }

  static printSummaryTable(summary: EvalSummary): void {
    const table = new Table({
      head: [
        chalk.cyan.bold('#'),
        chalk.cyan.bold('Prompt'),
        chalk.cyan.bold('Provider'),
        chalk.cyan.bold('Score'),
        chalk.cyan.bold('Latency'),
        chalk.cyan.bold('Result'),
      ],
      colWidths: [4, 25, 20, 8, 10, 8],
      style: { head: [], border: ['dim'] },
    });

    summary.results.forEach((result, i) => {
      const scoreColor = result.score >= 0.8 ? chalk.green : result.score >= 0.5 ? chalk.yellow : chalk.red;
      const statusIcon = result.success ? chalk.green(SUCCESS_ICON) : chalk.red(FAIL_ICON);
      const promptLabel = result.prompt.length > 23 ? result.prompt.substring(0, 23) + '...' : result.prompt;
      const providerLabel = result.provider.length > 18 ? result.provider.substring(0, 18) + '...' : result.provider;

      table.push([
        i + 1,
        promptLabel,
        providerLabel,
        scoreColor(result.score.toFixed(2)),
        result.latency + 'ms',
        statusIcon,
      ]);
    });

    console.log(table.toString());
  }

  static printSummaryStats(summary: EvalSummary): void {
    const passRate = summary.totalTests > 0 ? ((summary.passed / summary.totalTests) * 100).toFixed(1) : '0';
    const avgLatency = summary.totalTests > 0 ? Math.round(summary.totalLatency / summary.totalTests) : 0;

    console.log('');
    console.log(chalk.bold('  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
    console.log(chalk.bold(`  ${ROCKET_ICON} Evaluation Complete`));
    console.log('');
    console.log(`    Total:   ${chalk.bold(summary.totalTests)}`);
    console.log(`    Passed:  ${chalk.green.bold(summary.passed)} ${chalk.green(`(${passRate}%)`)}`);
    console.log(`    Failed:  ${chalk.red.bold(summary.failed)}`);
    console.log(`    Avg Score:    ${chalk.cyan.bold(summary.avgScore.toFixed(2))}`);
    console.log(`    Avg Latency:  ${chalk.dim(avgLatency + 'ms')}`);
    console.log('');

    // Grade
    const grade = this.getGrade(summary.avgScore);
    console.log(`    Grade: ${grade.color.bold(grade.letter)} ${chalk.dim(grade.description)}`);
    console.log('');
  }

  static printComparisonTable(summary: EvalSummary): void {
    // Group results by provider
    const providerStats = new Map<string, { total: number; passed: number; avgScore: number; avgLatency: number }>();

    for (const result of summary.results) {
      const existing = providerStats.get(result.provider) || { total: 0, passed: 0, avgScore: 0, avgLatency: 0 };
      existing.total++;
      if (result.success) existing.passed++;
      existing.avgScore = (existing.avgScore * (existing.total - 1) + result.score) / existing.total;
      existing.avgLatency = (existing.avgLatency * (existing.total - 1) + result.latency) / existing.total;
      providerStats.set(result.provider, existing);
    }

    if (providerStats.size <= 1) return;

    const table = new Table({
      head: [
        chalk.cyan.bold('Provider'),
        chalk.cyan.bold('Tests'),
        chalk.cyan.bold('Pass Rate'),
        chalk.cyan.bold('Avg Score'),
        chalk.cyan.bold('Avg Latency'),
      ],
      style: { head: [], border: ['dim'] },
    });

    for (const [provider, stats] of providerStats) {
      const passRate = ((stats.passed / stats.total) * 100).toFixed(1) + '%';
      const scoreColor = stats.avgScore >= 0.8 ? chalk.green : stats.avgScore >= 0.5 ? chalk.yellow : chalk.red;

      table.push([
        provider,
        stats.total,
        passRate,
        scoreColor(stats.avgScore.toFixed(2)),
        Math.round(stats.avgLatency) + 'ms',
      ]);
    }

    console.log(chalk.bold('  Provider Comparison:'));
    console.log(table.toString());
    console.log('');
  }

  static printError(message: string): void {
    console.error(chalk.red(`  ${FAIL_ICON} Error: ${message}`));
  }

  static printWarning(message: string): void {
    console.log(chalk.yellow(`  ${WARN_ICON} Warning: ${message}`));
  }

  static printSuccess(message: string): void {
    console.log(chalk.green(`  ${SUCCESS_ICON} ${message}`));
  }

  static printInfo(message: string): void {
    console.log(chalk.dim(`  ℹ ${message}`));
  }

  private static getGrade(score: number): { letter: string; description: string; color: typeof chalk } {
    if (score >= 0.95) return { letter: 'S', description: 'Outstanding!', color: chalk.magenta };
    if (score >= 0.85) return { letter: 'A', description: 'Excellent', color: chalk.green };
    if (score >= 0.75) return { letter: 'B', description: 'Good', color: chalk.cyan };
    if (score >= 0.60) return { letter: 'C', description: 'Fair', color: chalk.yellow };
    if (score >= 0.40) return { letter: 'D', description: 'Needs improvement', color: chalk.yellow };
    return { letter: 'F', description: 'Failing', color: chalk.red };
  }
}
