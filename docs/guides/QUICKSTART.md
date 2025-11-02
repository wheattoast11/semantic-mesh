# 🚀 Zero Agent - Quick Start Guide (5 Minutes to Magic)

> **Transform your development workflow with an AI agent that learns and adapts to your style**

## What is Zero?

Zero is a **production-ready autonomous coding agent** that:
- 🧠 **Learns from your patterns** via constitution evolution
- ✨ **Works with any LLM** (LMStudio, OpenAI, Claude)
- 🔄 **Self-improves** with each task
- 🎯 **Progressive disclosure** - simple by default, detailed on demand

## 💨 60-Second Install

```bash
# Clone and install
git clone https://github.com/terminals-tech/semantic-mesh.git
cd semantic-mesh
npm install --ignore-scripts

# Build
npm run build

# Start the server
./bin/zero-server --daemon --port 7331
```

## 🎯 Your First Magic Moment (2 Minutes)

### 1. Start LMStudio (or any OpenAI-compatible LLM)
```bash
# If you have LMStudio installed
# 1. Launch LMStudio
# 2. Load any coding model (e.g., Qwen 2.5 Coder)
# 3. Start server on port 1234

# OR use cloud providers
export OPENAI_API_KEY=your-key  # Works with OpenAI/Claude/etc
```

### 2. Test the Connection
```bash
# Check available models
curl http://localhost:7331/v1/models

# You should see:
# {"object":"list","data":[{"id":"qwen-2.5-coder","object":"model",...}]}
```

### 3. Experience the Magic ✨
```bash
# Send your first request
curl -X POST http://localhost:7331/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "qwen-2.5-coder",
    "messages": [{"role": "user", "content": "Write a TypeScript function to validate JWT tokens"}]
  }'

# Watch as Zero:
# → Analyzes your request
# → Searches semantic space
# → Generates production code
# → Learns from the pattern
```

## 🎮 Progressive Disclosure UI

### The Zero Sigil
```
    ╲│╱
    ─⦿─
    ╱│╲
```

### Display Levels
Press **Ctrl+O** anytime to toggle thinking mode!

```bash
# Level 0: Compact (default) - Just results
./bin/zero "add auth to app.ts"
✓ Modified app.ts (+24 lines)

# Level 1: Thinking (Ctrl+O) - See the process
./bin/zero --thinking "add auth"
🧠 Analyzing existing auth patterns...
🧠 Found JWT utilities in lib/auth.ts
🧠 Generating middleware...
✓ Modified app.ts (+24 lines)

# Level 2: Verbose (--verbose) - Full metrics
./bin/zero --verbose "add auth"
[All thinking output plus:]
Tokens: 2,140 | Cost: $0.002
Confidence: 94%
Semantic similarity: 0.87

# Level 3: Debug (--debug) - System internals
./bin/zero --debug "add auth"
[Everything plus:]
[SQL] SELECT * FROM events WHERE...
[HNSW] Index scan: 127ms
[Vector] Distance: 0.19
```

## 🔥 Real-World Example

```bash
# Fix all TypeScript errors in your project
./bin/zero "fix all TypeScript errors"

# Watch as Zero:
✨ Analyzing 47 files...
🧠 Found 12 type errors
🔧 Fixing app.ts...
🔧 Fixing utils.ts...
✓ All errors resolved!
   Modified: 8 files
   Tokens: 3,420 | Cost: $0.003

# Press Ctrl+O to see thinking process
```

## 🧬 Self-Improvement in Action

Zero learns from every task:

```bash
# First time: Takes 5 seconds
./bin/zero "add logging"

# Second time: Takes 3 seconds (learned your patterns)
./bin/zero "add more logging"

# Third time: Takes 2 seconds (constitution evolved)
./bin/zero "add error logging"
```

Check learned patterns:
```bash
cat .zero/constitutions/constitution-v*.json
```

## 🔌 Connect Any Tool

Zero provides an **OpenAI-compatible API**:

```python
# Python
import openai
client = openai.OpenAI(base_url="http://localhost:7331/v1")
response = client.chat.completions.create(
    model="zero-default",
    messages=[{"role": "user", "content": "refactor this function"}]
)
```

```javascript
// JavaScript/TypeScript
import OpenAI from 'openai';
const client = new OpenAI({ baseURL: 'http://localhost:7331/v1' });
const response = await client.chat.completions.create({
    model: 'zero-default',
    messages: [{ role: 'user', content: 'optimize this query' }]
});
```

## 📊 Production Features

- **🔒 Security**: SQL injection protection, parameterized queries
- **♻️ Resilience**: Retry/circuit breaker patterns
- **📈 Observability**: OpenTelemetry tracing
- **💰 Cost Tracking**: Token usage monitoring
- **🎯 HITL**: Human-in-the-loop approval workflows
- **🌐 MCP**: Model Context Protocol support

## 🛠️ Advanced Configuration

```javascript
// .zero/config.json
{
  "lmstudio_url": "http://localhost:1234",
  "embedding_model": "gte-small",
  "constitution": {
    "ema_alpha": 0.1,        // Learning rate
    "min_pattern_score": 0.3, // Pattern threshold
    "ab_test_enabled": true   // A/B test new patterns
  }
}
```

## 🚁 Quick Commands

```bash
# Server Management
./bin/zero-server --status        # Check if running
./bin/zero-server --stop          # Stop daemon
./bin/zero-server --daemon        # Start as background service

# CLI Usage
./bin/zero "your task"           # Execute task
./bin/zero --help               # Show all options
./bin/mesh status               # View system state

# Development
npm test                        # Run test suite
npm run dev                     # Watch mode
npm run electron:dev            # Desktop app (when fixed)
```

## 💡 Tips for Magic

1. **Start Simple**: Begin with small tasks to let Zero learn your style
2. **Use Ctrl+O**: Toggle thinking to understand Zero's process
3. **Check Patterns**: Review `.zero/constitutions/` to see learning
4. **Progressive Detail**: Start at Level 0, increase as needed
5. **Trust the Learning**: Zero improves with each task

## 🎯 Next Steps

1. **Explore Examples**: Check `examples/` directory
2. **Read Architecture**: See `../implementation/IMPLEMENTATION.md`
3. **Join Community**: GitHub discussions
4. **Customize**: Modify constitution parameters
5. **Deploy**: Use as backend for your AI tools

## 🆘 Troubleshooting

| Issue | Solution |
|-------|----------|
| "Server not responding" | Check LMStudio is running on port 1234 |
| "No models available" | Ensure LMStudio has a model loaded |
| "Embedding error" | Run `npm install @huggingface/transformers` |
| "Permission denied" | Use `chmod +x bin/*` |
| "Port in use" | Change port: `--port 7332` |

## 🎉 You're Ready!

In just 5 minutes, you've:
- ✅ Installed a production-grade agent system
- ✅ Connected to your LLM
- ✅ Executed your first task
- ✅ Experienced progressive disclosure
- ✅ Witnessed self-improvement

**Welcome to the future of coding with Zero! 🚀**

---

*Built with ❤️ by [Terminals Tech](https://terminals.tech)*

*Star us on [GitHub](https://github.com/terminals-tech/semantic-mesh) if Zero made you smile!*