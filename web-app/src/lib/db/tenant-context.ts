import { AsyncLocalStorage } from "node:async_hooks";
import { db } from "./client";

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

export async function verifyTenantAccess(
  hotelId: string,
  targetHotelId: string,
  entityType: string,
  entityId: string,
  userId: string
): Promise<boolean> {
  if (hotelId !== targetHotelId) {
    // Use tenantQuery with the caller's hotelId so the security_events
    // insert executes with proper RLS context (the violation is logged
    // under the attacker's tenant, not without any tenant context).
    await db.tenantQuery(
      hotelId,
      `INSERT INTO security_events (hotel_id, user_id, event_type, severity, details, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [
        hotelId,
        userId,
        "bola_violation",
        "high",
        JSON.stringify({
          message: `Cross-tenant access attempt: user from hotel ${hotelId} tried to access ${entityType} ${entityId} belonging to hotel ${targetHotelId}`,
          entityType,
          entityId,
          targetHotelId,
        }),
      ]
    );
    return false;
  }
  return true;
}
