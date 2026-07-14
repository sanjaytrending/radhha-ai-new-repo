-- Fix get_super_admin_hotels() to match actual subscriptions table schema
-- s.plan_type -> join billing_plans for plan name
-- s.trial_ends_at -> s.trial_end

CREATE OR REPLACE FUNCTION get_super_admin_hotels(
  p_search TEXT, p_plan VARCHAR, p_status VARCHAR, 
  p_limit INT, p_offset INT, p_sort_field VARCHAR, p_sort_order VARCHAR
)
RETURNS TABLE(
  id UUID, name VARCHAR, address TEXT, settings JSONB, status VARCHAR,
  logo_url TEXT, brand_color VARCHAR, timezone VARCHAR,
  current_plan VARCHAR, subscription_status VARCHAR,
  trial_ends_at TIMESTAMPTZ, current_period_start TIMESTAMPTZ, current_period_end TIMESTAMPTZ,
  storage_bytes BIGINT, room_count BIGINT, staff_count BIGINT, ai_tokens_used BIGINT,
  owner_name VARCHAR, owner_email VARCHAR, last_login TIMESTAMPTZ,
  total_count BIGINT
)
SECURITY DEFINER SET row_security = off AS $$
BEGIN
  RETURN QUERY
  WITH hotel_stats AS (
    SELECT 
      h.id,
      h.name,
      h.address,
      h.settings,
      h.status::VARCHAR as calculated_status,
      h.logo_url,
      h.brand_color,
      h.timezone,
      COALESCE(bp.name, bp.plan_code, 'none')::VARCHAR as current_plan,
      s.status::VARCHAR as subscription_status,
      s.trial_end::TIMESTAMPTZ as trial_ends_at,
      s.current_period_start::TIMESTAMPTZ,
      s.current_period_end::TIMESTAMPTZ,
      (SELECT COALESCE(SUM(kd.file_size_bytes), 0)::BIGINT FROM knowledge_documents kd WHERE kd.hotel_id = h.id) as storage_bytes,
      (SELECT COUNT(*)::BIGINT FROM rooms r WHERE r.hotel_id = h.id) as room_count,
      (SELECT COUNT(*)::BIGINT FROM users u WHERE u.hotel_id = h.id) as staff_count,
      (SELECT COALESCE(SUM(al.prompt_tokens + al.completion_tokens), 0)::BIGINT 
       FROM ai_token_logs al 
       WHERE al.hotel_id = h.id AND al.created_at >= COALESCE(s.current_period_start::TIMESTAMPTZ, h.created_at)) as ai_tokens_used,
      (SELECT u.name::VARCHAR FROM users u WHERE u.hotel_id = h.id AND u.role = 'Hotel Admin' ORDER BY u.created_at ASC LIMIT 1) as owner_name,
      (SELECT u.email::VARCHAR FROM users u WHERE u.hotel_id = h.id AND u.role = 'Hotel Admin' ORDER BY u.created_at ASC LIMIT 1) as owner_email,
      (SELECT MAX(u.last_login_at) FROM users u WHERE u.hotel_id = h.id) as last_login
    FROM hotels h
    LEFT JOIN subscriptions s ON h.id = s.hotel_id
    LEFT JOIN billing_plans bp ON bp.id = s.plan_id
  ),
  filtered_hotels AS (
    SELECT * FROM hotel_stats hs
    WHERE 
      (p_search IS NULL OR p_search = '' OR 
        hs.name ILIKE '%' || p_search || '%' OR 
        hs.address ILIKE '%' || p_search || '%' OR 
        hs.owner_name ILIKE '%' || p_search || '%' OR 
        hs.owner_email ILIKE '%' || p_search || '%'
      )
      AND (p_plan IS NULL OR p_plan = '' OR hs.current_plan = p_plan)
      AND (p_status IS NULL OR p_status = '' OR 
        (p_status = 'expired' AND hs.subscription_status = 'expired') OR
        (p_status != 'expired' AND hs.calculated_status = p_status)
      )
  )
  SELECT 
    fh.id, fh.name, fh.address, fh.settings, fh.calculated_status, fh.logo_url, fh.brand_color, fh.timezone,
    fh.current_plan, fh.subscription_status, fh.trial_ends_at, fh.current_period_start, fh.current_period_end,
    fh.storage_bytes, fh.room_count, fh.staff_count, fh.ai_tokens_used, fh.owner_name, fh.owner_email, fh.last_login,
    COUNT(*) OVER() as total_count
  FROM filtered_hotels fh
  ORDER BY 
    CASE WHEN p_sort_order = 'desc' THEN
      CASE 
        WHEN p_sort_field = 'name' THEN fh.name 
        ELSE fh.name
      END
    END DESC,
    CASE WHEN p_sort_order = 'asc' THEN
      CASE 
        WHEN p_sort_field = 'name' THEN fh.name 
        ELSE fh.name
      END
    END ASC
  LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION get_super_admin_hotels(TEXT, VARCHAR, VARCHAR, INT, INT, VARCHAR, VARCHAR) TO radha_app;
