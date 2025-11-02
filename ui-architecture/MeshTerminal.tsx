#!/usr/bin/env node
import React, { useState, useEffect, useCallback } from 'react';
import { render, Box, Text, useInput, useApp, useFocus, useFocusManager } from 'ink';
import Gradient from 'ink-gradient';
import BigText from 'ink-big-text';
import Spinner from 'ink-spinner';
import SelectInput from 'ink-select-input';
import TextInput from 'ink-text-input';
import { UncontrolledBoardProvider, UncontrolledBoard } from 'ink-task-list';
import chalk from 'chalk';

// ASCII art components
const AsciiMeshVisualization = ({ entities, width = 60, height = 20 }) => {
  // Create ASCII representation of the mesh
  const canvas = Array(height).fill(null).map(() => Array(width).fill(' '));

  // Project 3D positions to 2D ASCII canvas
  entities.forEach(entity => {
    const x = Math.floor((entity.position[0] + 1) * width / 2);
    const y = Math.floor((entity.position[1] + 1) * height / 2);

    if (x >= 0 && x < width && y >= 0 && y < height) {
      const char = {
        agent: '◉',
        task: '◊',
        event: '·'
      }[entity.type] || '?';

      canvas[y][x] = char;
    }
  });

  // Add connections as lines
  entities.forEach(entity => {
    entity.connections?.forEach(targetId => {
      const target = entities.find(e => e.id === targetId);
      if (target) {
        // Draw ASCII line between entities (simplified)
        const x1 = Math.floor((entity.position[0] + 1) * width / 2);
        const y1 = Math.floor((entity.position[1] + 1) * height / 2);
        const x2 = Math.floor((target.position[0] + 1) * width / 2);
        const y2 = Math.floor((target.position[1] + 1) * height / 2);

        // Simple line drawing (horizontal/vertical only for ASCII)
        if (Math.abs(x2 - x1) > Math.abs(y2 - y1)) {
          // More horizontal
          const step = x2 > x1 ? 1 : -1;
          for (let x = x1; x !== x2; x += step) {
            if (x >= 0 && x < width && y1 >= 0 && y1 < height) {
              if (canvas[y1][x] === ' ') {
                canvas[y1][x] = '─';
              }
            }
          }
        } else {
          // More vertical
          const step = y2 > y1 ? 1 : -1;
          for (let y = y1; y !== y2; y += step) {
            if (x1 >= 0 && x1 < width && y >= 0 && y < height) {
              if (canvas[y][x1] === ' ') {
                canvas[y][x1] = '│';
              }
            }
          }
        }
      }
    });
  });

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="cyan">
      {canvas.map((row, i) => (
        <Text key={i}>
          {row.map((char, j) => {
            let color = 'white';
            if (char === '◉') color = 'green';
            else if (char === '◊') color = 'magenta';
            else if (char === '·') color = 'blue';
            else if (char === '─' || char === '│') color = 'gray';

            return chalk[color](char);
          }).join('')}
        </Text>
      ))}
    </Box>
  );
};

// Sparkline chart component
const Sparkline = ({ data, width = 20, height = 5, label }) => {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;

  // Normalize data to height
  const normalized = data.map(v => Math.round(((v - min) / range) * (height - 1)));

  // Create sparkline
  const chars = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
  const sparkline = normalized.map(v => chars[Math.min(v, chars.length - 1)]).join('');

  return (
    <Box flexDirection="column">
      <Text dimColor>{label}</Text>
      <Text color="cyan">{sparkline}</Text>
      <Box>
        <Text dimColor fontSize={8}>{min.toFixed(1)}</Text>
        <Text dimColor fontSize={8}> → </Text>
        <Text dimColor fontSize={8}>{max.toFixed(1)}</Text>
      </Box>
    </Box>
  );
};

// Live event stream component
const EventStream = ({ events, height = 10 }) => {
  return (
    <Box flexDirection="column" borderStyle="single" borderColor="gray">
      <Text bold color="yellow">📡 Event Stream</Text>
      <Box flexDirection="column" height={height - 2} overflow="hidden">
        {events.slice(-height + 2).map((event, i) => (
          <Box key={i}>
            <Text color="gray">[{event.timestamp}]</Text>
            <Text> </Text>
            <Text color={
              event.type === 'task_created' ? 'magenta' :
              event.type === 'task_claimed' ? 'yellow' :
              event.type === 'task_completed' ? 'green' :
              'white'
            }>
              {event.type}
            </Text>
            <Text dimColor> {event.description}</Text>
          </Box>
        ))}
      </Box>
    </Box>
  );
};

// Agent status table
const AgentTable = ({ agents }) => {
  return (
    <Box flexDirection="column" borderStyle="single" borderColor="green">
      <Text bold color="green">🤖 Active Agents</Text>
      <Box flexDirection="column">
        <Box>
          <Box width={12}><Text bold>ID</Text></Box>
          <Box width={15}><Text bold>Capability</Text></Box>
          <Box width={10}><Text bold>Status</Text></Box>
          <Box width={8}><Text bold>Load</Text></Box>
          <Box width={10}><Text bold>Success</Text></Box>
        </Box>
        {agents.map(agent => (
          <Box key={agent.id}>
            <Box width={12}>
              <Text color="cyan">{agent.id.slice(0, 10)}</Text>
            </Box>
            <Box width={15}>
              <Text>{agent.capability}</Text>
            </Box>
            <Box width={10}>
              <Text color={
                agent.status === 'idle' ? 'gray' :
                agent.status === 'working' ? 'yellow' :
                'green'
              }>
                {agent.status}
              </Text>
            </Box>
            <Box width={8}>
              <Text>{agent.load}%</Text>
            </Box>
            <Box width={10}>
              <Text color="green">{agent.successRate}%</Text>
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
};

// Command palette component
const CommandPalette = ({ isOpen, onClose, onExecute }) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const commands = [
    { label: 'Create Task', value: 'create-task', description: 'Create a new task in the mesh' },
    { label: 'Register Agent', value: 'register-agent', description: 'Register a new agent' },
    { label: 'View System State', value: 'system-state', description: 'Show detailed system metrics' },
    { label: 'Time Travel', value: 'time-travel', description: 'Navigate through event history' },
    { label: 'Export Data', value: 'export', description: 'Export mesh data to JSON' },
    { label: 'Clear Events', value: 'clear', description: 'Clear old events from the mesh' },
    { label: 'Help', value: 'help', description: 'Show help documentation' },
  ];

  const filteredCommands = commands.filter(cmd =>
    cmd.label.toLowerCase().includes(query.toLowerCase()) ||
    cmd.description.toLowerCase().includes(query.toLowerCase())
  );

  useInput((input, key) => {
    if (!isOpen) return;

    if (key.escape) {
      onClose();
    } else if (key.upArrow) {
      setSelectedIndex(Math.max(0, selectedIndex - 1));
    } else if (key.downArrow) {
      setSelectedIndex(Math.min(filteredCommands.length - 1, selectedIndex + 1));
    } else if (key.return) {
      if (filteredCommands[selectedIndex]) {
        onExecute(filteredCommands[selectedIndex].value);
        onClose();
      }
    }
  });

  if (!isOpen) return null;

  return (
    <Box
      flexDirection="column"
      position="absolute"
      left="25%"
      top="25%"
      width="50%"
      borderStyle="round"
      borderColor="magenta"
      paddingX={1}
    >
      <Box marginBottom={1}>
        <Text bold color="magenta">⌘ </Text>
        <TextInput
          value={query}
          onChange={setQuery}
          placeholder="Type to search..."
        />
      </Box>
      <Box flexDirection="column">
        {filteredCommands.map((cmd, i) => (
          <Box
            key={cmd.value}
            paddingX={1}
            backgroundColor={i === selectedIndex ? 'magenta' : undefined}
          >
            <Box width={20}>
              <Text bold color={i === selectedIndex ? 'white' : 'cyan'}>
                {cmd.label}
              </Text>
            </Box>
            <Text dimColor>{cmd.description}</Text>
          </Box>
        ))}
      </Box>
    </Box>
  );
};

// Main dashboard component
const MeshDashboard = () => {
  const [activePane, setActivePane] = useState('visualization');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const { exit } = useApp();

  // Mock data for demonstration
  const [entities] = useState([
    { id: '1', type: 'agent', position: [0.5, 0.5, 0], connections: ['2'] },
    { id: '2', type: 'task', position: [-0.3, 0.2, 0], connections: [] },
    { id: '3', type: 'event', position: [0.1, -0.4, 0], connections: ['1'] },
  ]);

  const [events] = useState([
    { timestamp: '10:42:31', type: 'task_created', description: 'Process invoice #1234' },
    { timestamp: '10:42:33', type: 'task_claimed', description: 'Agent-001 claimed task' },
    { timestamp: '10:42:45', type: 'task_completed', description: 'Invoice processed successfully' },
  ]);

  const [agents] = useState([
    { id: 'agent-001', capability: 'NLP Processing', status: 'working', load: 75, successRate: 98 },
    { id: 'agent-002', capability: 'Data Analysis', status: 'idle', load: 0, successRate: 95 },
    { id: 'agent-003', capability: 'Code Generation', status: 'working', load: 45, successRate: 92 },
  ]);

  const [metrics] = useState({
    throughput: [10, 12, 15, 18, 22, 25, 23, 28, 30, 35],
    latency: [100, 95, 92, 88, 85, 87, 83, 80, 78, 75],
    convergence: [95, 96, 96, 97, 97, 98, 98, 98, 99, 99],
  });

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      exit();
    } else if (key.ctrl && input === 'k') {
      setCommandPaletteOpen(true);
    } else if (input === '1') {
      setActivePane('visualization');
    } else if (input === '2') {
      setActivePane('agents');
    } else if (input === '3') {
      setActivePane('events');
    } else if (input === '4') {
      setActivePane('metrics');
    }
  });

  const handleCommand = (command) => {
    console.log('Executing command:', command);
    // Handle command execution
  };

  return (
    <Box flexDirection="column" height="100%">
      {/* Header */}
      <Box marginBottom={1}>
        <Gradient name="rainbow">
          <BigText text="MESH" font="chrome" />
        </Gradient>
        <Box flexDirection="column" marginLeft={2}>
          <Text bold>Semantic Mesh Terminal v1.0.0</Text>
          <Text dimColor>Connected to local mesh • {entities.length} entities • {agents.length} agents</Text>
        </Box>
      </Box>

      {/* Tab bar */}
      <Box marginBottom={1}>
        <Box marginRight={2}>
          <Text
            bold={activePane === 'visualization'}
            color={activePane === 'visualization' ? 'cyan' : 'gray'}
          >
            [1] Visualization
          </Text>
        </Box>
        <Box marginRight={2}>
          <Text
            bold={activePane === 'agents'}
            color={activePane === 'agents' ? 'cyan' : 'gray'}
          >
            [2] Agents
          </Text>
        </Box>
        <Box marginRight={2}>
          <Text
            bold={activePane === 'events'}
            color={activePane === 'events' ? 'cyan' : 'gray'}
          >
            [3] Events
          </Text>
        </Box>
        <Box marginRight={2}>
          <Text
            bold={activePane === 'metrics'}
            color={activePane === 'metrics' ? 'cyan' : 'gray'}
          >
            [4] Metrics
          </Text>
        </Box>
      </Box>

      {/* Main content area */}
      <Box flexGrow={1} flexDirection="column">
        {activePane === 'visualization' && (
          <Box>
            <AsciiMeshVisualization entities={entities} />
            <Box marginLeft={2} flexDirection="column">
              <Text bold color="yellow">Legend:</Text>
              <Text>◉ Agent  ◊ Task  · Event</Text>
              <Text dimColor>─ Connection</Text>
            </Box>
          </Box>
        )}

        {activePane === 'agents' && (
          <AgentTable agents={agents} />
        )}

        {activePane === 'events' && (
          <EventStream events={events} />
        )}

        {activePane === 'metrics' && (
          <Box flexDirection="row">
            <Box flexDirection="column" marginRight={2}>
              <Sparkline data={metrics.throughput} label="Throughput (events/s)" />
              <Sparkline data={metrics.latency} label="Latency (ms)" />
              <Sparkline data={metrics.convergence} label="Convergence (%)" />
            </Box>
            <Box flexDirection="column">
              <Text bold color="yellow">System Health</Text>
              <Box>
                <Text>CPU: </Text>
                <Text color="green">45%</Text>
              </Box>
              <Box>
                <Text>Memory: </Text>
                <Text color="yellow">72%</Text>
              </Box>
              <Box>
                <Text>Disk: </Text>
                <Text color="green">23%</Text>
              </Box>
            </Box>
          </Box>
        )}
      </Box>

      {/* Status bar */}
      <Box borderStyle="single" borderColor="gray">
        <Text bold>^C</Text> Exit
        <Text> </Text>
        <Text bold>^K</Text> Commands
        <Text> </Text>
        <Text bold>1-4</Text> Switch Panes
        <Text> </Text>
        <Spinner type="dots" />
        <Text> </Text>
        <Text color="green">● Connected</Text>
      </Box>

      {/* Command palette overlay */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onExecute={handleCommand}
      />
    </Box>
  );
};

// Main app entry point
const MeshTerminalApp = () => {
  return (
    <MeshDashboard />
  );
};

// Render the app
render(<MeshTerminalApp />);