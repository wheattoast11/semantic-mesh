# Zero: Autonomous Coding Agent

> Self-evolving AI that learns from every successful operation

## The Magic

```bash
cd your-project
zero "add rate limiting to the API"
```

That's it. Zero handles the rest.

## What Makes Zero Different

**Traditional AI coding assistants:**
- Parse your codebase on every request (slow)
- No memory of what worked before
- Same approach every time, regardless of your project's patterns

**Zero:**
- **Pre-indexed semantic field** of your entire codebase
- **Learns from every successful operation** via exponential moving averages
- **Gets smarter over time** by evolving its constitution of proven patterns

## A Real Example: The Learning Journey

**Day 1 - First Request:**
```bash
zero "fix timeout in auth service"
```

Zero already knows:
- Your codebase topology (files, dependencies, imports)
- `src/auth/session.ts` has high entropy (0.78) → likely needs attention
- Recent git history shows auth was modified 3 times this week
- Token embeddings reveal semantic clustering around auth/middleware

**Result:** Fixes the bug, uses 4,200 tokens, modifies 2 files.

**What Zero learned:**
```json
{
  "patterns": {
    "auth_timeout_fix": 0.85,
    "prefer_edit_over_rewrite": 0.90,
    "small_focused_changes": 0.88
  }
}
```

---

**Day 7 - Similar Request:**
```bash
zero "add timeout handling to payment service"
```

Zero sees the pattern:
- Semantic similarity (0.87) to previous auth timeout fix
- Constitution says: `prefer_edit_over_rewrite: 0.90`
- Boosts confidence for targeted edits by +15%

**Result:** Same quality fix, uses only 2,800 tokens, modifies 1 file.

**Zero evolved:** 33% more token-efficient because it learned your project's patterns.

---

**Day 30 - Zero is now an expert:**
```bash
zero "refactor database connection pooling"
```

Constitution after 50+ successful tasks:
```json
{
  "patterns": {
    "refactor_success": 0.91,
    "token_efficient": 0.87,
    "edit_success": 0.95,
    "prefer_small_diffs": 0.89
  },
  "version": 12
}
```

Zero automatically:
- Uses learned refactoring strategies (+10% confidence)
- Applies token efficiency patterns (saves ~40% tokens)
- Follows your project's established conventions
- Routes to optimal model based on complexity

## The Learning Loop

```
User Request → Semantic Field Navigation → Constitution Patterns
                                                   ↓
                                      Pattern-Boosted Action Selection
                                                   ↓
User Reviews ← Code Modifications ← LLM Execution (ModelRouter)
                                                   ↓
                                            Record Success
                                                   ↓
                                        EMA Update (90% history + 10% new)
                                                   ↓
                                      Hourly Consolidation (DBSCAN clustering)
                                                   ↓
                                      Training Examples for Fine-tuning
```

**Every successful operation makes Zero smarter.**

## Zero vs. Traditional AI Assistants

| Feature | Traditional | Zero |
|---------|------------|------|
| **Codebase awareness** | Parse on every request | Pre-indexed semantic field |
| **Context time** | 5-30 seconds | Instant (<100ms vector search) |
| **Learning** | None | Continuous (EMA + consolidation) |
| **Token efficiency** | Static | Improves 20-40% over time |
| **Model selection** | Manual | Automatic (complexity-based routing) |
| **Memory** | Conversation only | Project constitution + episodic events |

## Installation

```bash
npm install -g @terminals-tech/semantic-mesh

# Initialize in your project
cd your-project
zero init

# Start using it
zero "add input validation to signup"
zero "optimize database queries in user service"
zero "refactor error handling for consistency"
```

## Observability

Watch Zero learn:

```bash
# Simple stats
zero stats
# 🧠 Memory & Learning
# Tasks completed: 47
# Success rate: 94.0%
# Training examples: 12
# Consolidations: 3

# Deep dive into learned patterns
zero stats --debug
# 🧬 Constitution Patterns:
# prefer_edit_over_rewrite     ████████████████  87.3%
# token_efficient              ███████████████   82.1%
# refactor_success             █████████████████ 91.2%
# small_focused_changes        ████████████████  85.7%
```

## How It Works

1. **Semantic Field**: Your codebase is embedded into a 384-dimensional vector space. Zero navigates this space—it doesn't parse files on every request.

2. **Constitution Evolution**: Every successful operation updates Zero's "constitution" of learned patterns using exponential moving averages (90% historical, 10% new).

3. **Memory Consolidation**: Hourly, Zero clusters similar successful operations (DBSCAN) and extracts training examples—like how your hippocampus consolidates memories during sleep.

4. **Pattern-Driven Actions**: Future operations use learned patterns to boost confidence, select better strategies, and optimize token usage.

## Local-First + Privacy

- **Runs 100% locally** via PGlite (PostgreSQL in WASM)
- **Your code never leaves your machine** unless you use cloud LLMs
- **Works with LMStudio** for fully offline operation
- **Constitution stored locally** at `~/.zero/constitutions/`

## Technical Foundation

Zero is built on [semantic-mesh](https://github.com/terminals-tech/semantic-mesh):
- **Temporal semantic hypergraph** substrate
- **HNSW vector indexing** (O(log n) similarity search)
- **ACID guarantees** via PGlite transactions
- **Reactive live queries** for real-time coordination
- **Multi-tenant rooms** for project isolation

See [ZERO_COMPLETE.md](./ZERO_COMPLETE.md) for architecture details.

## What Zero Can Do

**Code modifications:**
- Add features, fix bugs, refactor
- Update dependencies, migrate patterns
- Add tests, improve error handling

**Code understanding:**
- Explain complex logic
- Review changes, identify issues
- Suggest optimizations

**Learning over time:**
- Token efficiency improves 20-40%
- Action confidence increases with patterns
- Adapts to your project's conventions
- Consolidates episodic → procedural memory

## Philosophy

**Zero is not a chatbot.** It's an autonomous coding agent with continuous learning.

- **Navigate, don't retrieve**: Semantic field instead of RAG
- **Learn, don't repeat**: Constitution evolves from every success
- **Patterns, not prompts**: Action selection driven by proven strategies
- **Local-first**: Your code, your machine, your privacy

---

**Start learning:**
```bash
npm install -g @terminals-tech/semantic-mesh
cd your-project
zero init
zero "your first task"
```

Zero gets smarter with every operation. The more you use it, the better it becomes.
