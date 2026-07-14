export type AgencyStatus = 'active' | 'suspended' | 'archived' | 'pending';
export type SubscriptionTier = 'starter' | 'growth' | 'enterprise' | 'custom';
export type BillingCycle = 'monthly' | 'annual' | 'quarterly' | 'weekly';
export type RegionCode = 'us' | 'eu' | 'uk' | 'in' | 'ae' | 'sg' | 'au';
export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'INR' | 'AED' | 'SGD' | 'AUD' | 'CAD' | 'JPY';
export type LanguageCode = 'en' | 'hi' | 'ar' | 'fr' | 'de' | 'es' | 'it' | 'ja' | 'zh' | 'pt';
export type DomainType = 'primary' | 'wildcard' | 'subdomain' | 'redirect';
export type HotelStatus = 'active' | 'suspended' | 'archived' | 'provisioning';

export interface Agency {
  id: string;
  name: string;
  slug: string;
  legal_name?: string;
  registration_number?: string;
  tax_id?: string;
  email: string;
  phone?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  postal_code?: string;
  region?: RegionCode;
  status: AgencyStatus;
  subscription_tier: SubscriptionTier;
  max_hotels: number;
  max_staff: number;
  white_label_enabled: boolean;
  custom_domain_enabled: boolean;
  api_access_enabled: boolean;
  marketplace_enabled: boolean;
  metadata?: Record<string, any>;
  settings?: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface AgencyTeamMember {
  id: string;
  agency_id: string;
  user_id: string;
  role: 'owner' | 'admin' | 'manager' | 'staff' | 'billing' | 'support';
  permissions?: string[];
  is_active: boolean;
  invited_at?: string;
  joined_at?: string;
  created_at: string;
}

export interface AgencyApiKey {
  id: string;
  agency_id: string;
  name: string;
  key_prefix: string;
  scopes?: string[];
  permissions?: string[];
  rate_limit: number;
  last_used_at?: string;
  expires_at?: string;
  is_active: boolean;
  created_at: string;
}

export interface ProvisioningJob {
  id: string;
  agency_id?: string;
  hotel_id?: string;
  template_id?: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'rolled_back';
  progress: number;
  error_message?: string;
  started_at?: string;
  completed_at?: string;
  metadata?: Record<string, any>;
  created_at: string;
}

export interface ProvisioningTask {
  id: string;
  job_id: string;
  task_name: string;
  task_group: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  progress: number;
  result?: Record<string, any>;
  error_message?: string;
  created_at: string;
}

export interface BrandTheme {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  name: string;
  is_default: boolean;
  is_active: boolean;
  colors: BrandColors;
  typography: BrandTypography;
  sidebar: SidebarConfig;
  dashboard: DashboardConfig;
  loading_screen: LoadingScreenConfig;
  custom_css?: string;
  created_at: string;
  updated_at: string;
}

export interface BrandColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  text_secondary: string;
  success: string;
  warning: string;
  error: string;
  info: string;
}

export interface BrandTypography {
  font_family: string;
  heading_font: string;
  base_size: string;
  heading_weight: string;
}

export interface SidebarConfig {
  collapsed: boolean;
  position: 'left' | 'right';
  variant: 'default' | 'compact' | 'floating';
}

export interface DashboardConfig {
  layout: 'default' | 'compact' | 'wide';
  widgets?: string[];
}

export interface LoadingScreenConfig {
  type: 'spinner' | 'skeleton' | 'brand';
  message?: string;
}

export interface BrandAsset {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  asset_type: 'logo' | 'favicon' | 'og_image' | 'login_bg' | 'email_header' | 'pdf_header' | 'whatsapp_logo' | 'app_icon' | 'splash_screen';
  file_url: string;
  file_type: string;
  file_size?: number;
  width?: number;
  height?: number;
  alt_text?: string;
  is_active: boolean;
  created_at: string;
}

export interface CustomDomain {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  domain: string;
  domain_type: DomainType;
  subdomain_prefix?: string;
  target_url?: string;
  redirect_type?: 'permanent' | 'temporary';
  verification_status: 'pending' | 'verified' | 'failed' | 'expired';
  verification_method?: 'dns_txt' | 'dns_cname' | 'file' | 'email';
  verification_token?: string;
  dns_records?: DnsRecord[];
  ssl_status: 'pending' | 'provisioning' | 'active' | 'expired' | 'failed';
  ssl_provisioned_at?: string;
  ssl_expires_at?: string;
  is_primary: boolean;
  is_active: boolean;
  health_status: 'healthy' | 'degraded' | 'down' | 'unknown';
  created_at: string;
}

export interface DnsRecord {
  type: string;
  name: string;
  value: string;
  ttl?: number;
}

export interface RegionProvider {
  region_code: string;
  provider_type: 'ai' | 'whatsapp' | 'email' | 'storage' | 'database' | 'redis' | 'queue' | 'cdn' | 'payment';
  provider_name: string;
  config?: Record<string, any>;
  is_active: boolean;
  is_default: boolean;
  priority: number;
}

export interface CurrencyPreference {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  base_currency: CurrencyCode;
  display_currency: CurrencyCode;
  invoice_currency: CurrencyCode;
  payment_currency: CurrencyCode;
  auto_convert: boolean;
}

export interface ExchangeRate {
  from_currency: CurrencyCode;
  to_currency: CurrencyCode;
  rate: number;
  source: string;
  fetched_at: string;
}

export interface TaxRule {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  region_code?: string;
  name: string;
  tax_type: 'gst' | 'vat' | 'sales_tax' | 'service_tax' | 'luxury_tax' | 'tourism_tax' | 'custom';
  rate: number;
  is_percentage: boolean;
  applies_to: string[];
  is_active: boolean;
}

export interface LanguagePreference {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  user_id?: string;
  default_language: LanguageCode;
  supported_languages: LanguageCode[];
  auto_detect: boolean;
}

export interface Translation {
  namespace: string;
  key: string;
  language_code: LanguageCode;
  value: string;
  context?: string;
  is_auto_translated: boolean;
}

export interface RoleDefinition {
  id: string;
  name: string;
  slug: string;
  description?: string;
  role_type: 'platform' | 'agency' | 'hotel' | 'custom';
  level: number;
  parent_role_id?: string;
  is_system: boolean;
  is_default: boolean;
}

export interface RolePermission {
  role_slug: string;
  resource: string;
  action: string;
  conditions?: Record<string, any>;
  effect: 'allow' | 'deny';
  priority: number;
}

export interface PermissionOverride {
  id: string;
  user_id: string;
  resource: string;
  action: string;
  effect: 'allow' | 'deny';
  hotel_id?: string;
  agency_id?: string;
  expires_at?: string;
}

export interface AIPersona {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  name: string;
  display_name?: string;
  avatar_url?: string;
  personality?: string;
  tone: 'professional' | 'friendly' | 'luxury' | 'casual' | 'formal' | 'playful' | 'empathetic' | 'custom';
  greeting_message?: string;
  voice?: string;
  voice_provider?: string;
  language: string;
  knowledge_base_ids?: string[];
  prompt_templates?: Record<string, any>;
  policies?: Record<string, any>;
  escalation_rules?: EscalationRule[];
  email_signature?: string;
  whatsapp_signature?: string;
  is_default: boolean;
  is_active: boolean;
  config?: Record<string, any>;
}

export interface EscalationRule {
  trigger_type: 'keyword' | 'sentiment' | 'intent' | 'repeat_question' | 'timeout' | 'booking_value' | 'guest_tier';
  trigger_config: Record<string, any>;
  target_role?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  notification_channels: string[];
}

export interface MarketplaceItem {
  id: string;
  name: string;
  slug: string;
  description?: string;
  category: 'plugin' | 'theme' | 'workflow' | 'prompt' | 'campaign' | 'revenue_template' | 'crm_template' | 'report' | 'integration';
  publisher_name?: string;
  version: string;
  price: number;
  currency: string;
  is_free: boolean;
  is_verified: boolean;
  permissions_required?: string[];
  screenshots?: string[];
  icon_url?: string;
  documentation_url?: string;
  download_count: number;
  rating: number;
}

export interface MarketplaceInstallation {
  id: string;
  item_id: string;
  hotel_id?: string;
  agency_id?: string;
  installed_version: string;
  status: 'installed' | 'active' | 'disabled' | 'uninstalled';
  config?: Record<string, any>;
}

export interface ApiClient {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  name: string;
  client_id: string;
  type: 'public' | 'confidential' | 'internal';
  scopes: string[];
  permissions: string[];
  rate_limit: number;
  rate_limit_interval: 'second' | 'minute' | 'hour' | 'day';
  redirect_uris?: string[];
  allowed_origins?: string[];
  webhook_url?: string;
  is_active: boolean;
  expires_at?: string;
}

export interface WebhookEndpoint {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  url: string;
  events: string[];
  retry_count: number;
  timeout_seconds: number;
  is_active: boolean;
  last_triggered_at?: string;
  last_success_at?: string;
}

export interface BillingPlan {
  id: string;
  plan_code: string;
  name: string;
  description?: string;
  category: 'agency' | 'hotel' | 'addon' | 'custom';
  billing_cycle: BillingCycle;
  base_price: number;
  currency: string;
  features?: string[];
  limits?: Record<string, any>;
  is_active: boolean;
}

export interface Subscription {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  plan_id?: string;
  status: 'active' | 'past_due' | 'canceled' | 'expired' | 'trialing' | 'suspended';
  current_period_start: string;
  current_period_end: string;
  trial_end?: string;
  canceled_at?: string;
  auto_renew: boolean;
  grace_period_end?: string;
}

export interface LicenseKey {
  id: string;
  license_key: string;
  hotel_id?: string;
  agency_id?: string;
  status: 'active' | 'expired' | 'revoked' | 'suspended';
  issued_at: string;
  expires_at?: string;
  activation_count: number;
  max_activations: number;
}

export interface Invoice {
  id: string;
  hotel_id?: string;
  agency_id?: string;
  subscription_id?: string;
  invoice_number: string;
  status: 'draft' | 'pending' | 'paid' | 'overdue' | 'cancelled' | 'refunded' | 'void';
  currency: CurrencyCode;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  amount_paid: number;
  due_date?: string;
  paid_at?: string;
  line_items?: InvoiceLineItem[];
  pdf_url?: string;
}

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unit_price: number;
  amount: number;
  type?: string;
}

export interface ConsentRecord {
  id: string;
  hotel_id?: string;
  guest_id?: string;
  consent_type: 'terms' | 'privacy' | 'marketing' | 'data_processing' | 'cookies' | 'whatsapp' | 'email';
  granted: boolean;
  ip_address?: string;
  consent_version?: string;
  granted_at: string;
  revoked_at?: string;
}

export interface PrivacyRequest {
  id: string;
  hotel_id?: string;
  request_type: 'access' | 'rectification' | 'erasure' | 'restrict' | 'portability';
  status: 'pending' | 'processing' | 'completed' | 'rejected';
  created_at: string;
}

export interface MonitorAlert {
  id: string;
  alert_name: string;
  alert_type: 'threshold' | 'anomaly' | 'heartbeat';
  severity: 'info' | 'warning' | 'critical' | 'emergency';
  metric_name?: string;
  metric_value?: number;
  threshold_value?: number;
  message?: string;
  status: 'firing' | 'acknowledged' | 'resolved' | 'silenced';
  created_at: string;
}

export interface Incident {
  id: string;
  title: string;
  description?: string;
  severity: 'minor' | 'major' | 'critical' | 'emergency';
  status: 'investigating' | 'identified' | 'monitoring' | 'resolved' | 'postmortem';
  component?: string;
  root_cause?: string;
  detected_at: string;
  resolved_at?: string;
}
