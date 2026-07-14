import { db } from '../db/client';
import { logger } from '../logger';
import { AgencyService } from './agency';

export class BrandingService {
  static async getTheme(hotelId?: string, agencyId?: string) {
    if (hotelId) {
      const res = await db.query(
        `SELECT * FROM brand_themes WHERE hotel_id = $1 AND is_active = TRUE ORDER BY is_default DESC LIMIT 1`,
        [hotelId]
      );
      return res.rows[0] || null;
    }
    if (agencyId) {
      const res = await db.query(
        `SELECT * FROM brand_themes WHERE agency_id = $1 AND is_active = TRUE ORDER BY is_default DESC LIMIT 1`,
        [agencyId]
      );
      return res.rows[0] || null;
    }
    return null;
  }

  static async upsertTheme(hotelId: string | undefined, agencyId: string | undefined, data: {
    name?: string;
    colors?: Record<string, string>;
    typography?: Record<string, string>;
    sidebar?: Record<string, any>;
    dashboard?: Record<string, any>;
    loading_screen?: Record<string, any>;
    custom_css?: string;
  }) {
    const existing = await this.getTheme(hotelId, agencyId);
    if (existing) {
      const res = await db.query(
        `UPDATE brand_themes SET
          colors = COALESCE($1::jsonb, colors),
          typography = COALESCE($2::jsonb, typography),
          sidebar = COALESCE($3::jsonb, sidebar),
          dashboard = COALESCE($4::jsonb, dashboard),
          loading_screen = COALESCE($5::jsonb, loading_screen),
          custom_css = COALESCE($6, custom_css),
          updated_at = CURRENT_TIMESTAMP
         WHERE id = $7 RETURNING *`,
        [
          data.colors ? JSON.stringify(data.colors) : null,
          data.typography ? JSON.stringify(data.typography) : null,
          data.sidebar ? JSON.stringify(data.sidebar) : null,
          data.dashboard ? JSON.stringify(data.dashboard) : null,
          data.loading_screen ? JSON.stringify(data.loading_screen) : null,
          data.custom_css || null,
          existing.id
        ]
      );
      return res.rows[0];
    }

    const res = await db.query(
      `INSERT INTO brand_themes (hotel_id, agency_id, name, colors, typography, sidebar, dashboard, loading_screen, custom_css, is_default, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, TRUE)
       RETURNING *`,
      [
        hotelId || null,
        agencyId || null,
        data.name || 'Default',
        data.colors ? JSON.stringify(data.colors) : null,
        data.typography ? JSON.stringify(data.typography) : null,
        data.sidebar ? JSON.stringify(data.sidebar) : null,
        data.dashboard ? JSON.stringify(data.dashboard) : null,
        data.loading_screen ? JSON.stringify(data.loading_screen) : null,
        data.custom_css || null,
      ]
    );
    return res.rows[0];
  }

  static async getActiveBranding(hotelId: string) {
    const [themeRes, assetsRes, hotelRes] = await Promise.all([
      db.query(
        `SELECT * FROM brand_themes WHERE hotel_id = $1 AND is_active = TRUE ORDER BY is_default DESC LIMIT 1`,
        [hotelId]
      ),
      db.query(
        `SELECT * FROM brand_assets WHERE hotel_id = $1 AND is_active = TRUE`,
        [hotelId]
      ),
      db.query(
        `SELECT id, name, branding, white_label_config FROM hotels WHERE id = $1`,
        [hotelId]
      ),
    ]);

    const theme = themeRes.rows[0] || null;
    const assets = assetsRes.rows;
    const hotel = hotelRes.rows[0] || null;

    const branding: Record<string, any> = {};
    for (const asset of assets) {
      branding[asset.asset_type] = { url: asset.file_url, alt: asset.alt_text };
    }

    return {
      theme,
      assets: branding,
      hotel_name: hotel?.name,
      hotel_branding: hotel?.branding,
      white_label_config: hotel?.white_label_config,
    };
  }

  static async getAsset(hotelId: string, assetType: string) {
    const res = await db.query(
      `SELECT * FROM brand_assets WHERE hotel_id = $1 AND asset_type = $2 AND is_active = TRUE LIMIT 1`,
      [hotelId, assetType]
    );
    return res.rows[0] || null;
  }

  static async uploadAsset(hotelId: string | undefined, agencyId: string | undefined, data: {
    asset_type: string;
    file_url: string;
    file_type: string;
    file_size?: number;
    width?: number;
    height?: number;
    alt_text?: string;
    created_by?: string;
  }) {
    await db.query(
      `UPDATE brand_assets SET is_active = FALSE WHERE hotel_id = $1 AND asset_type = $2`,
      [hotelId || null, data.asset_type]
    );

    const res = await db.query(
      `INSERT INTO brand_assets (hotel_id, agency_id, asset_type, file_url, file_type, file_size, width, height, alt_text, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        hotelId || null,
        agencyId || null,
        data.asset_type,
        data.file_url,
        data.file_type,
        data.file_size || null,
        data.width || null,
        data.height || null,
        data.alt_text || null,
        data.created_by || null,
      ]
    );

    const auditTarget = hotelId || agencyId;
    const auditTargetType = hotelId ? 'hotel' : 'agency';
    if (auditTarget) {
      await AgencyService.logAudit(
        agencyId || '', undefined, 'brand_asset_uploaded', 'brand_assets', res.rows[0].id,
        { asset_type: data.asset_type, [auditTargetType]: auditTarget }
      );
    }
    return res.rows[0];
  }

  static async getEmailTemplate(hotelId: string | undefined, templateType: string) {
    const res = await db.query(
      `SELECT * FROM brand_email_templates
       WHERE (hotel_id = $1 OR hotel_id IS NULL) AND template_type = $2 AND is_active = TRUE
       ORDER BY hotel_id DESC NULLS LAST LIMIT 1`,
      [hotelId || null, templateType]
    );
    return res.rows[0] || null;
  }

  static async upsertEmailTemplate(hotelId: string | undefined, agencyId: string | undefined, data: {
    template_name: string;
    template_type: string;
    subject: string;
    body_html: string;
    body_text?: string;
    variables?: string[];
  }) {
    const existing = await db.query(
      `SELECT id FROM brand_email_templates WHERE hotel_id = $1 AND template_type = $2`,
      [hotelId || null, data.template_type]
    );

    if (existing.rows.length > 0) {
      const res = await db.query(
        `UPDATE brand_email_templates SET
          template_name = $1, subject = $2, body_html = $3, body_text = $4, variables = $5,
          updated_at = CURRENT_TIMESTAMP
         WHERE id = $6 RETURNING *`,
        [data.template_name, data.subject, data.body_html, data.body_text || null,
         JSON.stringify(data.variables || []), existing.rows[0].id]
      );
      return res.rows[0];
    }

    const res = await db.query(
      `INSERT INTO brand_email_templates (hotel_id, agency_id, template_name, template_type, subject, body_html, body_text, variables)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [hotelId || null, agencyId || null, data.template_name, data.template_type,
       data.subject, data.body_html, data.body_text || null, JSON.stringify(data.variables || [])]
    );
    return res.rows[0];
  }

  static async getWhatsAppTemplate(hotelId: string | undefined, templateType: string) {
    const res = await db.query(
      `SELECT * FROM brand_whatsapp_templates
       WHERE (hotel_id = $1 OR hotel_id IS NULL) AND template_type = $2 AND is_active = TRUE
       ORDER BY hotel_id DESC NULLS LAST LIMIT 1`,
      [hotelId || null, templateType]
    );
    return res.rows[0] || null;
  }

  static async getInvoiceTemplate(hotelId?: string, agencyId?: string) {
    const res = await db.query(
      `SELECT * FROM brand_invoice_templates
       WHERE (hotel_id = $1 OR agency_id = $2) AND is_active = TRUE AND is_default = TRUE
       LIMIT 1`,
      [hotelId || null, agencyId || null]
    );
    return res.rows[0] || null;
  }

  static async generateQRCode(hotelId: string, data: {
    name: string;
    type: string;
    destination_url: string;
    foreground_color?: string;
    background_color?: string;
    logo_overlay?: boolean;
    size?: number;
    created_by?: string;
  }) {
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=${data.size || 300}x${data.size || 300}&data=${encodeURIComponent(data.destination_url)}&color=${(data.foreground_color || '#000000').replace('#', '')}&bgcolor=${(data.background_color || '#ffffff').replace('#', '')}`;
    const res = await db.query(
      `INSERT INTO brand_qr_codes (hotel_id, name, type, destination_url, foreground_color, background_color, logo_overlay, size, generated_url, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [hotelId, data.name, data.type, data.destination_url,
       data.foreground_color || '#000000', data.background_color || '#ffffff',
       data.logo_overlay ?? true, data.size || 300, qrUrl, data.created_by || null]
    );
    return res.rows[0];
  }

  static async compileBrandCSS(hotelId: string): Promise<string> {
    const branding = await this.getActiveBranding(hotelId);
    if (!branding.theme) return '';

    const { colors, typography, custom_css } = branding.theme;
    let css = ':root {\n';
    if (colors) {
      for (const [key, value] of Object.entries(colors)) {
        css += `  --brand-${key.replace(/_/g, '-')}: ${value};\n`;
      }
    }
    if (typography) {
      css += `  --brand-font-family: ${typography.font_family || 'Inter'};\n`;
      css += `  --brand-heading-font: ${typography.heading_font || 'Inter'};\n`;
      css += `  --brand-base-size: ${typography.base_size || '16px'};\n`;
      css += `  --brand-heading-weight: ${typography.heading_weight || '700'};\n`;
    }
    css += '}\n';

    if (custom_css) {
      css += '\n' + custom_css;
    }

    return css;
  }
}
