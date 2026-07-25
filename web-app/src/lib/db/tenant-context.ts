import { AsyncLocalStorage } from "node:async_hooks";

export interface TenantContext {
  hotelId: string;
  userId: string;
  userRole: string;
}

export const tenantContextStore = new AsyncLocalStorage<TenantContext>();

export function runWithTenantContext<T>(context: TenantContext, fn: () => T): T {
  return tenantContextStore.run(context, fn);
}

export function getTenantContext(): TenantContext | undefined {
  return tenantContextStore.getStore();
}

export function assertTenantContext(): TenantContext {
  const ctx = tenantContextStore.getStore();
  if (!ctx || !ctx.hotelId) {
    throw new Error(
      "No tenant context available. Ensure the request is authenticated and runWithTenantContext() is set."
    );
  }
  return ctx;
}

export async function setTenantSessionConfig(
  client: { query: (text: string, params?: any[]) => Promise<any> },
  hotelId: string,
  userId?: string,
  userRole?: string
): Promise<void> {
  await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId || ""]);
  await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId || ""]);
  await client.query(`SELECT set_config('app.current_user_role', $1, true)`, [userRole || "staff"]);
}

