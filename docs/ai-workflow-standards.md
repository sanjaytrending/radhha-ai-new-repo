# AI Workflow Standards

## Purpose
Define the operational rules and verification gates that all AI coding agents must follow when working on this codebase. These standards prevent architectural drift, enforce security boundaries, and maintain code quality.

## Scope
Applies to all AI agents (Claude, GPT, Copilot, etc.) modifying any file in this repository.

---

## 1. Task Execution Rules

### 1.1 One Task at a Time
- Complete one task fully before starting another
- "Fully" means: code written, tests added, type-checked, linted
- Do not pre-emptively fix unrelated issues discovered during a task

### 1.2 Never Rewrite Unrelated Files
- Only modify files directly required by the current task
- If a file needs changes outside scope, document it and flag for separate task
- Exception: propagating a rename or type change that would break compilation

### 1.3 Preserve Architecture
- Do not change the two-server topology (Next.js + WebSocket)
- Do not change routing patterns (App Router API routes)
- Do not change data flow directions
- Do not change the AI provider gateway pattern

### 1.4 Preserve RLS
- Never bypass Row-Level Security
- Never remove `hotel_id` filters
- Never grant `BYPASSRLS` to application roles
- Every query must be scoped by `hotel_id`

### 1.5 Preserve APIs
- Never remove or rename existing API endpoints
- Never change response shapes of existing endpoints
- Never change request schemas of existing endpoints
- Additions only — new fields, new endpoints

### 1.6 Preserve Authentication
- Never expose endpoints without auth checks
- Never weaken existing auth controls
- Never remove session validation
- Never bypass CSRF protection on mutation endpoints

### 1.7 Verify Before Modifying
- Read the full file before editing
- Understand import dependencies
- Check for existing tests
- Check RLS policies on affected tables
- Verify no duplicate functionality exists

---

## 2. Mandatory Pre-Task Checklist

Before writing any code, confirm:

```
[ ] Read the task description fully
[ ] Read all files that will be modified
[ ] Checked context/ for relevant architecture docs
[ ] Checked skills/ for relevant workflow guides
[ ] Checked existing tests for affected modules
[ ] Verified no duplicate functionality
[ ] Understood RLS implications
[ ] Understood API contract implications
```

---

## 3. Code Generation Standards

### 3.1 TypeScript
- Strict mode enforced
- Explicit return types on all functions
- Zod schemas for all API inputs
- No `any` type (use `unknown` + type guards)

### 3.2 SQL
- Parameterized queries only
- All queries scoped by `hotel_id`
- RLS policies on every tenant table
- Additive migrations only

### 3.3 Error Handling
- Structured `Result<T, E>` pattern for business logic
- Pino logger for all error logging
- No `console.log` in production code

### 3.4 Testing
- Unit tests for all new logic (Vitest)
- E2E tests for critical user flows (Playwright)
- Security tests for auth/RLS boundaries
- 80%+ coverage target for `src/lib/`

---

## 4. Verification Gates

Every AI-generated change must pass:

### Gate 1: Static Analysis
```bash
tsc --noEmit        # No type errors
eslint .            # No lint errors
```

### Gate 2: Tests
```bash
vitest run          # All tests pass
```

### Gate 3: Security
```bash
# RLS policies intact
# Auth checks present on new endpoints
# No secrets exposed
# No BYPASSRLS granted
```

### Gate 4: Architecture
```
# No architectural drift:
  - Server topology preserved
  - API contracts preserved
  - Data flow preserved
  - RLS policies preserved
```

---

## 5. Prohibited Patterns

| Pattern | Why |
|---------|-----|
| `client.defineJob()` | Trigger.dev v2 — use v4 `task()` |
| `Promise.all(triggerAndWait(...))` | Not supported by Trigger.dev |
| Direct `BYPASSRLS` | Security violation |
| `DROP COLUMN` in migration | Breaking change |
| `any` type without justification | Type safety violation |
| `console.log` in production | Use Pino logger |
| String interpolation in SQL | SQL injection risk |

---

## 6. Enforcement

These standards are enforced at these points:

1. **Pre-commit**: Gitleaks scans for secrets
2. **CI**: Lint, type-check, test, security test, build
3. **Code review**: Architecture validation, RLS audit
4. **PR merge**: All CI checks must pass

---

## 7. Escalation

If an AI agent encounters ambiguity or conflict between these standards and a task requirement:
1. Default to these standards
2. Document the conflict in a comment
3. Flag for human review
