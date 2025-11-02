/**
 * Zero Agent Integration - Production semantic coordination
 *
 * Exports:
 * - ZeroServer: WebSocket coordination server
 * - RoomManager: Multi-tenant room management
 * - MeshSemanticField: Semantic field backed by Mesh
 * - OpenAIEndpoints: OpenAI-compatible API endpoints
 */

export { ZeroServer, type ZeroServerConfig } from './server.js';
export { RoomManager, type RoomConfig, type RoomInfo } from './room-manager.js';
export {
  MeshSemanticField,
  type Vector3,
  type SemanticCoordinate,
  type CodeChunk,
  type Constraint,
  type BoundedContext,
  type Operation,
  type Action,
  type Effects,
  type ISemanticField,
} from './mesh-semantic-field.js';
export { OpenAIEndpoints } from './api/openai-endpoints.js';
