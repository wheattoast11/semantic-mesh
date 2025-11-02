import { useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, Stars } from '@react-three/drei';
import { EffectComposer, Bloom, ChromaticAberration } from '@react-three/postprocessing';
import * as THREE from 'three';
import { motion } from 'framer-motion';
import { useMeshStore, type MeshEntity as MeshEntityType, type ParticleStream as ParticleStreamType } from '../store/meshStore';

// Shader for glowing orbs
const glowVertexShader = `
  varying vec3 vNormal;
  varying vec3 vPositionNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vPositionNormal = normalize((modelViewMatrix * vec4(position, 1.0)).xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const glowFragmentShader = `
  uniform vec3 glowColor;
  uniform float intensity;
  uniform float fade;
  varying vec3 vNormal;
  varying vec3 vPositionNormal;

  void main() {
    float brightness = dot(vNormal, vPositionNormal);
    brightness = pow(brightness, fade);
    vec3 glow = glowColor * intensity * brightness;
    gl_FragColor = vec4(glow, brightness);
  }
`;

// Individual entity component
function MeshEntity({ entity, isSelected, onSelect }: {
  entity: MeshEntityType;
  isSelected: boolean;
  onSelect: (id: string) => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  // Animate on hover and selection
  useFrame((state) => {
    if (!meshRef.current) return;

    const scale = hovered ? 1.5 : (isSelected ? 1.3 : 1.0);
    meshRef.current.scale.lerp(
      new THREE.Vector3(scale, scale, scale),
      0.1
    );

    // Gentle rotation for selected items
    if (isSelected) {
      meshRef.current.rotation.y += 0.01;
    }

    // Pulsing effect for agents
    if (entity.type === 'agent') {
      const pulse = Math.sin(state.clock.elapsedTime * 2) * 0.1 + 1;
      meshRef.current.scale.multiplyScalar(pulse);
    }
  });

  // Color based on entity type
  const color = {
    agent: '#00ff88',
    task: '#ff0088',
    event: '#8800ff'
  }[entity.type];

  const glowColor = new THREE.Color(color);

  return (
    <mesh
      ref={meshRef}
      position={entity.position}
      onClick={() => onSelect(entity.id)}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    >
      {entity.type === 'agent' ? (
        <dodecahedronGeometry args={[0.5, 0]} />
      ) : (
        <sphereGeometry args={[0.3, 16, 16]} />
      )}
      <shaderMaterial
        vertexShader={glowVertexShader}
        fragmentShader={glowFragmentShader}
        uniforms={{
          glowColor: { value: glowColor },
          intensity: { value: hovered ? 2.0 : 1.0 },
          fade: { value: 1.5 }
        }}
        transparent
        blending={THREE.AdditiveBlending}
        side={THREE.FrontSide}
      />
    </mesh>
  );
}

// Particle stream between entities
function ParticleStream({ stream, entities }: {
  stream: ParticleStreamType;
  entities: Map<string, MeshEntityType>;
}) {
  const source = entities.get(stream.source);
  const target = entities.get(stream.target);

  if (!source || !target) return null;

  const particlesRef = useRef<THREE.Points>(null);

  useFrame(() => {
    if (!particlesRef.current) return;

    // Animate particles along path
    const positions = particlesRef.current.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const t = (stream.progress + i / positions.count) % 1;
      const x = source.position[0] + (target.position[0] - source.position[0]) * t;
      const y = source.position[1] + (target.position[1] - source.position[1]) * t;
      const z = source.position[2] + (target.position[2] - source.position[2]) * t;

      positions.setXYZ(i, x, y, z);
    }
    positions.needsUpdate = true;
  });

  // Create particle geometry
  const particleCount = 50;
  const positions = new Float32Array(particleCount * 3);

  const streamColor = new THREE.Color().fromArray(stream.color);

  // Create the buffer geometry with the positions attribute
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  return (
    <points ref={particlesRef} geometry={geometry}>
      <pointsMaterial
        size={0.05}
        color={streamColor}
        transparent
        opacity={0.6}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

// Main 3D scene
function MeshScene() {
  const entities = useMeshStore((state) => state.entities);
  const streams = useMeshStore((state) => state.streams);
  const selectedEntity = useMeshStore((state) => state.selectedEntity);
  const setSelectedEntity = useMeshStore((state) => state.setSelectedEntity);

  return (
    <>
      {/* Ambient lighting */}
      <ambientLight intensity={0.1} />
      <pointLight position={[10, 10, 10]} intensity={0.5} />

      {/* Star field background */}
      <Stars
        radius={100}
        depth={50}
        count={5000}
        factor={4}
        saturation={0}
        fade
        speed={0.5}
      />

      {/* Render entities */}
      {Array.from(entities.values()).map(entity => (
        <MeshEntity
          key={entity.id}
          entity={entity}
          isSelected={selectedEntity === entity.id}
          onSelect={setSelectedEntity}
        />
      ))}

      {/* Render particle streams */}
      {streams.map((stream, idx) => (
        <ParticleStream
          key={idx}
          stream={stream}
          entities={entities}
        />
      ))}

      {/* Post-processing effects */}
      <EffectComposer>
        <Bloom
          intensity={1.5}
          luminanceThreshold={0.1}
          luminanceSmoothing={0.9}
        />
        <ChromaticAberration
          offset={new THREE.Vector2(0.0005, 0.0005) as any}
          radialModulation={true}
        />
      </EffectComposer>
    </>
  );
}

// Control panel overlay
function ControlPanel() {
  const viewMode = useMeshStore((state) => state.viewMode);
  const setViewMode = useMeshStore((state) => state.setViewMode);
  const filters = useMeshStore((state) => state.filters);
  const setFilters = useMeshStore((state) => state.setFilters);

  return (
    <motion.div
      initial={{ opacity: 0, x: -50 }}
      animate={{ opacity: 1, x: 0 }}
      className="absolute top-4 left-4 z-10"
    >
      <div className="backdrop-blur-xl bg-black/30 border border-white/10 rounded-2xl p-6 space-y-4">
        <h2 className="text-white font-mono text-sm uppercase tracking-wider">
          Mesh Observatory
        </h2>

        {/* View mode selector */}
        <div className="space-y-2">
          <label className="text-gray-400 text-xs uppercase">View Mode</label>
          <div className="flex gap-2">
            {['3D', '2D', 'Timeline', 'Graph'].map(mode => (
              <button
                key={mode}
                onClick={() => setViewMode(mode.toLowerCase())}
                className={`
                  px-3 py-1 rounded-lg text-sm transition-all
                  ${viewMode === mode.toLowerCase()
                    ? 'bg-gradient-to-r from-purple-500 to-blue-500 text-white'
                    : 'bg-white/5 text-gray-400 hover:bg-white/10'
                  }
                `}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {/* Entity filters */}
        <div className="space-y-2">
          <label className="text-gray-400 text-xs uppercase">Show Entities</label>
          <div className="space-y-1">
            {['Agents', 'Tasks', 'Events'].map(type => (
              <label key={type} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={filters[type.toLowerCase() as keyof typeof filters]}
                  onChange={(e) => setFilters({
                    ...filters,
                    [type.toLowerCase()]: e.target.checked
                  })}
                  className="rounded border-white/20 bg-white/10 text-purple-500"
                />
                <span className="text-gray-300 text-sm">{type}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Time range slider */}
        <div className="space-y-2">
          <label className="text-gray-400 text-xs uppercase">Time Range</label>
          <input
            type="range"
            min="0"
            max="100"
            className="w-full"
            style={{
              background: 'linear-gradient(to right, #8b5cf6, #3b82f6)'
            }}
          />
          <div className="flex justify-between text-xs text-gray-500">
            <span>1h ago</span>
            <span>Now</span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// Entity details panel
function EntityDetailsPanel({ entityId }: { entityId: string | null }) {
  const entities = useMeshStore((state) => state.entities);
  const entity = entityId ? entities.get(entityId) : null;

  if (!entity) return null;

  return (
    <motion.div
      initial={{ opacity: 0, x: 50 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 50 }}
      className="absolute top-4 right-4 z-10 w-80"
    >
      <div className="backdrop-blur-xl bg-black/30 border border-white/10 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-white font-mono text-sm">
            {entity.type.toUpperCase()} :: {entity.id.slice(0, 8)}
          </h3>
          <span className={`
            px-2 py-1 rounded-full text-xs
            ${entity.type === 'agent' ? 'bg-green-500/20 text-green-400' :
              entity.type === 'task' ? 'bg-pink-500/20 text-pink-400' :
              'bg-purple-500/20 text-purple-400'}
          `}>
            {entity.type}
          </span>
        </div>

        {/* Metadata display */}
        <div className="space-y-2">
          {Object.entries(entity.metadata).map(([key, value]) => (
            <div key={key} className="flex justify-between text-sm">
              <span className="text-gray-400">{key}:</span>
              <span className="text-gray-200 font-mono">
                {typeof value === 'object' ? JSON.stringify(value) : String(value)}
              </span>
            </div>
          ))}
        </div>

        {/* Embedding visualization */}
        <div className="pt-2 border-t border-white/10">
          <label className="text-gray-400 text-xs uppercase mb-2 block">
            Semantic Signature
          </label>
          <div className="h-16 bg-gradient-to-r from-purple-500/20 to-blue-500/20 rounded-lg flex items-center justify-center">
            <svg width="100%" height="100%" className="opacity-50">
              {/* Mini waveform visualization of embedding */}
              <polyline
                points={entity.embedding.slice(0, 50).map((v, i) =>
                  `${i * 6},${32 + v * 20}`
                ).join(' ')}
                fill="none"
                stroke="white"
                strokeWidth="1"
              />
            </svg>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex gap-2">
          <button className="flex-1 py-2 bg-white/5 hover:bg-white/10 text-gray-300 rounded-lg text-sm transition-colors">
            Inspect
          </button>
          <button className="flex-1 py-2 bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 rounded-lg text-sm transition-colors">
            Trace
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// Main component
export function MeshObservatory() {
  const selectedEntity = useMeshStore(state => state.selectedEntity);
  const systemState = useMeshStore(state => state.systemState);
  const connected = useMeshStore(state => state.connected);

  return (
    <div className="relative w-full h-screen bg-black overflow-hidden">
      {/* 3D Canvas */}
      <Canvas
        camera={{ position: [0, 0, 10], fov: 60 }}
        gl={{ antialias: true, alpha: true }}
      >
        <PerspectiveCamera makeDefault position={[0, 0, 10]} />
        <OrbitControls
          enablePan
          enableZoom
          enableRotate
          minDistance={5}
          maxDistance={50}
        />
        <MeshScene />
      </Canvas>

      {/* UI Overlays */}
      <ControlPanel />
      <EntityDetailsPanel entityId={selectedEntity} />

      {/* Status bar */}
      <div className="absolute bottom-0 left-0 right-0 h-12 backdrop-blur-xl bg-black/30 border-t border-white/10 flex items-center px-6">
        <div className="flex items-center gap-6 text-sm">
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${connected ? 'bg-green-400 animate-pulse' : 'bg-red-400'}`} />
            <span className="text-gray-400">{connected ? 'Connected' : 'Disconnected'}</span>
          </div>
          {systemState && (
            <>
              <div className="text-gray-500">
                Agents: <span className="text-white font-mono">{systemState.active_agents}</span>
              </div>
              <div className="text-gray-500">
                Tasks: <span className="text-white font-mono">{systemState.unclaimed_tasks}</span>
              </div>
              <div className="text-gray-500">
                Load: <span className="text-green-400 font-mono">{(systemState.system_load * 100).toFixed(1)}%</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
