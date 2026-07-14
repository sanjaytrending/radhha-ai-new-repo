# RLS Implementation Skill

## Trigger
Use when: Creating or modifying Row-Level Security policies on database tables.

## Rules
1. **Every tenant table must have RLS** — no exceptions
2. `hotel_id` column on every table containing tenant data
3. Use `current_setting('app.current_hotel_id')` for session context
4. API routes must set `app.current_hotel_id` before queries

## RLS Policy Patterns

### Tenant Isolation (Standard)
```sql
ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON table_name
  USING (hotel_id = current_setting('app.current_hotel_id')::uuid);
```

### Read-Only for Staff, Full Access for Hotel Admin
```sql
CREATE POLICY staff_read ON table_name FOR SELECT
  USING (hotel_id = current_setting('app.current_hotel_id')::uuid);

CREATE POLICY admin_all ON table_name
  USING (
    hotel_id = current_setting('app.current_hotel_id')::uuid
    AND current_setting('app.user_role') = 'admin'
  );
```

## Application-Level RLS Setup

```ts
// In API route or DB client
await db.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);
await db.query("SELECT set_config('app.user_role', $1, true)", [role]);
```

## Validation Checklist
- [ ] RLS enabled on table (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`)
- [ ] `USING` clause references `current_setting('app.current_hotel_id')`
- [ ] Policy name follows `{table}_{purpose}` convention
- [ ] Both SELECT and DML policies considered
- [ ] No `BYPASSRLS` granted to application roles
- [ ] Application sets `app.current_hotel_id` before queries
- [ ] Existing RLS policies not weakened or removed
- [ ] Test: authenticated user from Hotel A cannot access Hotel B data

## References
- `database_schema.md` — RLS policies on all tenant tables
- `web-app/scripts/fix-rls.ts` — RLS repair utility
- `web-app/src/lib/db/client.ts` — DB connection setup
