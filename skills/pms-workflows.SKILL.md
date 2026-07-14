# PMS Workflows Skill

## Trigger
Use when: Creating or modifying Property Management System integrations, booking flows, room management, or revenue management.

## Architecture
- PMS integrations via Channel Manager (`src/lib/channel-manager/`)
- Booking lifecycle: Create → Confirm → Check-in → Check-out → Archive
- Room blocks for group bookings and OTA allocations
- Revenue management for dynamic pricing

## Booking Lifecycle

```
Booking Created → Payment Pending → Payment Confirmed → Check-in → Check-out → Archived
     │                 │                    │               │           │
     ▼                 ▼                    ▼               ▼           ▼
  Pre-arrival     Payment         Invoice         Room         Feedback
  WhatsApp         retry          generated       release      request
```

## Revenue Management

```ts
// Dynamic pricing calculation
export function calculateDynamicPrice(params: {
  basePrice: number;
  occupancyRate: number;
  seasonalityFactor: number;
  daysUntilArrival: number;
  competitorPrice?: number;
}): number {
  // Apply occupancy-based adjustment
  // Apply seasonal multiplier
  // Apply last-minute premium
  // Apply competitor benchmark
  return adjustedPrice;
}
```

## Validation Checklist
- [ ] Booking state transitions are valid (no skipped states)
- [ ] Room availability checked before booking
- [ ] Overbooking prevented by room_blocks
- [ ] Payment captured before booking confirmed
- [ ] Channel sync updates sent on state change
- [ ] Revenue calculation respects global + hotel-level config
- [ ] Booking history recorded in `booking_history`
- [ ] RLS enforced on all booking queries
- [ ] Pre-arrival messaging triggered correctly
- [ ] Cancellation policies enforced

## References
- `src/lib/bookings/` — booking logic
- `src/lib/channel-manager/` — OTA integrations
- `src/lib/revenue/` — revenue management
- `src/lib/operations/` — operations logic
- `database_schema.md` — bookings, rooms, room_types, room_blocks, booking_history
