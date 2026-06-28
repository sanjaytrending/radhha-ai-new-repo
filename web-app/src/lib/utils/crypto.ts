// File removed: All encryption now consolidated in src/lib/security/secrets.ts.
// decryptSecret() handles both legacy 4-part format (previously produced by this file)
// and the versioned 5-part format. The single caller (whatsapp/api.ts) has been migrated
// to import from security/secrets.ts.
//
// Migration verified: decryptSecret supports legacy format via parts.length === 4 code path.
// See: EVIDENCE_BASED_DEAD_CODE_AUDIT.md section 2.1 for evidence.
