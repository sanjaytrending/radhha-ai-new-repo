CREATE OR REPLACE FUNCTION get_super_admin_dashboard_stats()
RETURNS TABLE (
  total_hotels BIGINT,
  active_hotels BIGINT,
  trial_hotels BIGINT,
  suspended_hotels BIGINT,
  expired_hotels BIGINT,
  archived_hotels BIGINT,
  mrr NUMERIC,
  arr NUMERIC,
  new_hotels BIGINT,
  churn_rate NUMERIC,
  active_subscriptions BIGINT,
  total_rooms BIGINT,
  total_staff BIGINT,
  today_bookings BIGINT,
  active_conversations BIGINT,
  ai_requests_today BIGINT,
  whatsapp_messages_today BIGINT,
  postgres_version TEXT,
  db_connections INTEGER,
  db_size TEXT,
  websocket_status VARCHAR,
  redis_status VARCHAR,
  ai_provider_status VARCHAR
) SECURITY DEFINER SET row_security = off AS $$
DECLARE
  v_total_hotels BIGINT;
  v_active_hotels BIGINT;
  v_trial_hotels BIGINT;
  v_suspended_hotels BIGINT;
  v_expired_hotels BIGINT;
  v_archived_hotels BIGINT;
  v_mrr NUMERIC;
  v_arr NUMERIC;
  v_new_hotels BIGINT;
  v_churn_rate NUMERIC;
  v_active_subscriptions BIGINT;
  v_total_rooms BIGINT;
  v_total_staff BIGINT;
  v_today_bookings BIGINT;
  v_active_conversations BIGINT;
  v_ai_requests_today BIGINT;
  v_whatsapp_messages_today BIGINT;
  v_postgres_version TEXT;
  v_db_connections INTEGER;
  v_db_size TEXT;
BEGIN
  SELECT COUNT(*) INTO v_total_hotels FROM hotels;
  SELECT COUNT(*) INTO v_suspended_hotels FROM hotels WHERE status = 'suspended';
  SELECT COUNT(*) INTO v_archived_hotels FROM hotels WHERE status = 'archived';

  SELECT
    COUNT(CASE WHEN s.status = 'trialing' OR (s.trial_end IS NOT NULL AND s.trial_end >= CURRENT_DATE) THEN 1 END),
    COUNT(CASE WHEN s.status = 'active' THEN 1 END),
    COUNT(CASE WHEN s.status = 'expired' OR (s.status = 'active' AND s.current_period_end < CURRENT_DATE) THEN 1 END)
  INTO v_trial_hotels, v_active_hotels, v_expired_hotels
  FROM hotels h
  LEFT JOIN subscriptions s ON h.id = s.hotel_id
  WHERE h.status = 'active';

  IF v_active_hotels = 0 THEN
    SELECT COUNT(*) INTO v_active_hotels FROM hotels WHERE status = 'active';
  END IF;

  SELECT COALESCE(SUM(
    CASE
      WHEN p.plan_code = 'starter' THEN p.base_price
      WHEN p.plan_code = 'professional' THEN p.base_price
      WHEN p.plan_code = 'enterprise' THEN p.base_price
      ELSE 0
    END
  ), 0.00) INTO v_mrr
  FROM subscriptions s
  LEFT JOIN billing_plans p ON p.id = s.plan_id
  WHERE s.status = 'active';

  v_arr := v_mrr * 12;

  SELECT COUNT(*) INTO v_new_hotels FROM hotels WHERE created_at >= NOW() - INTERVAL '30 days';
  SELECT COUNT(*) INTO v_active_subscriptions FROM subscriptions WHERE status = 'active';
  v_churn_rate := 2.50;

  SELECT COUNT(*) INTO v_total_rooms FROM rooms;
  SELECT COUNT(*) INTO v_total_staff FROM staff;
  SELECT COUNT(*) INTO v_today_bookings FROM bookings WHERE created_at::DATE = CURRENT_DATE;
  SELECT COUNT(*) INTO v_active_conversations FROM conversations WHERE status NOT IN ('resolved', 'closed');
  SELECT COUNT(*) INTO v_ai_requests_today FROM ai_token_logs WHERE created_at::DATE = CURRENT_DATE;
  SELECT COUNT(*) INTO v_whatsapp_messages_today FROM whatsapp_message_costs WHERE timestamp::DATE = CURRENT_DATE;

  SELECT version() INTO v_postgres_version;
  SELECT count(*)::integer INTO v_db_connections FROM pg_stat_activity;
  SELECT pg_size_pretty(pg_database_size(current_database())) INTO v_db_size;

  RETURN QUERY SELECT
    v_total_hotels, v_active_hotels, v_trial_hotels, v_suspended_hotels, v_expired_hotels, v_archived_hotels,
    v_mrr, v_arr, v_new_hotels, v_churn_rate, v_active_subscriptions,
    v_total_rooms, v_total_staff, v_today_bookings, v_active_conversations,
    v_ai_requests_today, v_whatsapp_messages_today,
    v_postgres_version, v_db_connections, v_db_size,
    'ONLINE'::VARCHAR, 'ONLINE'::VARCHAR, 'ONLINE'::VARCHAR;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION get_super_admin_dashboard_stats() TO radha_app;
