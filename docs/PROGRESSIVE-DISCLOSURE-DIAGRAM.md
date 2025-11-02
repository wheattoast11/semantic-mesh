# Progressive Disclosure Visual Diagram

## The Pyramid of Information

```
                    ┌──────────────────┐
                    │   LEVEL 3        │
                    │   Debug          │
                    │  System          │
                    │  Internals       │
                    └──────────────────┘
                  ┌──────────────────────┐
                  │   LEVEL 2            │
                  │   Verbose            │
                  │   Full Metrics       │
                  └──────────────────────┘
              ┌────────────────────────────┐
              │   LEVEL 1                  │
              │   Thinking                 │
              │   Reasoning Process        │
              └────────────────────────────┘
          ┌──────────────────────────────────┐
          │   LEVEL 0 (Default)              │
          │   Compact                        │
          │   Just Results                   │
          └──────────────────────────────────┘
```

## Information Flow

```
User Input: "add error handling to auth.ts"
│
├─ Level 0: Compact
│  └─ Output: ✓ File modified: auth.ts (+24 -3)
│
├─ Level 1: Thinking (Ctrl+O or --thinking)
│  ├─ 🧠 Analyzing semantic field
│  ├─ 🧠 Scanning codebase for auth patterns
│  ├─ 🧠 Building context from similar tasks
│  ├─ 🧠 Generating code modifications
│  ├─ 🧠 Validating changes
│  └─ ⏱ Total: 2573ms
│
├─ Level 2: Verbose (--verbose)
│  ├─ All Level 1 output
│  ├─ Semantic scores: [0.87, 0.82, 0.79]
│  ├─ Tokens: { input: 1247, output: 583, cost: "$0.0037" }
│  ├─ Files analyzed: [...]
│  ├─ Performance: { search: 142ms, llm: 1831ms, files: 87ms }
│  └─ Details: { files: 1, lines: +24 -3 }
│
└─ Level 3: Debug (--debug)
   ├─ All Level 2 output
   ├─ [SQL] SELECT * FROM events WHERE embedding <-> $1 < 0.3
   ├─ [HNSW] { m: 16, ef_search: 40, nodes: 1840 }
   ├─ [Vector] { dim: 384, closest: 0.19, avg: 0.34 }
   ├─ [LLM Request] { model: "claude-sonnet-4.5", ... }
   └─ [File Ops] { create: [...], modify: [...] }
```

## Level Transition Matrix

```
Current → Target   │  L0  │  L1  │  L2  │  L3  │
──────────────────┼──────┼──────┼──────┼──────┤
L0 (Compact)      │  =   │ Ctrl+O │ --verbose │ --debug  │
L1 (Thinking)     │ Ctrl+O │  =   │ --verbose │ --debug  │
L2 (Verbose)      │ restart │ restart │  =   │ --debug  │
L3 (Debug)        │ restart │ restart │ restart │  =   │
```

## Usage Decision Tree

```
Do you need to see internal details?
├─ No
│  └─ Are you learning how it works?
│     ├─ No  → Level 0 (Compact) ✓ Results only
│     └─ Yes → Level 1 (Thinking) 🧠 See reasoning
│
└─ Yes
   └─ Are you debugging system issues?
      ├─ No  → Level 2 (Verbose) 📊 Metrics & performance
      └─ Yes → Level 3 (Debug) 🔧 Full internals
```

## Keyboard Control Flow

```
Start CLI
│
├─ Flag specified?
│  ├─ --thinking → Level 1
│  ├─ --verbose  → Level 2
│  └─ --debug    → Level 3
│
└─ No flag → Level 0
   │
   └─ During execution:
      │
      ├─ Press Ctrl+O
      │  └─ Toggle thinking: L0 ↔ L1
      │
      └─ Press Ctrl+C
         └─ Exit gracefully
```

## Output Components by Level

```
Component         │ L0 │ L1 │ L2 │ L3 │
─────────────────┼────┼────┼────┼────┤
Results           │ ✓  │ ✓  │ ✓  │ ✓  │
Spinners          │ ✓  │ ✓  │    │    │
Thinking steps    │    │ ✓  │ ✓  │ ✓  │
Thinking details  │    │    │ ✓  │ ✓  │
Metrics           │    │    │ ✓  │ ✓  │
Timing            │    │ ✓  │ ✓  │ ✓  │
SQL queries       │    │    │    │ ✓  │
Vector data       │    │    │    │ ✓  │
HNSW stats        │    │    │    │ ✓  │
LLM internals     │    │    │    │ ✓  │
```

## Use Case → Level Mapping

```
Use Case                    │ Recommended Level │
───────────────────────────┼──────────────────┤
Quick script               │ L0 (Compact)      │
Production deployment      │ L0 (Compact)      │
Learning the system        │ L1 (Thinking)     │
Understanding behavior     │ L1 (Thinking)     │
Cost optimization          │ L2 (Verbose)      │
Performance tuning         │ L2 (Verbose)      │
CI/CD audit trail          │ L2 (Verbose)      │
Debugging semantic search  │ L3 (Debug)        │
Debugging HNSW index       │ L3 (Debug)        │
System development         │ L3 (Debug)        │
Research & analysis        │ L3 (Debug)        │
```

## Real-World Example: JWT Auth Task

```
Task: "Add JWT authentication middleware to API routes"

┌─────────────────────────────────────────────┐
│ Level 0: Compact                            │
├─────────────────────────────────────────────┤
│ ✓ Created JWT auth (3 files, +67 -3 lines) │
└─────────────────────────────────────────────┘

┌─────────────────────────────────────────────┐
│ Level 1: Thinking                           │
├─────────────────────────────────────────────┤
│ 🧠 Analyzing semantic field                │
│ 🧠 Searching for patterns                  │
│ 🧠 Building context                        │
│ 🧠 Calling Claude API                      │
│ 🧠 Validating changes                      │
│ ✓ Complete - JWT auth added                │
│ ⏱ Total: 2573ms                            │
└─────────────────────────────────────────────┘

┌─────────────────────────────────────────────┐
│ Level 2: Verbose                            │
├─────────────────────────────────────────────┤
│ [All Level 1 output]                        │
│ Semantic scores: [0.87, 0.82, 0.79]        │
│ Tokens: { input: 5724, output: 1247 }      │
│ Cost: $0.0139                               │
│ Files: 3 (2 modified, 1 created)           │
│ Performance:                                │
│   - Vector search: 142ms                    │
│   - LLM call: 1831ms                        │
│   - File ops: 87ms                          │
└─────────────────────────────────────────────┘

┌─────────────────────────────────────────────┐
│ Level 3: Debug                              │
├─────────────────────────────────────────────┤
│ [All Level 2 output]                        │
│ [SQL] SELECT * FROM events                  │
│       WHERE embedding <-> $1 < 0.3          │
│ [HNSW] { m: 16, ef: 40, visited: 1847 }   │
│ [Vector] { dim: 384, distance: 0.19 }      │
│ [LLM] { model: claude-sonnet-4.5,          │
│         tokens: 6971, latency: 1831ms }     │
│ [Files] { jwt-auth.ts: create +47,         │
│           routes.ts: modify +12 -3 }        │
└─────────────────────────────────────────────┘
```

## Implementation Architecture

```
┌──────────────────────────────────────┐
│  User Interface (CLI)                │
│  - Command parsing                   │
│  - Flag handling (-v, -d, -t)        │
│  - Keyboard input (Ctrl+O)           │
└──────────┬───────────────────────────┘
           │
           ▼
┌──────────────────────────────────────┐
│  ProgressiveDisclosure Class         │
│  - Level management (0-3)            │
│  - Output methods                    │
│  - Keyboard handlers                 │
│  - Cleanup routines                  │
└──────────┬───────────────────────────┘
           │
           ├─► compact()     → Level 0+
           ├─► thinking()    → Level 1+
           ├─► verbose()     → Level 2+
           └─► debug()       → Level 3+
           │
           ▼
┌──────────────────────────────────────┐
│  Output Rendering                    │
│  - chalk (colors)                    │
│  - ora (spinners)                    │
│  - Formatting                        │
│  - Terminal control                  │
└──────────────────────────────────────┘
```

## State Machine

```
                    Ctrl+O
     ┌──────────────────────────────┐
     │                              │
     ▼                              │
┌─────────┐                    ┌─────────┐
│ Level 0 │◄──────────────────►│ Level 1 │
│ Compact │     Ctrl+O         │Thinking │
└─────────┘                    └─────────┘
     │                              │
     │ --verbose                    │ --verbose
     ▼                              ▼
┌─────────┐                    ┌─────────┐
│ Level 2 │                    │ Level 2 │
│ Verbose │                    │ Verbose │
└─────────┘                    └─────────┘
     │                              │
     │ --debug                      │ --debug
     ▼                              ▼
┌─────────┐                    ┌─────────┐
│ Level 3 │                    │ Level 3 │
│  Debug  │                    │  Debug  │
└─────────┘                    └─────────┘
```

## Benefits Visualization

```
           Simplicity              Detail
           ◄─────────────────────────────►
Level 0:   ████████████                     Fast, clean
Level 1:   ██████████████████               Transparent
Level 2:   ████████████████████████         Complete
Level 3:   ████████████████████████████     Exhaustive

           Production              Development
           ◄─────────────────────────────►
Level 0:   ████████████████████████         Scripts
Level 1:   ████████████████                 Learning
Level 2:   ██████████████                   Debugging
Level 3:   ████████                         Research
```

---

This visual guide helps users understand the progressive disclosure system at a glance!
