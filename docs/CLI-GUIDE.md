# Semantic Mesh CLI Guide

Beautiful, production-grade command-line interface for the Semantic Mesh multi-agent coordination system.

## Installation

```bash
npm install -g @terminals-tech/semantic-mesh
```

Or use locally:

```bash
npm install @terminals-tech/semantic-mesh
npx mesh --help
```

## Quick Start

```bash
# Initialize a new mesh
mesh init

# Start the mesh server
mesh start

# Register an agent
mesh agent "translate,summarize,analyze"

# Submit a task
mesh task "Translate this document to Spanish"

# Monitor the mesh
mesh monitor
```

## Commands

### `mesh init`

Initialize a new semantic mesh instance.

**Usage:**
```bash
mesh init [options]
```

**Options:**
- `-f, --force` - Force reinitialization if mesh already exists
- `-d, --data-dir <path>` - Data directory path (default: `.mesh`)
- `--port <number>` - Server port (default: `3000`)
- `--host <host>` - Server host (default: `localhost`)

**Interactive Prompts:**
- Server port configuration
- Server host configuration
- Log level selection (debug, info, warn, error)
- Embedding fallback preferences

**Example:**
```bash
# Interactive initialization
mesh init

# Non-interactive with custom settings
mesh init --data-dir ./my-mesh --port 8080 --host 0.0.0.0

# Force reinitialize existing mesh
mesh init --force
```

**Output:**
```
╔═══════════════════════════════════════════╗
║   Semantic Mesh Initialization            ║
║   Temporal Hypergraph Substrate           ║
╚═══════════════════════════════════════════╝

✔ Directory structure created
✔ Configuration saved
✔ .gitignore created

┌─────────────────────────────────────────────┐
│ Success - Mesh initialized successfully!    │
│                                             │
│ Location: .mesh                             │
│ Port: 3000                                  │
│ Host: localhost                             │
│                                             │
│ Next steps:                                 │
│   mesh start     - Start the mesh server    │
│   mesh agent     - Register an agent        │
│   mesh task      - Submit a task            │
│   mesh status    - View mesh status         │
└─────────────────────────────────────────────┘
```

---

### `mesh start`

Start the mesh server.

**Usage:**
```bash
mesh start [options]
```

**Options:**
- `-d, --data-dir <path>` - Data directory path
- `-p, --port <number>` - Server port (overrides config)
- `-h, --host <host>` - Server host (overrides config)
- `--daemon` - Run as daemon process (background)

**Example:**
```bash
# Start with default configuration
mesh start

# Start with custom port
mesh start --port 8080

# Start as daemon
mesh start --daemon
```

**Output:**
```
╔═══════════════════════════════════════════╗
║   Starting Semantic Mesh                  ║
╚═══════════════════════════════════════════╝

✔ Configuration loaded
✔ Mesh initialized
✔ System healthy - 3 agents, 0 pending tasks

┌─────────────────────────────────────────────┐
│ Mesh Server - Mesh is running!              │
│                                             │
│ Status:                                     │
│   Data Directory: .mesh                     │
│   Host: localhost:3000                      │
│   Log Level: info                           │
│                                             │
│ Commands:                                   │
│   mesh agent <capabilities>  - Register     │
│   mesh task <description>    - Submit task  │
│   mesh status                - View status  │
│   mesh monitor               - Live monitor │
│                                             │
│ Press Ctrl+C to stop                        │
└─────────────────────────────────────────────┘

ℹ Server running in foreground mode. Press Ctrl+C to stop.
```

---

### `mesh agent`

Register a new agent with capabilities.

**Usage:**
```bash
mesh agent <capabilities> [options]
```

**Arguments:**
- `<capabilities>` - Comma-separated list of agent capabilities

**Options:**
- `-n, --name <name>` - Custom agent name (auto-generated if not provided)
- `-d, --data-dir <path>` - Data directory path
- `-t, --timeout <ms>` - Task timeout in milliseconds (default: `30000`)

**Example:**
```bash
# Register agent with capabilities
mesh agent "translate,summarize,analyze"

# Register with custom name
mesh agent "code,debug,test" --name "dev-agent-01"

# Register with custom timeout
mesh agent "long-running-tasks" --timeout 120000
```

**Output:**
```
✔ Connected to mesh
✔ Agent registered: agent-a3f2b1c8

┌─────────────────────────────────────────────┐
│ Agent Ready - Agent registered successfully!│
│                                             │
│ ID: a3f2b1c8-1234-5678-9abc-def012345678    │
│ Name: agent-a3f2b1c8                        │
│ Capabilities: translate,summarize,analyze   │
│ Timeout: 30000ms                            │
│                                             │
│ The agent is now ready to receive tasks     │
│ that match its capabilities.                │
│ Tasks will be matched using semantic        │
│ similarity.                                 │
└─────────────────────────────────────────────┘

ℹ Agent is listening for matching tasks...
ℹ Press Ctrl+C to stop

ℹ Task received: task-abc123
ℹ Description: Translate document to Spanish
ℹ Priority: 5
✔ Task claimed
ℹ Processing task...
✔ Task completed: task-abc123
ℹ Total tasks processed: 1
```

---

### `mesh task`

Submit a new task to the mesh.

**Usage:**
```bash
mesh task <description> [options]
```

**Arguments:**
- `<description>` - Task description

**Options:**
- `-p, --priority <number>` - Task priority (1-10, default: `5`)
- `-d, --data-dir <path>` - Data directory path
- `-w, --wait` - Wait for task completion
- `--timeout <ms>` - Wait timeout in milliseconds (default: `60000`)
- `--parent <id>` - Parent task ID for hierarchical tasks

**Example:**
```bash
# Submit a simple task
mesh task "Translate this document to Spanish"

# Submit with priority
mesh task "Urgent: Fix production bug" --priority 1

# Submit and wait for completion
mesh task "Generate report" --wait

# Submit child task
mesh task "Subtask: Analyze data" --parent task-parent-123
```

**Output:**
```
✔ Connected to mesh
✔ Task submitted: task-def456
✔ 3 active agent(s) available

# With --wait flag:
⠋ Waiting for agent to claim task
✔ Task claimed, processing
✔ Task completed by agent-a3f2b1c8

ℹ Result:
{
  "result": "Task completed successfully",
  "processedBy": "agent-a3f2b1c8"
}

┌─────────────────────────────────────────────┐
│ Task Submitted - Task submitted successfully│
│                                             │
│ Task ID: task-def456                        │
│ Description: Translate document to Spanish  │
│ Priority: 5                                 │
│                                             │
│ Task execution completed                    │
└─────────────────────────────────────────────┘
```

---

### `mesh status`

Show current mesh status.

**Usage:**
```bash
mesh status [options]
```

**Options:**
- `-d, --data-dir <path>` - Data directory path
- `-w, --watch` - Watch for changes (live updates)
- `-r, --refresh <seconds>` - Refresh interval in seconds (default: `5`)

**Example:**
```bash
# Show current status
mesh status

# Watch for changes
mesh status --watch

# Custom refresh interval
mesh status --watch --refresh 2
```

**Output:**
```
╔═══════════════════════════════════════════╗
║   Semantic Mesh Status                    ║
╚═══════════════════════════════════════════╝

ℹ System State
status | metric           | value
─────────────────────────────────
●      | Active Agents    | 5
●      | Pending Tasks    | 3
●      | Claimed Tasks    | 2
●      | Completed Today  | 127
●      | Failed Today     | 2

ℹ System Potential
metric              | value  | unit
────────────────────────────────────
Total Capacity      | 50     | tasks
Available Capacity  | 45     | tasks
Utilization         | 10.0%  |
Avg Response Time   | 2.34s  |

ℹ Health: ● HEALTHY

# With --watch flag:
Refreshing every 5s... (Press Ctrl+C to stop)
```

---

### `mesh monitor`

Live monitoring dashboard with real-time updates.

**Usage:**
```bash
mesh monitor [options]
```

**Options:**
- `-d, --data-dir <path>` - Data directory path
- `-r, --refresh <seconds>` - Refresh interval in seconds (default: `2`)

**Example:**
```bash
# Start live monitoring
mesh monitor

# Faster refresh rate
mesh monitor --refresh 1
```

**Output:**
```
SEMANTIC MESH - LIVE DASHBOARD
────────────────────────────────────────────────────────────

System Health: ● HEALTHY
Uptime: 3600s

────────────────────────────────────────────────────────────

Active Metrics
  ● Active Agents:     5
  ● Pending Tasks:     3
  ● Claimed Tasks:     2
  ● Completed Today:   127
  ● Failed Today:      2

────────────────────────────────────────────────────────────

Performance
  Utilization:       15.5%
  Avg Response:      2.34s

────────────────────────────────────────────────────────────

Recent Activity (Last Hour)
  ● task_completed         87
  ● task_claimed           89
  ● task_pending           92
  ● agent_registered       5
  ● cache_hit              234

────────────────────────────────────────────────────────────
Updated: 10:30:45 AM | Refresh: 2s
Press Ctrl+C to exit
```

---

### `mesh health`

Check mesh health and system diagnostics.

**Usage:**
```bash
mesh health [options]
```

**Options:**
- `-d, --data-dir <path>` - Data directory path
- `--detailed` - Show detailed health information

**Example:**
```bash
# Basic health check
mesh health

# Detailed health check
mesh health --detailed
```

**Output:**
```
✔ Health checks completed

┌─────────────────────────────────────────────┐
│ Success - Health Check Results             │
│                                             │
│ Overall Status: ✔ HEALTHY                   │
│                                             │
│ ✔ Configuration: Configuration file loaded  │
│ ✔ Database: Database connection established │
│ ✔ Agents: 5 active agent(s)                 │
│ ✔ Task Success Rate: Acceptable             │
│ ✔ Task Queue: 3 pending task(s)             │
│ ✔ System Capacity: Utilization at 15.5%     │
│ ✔ Embeddings: 1234 embedding(s) generated   │
└─────────────────────────────────────────────┘

# With --detailed flag:
ℹ Detailed Information

Configuration:
{
  "dataDir": ".mesh",
  "port": 3000,
  "host": "localhost"
}

Agents:
{
  "activeAgents": 5
}

System Capacity:
{
  "totalCapacity": 50,
  "availableCapacity": 45,
  "utilizationRate": 0.155
}
```

**Exit Codes:**
- `0` - Healthy
- `1` - Unhealthy or degraded

---

## Global Options

All commands support these global options:

- `-v, --verbose` - Enable verbose logging (shows debug information)
- `-q, --quiet` - Suppress non-essential output (errors only)
- `--json` - Output in JSON format (for scripting)
- `--no-color` - Disable color output (for logs/pipelines)
- `--version` - Show version number
- `--help` - Show help information

**Examples:**
```bash
# Verbose output
mesh status --verbose

# JSON output for scripting
mesh status --json | jq '.state.activeAgents'

# Quiet mode
mesh task "Process data" --quiet

# No color for logs
mesh status --no-color >> status.log
```

---

## Configuration

### Configuration File

Located at `.mesh/config.json`:

```json
{
  "dataDir": ".mesh",
  "port": 3000,
  "host": "localhost",
  "logLevel": "info",
  "embeddings": {
    "model": "gte-small",
    "dimensions": 384,
    "fallbackToHash": true
  },
  "agents": {
    "heartbeatInterval": 5000,
    "defaultTimeout": 30000
  }
}
```

### Environment Variables

- `MESH_DATA_DIR` - Override data directory
- `MESH_PORT` - Override server port
- `MESH_HOST` - Override server host
- `MESH_LOG_LEVEL` - Override log level

---

## Error Handling

The CLI provides friendly error messages with suggestions:

```bash
$ mesh task ""
✖ Task description cannot be empty

ℹ Suggestions:
  - Provide a meaningful task description
  - Example: mesh task "Translate document to Spanish"
```

### Common Errors

**Mesh not initialized:**
```
✖ Could not connect to mesh

ℹ Suggestions:
  - Ensure mesh is initialized with "mesh init"
  - Check that mesh is running with "mesh start"
  - Verify data directory path is correct
```

**Permission denied:**
```
✖ Could not create mesh directory structure

ℹ Suggestions:
  - Check directory permissions
  - Ensure you have write access to the current directory
```

**Port in use:**
```
✖ Could not start server

ℹ Suggestions:
  - Check if another process is using the port
  - Try using a different port with --port flag
```

---

## Scripting & Automation

### JSON Output

All commands support `--json` flag for machine-readable output:

```bash
# Get active agent count
AGENTS=$(mesh status --json | jq '.state.activeAgents')

# Check if healthy
if mesh health --json --quiet | jq -e '.healthy'; then
  echo "Mesh is healthy"
fi

# Submit task and capture ID
TASK_ID=$(mesh task "Process data" --json | jq -r '.task.id')
```

### Exit Codes

- `0` - Success
- `1` - Error
- `2` - Invalid usage (validation error)

### Batch Operations

```bash
# Register multiple agents
for capability in "translate" "summarize" "analyze"; do
  mesh agent "$capability" --name "agent-$capability" &
done
wait

# Submit multiple tasks
cat tasks.txt | while read task; do
  mesh task "$task" --json >> results.jsonl
done
```

---

## Advanced Usage

### Hierarchical Tasks

```bash
# Submit parent task
PARENT=$(mesh task "Generate comprehensive report" --json | jq -r '.task.id')

# Submit child tasks
mesh task "Collect data" --parent $PARENT
mesh task "Analyze data" --parent $PARENT
mesh task "Generate charts" --parent $PARENT
```

### Monitoring in CI/CD

```bash
#!/bin/bash
# health-check.sh

if ! mesh health --json --quiet; then
  echo "Mesh health check failed"
  mesh status --json | jq '.state'
  exit 1
fi

echo "Mesh is healthy"
```

### Custom Logging

```bash
# Log to file with timestamps
mesh monitor --no-color --json | \
  jq -r '. | "\(.timestamp) | Agents: \(.activeAgents) | Tasks: \(.pendingTasks)"' \
  >> mesh-metrics.log
```

---

## Keyboard Shortcuts

- `Ctrl+C` - Stop running command (graceful shutdown)
- `Ctrl+Z` - Suspend process (background)
- `Ctrl+D` - Exit interactive prompts

---

## Troubleshooting

### Verbose Mode

Enable verbose logging to see detailed information:

```bash
mesh start --verbose
```

### Check Logs

```bash
# View recent logs
tail -f .mesh/logs/mesh.log

# Search for errors
grep ERROR .mesh/logs/mesh.log
```

### Reset Mesh

```bash
# Reinitialize
mesh init --force

# Or manually delete
rm -rf .mesh
mesh init
```

---

## Tips & Best Practices

1. **Use meaningful capability names** - Makes semantic matching more effective
2. **Set appropriate priorities** - Lower numbers = higher priority (1-10)
3. **Monitor regularly** - Use `mesh monitor` to catch issues early
4. **Health checks in automation** - Always check health before deploying
5. **JSON output for scripts** - Use `--json` flag for reliable parsing
6. **Graceful shutdown** - Always use Ctrl+C instead of kill -9

---

## Examples

### Complete Workflow

```bash
# 1. Initialize mesh
mesh init --port 3000

# 2. Start mesh server (in background)
mesh start --daemon

# 3. Register agents
mesh agent "translate,nlp" --name translator-01 &
mesh agent "summarize,analyze" --name analyzer-01 &
mesh agent "code,debug" --name developer-01 &

# 4. Submit tasks
mesh task "Translate user manual to Spanish" --priority 2
mesh task "Summarize quarterly report" --priority 5
mesh task "Debug authentication issue" --priority 1

# 5. Monitor progress
mesh monitor

# 6. Check health
mesh health --detailed

# 7. View final status
mesh status
```

### Development Setup

```bash
# development.sh
#!/bin/bash

# Initialize if needed
if [ ! -d ".mesh" ]; then
  mesh init --data-dir .mesh
fi

# Start server
mesh start --daemon

# Wait for startup
sleep 2

# Check health
mesh health || exit 1

# Register development agents
mesh agent "test,lint,build" --name dev-agent &
mesh agent "documentation,review" --name doc-agent &

echo "Development mesh ready!"
```

---

## Support

- GitHub Issues: https://github.com/terminals-tech/semantic-mesh/issues
- Documentation: https://github.com/terminals-tech/semantic-mesh/docs
- Examples: https://github.com/terminals-tech/semantic-mesh/examples

---

## License

MIT License - see LICENSE file for details
