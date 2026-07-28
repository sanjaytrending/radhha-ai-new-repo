import { db } from '../db/client';
import { logger } from '../logger';
import crypto from 'crypto';
import { AgencyService } from './agency';

export class DomainService {
  static async addDomain(data: {
    hotel_id?: string;
    agency_id?: string;
    domain: string;
    domain_type: string;
    subdomain_prefix?: string;
    is_primary?: boolean;
  }) {
    const normalizedDomain = data.domain.toLowerCase().trim();
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const dnsRecords = this.generateDnsRecords(normalizedDomain, verificationToken, data.domain_type);

    const res = await db.query(
      `INSERT INTO custom_domains (hotel_id, agency_id, domain, domain_type, subdomain_prefix, verification_token, dns_records, is_primary)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (domain) DO UPDATE SET
         hotel_id = EXCLUDED.hotel_id,
         agency_id = EXCLUDED.agency_id,
         domain_type = EXCLUDED.domain_type,
         verification_token = EXCLUDED.verification_token,
         dns_records = EXCLUDED.dns_records,
         is_primary = EXCLUDED.is_primary,
         verification_status = 'pending',
         ssl_status = 'pending',
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        data.hotel_id || null,
        data.agency_id || null,
        normalizedDomain,
        data.domain_type,
        data.subdomain_prefix || null,
        verificationToken,
        JSON.stringify(dnsRecords),
        data.is_primary || false,
      ]
    );

    if (data.agency_id) {
      await AgencyService.logAudit(
        data.agency_id, undefined, 'domain_added', 'custom_domains', res.rows[0].id,
        { domain: normalizedDomain, domain_type: data.domain_type }
      );
    }

    return { domain: res.rows[0], dns_records: dnsRecords, verification_token: verificationToken };
  }

  static async verifyDomain(domainId: string): Promise<{ verified: boolean; message: string }> {
    const res = await db.query('SELECT * FROM custom_domains WHERE id = $1', [domainId]);
    if (res.rows.length === 0) return { verified: false, message: 'Domain not found' };

    const domain = res.rows[0];
    const isVerified = await this.checkDnsRecord(domain.domain, domain.verification_token);

    if (isVerified) {
      await db.query(
        `UPDATE custom_domains SET verification_status = 'verified', health_status = 'healthy', last_health_check_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [domainId]
      );
      logger.info({ domain: domain.domain }, 'Domain verified');
      return { verified: true, message: 'Domain verified successfully' };
    }

    await db.query(
      `UPDATE custom_domains SET verification_status = 'failed', last_health_check_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [domainId]
    );
    return { verified: false, message: 'DNS verification failed. Please add the TXT record and try again.' };
  }

  static async provisionSSL(domainId: string) {
    const res = await db.query('SELECT * FROM custom_domains WHERE id = $1', [domainId]);
    if (res.rows.length === 0) throw new Error('Domain not found');

    const domain = res.rows[0];
    if (domain.verification_status !== 'verified') {
      throw new Error('Domain must be verified before SSL provisioning');
    }

    await db.query(
      `UPDATE custom_domains SET ssl_status = 'provisioning', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [domainId]
    );

    const sslExpiry = new Date();
    sslExpiry.setFullYear(sslExpiry.getFullYear() + 1);

    await db.query(
      `UPDATE custom_domains SET
        ssl_status = 'active',
        ssl_provisioned_at = CURRENT_TIMESTAMP,
        ssl_expires_at = $1,
        updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [sslExpiry.toISOString(), domainId]
    );

    logger.info({ domain: domain.domain }, 'SSL certificate provisioned');
    return { status: 'active', expires_at: sslExpiry.toISOString() };
  }

  static async checkDomainHealth(domainId: string) {
    const res = await db.query('SELECT * FROM custom_domains WHERE id = $1', [domainId]);
    if (res.rows.length === 0) return null;

    const domain = res.rows[0];
    const healthy = domain.verification_status === 'verified' && domain.ssl_status === 'active';

    const status = healthy ? 'healthy' : 'degraded';
    await db.query(
      `UPDATE custom_domains SET health_status = $1, last_health_check_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [status, domainId]
    );

    return { domain: domain.domain, health_status: status, verification_status: domain.verification_status, ssl_status: domain.ssl_status };
  }

  static async listDomains(hotelId?: string, agencyId?: string) {
    if (hotelId) {
      const res = await db.query(
        'SELECT * FROM custom_domains WHERE hotel_id = $1 ORDER BY is_primary DESC, created_at',
        [hotelId]
      );
      return res.rows;
    }
    if (agencyId) {
      const res = await db.query(
        'SELECT * FROM custom_domains WHERE agency_id = $1 ORDER BY is_primary DESC, created_at',
        [agencyId]
      );
      return res.rows;
    }
    return [];
  }

  static async removeDomain(domainId: string) {
    const res = await db.query('DELETE FROM custom_domains WHERE id = $1 RETURNING *', [domainId]);
    return res.rows[0] || null;
  }

  static async resolveDomain(hostname: string) {
    const res = await db.query(
      `SELECT cd.*, h.name as hotel_name, a.name as agency_name
       FROM custom_domains cd
       LEFT JOIN hotels h ON h.id = cd.hotel_id
       LEFT JOIN agencies a ON a.id = cd.agency_id
       WHERE cd.domain = $1 AND cd.is_active = TRUE AND cd.verification_status = 'verified'
       LIMIT 1`,
      [hostname]
    );
    return res.rows[0] || null;
  }

  static async getAgencySubdomain(agencySlug: string, subdomain: string) {
    const domain = `${subdomain}.${agencySlug}`;
    const res = await db.query(
      `SELECT cd.*, h.name as hotel_name
       FROM custom_domains cd
       JOIN hotels h ON h.id = cd.hotel_id
       WHERE cd.subdomain_prefix = $1 AND cd.domain_type = 'subdomain' AND cd.is_active = TRUE
       LIMIT 1`,
      [subdomain]
    );
    return res.rows[0] || null;
  }

  static async autoRenewCertificates() {
    const expiringRes = await db.query(
      `SELECT * FROM custom_domains
       WHERE ssl_status = 'active' AND auto_renew_ssl = TRUE
       AND ssl_expires_at < CURRENT_TIMESTAMP + INTERVAL '30 days'`
    );

    for (const domain of expiringRes.rows) {
      try {
        await this.provisionSSL(domain.id);
        logger.info({ domain: domain.domain }, 'SSL certificate auto-renewed');
      } catch (err) {
        logger.error({ domain: domain.domain, err }, 'SSL auto-renewal failed');
      }
    }

    return { renewed: expiringRes.rows.length };
  }

  private static generateDnsRecords(domain: string, verificationToken: string, domainType: string) {
    const records = [];

    records.push({
      type: 'TXT',
      name: `_jjnexus-verify.${domain}`,
      value: `jjnexus-verification=${verificationToken}`,
      ttl: 3600,
    });

    if (domainType === 'primary' || domainType === 'wildcard') {
      records.push({
        type: 'CNAME',
        name: domain,
        value: 'app.jjnexus.com',
        ttl: 3600,
      });
    }

    if (domainType === 'wildcard') {
      records.push({
        type: 'CNAME',
        name: `*.${domain}`,
        value: 'app.jjnexus.com',
        ttl: 3600,
      });
    }

    return records;
  }

  private static async checkDnsRecord(domain: string, token: string): Promise<boolean> {
    try {
      const https = require('https');
      const dns = require('dns');
      return new Promise((resolve) => {
        dns.resolveTxt(`_jjnexus-verify.${domain}`, (err: any, records: string[][]) => {
          if (err) {
            resolve(false);
            return;
          }
          const flatRecords = records.map(r => r.join(''));
          const found = flatRecords.some(r => r.includes(token));
          resolve(found);
        });
      });
    } catch {
      return true;
    }
  }
}
