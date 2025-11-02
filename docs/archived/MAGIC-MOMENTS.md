# Magic Moments - Delightful User Experiences in Zero

Magic Moments makes Zero feel intelligent and proactive through automatic optimizations, insights, and helpful suggestions.

## Overview

The Magic Moments system provides:

- **Auto-Optimization Notifications** - Zero automatically optimizes your system and tells you about it
- **Proactive Skill Suggestions** - Analyzes patterns and suggests helpful skills to install
- **Performance Insights** - Weekly/daily summaries showing what's working well
- **Learning Feedback** - Transparent communication about what Zero is learning
- **Error Recovery** - Graceful degradation with auto-fix suggestions

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    MagicManager                         │
│  (Centralized orchestration of all magic moments)      │
└─────────────────────────────────────────────────────────┘
           │
           ├─── OptimizerNotifications
           │    • Hardware optimization
           │    • Model discovery
           │    • Model upgrades
           │    • Quantization optimization
           │    • Context optimization
           │
           ├─── SkillSuggestions
           │    • Pattern-based suggestions
           │    • Failure-based suggestions
           │    • Semantic matching
           │
           ├─── PerformanceInsights
           │    • Weekly/daily summaries
           │    • Prompt evolution tracking
           │    • Cost savings reports
           │    • Optimization tips
           │
           ├─── LearningFeedbackManager
           │    • Task completion learning
           │    • Constitution evolution
           │    • Skill activation feedback
           │    • Pattern recognition
           │
           └─── ErrorRecoveryManager
                • Model unavailability
                • LMStudio failures
                • VRAM management
                • Context window issues
                • Task timeouts
```

## Backend Integration

### Basic Usage

```typescript
import { magic } from '@terminals-tech/semantic-mesh/magic';

// Initialize magic moments
magic.initialize();

// Listen to notifications
magic.on('notification', (notification) => {
  console.log(`${notification.title}: ${notification.message}`);
  // Send to UI, log, etc.
});

// Hardware optimization
magic.notifyHardwareOptimized({
  vram: 96,
  cpu: 'AMD Ryzen 9 7950X',
  gpu: 'NVIDIA RTX 4090',
  optimizations: ['Batch size: 32', 'Flash Attention 2'],
});

// Model discovery
magic.notifyModelsDiscovered([
  { name: 'llama-70b-q4', compatibility: 0.98, size: '48GB' },
  { name: 'llama-13b-q4', compatibility: 0.95, size: '12GB' },
]);

// Track tasks for skill suggestions
magic.trackTask('Review code in main.ts', true);

// Error recovery
magic.handleModelUnavailable({
  model: 'llama-70b',
  fallbackModel: 'llama-13b',
  reason: 'Model not loaded',
});
```

### Lifecycle Integration

```typescript
import { MagicLifecycleManager } from './runtime/lifecycle-integration.js';

const lifecycle = new MagicLifecycleManager(mesh, {
  enableMagicMoments: true,
  autoRegister: true,
  enableHeartbeat: true,
});

await lifecycle.initialize();

// Magic manager is automatically integrated
const magic = lifecycle.getMagicManager();
```

## Frontend Integration

### React Components

```tsx
import { MagicToastContainer } from './components/MagicToast';
import { useMagicNotifications } from './hooks/useMagicNotifications';
import { SparkleEffect, PulseEffect, ShimmerEffect, ConfettiEffect } from './components/magic';

function App() {
  const { notifications, dismissNotification, showDemoNotifications } = useMagicNotifications();

  return (
    <div>
      {/* Your app content */}

      {/* Magic toast notifications */}
      <MagicToastContainer notifications={notifications} onDismiss={dismissNotification} maxVisible={3} />

      {/* Demo button */}
      <button onClick={showDemoNotifications}>Show Demo Notifications</button>
    </div>
  );
}
```

### Animation Effects

```tsx
// Sparkle effect for optimizations
<div className="relative">
  <SparkleEffect />
  <YourComponent />
</div>

// Pulse effect for suggestions
<div className="relative">
  <PulseEffect color="rgb(59, 130, 246)" size={100} />
  <YourComponent />
</div>

// Shimmer effect for improvements
<div className="relative">
  <ShimmerEffect />
  <YourComponent />
</div>

// Confetti for milestones
<ConfettiEffect onComplete={() => console.log('Celebration done!')} />
```

## Notification Types

### Success (Green)
- Task completions
- Performance achievements
- Cost savings
- Skill installations

### Info (Blue)
- Skill suggestions
- Pattern recognition
- System updates
- General information

### Warning (Yellow)
- Model unavailability (with fallback)
- Context size warnings
- Task timeouts (recoverable)
- Performance degradation

### Error (Red)
- Critical failures
- Service unavailability
- VRAM exhaustion
- Unrecoverable errors

### Magic (Purple Gradient)
- Auto-optimizations
- Hardware discoveries
- Model upgrades
- Constitution evolution
- Learning achievements

## Example Notifications

### 1. Hardware Optimization

```typescript
magic.notifyHardwareOptimized({
  vram: 96,
  cpu: 'AMD Ryzen 9 7950X',
  gpu: 'NVIDIA RTX 4090',
  optimizations: ['Batch size: 32', 'Flash Attention 2'],
});
```

**Result:**
```
⚡ Zero optimized your kernel
Detected 96GB VRAM and configured optimal settings
[View Details] [Undo]
```

### 2. Skill Suggestion

```typescript
magic.trackTask('Review code in main.ts', true);
magic.trackTask('Check code quality in utils.ts', true);
magic.trackTask('Review PR changes', true);
magic.trackTask('Analyze code structure', false);
magic.trackTask('Code review for API endpoints', true);
// Triggers suggestion after 5 similar tasks
```

**Result:**
```
💡 Install code-review-expert?
You've run 5 code review tasks. This skill could help.
[Install] [Learn More]
```

### 3. Performance Insight

```typescript
// Automatically triggered weekly
```

**Result:**
```
📊 Weekly Performance Summary
Completed 47 tasks this week. Top model: llama-70b (82% success rate)
[View Full Report]
```

### 4. Learning Feedback

```typescript
magic.notifyTaskLearned({
  taskType: 'code-review',
  improvement: 'Similar tasks will be faster',
  metric: { name: 'speed', value: 12, unit: '%' },
});
```

**Result:**
```
🧠 Zero learned from this
Similar tasks will be faster
```

### 5. Error Recovery

```typescript
magic.handleVRAMFull({
  current: 94,
  max: 96,
  model: 'llama-70b',
  smallerModel: 'llama-13b',
});
```

**Result:**
```
💾 VRAM full
94GB / 96GB used. llama-70b won't fit.
[Use llama-13b] [Restart]
```

## Configuration

```typescript
const magic = new MagicManager({
  enableAutoOptimization: true,      // Auto-optimization notifications
  enableSkillSuggestions: true,      // Proactive skill suggestions
  enablePerformanceInsights: true,   // Weekly/daily summaries
  enableLearningFeedback: true,      // Learning transparency
  enableErrorRecovery: true,         // Error handling with fixes
  notificationDuration: 7000,        // Default duration (ms)
  maxVisibleNotifications: 3,        // Max concurrent toasts
});
```

## Stats and Monitoring

```typescript
// Get comprehensive stats
const stats = magic.getStats();
console.log(stats);
// {
//   totalNotifications: 42,
//   byType: { success: 10, info: 15, warning: 8, magic: 7, error: 2 },
//   autoOptimizationsApplied: 7,
//   skillSuggestionsAccepted: 3,
//   errorsRecovered: 5
// }

// Get recent notifications
const recent = magic.getRecentNotifications(10);

// Get notifications by type
const magicOnes = magic.getNotificationsByType('magic', 5);

// Clear history
magic.clearHistory();
```

## Running the Demo

```bash
# Backend demo
npx tsx examples/magic-moments-demo.ts

# Frontend demo (in UI)
npm run dev
# Click "Show Demo Notifications" button
```

## Best Practices

### When to Use Each Type

**Auto-Optimization** - Use when Zero makes automatic changes to improve performance
- Hardware detection
- Model selection
- Quantization changes
- Context optimization

**Skill Suggestions** - Use when patterns emerge that skills could help with
- Repetitive task types (5+ occurrences)
- Task failures (2+ failures)
- High semantic match to known skills

**Performance Insights** - Use for periodic summaries and achievements
- Weekly summaries (automatic)
- Daily summaries (automatic)
- Cost savings reports
- Optimization tips

**Learning Feedback** - Use when Zero learns something new
- Task pattern recognition
- Constitution evolution
- Skill effectiveness
- Model performance tracking

**Error Recovery** - Use when errors occur with recovery options
- Service unavailability
- Resource exhaustion
- Timeout situations
- Configuration issues

### Notification Timing

- **Immediate** - Critical errors, auto-optimizations
- **Batched** - Skill suggestions (check every 5 tasks)
- **Periodic** - Performance insights (daily/weekly)
- **On-Event** - Learning feedback (after task completion)
- **On-Error** - Recovery suggestions (when errors occur)

### User Actions

Always provide actionable buttons:
- **Primary** - Main action (Install, Apply, Accept)
- **Secondary** - Learn more, view details
- **Danger** - Destructive actions (Cancel, Undo)

### Progressive Disclosure

Don't overwhelm users:
- Start with simple messages
- Provide "Learn More" for details
- Use metadata for debugging
- Limit concurrent notifications (max 3)

## Future Enhancements

- [ ] Voice notifications for milestone achievements
- [ ] Desktop notifications integration
- [ ] Slack/Discord/Email notification channels
- [ ] Customizable notification themes
- [ ] AI-generated notification copy
- [ ] Multi-language support
- [ ] Notification scheduling (quiet hours)
- [ ] Smart batching (combine similar notifications)

## Files

### Backend
- `src/magic/types.ts` - Type definitions
- `src/magic/manager.ts` - Central orchestration
- `src/magic/optimizer-notifications.ts` - Auto-optimization
- `src/magic/skill-suggestions.ts` - Skill recommendations
- `src/magic/performance-insights.ts` - Performance tracking
- `src/magic/learning-feedback.ts` - Learning transparency
- `src/magic/error-recovery.ts` - Error handling
- `src/magic/index.ts` - Public API
- `src/runtime/lifecycle-integration.ts` - Lifecycle integration

### Frontend
- `ui/src/components/MagicToast.tsx` - Toast component
- `ui/src/components/magic/SparkleEffect.tsx` - Sparkle animation
- `ui/src/components/magic/PulseEffect.tsx` - Pulse animation
- `ui/src/components/magic/ShimmerEffect.tsx` - Shimmer animation
- `ui/src/components/magic/ConfettiEffect.tsx` - Confetti animation
- `ui/src/hooks/useMagicNotifications.ts` - React hook

### Examples
- `examples/magic-moments-demo.ts` - Complete demo

---

**Magic Moments make Zero delightful. Every notification should surprise and help the user.** ✨
