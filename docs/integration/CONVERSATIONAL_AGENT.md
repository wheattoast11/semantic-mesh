# Conversational Agent Implementation

This document provides detailed information about the conversational agent implementation in the semantic mesh architecture.

## Overview

The conversational agent is a higher-level abstraction that combines the core mesh components with conversation handling capabilities. It allows users to interact with the semantic mesh system through natural language, converting text input into structured tasks that can be processed by agents in the mesh.

## Key Features

1. **Natural Language Processing**: Converts natural language input into structured tasks
2. **Session Management**: Maintains conversation context and state
3. **Integration with Mesh**: Seamlessly creates tasks in the mesh system
4. **Agent Capabilities**: Leverages agent's semantic capabilities for task matching
5. **LLM Integration**: Optional integration with LLMs for enhanced processing

## Architecture

The conversational agent is built on top of the existing mesh components:

```
User Input (Natural Language)
        ↓
ConversationalAgent.processInput()
        ↓
ConversationManager.parseToTask() → NLPParser
        ↓
ConversationalAPI.processInput()
        ↓
LLM Integration (optional)
        ↓
Mesh.emit() → Task Creation in Events Table
        ↓
Agent Subscription → Task Processing
```

## API Reference

### Constructor

```typescript
new ConversationalAgent(mesh: Mesh, capabilities: string[], agentId?: string)
```

- `mesh`: The semantic mesh instance
- `capabilities`: Array of capabilities for the agent (used for semantic matching)
- `agentId`: Optional custom ID for the agent

### Methods

#### initialize()
Initialize the conversational agent and register it with the mesh.

```typescript
await agent.initialize();
```

#### createSession(userId: string)
Create a new conversation session.

```typescript
const sessionId = agent.createSession('user123');
```

#### processInput(userInput: string)
Process natural language input and create tasks in the mesh.

```typescript
const result = await agent.processInput('Create a TypeScript function to parse CSV files');
```

#### getSessionInfo()
Get information about the current session.

```typescript
const info = agent.getSessionInfo();
```

#### updateCapabilities(newCapabilities: string[])
Update the agent's capabilities.

```typescript
await agent.updateCapabilities(['typescript', 'node.js', 'express']);
```

#### subscribeToTasks(pattern: any)
Subscribe to tasks matching the agent's capabilities.

```typescript
const subscription = await agent.subscribeToTasks({
  semantic: { threshold: 0.85 }
});
```

#### getAgentId()
Get the agent's ID.

```typescript
const id = agent.getAgentId();
```

#### getCapabilities()
Get the agent's capabilities.

```typescript
const capabilities = agent.getCapabilities();
```

## Usage Example

```typescript
import { Mesh, ConversationalAgent } from '@terminals-tech/semantic-mesh';

// Initialize mesh
const mesh = new Mesh({ dataDir: 'idb://my-mesh' });
await mesh.initialize();

// Create conversational agent with capabilities
const agent = new ConversationalAgent(mesh, ['typescript', 'debugging', 'testing']);
await agent.initialize();

// Create conversation session
const sessionId = agent.createSession('user123');

// Process natural language input
const result = await agent.processInput('Create a TypeScript function to parse CSV files');
console.log(result.response); // Processed response

// Get session information
const sessionInfo = agent.getSessionInfo();
console.log(sessionInfo);

// Subscribe to tasks matching capabilities
for await (const task of await agent.subscribeToTasks({
  semantic: { threshold: 0.85 }
})) {
  // Claim task
  const claimed = await agent.claimTask(task.id);
  
  // Do work...
  const result = await doWork(claimed);
  
  // Complete task
  await agent.completeTask(task.id, result);
}
```

## Integration with Existing Components

### ConversationManager
The conversational agent uses the existing `ConversationManager` to handle session management and natural language processing.

### ConversationalAPI
The agent leverages `ConversationalAPI` for processing user input and creating structured tasks.

### Mesh Integration
Tasks created by the conversational agent are emitted to the mesh using `mesh.emit()`, making them available for agent subscription and processing.

### Agent Integration
The conversational agent wraps the core `Agent` class, providing a higher-level interface while maintaining all underlying functionality.

## Testing

The conversational agent includes comprehensive tests to ensure proper functionality:

- Agent initialization
- Session creation and management
- Natural language input processing
- Task creation in the mesh
- Capability updates

## Performance Considerations

1. **Embedding Generation**: Natural language input is converted to embeddings for semantic matching
2. **Task Creation**: Tasks are emitted to the mesh with vector embeddings
3. **Session Management**: Sessions are stored in memory (for testing) or persisted to the mesh
4. **LLM Integration**: Optional integration with LLMs for enhanced processing

## Future Enhancements

1. **Advanced NLP**: More sophisticated natural language parsing
2. **Context Awareness**: Better handling of conversation context
3. **Multi-agent Support**: Support for multiple agents in a conversation
4. **Richer Responses**: More detailed responses from LLM integration
5. **Voice Interface**: Support for voice-based interaction