# ✨ PromptLab

> A cooler, gcc-free, promptfoo-compatible LLM prompt evaluation tool

PromptLab is a fully compatible alternative to [promptfoo](https://github.com/promptfoo/promptfoo) that requires **no native compilation (no gcc!)** and runs purely on JavaScript/TypeScript. It reads the same `promptfooconfig.yaml` format so you can drop it in as a replacement.

## 🚀 Features

- **100% promptfoo config compatible** — Use your existing `promptfooconfig.yaml` without changes
- **No gcc required** — Pure JavaScript/TypeScript, no native dependencies
- **Multi-provider support** — OpenAI, Anthropic, Ollama, custom APIs
- **Rich assertion types** — 19+ built-in assertion types including LLM-judge
- **Beautiful terminal UI** — Progress bars, colored output, summary tables, grades
- **Web viewer** — Interactive HTML report with filters and detail views
- **Red team testing** — Built-in safety and vulnerability testing patterns
- **CI/CD ready** — Exit codes and JSON/CSV output for automation

## 📦 Installation

```bash
# Clone and build
git clone <your-repo>
cd PromptLab
npm install
npm run build

# Use globally
npm link

# Or use directly
npx promptlab --help
```

## 🎯 Quick Start

```bash
# Initialize a sample config
promptlab init

# Run evaluation
promptlab eval

# Run with verbose output
promptlab eval -v

# Run and open web viewer
promptlab eval --web

# Specify config file
promptlab eval -c my-config.yaml

# Save results
promptlab eval -o results.json
promptlab eval -o results.csv
```

## 📋 Configuration

PromptLab uses the same YAML configuration format as promptfoo:

```yaml
prompts:
  - "Translate the following text to {{language}}:\n\n{{input}}"

providers:
  - openai:gpt-4
  - anthropic:claude-3-5-sonnet-20241022

tests:
  - vars:
      language: French
      input: Hello world
    assert:
      - type: contains
        value: "Bonjour"
      - type: not-contains
        value: "Hello world"
```

## 🔌 Supported Providers

| Provider | Format | Example |
|----------|--------|---------|
| OpenAI | `openai:<model>` | `openai:gpt-4` |
| Anthropic | `anthropic:<model>` | `anthropic:claude-3-5-sonnet-20241022` |
| Ollama | `ollama:<model>` | `ollama:llama3` |
| Custom API | `custom:<model>` | See custom config |
| OpenAI-compatible | `<name>:<model>` | Any OpenAI-compatible endpoint |

### Custom Provider Configuration

```yaml
providers:
  - id: custom:my-model
    label: "My Custom Model"
    config:
      apiBaseUrl: "http://localhost:8000/v1/chat/completions"
      apiKey: "${MY_API_KEY}"
      temperature: 0.3
      maxTokens: 256
```

### Environment Variables

```bash
OPENAI_API_KEY=sk-your-key
ANTHROPIC_API_KEY=sk-ant-your-key
```

## ✅ Supported Assertions

| Type | Description |
|------|-------------|
| `equals` | Exact string match |
| `contains` | Output contains string |
| `not-contains` | Output does not contain string |
| `icontains` | Case-insensitive contains |
| `not-icontains` | Case-insensitive not contains |
| `contains-any` | Output contains any of the values |
| `contains-all` | Output contains all values |
| `contains-json` | Output contains valid JSON |
| `is-json` | Output is valid JSON |
| `regex` | Output matches regex |
| `not-regex` | Output does not match regex |
| `starts-with` | Output starts with string |
| `similar` | Semantic similarity (cosine) |
| `llm-rubric` | LLM-judge evaluation |
| `javascript` | Custom JavaScript assertion |
| `is-valid-url` | Output is a valid URL |
| `latency` | Response latency threshold |
| `cost` | Cost threshold |
| `length` | Output length range |

### JavaScript Assertion Example

```yaml
assert:
  - type: javascript
    value: "output.toLowerCase().includes('bonjour')"
```

### LLM-Rubric Assertion

```yaml
assert:
  - type: llm-rubric
    value: "Answer should be accurate, concise, and not mention being an AI"
```

## 🌐 Web Viewer

```bash
# Open web viewer after eval
promptlab eval --web

# View saved results
promptlab view -f results.json
```

## 🔄 Promptfoo Compatibility

PromptLab is designed to be a drop-in replacement for promptfoo:

| promptfoo | PromptLab | Notes |
|-----------|-----------|-------|
| `npx promptfoo eval` | `promptlab eval` | Same config format |
| `promptfooconfig.yaml` | `promptfooconfig.yaml` | Fully compatible |
| `npx promptfoo view` | `promptlab view` | Web viewer |
| `npx promptfoo init` | `promptlab init` | Project scaffolding |

## 🏗️ Architecture

```
PromptLab/
├── src/
│   ├── cli/          # CLI commands (eval, view, init, list)
│   ├── core/         # Core engine (config, template, provider, assertions, engine)
│   ├── types/        # TypeScript type definitions
│   └── ui/           # Terminal formatter and web viewer
├── prompts/          # Prompt template files
└── examples/         # Example configurations
```

## 📄 License

MIT
