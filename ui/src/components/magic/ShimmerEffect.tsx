/**
 * ShimmerEffect - Shimmer animation for improvements
 */

import { motion } from 'framer-motion';

export function ShimmerEffect() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      <motion.div
        className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent"
        initial={{ x: '-100%' }}
        animate={{ x: '200%' }}
        transition={{
          duration: 2,
          repeat: Infinity,
          repeatDelay: 3,
          ease: 'easeInOut',
        }}
        style={{
          transform: 'skewX(-20deg)',
        }}
      />
    </div>
  );
}
