# Database Migration Skill

## Trigger
Use when: Adding new tables, columns, indexes, or modifying database schema.

## Rules
1. **Additive only** — never modify existing migration files after merge
2. Use numbered prefixes: `064_add_guest_preferences.sql`
3. New tables must include `hotel_id` and RLS policies
4. Always add both `up` and `down` SQL (though down may rarely be used)
5. Test on a copy of production schema before merging

## Template

```sql
-- Migration: 065_add_guest_preferences
-- Up

CREATE TABLE guest_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  guest_id UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  preference_key VARCHAR(100) NOT NULL,
  preference_value TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_guest_preferences_hotel_id ON guest_preferences(hotel_id);
CREATE INDEX idx_guest_preferences_guest_id ON guest_preferences(guest_id);
CREATE UNIQUE INDEX idx_guest_preferences_unique ON guest_preferences(hotel_id, guest_id, preference_key);

ALTER TABLE guest_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY guest_preferences_tenant_isolation ON guest_preferences
  USING (hotel_id = current_setting('app.current_hotel_id')::uuid);

-- Down
DROP POLICY guest_preferences_tenant_isolation ON guest_preferences;
DROP TABLE guest_preferences;
```

## Trigger.dev Migration Task Pattern

```ts
import { task } from "@trigger.dev/sdk";

export const runMigration = task({
  id: "run-migration",
  run: async (payload: { sql: string; migrationId: string }) => {
    // Execute migration SQL with error handling
    // Log to migrations_log table
  },
});
```

## Validation Checklist
- [ ] Additive only — no modifications to existing migrations
- [ ] Numbering sequential with existing migrations
- [ ] `hotel_id` column present on new tenant tables
- [ ] RLS policy created with tenant isolation
- [ ] Indexes for foreign keys and common queries
- [ ] `created_at` / `updated_at` timestamp columns
- [ ] `gen_random_uuid()` for primary keys
- [ ] Down migration provided
- [ ] Migration registered in migration tracking system

## References
- `web-app/src/lib/db/migrations/` — existing migrations (011–064)
- `database_schema.md` — full schema reference
- `web-app/src/lib/db/client.ts` — DB client implementation
- `web-app/scripts/init-db-schema.ts` — schema initialization
