import { db } from '../db/client';
import { CompetitorPricingData, MarketAnalysis } from './types';

export async function getCompetitorProfiles(hotelId: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT cp.*, crc.id as category_id, crc.category_name, crc.base_price,
            crc.currency,
            rt.name as comparable_room_type_name, rt.base_price as our_rate
     FROM competitor_profiles cp
     LEFT JOIN competitor_room_categories crc ON crc.competitor_profile_id = cp.id
     LEFT JOIN room_types rt ON rt.id = crc.comparable_room_type_id
     WHERE cp.hotel_id = $1 AND cp.is_active = TRUE
     ORDER BY cp.competitor_name`,
    [hotelId]
  );
  return res.rows;
}

export async function getMarketAnalysis(
  hotelId: string,
  roomTypeId?: string
): Promise<MarketAnalysis> {
  return await db.tenantTransaction(hotelId, async (pgClient) => {
    const competitors = await pgClient.query(
      `SELECT cp.competitor_name, cp.star_rating, cp.location,
              crc.id as category_id, crc.category_name, crc.base_price,
              rt.base_price as our_rate
       FROM competitor_profiles cp
       JOIN competitor_room_categories crc ON crc.competitor_profile_id = cp.id
       LEFT JOIN room_types rt ON rt.id = crc.comparable_room_type_id
       WHERE cp.hotel_id = $1 AND cp.is_active = TRUE
       ${roomTypeId ? 'AND crc.comparable_room_type_id = $2' : ''}
       ORDER BY crc.base_price ASC`,
      roomTypeId ? [hotelId, roomTypeId] : [hotelId]
    );

    const rows = competitors.rows;
    if (rows.length === 0) {
      return {
        cheapestCompetitor: { name: 'N/A', rate: 0 },
        mostExpensiveCompetitor: { name: 'N/A', rate: 0 },
        marketAverage: 0,
        suggestedAdjustment: 0,
        competitors: [],
      };
    }

    const prices = rows.map(r => parseFloat(r.base_price));
    const marketAverage = prices.reduce((a, b) => a + b, 0) / prices.length;
    const ourRate = parseFloat(rows[0]?.our_rate || 0);
    const suggestedAdjustment = ourRate > 0 ? ((marketAverage - ourRate) / ourRate) * 100 : 0;

    const cheapest = rows.reduce((min, r) => parseFloat(r.base_price) < parseFloat(min.base_price) ? r : min, rows[0]);
    const mostExpensive = rows.reduce((max, r) => parseFloat(r.base_price) > parseFloat(max.base_price) ? r : max, rows[0]);

    const competitorData: CompetitorPricingData[] = rows.map(r => ({
      id: r.category_id,
      competitorName: r.competitor_name,
      starRating: parseFloat(r.star_rating) || 0,
      distance: 0,
      brand: '',
      roomCategory: r.category_name,
      ourRate: parseFloat(r.our_rate) || 0,
      competitorRate: parseFloat(r.base_price),
      historicalPrice: 0,
      weekendPrice: 0,
      festivalPrice: 0,
      corporateRate: 0,
      otaRate: 0,
      priceDifference: (parseFloat(r.base_price) - (parseFloat(r.our_rate) || 0)),
      isCheapest: r.competitor_name === cheapest.competitor_name,
      isMostExpensive: r.competitor_name === mostExpensive.competitor_name,
    }));

    return {
      cheapestCompetitor: { name: cheapest.competitor_name, rate: parseFloat(cheapest.base_price) },
      mostExpensiveCompetitor: { name: mostExpensive.competitor_name, rate: parseFloat(mostExpensive.base_price) },
      marketAverage: Math.round(marketAverage * 100) / 100,
      suggestedAdjustment: Math.round(suggestedAdjustment * 100) / 100,
      competitors: competitorData,
    };
  });
}

export async function createCompetitorProfile(hotelId: string, data: {
  competitorName: string;
  starRating: number;
  pricingStrategy?: string;
  propertyType?: string;
  roomCount?: number;
  averageRating?: number;
  location?: string;
}) {
  const res = await db.tenantQuery(hotelId,
    `INSERT INTO competitor_profiles (hotel_id, competitor_name, star_rating, pricing_strategy, property_type, room_count, average_rating, location)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [hotelId, data.competitorName, data.starRating, data.pricingStrategy || 'unknown',
     data.propertyType || null, data.roomCount || null, data.averageRating || null,
     data.location || null]
  );
  return res.rows[0];
}

export async function updateCompetitorPrice(
  hotelId: string,
  competitorId: string,
  categoryId: string,
  data: {
    currentPrice: number;
    basePrice?: number;
    weekendPrice?: number;
    festivalPrice?: number;
    corporateRate?: number;
    otaRate?: number;
  }
) {
  const res = await db.tenantQuery(hotelId,
    `UPDATE competitor_room_categories
     SET base_price = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2 AND competitor_profile_id IN (
       SELECT id FROM competitor_profiles WHERE hotel_id = $3
     ) RETURNING *`,
    [
      data.currentPrice || data.basePrice, categoryId, hotelId
    ]
  );
  return res.rows[0];
}

export async function addCompetitorRoomCategory(
  hotelId: string,
  competitorId: string,
  data: {
    categoryName: string;
    comparableRoomTypeId?: string;
    basePrice: number;
  }
) {
  const res = await db.tenantQuery(hotelId,
    `INSERT INTO competitor_room_categories (competitor_profile_id, category_name, comparable_room_type_id, base_price)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [
      competitorId, data.categoryName, data.comparableRoomTypeId || null, data.basePrice
    ]
  );
  return res.rows[0];
}

export async function refreshCompetitorPricing(hotelId: string) {
  const profiles = await db.tenantQuery(hotelId,
    `SELECT id, competitor_name FROM competitor_profiles
     WHERE hotel_id = $1 AND is_active = TRUE`,
    [hotelId]
  );

  for (const profile of profiles.rows) {
    await db.query(
      `UPDATE competitor_room_categories SET
       updated_at = CURRENT_TIMESTAMP WHERE competitor_profile_id = $1`,
      [profile.id]
    );
  }

  return { success: true, profilesRefreshed: profiles.rows.length };
}
