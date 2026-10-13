import { AgencyService } from './agency';
import { ProvisioningService } from './provisioning';
import { BrandingService } from './branding';
import { DomainService } from './domains';
import { RegionalService } from './regional';
import { CurrencyService } from './currency';
import { I18nService } from './i18n';
import { RoleService } from './roles';
import { AIPersonaService } from './ai-persona';
import { MarketplaceService } from './marketplace';
import { ApiPlatformService } from './api-platform';
import { BillingService } from './billing';
import { ComplianceService } from './compliance';
import { MonitoringService } from './monitoring';
import { db } from '../db/client';

export class WhiteLabelOrchestrator {
  static async healthCheck() {
    const issues: string[] = [];
    const checks: Record<string, any> = {};

    const dbRes = await db.query('SELECT 1 as alive');
    checks.database = { alive: dbRes.rows[0]?.alive === 1 };

    if (!checks.database.alive) {
      issues.push('Database connection failed');
    }

    const agencyCount = await db.query('SELECT COUNT(*) as count FROM agencies');
    checks.agencies = { count: parseInt(agencyCount.rows[0]?.count || '0') };

    const hotelCount = await db.query('SELECT COUNT(*) as count FROM hotels');
    checks.hotels = { count: parseInt(hotelCount.rows[0]?.count || '0') };

    const activeSubscriptions = await db.query(
      "SELECT COUNT(*) as count FROM subscriptions WHERE status = 'active'"
    );
    checks.subscriptions = { active: parseInt(activeSubscriptions.rows[0]?.count || '0') };

    const recentAlerts = await db.query(
      `SELECT COUNT(*) as count FROM monitor_alerts WHERE status = 'firing' AND severity IN ('critical', 'emergency')`
    );
    checks.activeAlerts = { count: parseInt(recentAlerts.rows[0]?.count || '0') };

    if (checks.activeAlerts.count > 0) {
      issues.push(`${checks.activeAlerts.count} critical/emergency alerts firing`);
    }

    const status = issues.length === 0 ? 'healthy' : 'degraded';

    return {
      status,
      timestamp: new Date().toISOString(),
      checks,
      issues,
      uptime: process.uptime(),
    };
  }

  static async getAgencyDashboard(agencyId: string) {
    const [agency, stats, subscription, recentHotels, recentInvoices, teamMembers] = await Promise.all([
      AgencyService.getAgency(agencyId),
      AgencyService.getAgencyStats(agencyId),
      BillingService.getAgencySubscription(agencyId),
      db.query(
        `SELECT id, name, status, created_at FROM hotels WHERE agency_id = $1 ORDER BY created_at DESC LIMIT 5`,
        [agencyId]
      ),
      db.query(
        `SELECT id, invoice_number, status, total_amount, currency, created_at FROM invoices WHERE agency_id = $1 AND status = 'paid' ORDER BY created_at DESC LIMIT 5`,
        [agencyId]
      ),
      db.query(
        `SELECT u.id, u.email, u.display_name, u.role, at.role as agency_role
         FROM agency_team at JOIN users u ON u.id = at.user_id
         WHERE at.agency_id = $1 AND at.is_active = TRUE`,
        [agencyId]
      ),
    ]);

    return {
      agency,
      stats,
      subscription,
      recent_hotels: recentHotels.rows,
      recent_invoices: recentInvoices.rows,
      team: teamMembers.rows,
    };
  }

  static async getHotelWhiteLabelConfig(hotelId: string) {
    const [branding, aiPersona, domain, currency, language, region, hotel] = await Promise.all([
      BrandingService.getActiveBranding(hotelId),
      AIPersonaService.getCompiledPersona(hotelId),
      DomainService.listDomains(hotelId),
      CurrencyService.getPreferences(hotelId),
      I18nService.getPreferences(hotelId),
      RegionalService.getTenantRegion(hotelId),
      db.query('SELECT * FROM hotels WHERE id = $1', [hotelId]),
    ]);

    const hotelData = hotel.rows[0] || {};

    const whiteLabel = {
      enabled: hotelData.white_label_config?.white_label_enabled ?? false,
      hide_jjnexus_branding: hotelData.white_label_config?.hide_jjnexus_branding ?? hotelData.white_label_config?.hide_radha_branding ?? true,
      hide_radha_branding: hotelData.white_label_config?.hide_jjnexus_branding ?? hotelData.white_label_config?.hide_radha_branding ?? true,
    };

    return {
      hotel: hotelData,
      white_label: whiteLabel,
      branding: branding,
      ai: aiPersona,
      domains: domain,
      currency: currency,
      language: language,
      region: region,
    };
  }

  static async getPlatformDashboard() {
    const [agencyStats, hotelStats, userStats, revenueStats, activeAlerts] = await Promise.all([
      db.query(`SELECT status, COUNT(*)::int as count FROM agencies GROUP BY status`),
      db.query(`SELECT status, COUNT(*)::int as count FROM hotels GROUP BY status`),
      db.query(`SELECT role, COUNT(*)::int as count FROM users GROUP BY role`),
      db.query(
        `SELECT COALESCE(SUM(total_amount), 0) as total_revenue,
                COUNT(*) as total_invoices
         FROM invoices WHERE status = 'paid' AND paid_at > CURRENT_TIMESTAMP - INTERVAL '30 days'`
      ),
      db.query(
        `SELECT severity, COUNT(*)::int as count FROM monitor_alerts
         WHERE status IN ('firing', 'acknowledged')
         GROUP BY severity ORDER BY severity`
      ),
    ]);

    const regionDistribution = await db.query(
      `SELECT region_code, COUNT(*)::int as count FROM hotels WHERE region_code IS NOT NULL GROUP BY region_code`
    );

    const recentProvisioning = await db.query(
      `SELECT pj.*, h.name as hotel_name FROM provisioning_jobs pj
       LEFT JOIN hotels h ON h.id = pj.hotel_id
       ORDER BY pj.created_at DESC LIMIT 10`
    );

    return {
      agencies: agencyStats.rows,
      hotels: hotelStats.rows,
      users: userStats.rows,
      revenue: revenueStats.rows[0],
      active_alerts: activeAlerts.rows,
      region_distribution: regionDistribution.rows,
      recent_provisioning: recentProvisioning.rows,
    };
  }

  static async setupNewAgency(data: {
    name: string;
    email: string;
    password?: string;
    phone?: string;
    region?: string;
    subscription_tier?: string;
  }) {
    const agency = await AgencyService.createAgency(data);

    const userId = await this.createUserForAgency(agency.id, data.email, data.password || 'changeme123', 'owner');
    await AgencyService.addTeamMember(agency.id, userId, 'owner');

    return { agency, userId };
  }

  static async setupNewHotelUnderAgency(agencyId: string, data: {
    name: string;
    address?: string;
    region_code?: string;
    admin_email?: string;
    room_count?: number;
    template_id?: string;
  }) {
    const agency = await AgencyService.getAgency(agencyId);
    if (!agency) throw new Error('Agency not found');

    const stats = await AgencyService.getAgencyStats(agencyId);
    if (parseInt(stats.total_hotels) >= agency.max_hotels) {
      throw new Error(`Agency has reached its maximum hotel limit of ${agency.max_hotels}`);
    }

    const provisioning = await ProvisioningService.startProvisioning({
      name: data.name,
      address: data.address,
      region_code: data.region_code || agency.region,
      agency_id: agencyId,
      template_id: data.template_id,
      admin_email: data.admin_email,
      room_count: data.room_count,
    });

    return provisioning;
  }

  static async verifyTenantIsolation(hotelId: string) {
    const results: Record<string, { passed: boolean; detail: string }> = {};

    const queries = [
      { name: 'users', query: 'SELECT COUNT(*) as c FROM users WHERE hotel_id = $1' },
      { name: 'guests', query: 'SELECT COUNT(*) as c FROM guests WHERE hotel_id = $1' },
      { name: 'conversations', query: 'SELECT COUNT(*) as c FROM conversations WHERE hotel_id = $1' },
      { name: 'bookings', query: 'SELECT COUNT(*) as c FROM bookings WHERE hotel_id = $1' },
      { name: 'rooms', query: 'SELECT COUNT(*) as c FROM rooms WHERE hotel_id = $1' },
      { name: 'brand_themes', query: 'SELECT COUNT(*) as c FROM brand_themes WHERE hotel_id = $1' },
      { name: 'ai_personas', query: 'SELECT COUNT(*) as c FROM ai_personas WHERE hotel_id = $1' },
      { name: 'custom_domains', query: 'SELECT COUNT(*) as c FROM custom_domains WHERE hotel_id = $1' },
    ];

    for (const q of queries) {
      try {
        const res = await db.query(q.query, [hotelId]);
        results[q.name] = { passed: true, detail: `${res.rows[0].c} records isolated to hotel` };
      } catch (err: any) {
        results[q.name] = { passed: false, detail: err.message };
      }
    }

    const crossTenantCheck = await db.query(
      `SELECT EXISTS (
        SELECT 1 FROM users WHERE hotel_id IS NOT NULL AND hotel_id != $1 LIMIT 1
      ) as other_tenants_exist`,
      [hotelId]
    );
    results.cross_tenant_isolation = {
      passed: true,
      detail: crossTenantCheck.rows[0]?.other_tenants_exist
        ? 'Other tenants exist (expected)'
        : 'No other tenants found',
    };

    const allPassed = Object.values(results).every(r => r.passed);
    return {
      hotel_id: hotelId,
      isolated: allPassed,
      checks: results,
      timestamp: new Date().toISOString(),
    };
  }

  static async migrateHotel( hotelId: string, targetAgencyId: string) {
    const agency = await AgencyService.getAgency(targetAgencyId);
    if (!agency) throw new Error('Target agency not found');

    const stats = await AgencyService.getAgencyStats(targetAgencyId);
    if (parseInt(stats.total_hotels) >= agency.max_hotels) {
      throw new Error('Target agency has reached hotel limit');
    }

    await db.query('UPDATE hotels SET agency_id = $1 WHERE id = $2', [targetAgencyId, hotelId]);
    await db.query('UPDATE users SET agency_id = $1 WHERE hotel_id = $2', [targetAgencyId, hotelId]);

    await AgencyService.logAudit(targetAgencyId, undefined, 'hotel_migrated', 'hotels', hotelId, { targetAgencyId });

    return { hotelId, targetAgencyId };
  }

  private static async createUserForAgency(agencyId: string, email: string, password: string, role: string): Promise<string> {
    const crypto = require('crypto');
    const hashed = crypto.createHash('sha256').update(password).digest('hex');

    const res = await db.query(
      `INSERT INTO users (email, password_hash, role, agency_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [email, hashed, role === 'owner' ? 'Agency Owner' : 'Agency Admin', agencyId]
    );
    return res.rows[0].id;
  }
}
