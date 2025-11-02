/**
 * Zero Sigil React Component
 *
 * Reusable visual motif for UI integration.
 * Renders the Zero convergence sigil with optional animation.
 */

import React from 'react';

export interface ZeroSigilProps {
  size?: number;
  rayCount?: number;
  showNodes?: boolean;
  showArcs?: boolean;
  animate?: boolean;
  theme?: 'dark' | 'light';
  className?: string;
  style?: React.CSSProperties;
}

export const ZeroSigil: React.FC<ZeroSigilProps> = ({
  size = 128,
  rayCount = 8,
  showNodes = true,
  showArcs = false,
  animate = false,
  theme = 'dark',
  className = '',
  style = {},
}) => {
  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = size * 0.42;
  const innerRadius = size * 0.08;
  const nodeRadius = size * 0.03;
  const strokeWidth = Math.max(1, size / 128);

  // Color scheme
  const isDark = theme === 'dark';
  const fgColor = isDark ? '#ffffff' : '#1a1a1a';
  const accentColor = isDark ? '#00d4ff' : '#0099cc';

  // Generate ray positions
  const rays: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const nodePositions: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < rayCount; i++) {
    const angle = (i / rayCount) * Math.PI * 2 - Math.PI / 2;
    const x1 = cx + Math.cos(angle) * (innerRadius * 2);
    const y1 = cy + Math.sin(angle) * (innerRadius * 2);
    const x2 = cx + Math.cos(angle) * outerRadius;
    const y2 = cy + Math.sin(angle) * outerRadius;

    rays.push({ x1, y1, x2, y2 });
    nodePositions.push({ x: x2, y: y2 });
  }

  // Generate arcs
  const arcs: string[] = [];
  if (showArcs && rayCount >= 8) {
    const arcRadius = outerRadius * 0.9;

    for (let i = 0; i < rayCount; i++) {
      const nextIndex = (i + 1) % rayCount;
      const angle1 = (i / rayCount) * Math.PI * 2 - Math.PI / 2;
      const angle2 = (nextIndex / rayCount) * Math.PI * 2 - Math.PI / 2;

      const x1 = cx + Math.cos(angle1) * arcRadius;
      const y1 = cy + Math.sin(angle1) * arcRadius;
      const x2 = cx + Math.cos(angle2) * arcRadius;
      const y2 = cy + Math.sin(angle2) * arcRadius;

      arcs.push(`M ${x1},${y1} A ${arcRadius},${arcRadius} 0 0,1 ${x2},${y2}`);
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={className}
      style={style}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient id={`convergence-${size}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={accentColor} stopOpacity={1} />
          <stop offset="50%" stopColor={fgColor} stopOpacity={0.8} />
          <stop offset="100%" stopColor={fgColor} stopOpacity={0.3} />
        </radialGradient>

        {animate && (
          <radialGradient id={`shimmer-${size}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={accentColor} stopOpacity={1}>
              <animate
                attributeName="stop-opacity"
                values="1;0.5;1"
                dur="3s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="100%" stopColor={fgColor} stopOpacity={0.2} />
          </radialGradient>
        )}
      </defs>

      <g id="zero-sigil">
        {/* Outer ring */}
        <circle
          cx={cx}
          cy={cy}
          r={outerRadius}
          fill="none"
          stroke={`url(#convergence-${size})`}
          strokeWidth={strokeWidth}
          opacity={0.6}
        />

        {/* Radial rays */}
        {rays.map((ray, i) => (
          <line
            key={`ray-${i}`}
            x1={ray.x1}
            y1={ray.y1}
            x2={ray.x2}
            y2={ray.y2}
            stroke={`url(#convergence-${size})`}
            strokeWidth={strokeWidth * 0.8}
            opacity={0.7}
          />
        ))}

        {/* Connecting arcs */}
        {showArcs &&
          arcs.map((arcPath, i) => (
            <path
              key={`arc-${i}`}
              d={arcPath}
              fill="none"
              stroke={fgColor}
              strokeWidth={strokeWidth * 0.5}
              opacity={0.2}
            />
          ))}

        {/* Nodes */}
        {showNodes &&
          nodePositions.map((pos, i) => (
            <circle
              key={`node-${i}`}
              cx={pos.x}
              cy={pos.y}
              r={nodeRadius}
              fill={`url(#convergence-${size})`}
              opacity={0.8}
            />
          ))}

        {/* Center circled dot */}
        <circle
          cx={cx}
          cy={cy}
          r={innerRadius * 1.5}
          fill="none"
          stroke={accentColor}
          strokeWidth={strokeWidth * 1.2}
        />

        <circle
          cx={cx}
          cy={cy}
          r={innerRadius * 0.6}
          fill={animate ? `url(#shimmer-${size})` : accentColor}
        >
          {animate && (
            <animate
              attributeName="r"
              values={`${innerRadius * 0.55};${innerRadius * 0.65};${innerRadius * 0.55}`}
              dur="2s"
              repeatCount="indefinite"
            />
          )}
        </circle>
      </g>
    </svg>
  );
};

export default ZeroSigil;
