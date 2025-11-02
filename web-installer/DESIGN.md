# Zero Web Installer - Design Specification

Visual design and user experience documentation.

## Design Philosophy

**Principles**:
- **Minimal**: Clean, focused interface with no distractions
- **Beautiful**: Modern gradients, smooth animations, glass morphism
- **Fast**: Instant feedback, no loading states
- **Clear**: Obvious CTAs, self-explanatory UI
- **Trustworthy**: Professional, polished, secure feeling

## Color Palette

### Primary Colors
```css
--gradient-start: #667eea  /* Blue-purple */
--gradient-end: #764ba2    /* Deep purple */
--background: linear-gradient(135deg, #667eea 0%, #764ba2 100%)
```

### Accent Colors
```css
--white: #ffffff
--white-opacity-10: rgba(255, 255, 255, 0.1)
--white-opacity-20: rgba(255, 255, 255, 0.2)
--black-opacity-20: rgba(0, 0, 0, 0.2)
--black-opacity-30: rgba(0, 0, 0, 0.3)
```

### Status Colors
```css
--success: #9ece6a  /* Green */
--error: #f7768e    /* Red */
--warning: #e0af68  /* Yellow */
--info: #7aa2f7     /* Blue */
```

### Terminal Colors (Tokyo Night theme)
```css
--term-bg: #1a1b26
--term-fg: #a9b1d6
--term-cursor: #f7768e
--term-green: #9ece6a
--term-yellow: #e0af68
--term-blue: #7aa2f7
--term-cyan: #449dab
```

## Typography

### Fonts
- **UI**: Inter (Google Fonts)
  - Weights: 400 (Regular), 500 (Medium), 600 (Semi-bold), 700 (Bold)
- **Code**: Fira Code (Google Fonts)
  - Weights: 400 (Regular), 500 (Medium)

### Sizes
- **Hero**: 3rem (48px) - Page title
- **H1**: 2rem (32px) - Section headings
- **H2**: 1.5rem (24px) - Subsections
- **Body**: 1rem (16px) - Regular text
- **Small**: 0.875rem (14px) - Labels, metadata
- **Tiny**: 0.75rem (12px) - Fine print

## Layout

### Grid Structure
```
┌──────────────────────────────────────┐
│           HEADER (Logo + Title)       │
├──────────────────────────────────────┤
│       Platform Detection Badge        │
│                                       │
│     ┌─────────────────────────┐      │
│     │  [Install Button]       │      │
│     └─────────────────────────┘      │
│                                       │
│     $ curl ... | sh [Copy]            │
│                                       │
│     [Platform Selector Grid]          │
├──────────────────────────────────────┤
│         Terminal Animation            │
├──────────────────────────────────────┤
│    [Stat] [Stat] [Stat] [Stat]       │
├──────────────────────────────────────┤
│           Features Grid               │
├──────────────────────────────────────┤
│             Footer Links              │
└──────────────────────────────────────┘
```

### Spacing
- **Container max-width**: 1152px (6xl)
- **Vertical sections**: 2rem (32px) margin
- **Card padding**: 2rem (32px)
- **Grid gap**: 1rem (16px)

### Responsive Breakpoints
- **Mobile**: < 768px (stack everything)
- **Tablet**: 768px - 1024px (2-column grids)
- **Desktop**: > 1024px (4-column grids)

## Components

### 1. Header
```
┌────────────────────────────────────┐
│    ⭕ Zero                          │
│    The Semantic Agent Runtime       │
│    Temporal semantic hypergraph...  │
└────────────────────────────────────┘
```

**Styling**:
- Logo: 48x48px SVG (concentric circles)
- Title: 48px bold, white
- Subtitle: 20px, 90% opacity
- Description: 14px, 70% opacity
- Fade-in animation on load

### 2. Platform Badge
```
┌────────────────────────────────────┐
│  🟢 Detected: macOS (Apple Silicon) │
└────────────────────────────────────┘
```

**Styling**:
- Pill shape (fully rounded)
- Dark background (20% black)
- Pulsing green dot
- 14px text
- Smooth fade-in

### 3. Install Button
```
┌──────────────────────────────────────┐
│  ⬇  Install Zero for macOS          │
└──────────────────────────────────────┘
```

**Styling**:
- Large: 48px height
- Gradient background (same as page)
- White text, bold
- Download icon
- Drop shadow
- Hover: lift 2px, stronger shadow
- Active: scale down slightly

### 4. Command Box
```
┌──────────────────────────────────────┐
│ $ curl -fsSL ... | sh      [Copy]    │
└──────────────────────────────────────┘
```

**Styling**:
- Dark background (30% black)
- Monospace font (Fira Code)
- Green $ prompt
- Copy button on right
- Hover: lighter background

### 5. Platform Selector
```
┌────┐ ┌────┐ ┌────┐ ┌────┐
│ 🍎 │ │ 🍎 │ │ 🪟 │ │ 🐧 │
│macOS│ │macOS│ │Win │ │Linux│
│ARM │ │x64 │ │x64 │ │x64 │
└────┘ └────┘ └────┘ └────┘
```

**Styling**:
- Glass morphism cards
- Emoji icons (48px)
- Platform name (14px medium)
- Architecture (12px, 70% opacity)
- Hover: scale up 5%
- Active: blue tint background

### 6. Terminal
```
┌──────────────────────────────────────┐
│ 🔴 🟡 🟢  terminal                    │
├──────────────────────────────────────┤
│ $ curl -fsSL ... | sh                │
│ Detecting platform... ✓ macOS arm64  │
│ Downloading... [▰▰▰▰▰▰▱▱▱▱] 60%     │
│ Installing...                         │
│                                       │
│ 🎉 Zero is ready!                    │
└──────────────────────────────────────┘
```

**Styling**:
- Tokyo Night theme colors
- Header with dots (macOS-style)
- Xterm.js for rendering
- 12 rows, 80 columns
- Smooth typing animation
- Color-coded output

### 7. Stats Cards
```
┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐
│ 1247 │ │  89  │ │v1.0.0│ │30d 5h│
│Downloads│ │Active│ │Version│ │Uptime│
└──────┘ └──────┘ └──────┘ └──────┘
```

**Styling**:
- Glass morphism cards
- Large number (32px bold)
- Label (14px, 70% opacity)
- Hover: lift 5px
- Grid: 2 cols mobile, 4 cols desktop

### 8. Features Section
```
┌──────┐ ┌──────┐ ┌──────┐
│ 🕸️  │ │  ⚡  │ │  🔒  │
│Semantic│ │Real-time│ │ACID  │
│Mesh  │ │Coord │ │Guaranteed│
│...   │ │...   │ │...   │
└──────┘ └──────┘ └──────┘
```

**Styling**:
- 3-column grid
- Emoji icons (48px)
- Heading (16px semi-bold)
- Description (14px, 70% opacity)
- Center-aligned

## Animations

### Page Load
1. Fade in header (0.6s, ease-in)
2. Fade in install section (0.6s, delay 0.1s)
3. Fade in terminal (0.6s, delay 0.2s)
4. Fade in stats (0.6s, delay 0.3s)
5. Fade in features (0.6s, delay 0.4s)

### Background Gradient
```css
@keyframes gradientShift {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}
```
Duration: 15s, infinite loop

### Button Hover
- Translate Y: -2px
- Shadow: increase blur and spread
- Transition: 0.3s ease

### Platform Button
- Opacity: 0.7 → 1.0
- Scale: 1.0 → 1.05
- Transition: 0.2s ease

### Pulse (Green Dot)
```css
@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
```
Duration: 2s, infinite

### Terminal Typing
- Characters appear one by one
- Random delay: 10-30ms per character
- Cursor blinks at 500ms interval

## Glass Morphism Effect

```css
.glass {
  background: rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 16px;
}
```

**Where Used**:
- Main install card
- Platform selector buttons
- Terminal container
- Stats cards
- Features section

## Mobile Responsive

### Mobile Layout (< 768px)
- Stack everything vertically
- Full width components
- Platform grid: 2 columns
- Stats grid: 2 columns
- Features grid: 1 column
- Smaller font sizes (0.9x)
- Touch-friendly buttons (48px min)

### Tablet Layout (768px - 1024px)
- Platform grid: 2 columns
- Stats grid: 2 columns
- Features grid: 2 columns
- Slightly reduced padding

### Desktop Layout (> 1024px)
- Platform grid: 4 columns
- Stats grid: 4 columns
- Features grid: 3 columns
- Full padding and spacing

## Accessibility

### WCAG 2.1 AA Compliance
- Color contrast ratio: 4.5:1 minimum
- Focus indicators on all interactive elements
- Keyboard navigation support
- Screen reader friendly
- Alt text on images
- ARIA labels where needed

### Keyboard Navigation
- Tab through interactive elements
- Enter/Space to activate buttons
- Escape to close modals (if added)
- Focus visible with outline

### Screen Reader
- Semantic HTML structure
- ARIA landmarks
- Descriptive link text
- Status announcements

## Performance

### Optimization
- Lazy load terminal animation
- Debounce stats refresh
- Use CSS animations (GPU accelerated)
- Minimize JavaScript bundle
- CDN for fonts and libraries
- Compress images
- Minify CSS/JS in production

### Metrics
- First Contentful Paint: < 1.0s
- Largest Contentful Paint: < 1.5s
- Time to Interactive: < 2.0s
- Cumulative Layout Shift: < 0.1

## Browser Support

### Full Support
- Chrome/Edge 90+
- Firefox 88+
- Safari 14+
- Mobile Safari 14+
- Chrome Android 90+

### Graceful Degradation
- Terminal animation: fallback to static
- Glass morphism: fallback to solid with opacity
- Animations: reduced motion support

## Dark Mode

Currently dark mode only (matches Zero's terminal aesthetic).

Future: Light mode toggle
- Invert gradient colors
- Adjust opacity values
- Light terminal theme
- Dark text on light background

## Print Styles

Hide on print:
- Terminal animation
- Platform selector
- Stats dashboard

Show on print:
- Install commands
- Documentation links
- Version information

## Icons & Assets

### Logo
- SVG format
- Concentric circles design
- White stroke
- Transparent background
- 48x48px display size

### Favicons
- Generate from logo
- Multiple sizes: 16x16, 32x32, 180x180, 192x192, 512x512
- PNG format
- Include manifest.json for PWA

### Platform Emojis
- macOS: 🍎 (Apple)
- Windows: 🪟 (Window)
- Linux: 🐧 (Penguin)
- BSD: 👹 (Demon)

## Microinteractions

### Copy Button
1. Click
2. Text changes to "Copied!"
3. Background flashes green
4. Reset after 2 seconds

### Download Button
1. Hover: lift and glow
2. Click: scale down briefly
3. Redirect to download

### Platform Selector
1. Hover: scale up, increase opacity
2. Click: activate state, trigger download
3. Active platform highlighted

### Stats Counter
Future: Animate count-up on load
- Use Intersection Observer
- Count from 0 to actual value
- Duration: 2 seconds
- Easing: ease-out

## Future Design Enhancements

### Phase 2
- [ ] Animated logo (rotating circles)
- [ ] Confetti on successful download
- [ ] Progress bar for download
- [ ] Toast notifications
- [ ] Loading skeletons
- [ ] Smooth scroll to sections

### Phase 3
- [ ] Theme switcher (dark/light)
- [ ] Custom install builder
- [ ] Interactive demo
- [ ] Video background option
- [ ] Particle effects

### Phase 4
- [ ] 3D elements (three.js)
- [ ] WebGL effects
- [ ] Motion graphics
- [ ] Advanced animations (GSAP)
- [ ] Parallax scrolling

## Design System

For consistency across Zero properties:

### Components
- Extract reusable components
- Document in Storybook
- Create component library
- Share across projects

### Tokens
- Define design tokens
- Colors, spacing, typography
- Use CSS custom properties
- Generate from single source

### Guidelines
- Spacing: 4px grid system
- Border radius: 4px, 8px, 16px, 999px
- Shadows: 3 levels (small, medium, large)
- Transitions: 0.2s, 0.3s, 0.6s

---

**Design System Version**: 1.0
**Last Updated**: November 2025
**Designer**: terminals.tech
