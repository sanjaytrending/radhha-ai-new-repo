# Radha AI — UI Design System

## Tech Stack
- Next.js 16 App Router (React Server Components by default)
- Tailwind CSS 4 (utility-first)
- Framer Motion (animations)
- Lucide React (icons)
- ThemeProvider (theme context wrapper)

## Component Architecture

```
src/components/
  dashboard/    # Dashboard-specific components
  operations/   # Operations panel components
  ui/           # Shared primitives (buttons, inputs, cards, modals)
```

### Rules
- Server Components by default — only add `"use client"` when interactivity is needed
- Shared UI components go in `src/components/ui/`
- Page-specific components are co-located with the page
- Forms use controlled components with state management

## Layout

- **Root layout** (`src/app/layout.tsx`): ThemeProvider + global styles
- **Dashboard layout**: Sidebar navigation + header + content area
- **Operations layout**: Split-panel (chat + details)
- **Super admin layout**: Full-width management interface

## Theme

- Dark mode enabled via ThemeProvider
- Tailwind CSS 4 dark mode: `dark:` variant
- CSS variables for theme colors in `globals.css`

## Responsive Breakpoints (Tailwind defaults)
- `sm`: 640px (mobile landscape)
- `md`: 768px (tablet)
- `lg`: 1024px (desktop)
- `xl`: 1280px (wide desktop)
- `2xl`: 1536px (ultra-wide)

## Accessibility
- Semantic HTML (nav, main, section, article, aside)
- ARIA labels on interactive elements
- Focus management for modals and dialogs
- Color contrast meeting WCAG AA
- Keyboard navigation support

## Animation (Framer Motion)
- Page transitions: fade + slide
- Modal/drawer: scale + opacity
- Loading states: skeleton pulse
- Toast notifications: slide from top-right
- Micro-interactions: hover scale on cards

## State Management
- Server state: React Server Components / Server Actions
- Client state: React hooks (useState, useReducer, useContext)
- Real-time state: Socket.IO via socket.io-client
- Form state: Controlled components + Zod validation
