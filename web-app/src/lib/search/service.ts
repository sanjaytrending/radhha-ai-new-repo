import { db } from '@/lib/db/client';

export interface SearchResultItem {
  id: string;
  type: string;
  title: string;
  subtitle?: string;
  details?: Record<string, any>;
  createdAt?: string;
}

export interface SearchResults {
  items: SearchResultItem[];
  count: number;
}

export class SearchService {
  async search(entityType: string, query: string, hotelId?: string): Promise<SearchResults> {
    const pattern = `%${query.trim()}%`;
    let rows: any[] = [];

    if (!query || query.trim().length === 0) {
      return { items: [], count: 0 };
    }

    try {
      switch (entityType.toLowerCase()) {
        case 'booking': {
          const res = await db.query(
            `SELECT b.id, b.booking_reference, b.status, b.created_at, g.name as guest_name
             FROM bookings b
             LEFT JOIN guests g ON g.id = b.guest_id
             WHERE (${hotelId ? 'b.hotel_id = $2 AND' : ''} 1=1)
               AND (b.booking_reference ILIKE $1 OR g.name ILIKE $1)
             ORDER BY b.created_at DESC LIMIT 20`,
            hotelId ? [pattern, hotelId] : [pattern]
          );
          rows = res.rows.map((r: any) => ({
            id: r.id,
            type: 'booking',
            title: r.booking_reference || `Booking ${r.id}`,
            subtitle: `Guest: ${r.guest_name || 'N/A'} · Status: ${r.status}`,
            createdAt: r.created_at,
          }));
          break;
        }
        case 'guest': {
          const res = await db.query(
            `SELECT id, name, email, phone, created_at
             FROM guests
             WHERE (${hotelId ? 'hotel_id = $2 AND' : ''} 1=1)
               AND (name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1)
             ORDER BY name ASC LIMIT 20`,
            hotelId ? [pattern, hotelId] : [pattern]
          );
          rows = res.rows.map((r: any) => ({
            id: r.id,
            type: 'guest',
            title: r.name,
            subtitle: `${r.email || ''} ${r.phone || ''}`.trim(),
            createdAt: r.created_at,
          }));
          break;
        }
        case 'user': {
          const res = await db.query(
            `SELECT id, email, role, created_at
             FROM users
             WHERE (${hotelId ? 'hotel_id = $2 AND' : ''} 1=1)
               AND (email ILIKE $1 OR role ILIKE $1)
             ORDER BY email ASC LIMIT 20`,
            hotelId ? [pattern, hotelId] : [pattern]
          );
          rows = res.rows.map((r: any) => ({
            id: r.id,
            type: 'user',
            title: r.email,
            subtitle: `Role: ${r.role}`,
            createdAt: r.created_at,
          }));
          break;
        }
        case 'conversation': {
          const res = await db.query(
            `SELECT c.id, c.status, c.platform, c.created_at, g.name as guest_name
             FROM conversations c
             LEFT JOIN guests g ON g.id = c.guest_id
             WHERE (${hotelId ? 'c.hotel_id = $2 AND' : ''} 1=1)
               AND (c.id::text ILIKE $1 OR g.name ILIKE $1 OR c.platform ILIKE $1)
             ORDER BY c.created_at DESC LIMIT 20`,
            hotelId ? [pattern, hotelId] : [pattern]
          );
          rows = res.rows.map((r: any) => ({
            id: r.id,
            type: 'conversation',
            title: `Conversation with ${r.guest_name || 'Guest'}`,
            subtitle: `Platform: ${r.platform} · Status: ${r.status}`,
            createdAt: r.created_at,
          }));
          break;
        }
        case 'hotel': {
          const res = await db.query(
            `SELECT id, name, created_at
             FROM hotels
             WHERE name ILIKE $1
             ORDER BY name ASC LIMIT 20`,
            [pattern]
          );
          rows = res.rows.map((r: any) => ({
            id: r.id,
            type: 'hotel',
            title: r.name,
            createdAt: r.created_at,
          }));
          break;
        }
        case 'knowledge': {
          const res = await db.query(
            `SELECT id, title, category, created_at
             FROM knowledge_documents
             WHERE (${hotelId ? 'hotel_id = $2 AND' : ''} 1=1)
               AND (title ILIKE $1 OR content ILIKE $1)
             ORDER BY created_at DESC LIMIT 20`,
            hotelId ? [pattern, hotelId] : [pattern]
          );
          rows = res.rows.map((r: any) => ({
            id: r.id,
            type: 'knowledge',
            title: r.title,
            subtitle: `Category: ${r.category || 'general'}`,
            createdAt: r.created_at,
          }));
          break;
        }
        case 'broadcast': {
          const res = await db.query(
            `SELECT id, name, status, created_at
             FROM broadcasts
             WHERE (${hotelId ? 'hotel_id = $2 AND' : ''} 1=1)
               AND (name ILIKE $1 OR message ILIKE $1)
             ORDER BY created_at DESC LIMIT 20`,
            hotelId ? [pattern, hotelId] : [pattern]
          );
          rows = res.rows.map((r: any) => ({
            id: r.id,
            type: 'broadcast',
            title: r.name || `Broadcast ${r.id}`,
            subtitle: `Status: ${r.status}`,
            createdAt: r.created_at,
          }));
          break;
        }
        case 'ticket': {
          const res = await db.query(
            `SELECT id, subject, priority, status, created_at
             FROM support_tickets
             WHERE (${hotelId ? 'hotel_id = $2 AND' : ''} 1=1)
               AND (subject ILIKE $1 OR description ILIKE $1)
             ORDER BY created_at DESC LIMIT 20`,
            hotelId ? [pattern, hotelId] : [pattern]
          );
          rows = res.rows.map((r: any) => ({
            id: r.id,
            type: 'ticket',
            title: r.subject,
            subtitle: `Priority: ${r.priority} · Status: ${r.status}`,
            createdAt: r.created_at,
          }));
          break;
        }
        case 'subscription': {
          const res = await db.query(
            `SELECT s.id, s.status, s.created_at, p.name as plan_name
             FROM subscriptions s
             LEFT JOIN billing_plans p ON p.id = s.plan_id
             WHERE (${hotelId ? 's.hotel_id = $2 AND' : ''} 1=1)
               AND (p.name ILIKE $1 OR s.status ILIKE $1)
             ORDER BY s.created_at DESC LIMIT 20`,
            hotelId ? [pattern, hotelId] : [pattern]
          );
          rows = res.rows.map((r: any) => ({
            id: r.id,
            type: 'subscription',
            title: `Plan: ${r.plan_name || 'Subscription'}`,
            subtitle: `Status: ${r.status}`,
            createdAt: r.created_at,
          }));
          break;
        }
        default: {
          rows = [];
          break;
        }
      }
    } catch (err) {
      console.error(`[SearchService Error for ${entityType}]:`, err);
      rows = [];
    }

    return { items: rows, count: rows.length };
  }
}
