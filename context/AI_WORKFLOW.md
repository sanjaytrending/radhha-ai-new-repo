# Radha AI — AI Workflow Rules

## Golden Rules

1. **ONE task at a time** — Never multitask. Complete one task fully before starting another.
2. **Never rewrite unrelated files** — Only touch files required for the current task.
3. **Preserve architecture** — Do not change the two-server topology, routing patterns, or data flow.
4. **Preserve RLS** — Never bypass Row-Level Security. Every query must respect `hotel_id` scoping.
5. **Preserve APIs** — Never break existing API contracts. Add new fields, don't remove or rename.
6. **Preserve authentication** — Never weaken auth. Never expose endpoints without auth checks.
7. **Verify before modifying** — Read the current code before editing. Understand the full context.

## Before Making Changes

```
□ Read existing code in full
□ Check RLS policies for affected tables
□ Verify API contracts won't break
□ Check existing tests
□ Understand error handling patterns
□ Confirm no duplicate functionality exists
```

## Code Generation Standards

- **Match existing patterns**: New code must mirror the style of adjacent files
- **No commented code**: Remove debug/commented code before committing
- **No console.log**: Use the Pino logger (`logger.info`, `logger.error`)
- **No hardcoded secrets**: All secrets via environment variables (validated in `src/lib/config/`)
- **Add tests for new logic**: Every new function needs a corresponding test
- **Add Zod schemas for new endpoints**: Every API route needs input validation

## AI-Specific Rules

### Trigger.dev Tasks
- Use `@trigger.dev/sdk` (`task`, `schemaTask`)
- Never use `client.defineJob` (v2 deprecated)
- Use `triggerAndWait()` for task chaining (not `Promise.all`)
- Use `Result` pattern: check `result.ok` before accessing `result.output`

### Database Migrations
- Additive only — never modify existing migration files
- `ALTER` is preferred over `DROP` — preserve backward compatibility
- Test both `up` and `down` where possible
- New tables must include `hotel_id` and RLS policies

### API Routes (Next.js App Router)
- Route handlers in `src/app/api/<resource>/route.ts`
- Named exports: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`
- Return `NextResponse.json()` with appropriate status codes
- Attach RLS context from session/token

### RLS Policies
- Every table with tenant data must have `hotel_id` column
- `USING (hotel_id = current_setting('app.current_hotel_id')::uuid)`
- Check existing policies before creating new ones
- Test policies with both authenticated and unauthenticated queries

## Review Checklist (Self-Check Before Requesting Review)

```
□ TypeScript compiles (`tsc --noEmit`)
□ Lint passes (`eslint .`)
◆ No warnings or errors
□ Tests pass (`vitest run`)
◆ New tests added for new functionality
□ No secrets committed
□ No architectural drift
□ RLS policies intact
□ API contracts unchanged
□ No unrelated files modified
□ Follows CODE_STANDARDS.md
```
