# Radha AI — Code Standards

## TypeScript & Type Safety

- **Strict mode**: Always use strict TypeScript (`strict: true` in tsconfig)
- **No `any`**: Prefer `unknown` + type guards; use `any` only as last resort with `// eslint-disable-next-line` and justification
- **Explicit returns**: All functions must have explicit return types (not inferred)
- **Zod for runtime**: All API inputs validated with Zod schemas
- **No type assertions**: Avoid `as Type`; use type guards or zod parsing

```ts
// GOOD
function processGuest(input: unknown): Guest {
  const schema = z.object({ name: z.string(), email: z.string().email() });
  return schema.parse(input);
}

// BAD
function processGuest(input: any): any { return input; }
```

## Naming Conventions

| Convention | Example |
|------------|---------|
| Files/directories: kebab-case | `guest-service.ts`, `user-preferences/` |
| Functions/variables: camelCase | `getGuestById()`, `isValidEmail` |
| Classes/types/interfaces: PascalCase | `GuestService`, `CreateGuestInput` |
| Constants: UPPER_SNAKE_CASE | `MAX_RETRY_COUNT` |
| Database columns: snake_case | `hotel_id`, `created_at` |
| React components: PascalCase | `GuestProfile`, `MessageList` |
| API routes: kebab-case | `api/guest-preferences/route.ts` |

## SQL Standards

- **All queries scoped by `hotel_id`** — even read-only
- **Parameterized queries only** — never string interpolation for values
- **Use `$1, $2`** positional parameters with `pg` client
- **RLS policies must be per-table** — never rely on application-layer filtering alone
- **Migrations are additive only** — never modify existing migrations after merge

```ts
// GOOD
await db.query(
  'SELECT * FROM guests WHERE hotel_id = $1 AND id = $2',
  [hotelId, guestId]
);

// BAD
await db.query(`SELECT * FROM guests WHERE id = ${guestId}`);
```

## Error Handling

- Use `Result<T, E>` pattern for business logic (return `{ ok: true, data }` or `{ ok: false, error }`)
- API routes: return structured errors with status codes
- Trigger tasks: throw on unrecoverable errors, return `{ ok: false, error }` on expected failures
- Log all errors via Pino logger with structured context

```ts
type Result<T, E = Error> = 
  | { ok: true; data: T }
  | { ok: false; error: E };
```

## Testing Standards

- Unit tests: Vitest, colocated with source as `*.test.ts`
- E2E tests: Playwright, in `tests/e2e/`
- Security tests: In `tests/security/`
- Coverage target: 80%+ for `src/lib/`
- Mock external services: never call real APIs in unit tests

## Git Conventions

- **Branch naming**: `type/description` (e.g., `feat/guest-preferences`, `fix/rate-limit`)
- **Commit messages**: Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`)
- **No direct pushes to main/master** — always use PRs
- **One concern per commit** — atomic, focused changes
