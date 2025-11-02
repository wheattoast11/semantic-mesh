import { Mesh, ConversationalAgent } from '../src/index.js';

describe('ConversationalAgent', () => {
  let mesh: Mesh;
  let agent: ConversationalAgent;

  beforeAll(async () => {
    // Initialize mesh with in-memory storage for testing
    mesh = new Mesh({ dataDir: 'memory://' });
    await mesh.initialize();
  });

  afterAll(async () => {
    await mesh.close();
  });

  test('should create and initialize a conversational agent', async () => {
    agent = new ConversationalAgent(mesh, ['typescript', 'javascript']);
    await agent.initialize();
    
    expect(agent.getAgentId()).toBeDefined();
    expect(agent.getCapabilities()).toEqual(['typescript', 'javascript']);
  });

  test('should create a conversation session', () => {
    const sessionId = agent.createSession('test-user');
    expect(sessionId).toBeDefined();
    expect(typeof sessionId).toBe('string');
  });

  test('should process natural language input', async () => {
    const result = await agent.processInput('Create a TypeScript function to parse CSV files');
    
    // Should have a response
    expect(result.response).toBeDefined();
    
    // Should have created a task (if successful)
    if (result.task) {
      expect(result.task.type).toBe('task_pending');
      expect(result.task.payload.description).toContain('CSV files');
    }
  });

  test('should get session information', () => {
    const sessionInfo = agent.getSessionInfo();
    expect(sessionInfo).toBeDefined();
  });

  test('should update capabilities', async () => {
    await agent.updateCapabilities(['typescript', 'node.js', 'express']);
    
    const capabilities = agent.getCapabilities();
    expect(capabilities).toEqual(['typescript', 'node.js', 'express']);
  });
});