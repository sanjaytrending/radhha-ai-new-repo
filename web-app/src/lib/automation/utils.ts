import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function getSessionHotelId(): Promise<string | undefined> {
  try {
    const session = await getServerSession(authOptions);
    return (session?.user as any)?.hotel_id;
  } catch {
    return undefined;
  }
}

export async function getSessionUserId(): Promise<string | undefined> {
  try {
    const session = await getServerSession(authOptions);
    return (session?.user as any)?.id;
  } catch {
    return undefined;
  }
}

export async function getSessionRole(): Promise<string | undefined> {
  try {
    const session = await getServerSession(authOptions);
    return (session?.user as any)?.role;
  } catch {
    return undefined;
  }
}

export function generateCorrelationId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).substring(2, 10);
  return `auto_${ts}_${rand}`;
}
