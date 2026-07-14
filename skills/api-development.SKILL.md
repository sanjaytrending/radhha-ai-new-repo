# API Development Skill

## Trigger
Use when: Creating, modifying, or debugging Next.js API routes or external API integrations.

## Architecture
- Next.js App Router: route handlers in `src/app/api/<resource>/route.ts`
- Named exports: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`
- Return `NextResponse.json()` with appropriate status codes
- Zod for input validation on every mutation endpoint

## Template

```ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { getSession } from "@/lib/auth";

const inputSchema = z.object({
  hotel_id: z.string().uuid(),
  name: z.string().min(1).max(255),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const input = inputSchema.parse(body);

    const result = await db.query(
      "INSERT INTO resources (hotel_id, name) VALUES ($1, $2) RETURNING *",
      [input.hotel_id, input.name]
    );

    return NextResponse.json({ data: result.rows[0] }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    throw error;
  }
}
```

## Validation Checklist
- [ ] Route handler uses named HTTP method export
- [ ] Input validated with Zod schema
- [ ] Authentication check at top of handler
- [ ] RLS-compatible query (scoped by `hotel_id`)
- [ ] Error responses have appropriate status codes
- [ ] Success responses use `{ data: ... }` envelope
- [ ] No `console.log` — use Pino logger
- [ ] Add to OpenAPI spec if external-facing

## References
- `src/app/api/` — existing route handlers
- `src/lib/api/` — shared API utilities
- `context/ARCHITECTURE.md` — data flow
- `context/CODE_STANDARDS.md` — naming and patterns

## Templates
- [CRUD route template](./templates/api-crud.md)
- [Webhook handler template](./templates/api-webhook.md)
