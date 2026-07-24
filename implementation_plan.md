# Radha AI — Production Performance & Reliability Fixes Implementation Plan

This implementation plan focuses on resolving the highest priority performance bottlenecks (P0/P1) verified during our runtime audits:
1.  **B1 (Edge Middleware HTTP fetch)** — Transition to local JWT verification on Edge.
2.  **B2 (WhatsApp webhook)** — Implement asynchronous processing for inbound webhooks.
3.  **B3 (pgvector query)** — Confirm HNSW indexing compatibility.
4.  **B4 (Heavy JS bundle)** — Apply dynamic imports for FullCalendar and Chart.js.
5.  **B7 (Calendar rerenders)** — Implement grid cell memoization and virtualized rendering.

---

## User Review Required

> [!IMPORTANT]
> - **B1 (Edge Middleware)**: Implementing local JWT signature verification on Vercel Edge requires the `jose` library (since Node's native `crypto` is not fully supported in Vercel Edge). We will write a lightweight helper that reads the NextAuth encrypted JWE session cookie and decrypts it on the Edge layer.
> - **B2 (WhatsApp Webhook)**: We will move the AI responding logic out of the webhook HTTP request thread and execute it asynchronously. This will prevent webhook timeout retries from Meta.

---

## Open Questions

None at this stage. Profiling has confirmed that these fixes will directly address the login-to-dashboard latency and mobile load times.

---

## Proposed Changes

### [Component: Edge Middleware]
Replace the synchronous HTTP call in the middleware with local JWT decryption.

#### [MODIFY] [middleware.ts](file:///d:/project/New%20folder%202nd%20device/hotel%20ai%20bot/hotel%20ai%20bot/web-app/src/middleware.ts#L242-L277)
*   **Change**: Instead of calling `fetch(\`${url.origin}/api/session-verify\`)`, import and use `jose` to decrypt and verify the JWE session token directly on the Edge.
*   **Logic**:
    ```ts
    import { jwtDecrypt } from 'jose';
    
    // Read JWE cookie directly using NEXTAUTH_SECRET as the decryption key
    const secret = new TextEncoder().encode(process.env.NEXTAUTH_SECRET);
    const decrypted = await jwtDecrypt(sessionToken, secret);
    const payload = decrypted.payload;
    const isValid = !!(payload && payload.hotelId);
    ```

---

### [Component: WhatsApp Webhook Receiver]
Convert webhook message processing to an asynchronous queue model.

#### [MODIFY] [route.ts](file:///d:/project/New%20folder%202nd%20device/hotel%20ai%20bot/hotel%20ai%20bot/web-app/src/app/api/whatsapp/webhook/route.ts)
*   **Change**: Modify the webhook POST endpoint to immediately persist incoming messages to the database with a status of `pending`, return an instant `HTTP 200 OK` status to Meta, and dispatch the AI RAG & responding workflow to a background Trigger.dev task.
*   **Logic**:
    ```ts
    // 1. Instantly insert inbound webhook to DB
    const messageId = await db.query(
      `INSERT INTO inbound_webhook_messages (payload, status) VALUES ($1, 'pending') RETURNING id`,
      [body]
    );
    // 2. Dispatch async Trigger.dev task
    await tasks.trigger("process-whatsapp-webhook", { messageId });
    // 3. Return HTTP 200 immediately (under 50ms)
    return new NextResponse('EVENT_RECEIVED', { status: 200 });
    ```

#### [NEW] [process-whatsapp-webhook.ts](file:///d:/project/New%20folder%202nd%20device/hotel%20ai%20bot/hotel%20ai%20bot/web-app/src/trigger/process-whatsapp-webhook.ts)
*   **Change**: Create a new Trigger.dev task that pulls the pending message, runs the RAG search, executes the AI Agent routing, and calls the Meta API to send the response.

---

### [Component: RAG Retrieval Search]
Verify HNSW vector query indexing compatibility.

#### [VERIFIED] [retrieval.ts](file:///d:/project/New%20folder%202nd%20device/hotel%20ai%20bot/hotel%20ai%20bot/web-app/src/lib/rag/services/retrieval.ts#L100-L127)
*   **Analysis**: Our profiling confirms that the query *already* utilizes the optimized CTE structure. The inner query isolates the vector index search (`ORDER BY e.embedding <=> $1::vector`), and the outer query handles the correction re-ranking over the small set in memory. No changes are required.

---

### [Component: Frontend JS Bundle Code-Splitting]
Reduce layout and route bundle weights.

#### [MODIFY] [page.tsx (Bookings)](file:///d:/project/New%20folder%202nd%20device/hotel%20ai%20bot/hotel%20ai%20bot/web-app/src/app/dashboard/bookings/page.tsx)
*   **Change**: Replace the direct import of the heavy calendar grid component with a dynamic import:
    ```tsx
    import dynamic from 'next/dynamic';
    const BookingCalendar = dynamic(() => import('@/components/bookings/Calendar'), {
      ssr: false,
      loading: () => <CalendarSkeleton />
    });
    ```

#### [MODIFY] [page.tsx (Dashboard)](file:///d:/project/New%20folder%202nd%20device/hotel%20ai%20bot/hotel%20ai%20bot/web-app/src/app/dashboard/page.tsx)
*   **Change**: Dynamic-load the analytics charts widget:
    ```tsx
    const AnalyticsChart = dynamic(() => import('@/components/dashboard/AnalyticsChart'), {
      ssr: false,
      loading: () => <ChartSkeleton />
    });
    ```

---

### [Component: Calendar UI Performance]
Optimize re-render cascades in the booking grid.

#### [MODIFY] [Calendar.tsx](file:///d:/project/New%20folder%202nd%20device/hotel%20ai%20bot/hotel%20ai%20bot/web-app/src/components/bookings/Calendar.tsx)
*   **Change**: Wrap the individual grid cell components in `React.memo` and move select handlers into callbacks to ensure selecting one slot only re-renders the selected cell and the previously active cell, not the whole table.

---

## Verification Plan

### Automated Verification
*   Compile code to verify types: `npx tsc --noEmit`
*   Build application to verify chunks: `npm run build`
*   Verify all tests pass: `npm run test`

### Manual Verification
*   Log in to the dashboard locally, check the network tab, and verify that the page transition happens in under 1.5 seconds.
*   Verify that dashboard charts render dynamically without blocking hydration.
