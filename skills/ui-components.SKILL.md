# UI Components Skill

## Trigger
Use when: Creating or modifying React components, page layouts, or UI interactions.

## Architecture
- Server Components by default; `"use client"` only for interactivity
- Shared components in `src/components/ui/`
- Page-specific components co-located with their page
- Tailwind CSS 4 for styling
- Framer Motion for animations
- Lucide React for icons

## Component Template

```tsx
// Server Component (default)
interface GuestCardProps {
  name: string;
  email: string;
  bookingCount: number;
}

export function GuestCard({ name, email, bookingCount }: GuestCardProps) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <h3 className="text-lg font-semibold">{name}</h3>
      <p className="text-sm text-muted-foreground">{email}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {bookingCount} bookings
      </p>
    </div>
  );
}
```

```tsx
// Client Component (only when interactivity needed)
"use client";

import { useState } from "react";
import { motion } from "framer-motion";

export function ExpandableCard({ children }: { children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <motion.div
      animate={{ height: expanded ? "auto" : 48 }}
      onClick={() => setExpanded(!expanded)}
      className="overflow-hidden rounded-lg border bg-card"
    >
      {children}
    </motion.div>
  );
}
```

## Validation Checklist
- [ ] Server Component unless interactivity required
- [ ] Props typed with TypeScript interfaces
- [ ] Tailwind CSS for styling (no inline styles)
- [ ] Responsive design tested on mobile/tablet/desktop
- [ ] Keyboard navigation for interactive elements
- [ ] ARIA labels on icon-only controls
- [ ] No hardcoded strings (use i18n if applicable)
- [ ] Framer Motion only for intentional animations
- [ ] Follows naming conventions in CODE_STANDARDS.md

## References
- `src/components/ui/` — existing shared components
- `src/app/dashboard/` — dashboard page patterns
- `context/UI_DESIGN_SYSTEM.md` — design system reference
- `context/CODE_STANDARDS.md` — naming conventions
