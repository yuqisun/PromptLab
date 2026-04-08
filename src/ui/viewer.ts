import chalk from 'chalk';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { EvalSummary } from '../types/index.js';

export class ResultViewer {
  private summary: EvalSummary;

  constructor(summary: EvalSummary) {
    this.summary = summary;
  }

  saveToJson(outputPath: string): void {
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(outputPath, JSON.stringify(this.summary, null, 2));
    console.log(chalk.green(`  ✓ Results saved to ${outputPath}`));
  }

  saveToCsv(outputPath: string): void {
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const header = 'prompt,provider,score,latency,success,output,error\n';
    const rows = this.summary.results.map((r) => {
      const escape = (s: string) => `"${s.replace(/"/g, '""')}"`;
      return `${escape(r.prompt)},${escape(r.provider)},${r.score},${r.latency},${r.success},${escape(r.output.replace(/\n/g, '\\n'))},${escape(r.error || '')}`;
    }).join('\n');

    fs.writeFileSync(outputPath, header + rows);
    console.log(chalk.green(`  ✓ Results saved to ${outputPath}`));
  }

  async openWebViewer(port: number = 15500): Promise<void> {
    const html = this.generateHtml();

    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });

    server.listen(port, async () => {
      const url = `http://localhost:${port}`;
      console.log(chalk.cyan(`  🌊 Web viewer opened at ${url}`));

      // Try to open browser
      try {
        const { default: open } = await import('open');
        await open(url);
      } catch {
        console.log(chalk.dim('  Install "open" package to auto-open browser, or visit the URL manually.'));
      }
    });

    // Keep server running for 5 minutes
    setTimeout(() => {
      server.close();
      console.log(chalk.dim('  Web viewer closed after 5 minutes.'));
    }, 5 * 60 * 1000);
  }

  private generateHtml(): string {
    const data = JSON.stringify(this.summary);
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PromptLab — Evaluation Results</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0a0a0f;
      color: #e0e0e0;
      min-height: 100vh;
    }
    .container { max-width: 1400px; margin: 0 auto; padding: 2rem; }
    h1 {
      font-size: 2rem;
      background: linear-gradient(135deg, #00d2ff, #7b2ff7);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      margin-bottom: 0.5rem;
    }
    .subtitle { color: #666; margin-bottom: 2rem; }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 1rem;
      margin-bottom: 2rem;
    }
    .stat-card {
      background: #151520;
      border: 1px solid #2a2a3a;
      border-radius: 12px;
      padding: 1.5rem;
      text-align: center;
    }
    .stat-value { font-size: 2rem; font-weight: bold; }
    .stat-label { color: #888; font-size: 0.85rem; margin-top: 0.5rem; }
    .stat-passed .stat-value { color: #4caf50; }
    .stat-failed .stat-value { color: #f44336; }
    .stat-score .stat-value { color: #00d2ff; }
    .stat-latency .stat-value { color: #ff9800; }
    .grade-badge {
      display: inline-block;
      font-size: 3rem;
      font-weight: bold;
      width: 80px; height: 80px;
      line-height: 80px;
      text-align: center;
      border-radius: 50%;
      margin: 1rem auto;
    }
    .grade-S { background: linear-gradient(135deg, #ff00ff, #7b2ff7); color: white; }
    .grade-A { background: linear-gradient(135deg, #4caf50, #00d2ff); color: white; }
    .grade-B { background: #00d2ff; color: #0a0a0f; }
    .grade-C { background: #ff9800; color: #0a0a0f; }
    .grade-D { background: #f44336; color: white; }
    .grade-F { background: #b71c1c; color: white; }
    table {
      width: 100%;
      border-collapse: collapse;
      background: #151520;
      border-radius: 12px;
      overflow: hidden;
      margin-top: 1rem;
    }
    th {
      background: #1a1a2a;
      padding: 12px 16px;
      text-align: left;
      font-weight: 600;
      color: #00d2ff;
      font-size: 0.85rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    td {
      padding: 12px 16px;
      border-top: 1px solid #2a2a3a;
      font-size: 0.9rem;
    }
    tr:hover { background: #1a1a2a; }
    .pass { color: #4caf50; }
    .fail { color: #f44336; }
    .score-bar {
      display: inline-block;
      height: 6px;
      border-radius: 3px;
      background: #2a2a3a;
      width: 60px;
      position: relative;
      vertical-align: middle;
      margin-right: 8px;
    }
    .score-fill {
      position: absolute;
      left: 0; top: 0; bottom: 0;
      border-radius: 3px;
    }
    .output-cell {
      max-width: 300px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #999;
    }
    .tag {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 0.75rem;
      font-weight: 600;
    }
    .tag-pass { background: rgba(76, 175, 80, 0.2); color: #4caf50; }
    .tag-fail { background: rgba(244, 67, 54, 0.2); color: #f44336; }
    .detail-row td { padding: 0; }
    .detail-content {
      padding: 16px;
      background: #0f0f18;
      display: none;
    }
    .detail-content.show { display: table-cell; }
    .detail-content pre {
      white-space: pre-wrap;
      word-break: break-word;
      font-size: 0.85rem;
      color: #ccc;
    }
    .assertion-list { list-style: none; padding: 0; }
    .assertion-list li {
      padding: 4px 0;
      font-size: 0.85rem;
    }
    .filter-bar {
      display: flex;
      gap: 0.5rem;
      margin-bottom: 1rem;
    }
    .filter-btn {
      padding: 6px 16px;
      border: 1px solid #2a2a3a;
      border-radius: 8px;
      background: transparent;
      color: #888;
      cursor: pointer;
      font-size: 0.85rem;
      transition: all 0.2s;
    }
    .filter-btn:hover, .filter-btn.active {
      border-color: #00d2ff;
      color: #00d2ff;
      background: rgba(0, 210, 255, 0.1);
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>✨ PromptLab Results</h1>
    <p class="subtitle">LLM Prompt Evaluation Report</p>
    <div id="app"></div>
  </div>
  <script>
    const data = ${data};
    const grade = data.avgScore >= 0.95 ? 'S' : data.avgScore >= 0.85 ? 'A' : data.avgScore >= 0.75 ? 'B' : data.avgScore >= 0.6 ? 'C' : data.avgScore >= 0.4 ? 'D' : 'F';

    function scoreColor(s) {
      if (s >= 0.8) return '#4caf50';
      if (s >= 0.5) return '#ff9800';
      return '#f44336';
    }

    let filter = 'all';
    function setFilter(f) {
      filter = f;
      render();
    }

    function toggleDetail(idx) {
      const el = document.getElementById('detail-' + idx);
      el.classList.toggle('show');
    }

    function render() {
      const filtered = filter === 'all' ? data.results : filter === 'passed' ? data.results.filter(r => r.success) : data.results.filter(r => !r.success);
      const passRate = data.totalTests ? ((data.passed / data.totalTests) * 100).toFixed(1) : 0;
      const avgLat = data.totalTests ? Math.round(data.totalLatency / data.totalTests) : 0;

      document.getElementById('app').innerHTML = \`
        <div class="stats-grid">
          <div class="stat-card stat-passed">
            <div class="stat-value">\${data.passed}</div>
            <div class="stat-label">Passed (\${passRate}%)</div>
          </div>
          <div class="stat-card stat-failed">
            <div class="stat-value">\${data.failed}</div>
            <div class="stat-label">Failed</div>
          </div>
          <div class="stat-card stat-score">
            <div class="stat-value">\${data.avgScore.toFixed(2)}</div>
            <div class="stat-label">Avg Score</div>
          </div>
          <div class="stat-card stat-latency">
            <div class="stat-value">\${avgLat}ms</div>
            <div class="stat-label">Avg Latency</div>
          </div>
          <div class="stat-card" style="text-align:center">
            <div class="grade-badge grade-\${grade}">\${grade}</div>
            <div class="stat-label">Grade</div>
          </div>
        </div>
        <div class="filter-bar">
          <button class="filter-btn \${filter === 'all' ? 'active' : ''}" onclick="setFilter('all')">All (\${data.results.length})</button>
          <button class="filter-btn \${filter === 'passed' ? 'active' : ''}" onclick="setFilter('passed')">Passed (\${data.passed})</button>
          <button class="filter-btn \${filter === 'failed' ? 'active' : ''}" onclick="setFilter('failed')">Failed (\${data.failed})</button>
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Prompt</th>
              <th>Provider</th>
              <th>Score</th>
              <th>Latency</th>
              <th>Status</th>
              <th>Output</th>
            </tr>
          </thead>
          <tbody>
            \${filtered.map((r, i) => \`
              <tr onclick="toggleDetail(\${i})" style="cursor:pointer">
                <td>\${i + 1}</td>
                <td>\${r.prompt.length > 30 ? r.prompt.substring(0, 30) + '…' : r.prompt}</td>
                <td>\${r.provider}</td>
                <td>
                  <span class="score-bar"><span class="score-fill" style="width:\${r.score * 100}%;background:\${scoreColor(r.score)}"></span></span>
                  \${r.score.toFixed(2)}
                </td>
                <td>\${r.latency}ms</td>
                <td><span class="tag \${r.success ? 'tag-pass' : 'tag-fail'}">\${r.success ? 'PASS' : 'FAIL'}</span></td>
                <td class="output-cell">\${(r.error || r.output || '').substring(0, 80)}</td>
              </tr>
              <tr class="detail-row">
                <td colspan="7" id="detail-\${i}" class="detail-content">
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
                    <div>
                      <strong style="color:#00d2ff">Full Output:</strong>
                      <pre>\${r.output || r.error || 'No output'}</pre>
                    </div>
                    <div>
                      <strong style="color:#00d2ff">Assertions:</strong>
                      <ul class="assertion-list">
                        \${r.assertionResults.map(a => '<li>' + (a.success ? '✓' : '✗') + ' <strong>' + a.type + '</strong>: ' + (a.message || (a.success ? 'passed' : 'failed')) + '</li>').join('')}
                        \${r.assertionResults.length === 0 ? '<li style="color:#666">No assertions</li>' : ''}
                      </ul>
                      \${r.tokenUsage ? '<strong style="color:#00d2ff">Tokens:</strong> ' + r.tokenUsage.prompt + ' prompt + ' + r.tokenUsage.completion + ' completion = ' + r.tokenUsage.total + ' total' : ''}
                    </div>
                  </div>
                </td>
              </tr>
            \`).join('')}
          </tbody>
        </table>
      \`;
    }
    render();
  </script>
</body>
</html>`;
  }
}
