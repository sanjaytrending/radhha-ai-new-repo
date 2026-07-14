export interface RateLimitRule {
  key: string;
  limit: number;
  windowSeconds: number;
  description: string;
}

export const RATE_LIMIT_RULES: Record<string, RateLimitRule> = {
  // Auth endpoints
  login: { key: 'login', limit: 10, windowSeconds: 60, description: 'Login attempts per IP per minute' },
  mfa: { key: 'mfa', limit: 5, windowSeconds: 300, description: 'MFA verification attempts per IP per 5 minutes' },
  passwordReset: { key: 'password_reset', limit: 3, windowSeconds: 3600, description: 'Password reset requests per IP per hour' },
  signup: { key: 'signup', limit: 3, windowSeconds: 3600, description: 'Account creation per IP per hour' },

  // Booking endpoints
  bookingCreate: { key: 'booking:create', limit: 30, windowSeconds: 60, description: 'Booking creation per hotel per minute' },
  bookingSearch: { key: 'booking:search', limit: 100, windowSeconds: 60, description: 'Booking searches per hotel per minute' },
  bookingCancel: { key: 'booking:cancel', limit: 20, windowSeconds: 60, description: 'Booking cancellations per hotel per minute' },

  // AI endpoints
  aiChat: { key: 'ai:chat', limit: 30, windowSeconds: 60, description: 'AI chat messages per hotel per minute' },
  aiTest: { key: 'ai:test', limit: 10, windowSeconds: 60, description: 'AI test requests per hotel per minute' },
  aiSearch: { key: 'ai:search', limit: 20, windowSeconds: 60, description: 'AI knowledge search per hotel per minute' },

  // API endpoints
  generalApi: { key: 'api:general', limit: 200, windowSeconds: 60, description: 'General API requests per hotel per minute' },
  analytics: { key: 'api:analytics', limit: 30, windowSeconds: 60, description: 'Analytics queries per hotel per minute' },

  // File upload
  fileUpload: { key: 'upload:file', limit: 20, windowSeconds: 60, description: 'File uploads per hotel per minute' },
  knowledgeUpload: { key: 'upload:knowledge', limit: 10, windowSeconds: 60, description: 'Knowledge document uploads per hotel per minute' },

  // Chat endpoints
  chatMessage: { key: 'chat:message', limit: 60, windowSeconds: 60, description: 'Chat messages per guest per minute' },
  conversationList: { key: 'chat:list', limit: 30, windowSeconds: 60, description: 'Conversation list requests per hotel per minute' },

  // WhatsApp
  whatsappWebhook: { key: 'whatsapp:webhook', limit: 60, windowSeconds: 60, description: 'WhatsApp webhook requests per IP per minute' },
  whatsappTemplate: { key: 'whatsapp:template', limit: 30, windowSeconds: 60, description: 'WhatsApp template operations per hotel per minute' },

  // Channel manager / OTA
  channelSync: { key: 'channel:sync', limit: 10, windowSeconds: 60, description: 'Channel sync triggers per hotel per minute' },
  channelWebhook: { key: 'channel:webhook', limit: 60, windowSeconds: 60, description: 'Channel webhook requests per IP per minute' },

  // Campaigns
  campaignCreate: { key: 'campaign:create', limit: 5, windowSeconds: 60, description: 'Campaign creation per hotel per minute' },
  campaignSend: { key: 'campaign:send', limit: 2, windowSeconds: 60, description: 'Campaign send triggers per hotel per minute' },

  // Super admin
  superAdmin: { key: 'super:admin', limit: 100, windowSeconds: 60, description: 'Super admin operations per minute' },
};

export function getRateLimitKey(rule: RateLimitRule, identifier: string): string {
  return `${rule.key}:${identifier}`;
}

export function getHotelRateLimitKey(rule: RateLimitRule, hotelId: string): string {
  return `${rule.key}:hotel:${hotelId}`;
}

export function getIpRateLimitKey(rule: RateLimitRule, ip: string): string {
  return `${rule.key}:ip:${ip}`;
}

export function getUserRateLimitKey(rule: RateLimitRule, userId: string): string {
  return `${rule.key}:user:${userId}`;
}
