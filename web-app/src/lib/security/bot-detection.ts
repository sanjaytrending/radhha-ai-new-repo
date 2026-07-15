function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

interface BotDetectionResult {
  isBot: boolean;
  isSuspicious: boolean;
  score: number;
  reasons: string[];
}

const KNOWN_BOT_UA_PATTERNS = [
  /googlebot/i, /bingbot/i, /slurp/i, /duckduckbot/i, /baiduspider/i,
  /yandexbot/i, /facebookexternalhit/i, /facebot/i, /twitterbot/i,
  /rogerbot/i, /linkedinbot/i, /embedly/i, /quora\s+link/i,
  /showyoubot/i, /outbrain/i, /pinterest/i, /slackbot/i, /vkshare/i,
  /w3c_validator/i, /redditbot/i, /applebot/i, /whatsapp/i,
  /flipboard/i, /tumblr/i, /bitlybot/i, /semrush/i, /ahrefsbot/i,
  /dotbot/i, /mj12bot/i, /crawler/i, /spider/i, /scanner/i,
];

const SUSPICIOUS_UA_PATTERNS = [
  /curl\//i, /wget/i, /python-requests/i, /python-urllib/i,
  /go-http-client/i, /java\/[\d.]+/i, /libwww-perl/i, /perl/i,
  /ruby/i, /php\/[\d.]+/i, /httpie/i, /axios/i, /node-fetch/i,
  /postman/i, /insomnia/i, /scrapy/i, /^$/, /^[\s]*$/,
  /powershell/i, /nmap/i, /sqlmap/i, /nikto/i, /masscan/i,
];

export function analyzeUserAgent(userAgent: string): BotDetectionResult {
  const reasons: string[] = [];
  let score = 0;

  if (!userAgent || userAgent.trim().length === 0) {
    reasons.push('Empty or missing User-Agent');
    score += 40;
    return { isBot: false, isSuspicious: true, score: Math.min(100, score), reasons };
  }

  if (userAgent.length > 500) {
    reasons.push('Excessively long User-Agent');
    score += 20;
  }

  for (const pattern of KNOWN_BOT_UA_PATTERNS) {
    if (pattern.test(userAgent)) {
      reasons.push(`Known crawler/bot: ${pattern}`);
      score += 15;
    }
  }

  for (const pattern of SUSPICIOUS_UA_PATTERNS) {
    if (pattern.test(userAgent)) {
      reasons.push(`Suspicious client: ${pattern}`);
      score += 35;
    }
  }

  if (!/Mozilla/i.test(userAgent)) {
    score += 15;
    reasons.push('Non-Mozilla User-Agent');
  }

  const browserPatterns = [/Chrome/i, /Firefox/i, /Safari/i, /Edge/i, /Opera/i];
  if (!browserPatterns.some(p => p.test(userAgent)) && score < 30) {
    score += 10;
    reasons.push('No recognizable browser signature');
  }

  const headlessPatterns = [/Headless/i, /PhantomJS/i, /Selenium/i, /Puppeteer/i, /Playwright/i];
  for (const pattern of headlessPatterns) {
    if (pattern.test(userAgent)) {
      reasons.push(`Headless browser detected: ${pattern}`);
      score += 25;
    }
  }

  return {
    isBot: score >= 50,
    isSuspicious: score >= 25,
    score: Math.min(100, score),
    reasons,
  };
}

export function checkRequestPattern(
  ip: string,
  path: string,
  method: string
): { isAbusive: boolean; reason?: string } {
  const suspiciousPaths = [
    '/admin', '/wp-admin', '/wp-login', '/.env', '/.git',
    '/api/admin', '/api/debug', '/api/test', '/api/internal',
    '/phpmyadmin', '/sqlite', '/backup',
  ];

  for (const sp of suspiciousPaths) {
    if (path.toLowerCase().startsWith(sp)) {
      return { isAbusive: true, reason: `Targeted restricted path: ${sp}` };
    }
  }

  const methodOverride = path.includes('_method=') || path.includes('X-HTTP-Method-Override');
  if (methodOverride) {
    return { isAbusive: true, reason: 'HTTP method override attempt detected' };
  }

  return { isAbusive: false };
}

export async function checkReputation(
  ip: string,
  hotelId?: string
): Promise<{ isBlocked: boolean; threatScore: number }> {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return { isBlocked: false, threatScore: 0 };
  }
  try {
    const { db } = require('../db/client');
    const result = await db.query(
      `SELECT threat_score, is_blocklisted, total_requests, blocked_requests 
       FROM abuse_reputation 
       WHERE ip_address = $1 
         AND (hotel_id = $2 OR hotel_id IS NULL)
       ORDER BY threat_score DESC 
       LIMIT 1`,
      [ip, hotelId || null]
    );

    if (result.rowCount && result.rowCount > 0) {
      const rep = result.rows[0];
      return {
        isBlocked: rep.is_blocklisted || rep.threat_score >= 80,
        threatScore: parseFloat(rep.threat_score) || 0,
      };
    }
  } catch {
    // Fail open for reputation lookup
  }

  return { isBlocked: false, threatScore: 0 };
}

export async function updateReputation(
  ip: string,
  wasBlocked: boolean,
  isSuspicious: boolean,
  hotelId?: string
): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return;
  }
  try {
    const scoreDelta = wasBlocked ? 10 : isSuspicious ? 3 : -1;
    const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

    const { db } = require('../db/client');
    await db.query(
      `INSERT INTO abuse_reputation (ip_address, hotel_id, threat_score, total_requests, blocked_requests, suspicious_requests)
       VALUES ($1, $2, $3, 1, $4, $5)
       ON CONFLICT (ip_address, COALESCE(hotel_id, '00000000-0000-0000-0000-000000000000')) 
       DO UPDATE SET
         threat_score = GREATEST(0, LEAST(100, abuse_reputation.threat_score + $6)),
         total_requests = abuse_reputation.total_requests + 1,
         blocked_requests = abuse_reputation.blocked_requests + $7,
         suspicious_requests = abuse_reputation.suspicious_requests + $8,
         last_seen_at = CURRENT_TIMESTAMP,
         last_blocked_at = CASE WHEN $9 THEN CURRENT_TIMESTAMP ELSE abuse_reputation.last_blocked_at END,
         is_blocklisted = CASE WHEN abuse_reputation.threat_score >= 80 THEN TRUE ELSE FALSE END`,
      [
        ip,
        hotelId || null,
        clamp(scoreDelta * 5, 0, 100),
        wasBlocked ? 1 : 0,
        isSuspicious ? 1 : 0,
        scoreDelta,
        wasBlocked ? 1 : 0,
        isSuspicious ? 1 : 0,
        wasBlocked,
      ]
    );
  } catch {
    // Non-critical: reputation tracking failure should not block requests
  }
}

export function generateCaptchaChallenge(): { challenge: string; answer: string } {
  const a = Math.floor(Math.random() * 10) + 1;
  const b = Math.floor(Math.random() * 10) + 1;
  const ops = ['+', '-'];
  const op = ops[Math.floor(Math.random() * ops.length)];
  const answer = op === '+' ? a + b : a - b;
  const challenge = `${a} ${op} ${b}`;
  return { challenge, answer: String(answer) };
}

export function verifyCaptcha(challengeToken: string, answer: string): boolean {
  const expected = process.env[`CAPTCHA_${challengeToken}`];
  if (!expected) return false;
  const match = timingSafeEqual(expected, answer);
  return match;
}
