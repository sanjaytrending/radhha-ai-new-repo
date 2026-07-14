import { db } from '../db/client';

export class I18nService {
  static async getLanguages() {
    const res = await db.query('SELECT * FROM languages WHERE is_active = TRUE ORDER BY sort_order');
    return res.rows;
  }

  static async getLanguage(code: string) {
    const res = await db.query('SELECT * FROM languages WHERE code = $1', [code]);
    return res.rows[0] || null;
  }

  static async getTranslation(namespace: string, key: string, language: string) {
    const res = await db.query(
      `SELECT * FROM translations WHERE namespace = $1 AND key = $2 AND language_code = $3`,
      [namespace, key, language]
    );
    return res.rows[0] || null;
  }

  static async getTranslations(namespace: string, language: string) {
    const res = await db.query(
      `SELECT key, value FROM translations WHERE namespace = $1 AND language_code = $2`,
      [namespace, language]
    );
    const result: Record<string, string> = {};
    for (const row of res.rows) {
      result[row.key] = row.value;
    }
    return result;
  }

  static async getAllTranslations(language: string) {
    const res = await db.query(
      `SELECT namespace, key, value FROM translations WHERE language_code = $1`,
      [language]
    );
    const result: Record<string, Record<string, string>> = {};
    for (const row of res.rows) {
      if (!result[row.namespace]) result[row.namespace] = {};
      result[row.namespace][row.key] = row.value;
    }
    return result;
  }

  static async upsertTranslation(data: {
    namespace: string;
    key: string;
    language_code: string;
    value: string;
    context?: string;
    is_auto_translated?: boolean;
  }) {
    const res = await db.query(
      `INSERT INTO translations (namespace, key, language_code, value, context, is_auto_translated)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (namespace, key, language_code) DO UPDATE SET
         value = $4,
         context = COALESCE($5, translations.context),
         is_auto_translated = $6,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [data.namespace, data.key, data.language_code, data.value,
       data.context || null, data.is_auto_translated || false]
    );
    return res.rows[0];
  }

  static async bulkUpsertTranslations(translations: Array<{
    namespace: string;
    key: string;
    language_code: string;
    value: string;
  }>) {
    for (const t of translations) {
      await this.upsertTranslation(t);
    }
    return { count: translations.length };
  }

  static async getPreferences(hotelId?: string, userId?: string) {
    if (userId) {
      const res = await db.query(
        'SELECT * FROM language_preferences WHERE user_id = $1',
        [userId]
      );
      return res.rows[0] || null;
    }
    if (hotelId) {
      const res = await db.query(
        'SELECT * FROM language_preferences WHERE hotel_id = $1',
        [hotelId]
      );
      return res.rows[0] || null;
    }
    return null;
  }

  static async upsertPreferences(hotelId: string | undefined, userId: string | undefined, data: {
    default_language: string;
    supported_languages?: string[];
    auto_detect?: boolean;
  }) {
    if (userId) {
      const res = await db.query(
        `INSERT INTO language_preferences (user_id, default_language, supported_languages, auto_detect)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO UPDATE SET
           default_language = $2,
           supported_languages = COALESCE($3, language_preferences.supported_languages),
           auto_detect = COALESCE($4, language_preferences.auto_detect),
           updated_at = CURRENT_TIMESTAMP
         RETURNING *`,
        [userId, data.default_language, JSON.stringify(data.supported_languages || ['en']), data.auto_detect ?? true]
      );
      return res.rows[0];
    }
    if (hotelId) {
      const res = await db.query(
        `INSERT INTO language_preferences (hotel_id, default_language, supported_languages, auto_detect)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (hotel_id) DO UPDATE SET
           default_language = $2,
           supported_languages = COALESCE($3, language_preferences.supported_languages),
           auto_detect = COALESCE($4, language_preferences.auto_detect),
           updated_at = CURRENT_TIMESTAMP
         RETURNING *`,
        [hotelId, data.default_language, JSON.stringify(data.supported_languages || ['en']), data.auto_detect ?? true]
      );
      return res.rows[0];
    }
    return null;
  }

  static detectLanguage(text: string): string {
    const langPatterns: Record<string, RegExp> = {
      ar: /[\u0600-\u06FF]/,
      hi: /[\u0900-\u097F]/,
      ja: /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/,
      zh: /[\u4E00-\u9FFF]/,
      ru: /[\u0400-\u04FF]/,
    };

    for (const [code, pattern] of Object.entries(langPatterns)) {
      if (pattern.test(text)) return code;
    }
    return 'en';
  }
}
