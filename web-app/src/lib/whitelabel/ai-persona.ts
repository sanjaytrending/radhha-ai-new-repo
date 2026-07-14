import { db } from '../db/client';
import { logger } from '../logger';

export class AIPersonaService {
  static async getPersonas(hotelId?: string, agencyId?: string) {
    if (hotelId) {
      const res = await db.query(
        'SELECT * FROM ai_personas WHERE hotel_id = $1 AND is_active = TRUE ORDER BY is_default DESC, created_at',
        [hotelId]
      );
      return res.rows;
    }
    if (agencyId) {
      const res = await db.query(
        'SELECT * FROM ai_personas WHERE agency_id = $1 AND is_active = TRUE ORDER BY is_default DESC, created_at',
        [agencyId]
      );
      return res.rows;
    }
    return [];
  }

  static async getPersona(id: string) {
    const res = await db.query('SELECT * FROM ai_personas WHERE id = $1', [id]);
    return res.rows[0] || null;
  }

  static async getActivePersona(hotelId: string) {
    const res = await db.query(
      'SELECT * FROM ai_personas WHERE hotel_id = $1 AND is_active = TRUE AND is_default = TRUE LIMIT 1',
      [hotelId]
    );
    if (res.rows.length > 0) return res.rows[0];

    const fallback = await db.query(
      'SELECT * FROM ai_personas WHERE hotel_id = $1 AND is_active = TRUE ORDER BY created_at DESC LIMIT 1',
      [hotelId]
    );
    return fallback.rows[0] || null;
  }

  static async createPersona(hotelId: string | undefined, agencyId: string | undefined, data: {
    name: string;
    display_name?: string;
    avatar_url?: string;
    personality?: string;
    tone?: string;
    greeting_message?: string;
    voice?: string;
    voice_provider?: string;
    language?: string;
    email_signature?: string;
    whatsapp_signature?: string;
    is_default?: boolean;
    created_by?: string;
  }) {
    if (data.is_default) {
      await db.query(
        `UPDATE ai_personas SET is_default = FALSE WHERE hotel_id = $1`,
        [hotelId || null]
      );
    }

    const res = await db.query(
      `INSERT INTO ai_personas (hotel_id, agency_id, name, display_name, avatar_url, personality, tone,
         greeting_message, voice, voice_provider, language, email_signature, whatsapp_signature, is_default, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [
        hotelId || null,
        agencyId || null,
        data.name,
        data.display_name || data.name,
        data.avatar_url || null,
        data.personality || null,
        data.tone || 'professional',
        data.greeting_message || null,
        data.voice || null,
        data.voice_provider || null,
        data.language || 'en',
        data.email_signature || null,
        data.whatsapp_signature || null,
        data.is_default || false,
        data.created_by || null,
      ]
    );
    return res.rows[0];
  }

  static async updatePersona(id: string, data: Partial<PersonaUpdate>) {
    const sets: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (data.is_default) {
      const persona = await this.getPersona(id);
      const scopeId = persona?.hotel_id || persona?.agency_id;
      const scopeCol = persona?.hotel_id ? 'hotel_id' : 'agency_id';
      if (scopeId) {
        const scopeVal = scopeCol === 'hotel_id' ? persona.hotel_id : persona.agency_id;
        if (scopeVal) {
          await db.query(
            `UPDATE ai_personas SET is_default = FALSE WHERE ${scopeCol} = $1`,
            [scopeVal]
          );
        }
      }
    }

    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined && key !== 'id') {
        sets.push(`${key} = $${idx++}`);
        params.push(key === 'config' || key === 'knowledge_base_ids' || key === 'prompt_templates' || key === 'policies' || key === 'escalation_rules'
          ? JSON.stringify(value) : value);
      }
    }
    if (sets.length === 0) return null;

    params.push(id);
    const res = await db.query(
      `UPDATE ai_personas SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = $${idx} RETURNING *`,
      params
    );
    return res.rows[0];
  }

  static async deletePersona(id: string) {
    await db.query('UPDATE ai_personas SET is_active = FALSE WHERE id = $1', [id]);
  }

  static async getPromptTemplates(hotelId: string, category?: string) {
    let query = 'SELECT * FROM ai_prompt_templates WHERE (hotel_id = $1 OR hotel_id IS NULL) AND is_active = TRUE';
    const params: any[] = [hotelId];

    if (category) {
      params.push(category);
      query += ` AND category = $${params.length}`;
    }

    query += ' ORDER BY hotel_id DESC NULLS LAST, version DESC';
    const res = await db.query(query, params);
    return res.rows;
  }

  static async createPromptTemplate(hotelId: string | undefined, agencyId: string | undefined, data: {
    name: string;
    category: string;
    prompt_text: string;
    variables?: string[];
    language?: string;
    created_by?: string;
  }) {
    const versionRes = await db.query(
      `SELECT COALESCE(MAX(version), 0) + 1 as next_version FROM ai_prompt_templates
       WHERE hotel_id = $1 AND name = $2`,
      [hotelId || null, data.name]
    );

    const res = await db.query(
      `INSERT INTO ai_prompt_templates (hotel_id, agency_id, name, category, prompt_text, variables, language, version, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        hotelId || null,
        agencyId || null,
        data.name,
        data.category,
        data.prompt_text,
        JSON.stringify(data.variables || []),
        data.language || 'en',
        versionRes.rows[0].next_version,
        data.created_by || null,
      ]
    );
    return res.rows[0];
  }

  static async getEscalationRules(hotelId: string) {
    const res = await db.query(
      'SELECT * FROM ai_escalation_rules WHERE hotel_id = $1 AND is_active = TRUE ORDER BY priority',
      [hotelId]
    );
    return res.rows;
  }

  static async createEscalationRule(hotelId: string | undefined, agencyId: string | undefined, data: {
    name: string;
    trigger_type: string;
    trigger_config: Record<string, any>;
    target_role?: string;
    target_user_id?: string;
    priority?: string;
    notification_channels?: string[];
    created_by?: string;
  }) {
    const res = await db.query(
      `INSERT INTO ai_escalation_rules (hotel_id, agency_id, name, trigger_type, trigger_config,
         target_role, target_user_id, priority, notification_channels, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        hotelId || null,
        agencyId || null,
        data.name,
        data.trigger_type,
        JSON.stringify(data.trigger_config),
        data.target_role || null,
        data.target_user_id || null,
        data.priority || 'medium',
        JSON.stringify(data.notification_channels || ['dashboard']),
        data.created_by || null,
      ]
    );
    return res.rows[0];
  }

  static async getCompiledPersona(hotelId: string) {
    const persona = await this.getActivePersona(hotelId);
    if (!persona) return null;

    const templates = await this.getPromptTemplates(hotelId);
    const escalationRules = await this.getEscalationRules(hotelId);

    const brandingRes = await db.query(
      `SELECT ba.file_url, ba.asset_type FROM brand_assets ba
       WHERE ba.hotel_id = $1 AND ba.asset_type IN ('logo', 'whatsapp_logo') AND ba.is_active = TRUE`,
      [hotelId]
    );

    const hotelRes = await db.query(
      'SELECT name, branding, ai_config, white_label_config FROM hotels WHERE id = $1',
      [hotelId]
    );

    return {
      persona: {
        name: persona.display_name || persona.name,
        tone: persona.tone,
        greeting: persona.greeting_message,
        personality: persona.personality,
        voice: persona.voice,
        avatar: persona.avatar_url,
        email_signature: persona.email_signature,
        whatsapp_signature: persona.whatsapp_signature,
      },
      templates: templates.reduce((acc: any, t: any) => {
        if (!acc[t.category]) acc[t.category] = [];
        acc[t.category].push({ name: t.name, text: t.prompt_text, variables: t.variables });
        return acc;
      }, {}),
      escalation_rules: escalationRules,
      branding: brandingRes.rows.reduce((acc: any, a: any) => {
        acc[a.asset_type] = a.file_url;
        return acc;
      }, {}),
      hotel: hotelRes.rows[0] || null,
    };
  }
}

interface PersonaUpdate {
  name: string;
  display_name: string;
  avatar_url: string;
  personality: string;
  tone: string;
  greeting_message: string;
  voice: string;
  voice_provider: string;
  language: string;
  knowledge_base_ids: string[];
  prompt_templates: Record<string, any>;
  policies: Record<string, any>;
  escalation_rules: any[];
  email_signature: string;
  whatsapp_signature: string;
  is_default: boolean;
  is_active: boolean;
  config: Record<string, any>;
}
