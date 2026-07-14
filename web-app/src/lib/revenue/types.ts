import { z } from 'zod';

export interface RevenueDashboardData {
  summary: {
    adr: number;
    revpar: number;
    occupancy: number;
    totalRevenue: number;
    pickup: number;
    forecastOccupancy: number;
    forecastRevenue: number;
    avgLos: number;
    gopdar: number;
    revenuePerGuest: number;
    cancellationRate: number;
    noShowRate: number;
  };
  trends: Array<{
    date: string;
    adr: number;
    revpar: number;
    occupancy: number;
    revenue: number;
  }>;
  heatmap: Array<{
    date: string;
    occupancy: number;
    adr: number;
    available: number;
    booked: number;
  }>;
  forecasts: Array<{
    date: string;
    predictedOccupancy: number;
    predictedAdr: number;
    demandLevel: string;
    confidenceLow: number;
    confidenceHigh: number;
  }>;
  recommendations: Array<{
    id: string;
    roomTypeId: string;
    roomTypeName: string;
    currentRate: number;
    recommendedRate: number;
    confidence: number;
    reasoning: string;
    factors: string[];
    date: string;
  }>;
  dynamicPricing: Array<{
    id: string;
    name: string;
    ruleType: string;
    adjustmentType: string;
    adjustmentValue: number;
    isActive: boolean;
    priority: number;
  }>;
}

export interface OccupancyForecast {
  date: string;
  predictedOccupancy: number;
  bestCase: number;
  expectedCase: number;
  worstCase: number;
  totalInventory: number;
  unsoldRooms: number;
  bookedRooms: number;
  confidence: number;
}

export interface CompetitorPricingData {
  id: string;
  competitorName: string;
  starRating: number;
  distance: number;
  brand: string;
  roomCategory: string;
  ourRate: number;
  competitorRate: number;
  historicalPrice: number;
  weekendPrice: number;
  festivalPrice: number;
  corporateRate: number;
  otaRate: number;
  priceDifference: number;
  isCheapest: boolean;
  isMostExpensive: boolean;
}

export interface MarketAnalysis {
  cheapestCompetitor: { name: string; rate: number };
  mostExpensiveCompetitor: { name: string; rate: number };
  marketAverage: number;
  suggestedAdjustment: number;
  competitors: CompetitorPricingData[];
}

export interface RevenueKPIData {
  period: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  adr: number;
  revpar: number;
  gopdar: number;
  occupancy: number;
  avgLengthOfStay: number;
  bookingLeadTime: number;
  revenuePerGuest: number;
  revenuePerRoomType: Record<string, number>;
  revenuePerChannel: Record<string, number>;
  revenuePerHotel: number;
  cancellationRate: number;
  noShowRate: number;
  upgradeRevenue: number;
  ancillaryRevenue: number;
  totalRevenue: number;
}

export interface PickupData {
  date: string;
  newReservations: number;
  cancellations: number;
  netPickup: number;
  bookingWindow: number;
  leadTime: number;
  paceVsLastYear: number;
  paceVsLastMonth: number;
  paceVsForecast: number;
  pickupRevenue: number;
}

export interface DemandForecast {
  date: string;
  demandLevel: 'high' | 'medium' | 'low';
  predictedOccupancy: number;
  predictedAdr: number;
  predictedRevpar: number;
  reasoning: string;
  factors: string[];
}

export interface PricingRule {
  id: string;
  name: string;
  ruleType: string;
  adjustmentType: string;
  adjustmentValue: number;
  conditions: Record<string, any>;
  priority: number;
  isActive: boolean;
  startDate: string | null;
  endDate: string | null;
  applicableDays: number[];
  roomTypeId: string | null;
  channelIds: string[];
  minStay: number;
  maxStay: number | null;
  advanceBookingMin: number | null;
  advanceBookingMax: number | null;
}

export interface AIRevenueAdvice {
  id: string;
  title: string;
  description: string;
  reasoning: string;
  recommendationType: string;
  expectedRevenueImpact: number;
  expectedOccupancyImpact: number;
  confidenceScore: number;
  priority: string;
  suggestedRate: number | null;
  currentRate: number | null;
  roomTypeId: string | null;
  applicableDate: string | null;
}

export interface RMSDashboardWidget {
  id: string;
  type: string;
  title: string;
  data: any;
  config: Record<string, any>;
}

export const ReportTypeSchema = z.enum([
  'revenue', 'occupancy', 'adr', 'revpar', 'pickup', 'forecast',
  'channel_revenue', 'competitor_comparison', 'dynamic_pricing', 'ai_recommendations',
  'kpi_summary', 'custom'
]);

export const ReportFormatSchema = z.enum(['csv', 'xlsx', 'pdf']);

export const ScheduledReportSchema = z.object({
  reportType: ReportTypeSchema,
  format: ReportFormatSchema,
  frequency: z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly']),
  recipients: z.array(z.string().email()),
  subject: z.string().optional(),
  body: z.string().optional(),
  parameters: z.record(z.string(), z.any()).optional(),
});
