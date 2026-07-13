-- Radha AI -- Phase 7 Enterprise Operations Platform
-- Migration 060: Housekeeping, Maintenance, Laundry, Lost & Found, Restaurant POS,
-- Spa & Wellness, Airport Transfers, Vehicle Management, Task Management,
-- Staff Scheduling, Shift Management, Incident Reporting, Asset Tracking
--
-- Requires 059_phase7_automation_platform.sql to be applied first.
-- All tables have RLS with tenant isolation.

BEGIN;

-- ============================================================================
-- MODULE 7C -- Laundry Management
-- ============================================================================
CREATE TABLE IF NOT EXISTS laundry_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
  room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  request_type VARCHAR(50) NOT NULL CHECK (request_type IN ('guest_laundry','hotel_linen','uniform')),
  service_type VARCHAR(50) NOT NULL CHECK (service_type IN ('wash','dry_clean','iron','wash_fold','dry','full_service')),
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','collected','in_laundry','drying','ironing','packed','delivered','cancelled')),
  items JSONB DEFAULT '[]'::jsonb,
  total_items INT DEFAULT 0,
  special_instructions TEXT,
  pickup_location VARCHAR(255),
  delivery_location VARCHAR(255),
  requested_at TIMESTAMPTZ DEFAULT NOW(),
  collected_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  assigned_to UUID REFERENCES users(id),
  total_cost DECIMAL(10,2) DEFAULT 0,
  vendor_id VARCHAR(255),
  internal_laundry BOOLEAN DEFAULT true,
  notes TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS laundry_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  item_name VARCHAR(255) NOT NULL,
  item_type VARCHAR(50) NOT NULL CHECK (item_type IN ('bedsheet','pillow_cover','blanket','towel','uniform','curtain','bathrobe','other')),
  total_quantity INT DEFAULT 0,
  clean_quantity INT DEFAULT 0,
  dirty_quantity INT DEFAULT 0,
  damaged_quantity INT DEFAULT 0,
  lost_quantity INT DEFAULT 0,
  reorder_level INT DEFAULT 10,
  unit_cost DECIMAL(10,2) DEFAULT 0,
  vendor VARCHAR(255),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(hotel_id, item_name)
);

CREATE INDEX idx_laundry_requests_hotel ON laundry_requests(hotel_id);
CREATE INDEX idx_laundry_requests_status ON laundry_requests(status);
CREATE INDEX idx_laundry_inventory_hotel ON laundry_inventory(hotel_id);

-- ============================================================================
-- MODULE 7D -- Lost & Found
-- ============================================================================
CREATE TABLE IF NOT EXISTS lost_found_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  item_name VARCHAR(255) NOT NULL,
  category VARCHAR(100) NOT NULL CHECK (category IN ('electronics','clothing','jewelry','documents','bags','keys','accessories','toiletries','other')),
  description TEXT,
  photos JSONB DEFAULT '[]'::jsonb,
  found_location VARCHAR(255),
  room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
  found_by UUID REFERENCES users(id),
  storage_location VARCHAR(255),
  status VARCHAR(50) DEFAULT 'found' CHECK (status IN ('found','stored','contacted','returned','archived','disposed')),
  contact_made_at TIMESTAMPTZ,
  returned_at TIMESTAMPTZ,
  returned_to_name VARCHAR(255),
  returned_to_phone VARCHAR(50),
  proof_of_return TEXT,
  signature TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_lost_found_hotel ON lost_found_items(hotel_id);
CREATE INDEX idx_lost_found_status ON lost_found_items(status);
CREATE INDEX idx_lost_found_category ON lost_found_items(category);

-- ============================================================================
-- MODULE 7E -- Restaurant POS
-- ============================================================================
CREATE TABLE IF NOT EXISTS restaurant_menus (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  category VARCHAR(100) NOT NULL CHECK (category IN ('restaurant','bar','coffee_shop','room_service','mini_bar','breakfast','all_day_dining')),
  is_active BOOLEAN DEFAULT true,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  menu_id UUID REFERENCES restaurant_menus(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  price DECIMAL(10,2) NOT NULL,
  currency VARCHAR(3) DEFAULT 'USD',
  category VARCHAR(100),
  modifiers JSONB DEFAULT '[]'::jsonb,
  is_available BOOLEAN DEFAULT true,
  is_taxable BOOLEAN DEFAULT true,
  tax_percentage DECIMAL(5,2) DEFAULT 0,
  image_url TEXT,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurant_tables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  table_number VARCHAR(50) NOT NULL,
  capacity INT NOT NULL,
  section VARCHAR(100),
  status VARCHAR(50) DEFAULT 'available' CHECK (status IN ('available','reserved','occupied','cleaning','maintenance')),
  min_cover INT DEFAULT 1,
  max_cover INT DEFAULT 10,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(hotel_id, table_number)
);

CREATE TABLE IF NOT EXISTS restaurant_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  table_id UUID REFERENCES restaurant_tables(id) ON DELETE SET NULL,
  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  order_type VARCHAR(50) NOT NULL CHECK (order_type IN ('dine_in','takeaway','room_service','mini_bar','delivery')),
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','confirmed','preparing','ready','served','completed','cancelled','refunded')),
  items JSONB DEFAULT '[]'::jsonb,
  subtotal DECIMAL(10,2) DEFAULT 0,
  tax_amount DECIMAL(10,2) DEFAULT 0,
  service_charge DECIMAL(10,2) DEFAULT 0,
  discount_amount DECIMAL(10,2) DEFAULT 0,
  total_amount DECIMAL(10,2) DEFAULT 0,
  payment_status VARCHAR(50) DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','partially_paid','refunded')),
  payment_method VARCHAR(50),
  notes TEXT,
  served_by UUID REFERENCES users(id),
  room_number VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurant_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  table_id UUID REFERENCES restaurant_tables(id) ON DELETE SET NULL,
  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
  guest_name VARCHAR(255) NOT NULL,
  guest_phone VARCHAR(50),
  party_size INT NOT NULL,
  reservation_date DATE NOT NULL,
  reservation_time TIME NOT NULL,
  duration_minutes INT DEFAULT 90,
  status VARCHAR(50) DEFAULT 'confirmed' CHECK (status IN ('pending','confirmed','seated','completed','cancelled','no_show')),
  special_requests TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_restaurant_menus_hotel ON restaurant_menus(hotel_id);
CREATE INDEX idx_menu_items_menu ON menu_items(menu_id);
CREATE INDEX idx_restaurant_tables_hotel ON restaurant_tables(hotel_id);
CREATE INDEX idx_restaurant_orders_hotel ON restaurant_orders(hotel_id);
CREATE INDEX idx_restaurant_orders_status ON restaurant_orders(status);
CREATE INDEX idx_restaurant_reservations_hotel ON restaurant_reservations(hotel_id);
CREATE INDEX idx_restaurant_reservations_date ON restaurant_reservations(reservation_date);

-- ============================================================================
-- MODULE 7F -- Spa & Wellness
-- ============================================================================
CREATE TABLE IF NOT EXISTS spa_treatments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  category VARCHAR(100) CHECK (category IN ('massage','facial','body_treatment','salon','manicure','pedicure','wellness','class')),
  duration_minutes INT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS spa_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  treatment_id UUID REFERENCES spa_treatments(id) ON DELETE SET NULL,
  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
  therapist_id UUID REFERENCES users(id) ON DELETE SET NULL,
  appointment_date DATE NOT NULL,
  appointment_time TIME NOT NULL,
  duration_minutes INT NOT NULL,
  status VARCHAR(50) DEFAULT 'confirmed' CHECK (status IN ('pending','confirmed','in_progress','completed','cancelled','no_show')),
  room_number VARCHAR(50),
  notes TEXT,
  total_amount DECIMAL(10,2) DEFAULT 0,
  payment_status VARCHAR(50) DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','room_charge','complimentary')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS spa_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  guest_id UUID REFERENCES guests(id) ON DELETE CASCADE,
  membership_type VARCHAR(100) NOT NULL,
  sessions_total INT DEFAULT 0,
  sessions_used INT DEFAULT 0,
  valid_from DATE NOT NULL,
  valid_until DATE NOT NULL,
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','expired','cancelled')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_spa_treatments_hotel ON spa_treatments(hotel_id);
CREATE INDEX idx_spa_appointments_hotel ON spa_appointments(hotel_id);
CREATE INDEX idx_spa_appointments_date ON spa_appointments(appointment_date);
CREATE INDEX idx_spa_memberships_guest ON spa_memberships(guest_id);

-- ============================================================================
-- MODULE 7G -- Airport Transfers
-- ============================================================================
CREATE TABLE IF NOT EXISTS airport_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
  transfer_type VARCHAR(50) NOT NULL CHECK (transfer_type IN ('pickup','drop','taxi','shuttle')),
  status VARCHAR(50) DEFAULT 'scheduled' CHECK (status IN ('scheduled','driver_assigned','vehicle_assigned','en_route','guest_picked_up','completed','cancelled','delayed')),
  flight_number VARCHAR(50),
  airline VARCHAR(100),
  arrival_time TIMESTAMPTZ,
  departure_time TIMESTAMPTZ,
  eta TIMESTAMPTZ,
  actual_pickup_time TIMESTAMPTZ,
  driver_id UUID REFERENCES users(id),
  vehicle_id UUID,
  pickup_location VARCHAR(255) DEFAULT 'Airport',
  dropoff_location VARCHAR(255),
  passenger_count INT DEFAULT 1,
  luggage_count INT DEFAULT 1,
  special_requirements TEXT,
  notes TEXT,
  guest_notified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_airport_transfers_hotel ON airport_transfers(hotel_id);
CREATE INDEX idx_airport_transfers_status ON airport_transfers(status);
CREATE INDEX idx_airport_transfers_date ON airport_transfers(arrival_time);

-- ============================================================================
-- MODULE 7H -- Vehicle Management
-- ============================================================================
CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  vehicle_name VARCHAR(255) NOT NULL,
  make VARCHAR(100),
  model VARCHAR(100),
  year INT,
  license_plate VARCHAR(50) NOT NULL,
  vin VARCHAR(50),
  vehicle_type VARCHAR(50) CHECK (vehicle_type IN ('sedan','suv','van','bus','shuttle','luxury','electric')),
  capacity INT DEFAULT 4,
  color VARCHAR(50),
  status VARCHAR(50) DEFAULT 'available' CHECK (status IN ('available','in_use','maintenance','out_of_service')),
  fuel_type VARCHAR(50) CHECK (fuel_type IN ('petrol','diesel','electric','hybrid','cng')),
  insurance_expiry DATE,
  registration_expiry DATE,
  last_service_date DATE,
  next_service_due DATE,
  mileage_km INT DEFAULT 0,
  purchase_date DATE,
  purchase_price DECIMAL(12,2),
  current_value DECIMAL(12,2),
  vendor VARCHAR(255),
  notes TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  vehicle_id UUID REFERENCES vehicles(id) ON DELETE CASCADE,
  driver_id UUID REFERENCES users(id) ON DELETE SET NULL,
  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
  booking_type VARCHAR(50) CHECK (booking_type IN ('guest_transfer','staff_duty','hotel_errand','maintenance','other')),
  status VARCHAR(50) DEFAULT 'scheduled' CHECK (status IN ('scheduled','in_progress','completed','cancelled')),
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ,
  pickup_location TEXT,
  dropoff_location TEXT,
  distance_km DECIMAL(10,2),
  fuel_used_litres DECIMAL(10,2),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  vehicle_id UUID REFERENCES vehicles(id) ON DELETE CASCADE,
  expense_type VARCHAR(50) CHECK (expense_type IN ('fuel','maintenance','insurance','repair','parking','toll','cleaning','other')),
  amount DECIMAL(10,2) NOT NULL,
  description TEXT,
  receipt_url TEXT,
  odometer_km INT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_vehicles_hotel ON vehicles(hotel_id);
CREATE INDEX idx_vehicle_bookings_hotel ON vehicle_bookings(hotel_id);
CREATE INDEX idx_vehicle_bookings_status ON vehicle_bookings(status);
CREATE INDEX idx_vehicle_expenses_vehicle ON vehicle_expenses(vehicle_id);

-- ============================================================================
-- MODULE 7I -- Task Management
-- ============================================================================
CREATE TABLE IF NOT EXISTS operations_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  department VARCHAR(100) NOT NULL CHECK (department IN ('housekeeping','maintenance','front_office','restaurant','spa','security','admin','laundry','concierge','management')),
  task_type VARCHAR(100),
  priority VARCHAR(50) DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent','critical')),
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','assigned','accepted','in_progress','completed','verified','cancelled')),
  assigned_to UUID REFERENCES users(id),
  assigned_by UUID REFERENCES users(id),
  due_date TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  verified_by UUID REFERENCES users(id),
  verified_at TIMESTAMPTZ,
  estimated_duration_minutes INT,
  actual_duration_minutes INT,
  parent_task_id UUID REFERENCES operations_tasks(id) ON DELETE SET NULL,
  dependencies JSONB DEFAULT '[]'::jsonb,
  photos JSONB DEFAULT '[]'::jsonb,
  voice_notes JSONB DEFAULT '[]'::jsonb,
  attachments JSONB DEFAULT '[]'::jsonb,
  comments JSONB DEFAULT '[]'::jsonb,
  location VARCHAR(255),
  is_recurring BOOLEAN DEFAULT false,
  recurring_config JSONB DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_ops_tasks_hotel ON operations_tasks(hotel_id);
CREATE INDEX idx_ops_tasks_status ON operations_tasks(status);
CREATE INDEX idx_ops_tasks_department ON operations_tasks(department);
CREATE INDEX idx_ops_tasks_assigned ON operations_tasks(assigned_to);
CREATE INDEX idx_ops_tasks_due ON operations_tasks(due_date);

-- ============================================================================
-- MODULE 7J -- Staff Scheduling
-- ============================================================================
CREATE TABLE IF NOT EXISTS staff_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  department VARCHAR(100) NOT NULL,
  schedule_type VARCHAR(50) DEFAULT 'weekly' CHECK (schedule_type IN ('weekly','monthly','custom')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  shift_pattern JSONB DEFAULT '[]'::jsonb,
  notes TEXT,
  status VARCHAR(50) DEFAULT 'draft' CHECK (status IN ('draft','published','confirmed','archived')),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  day_of_week INT CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_available BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_leave (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  leave_type VARCHAR(50) CHECK (leave_type IN ('annual','sick','personal','maternity','paternity','bereavement','unpaid','other')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  approved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  skill VARCHAR(100) NOT NULL,
  proficiency VARCHAR(50) DEFAULT 'intermediate' CHECK (proficiency IN ('beginner','intermediate','advanced','expert')),
  certified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(hotel_id, user_id, skill)
);

CREATE INDEX idx_staff_schedules_hotel ON staff_schedules(hotel_id);
CREATE INDEX idx_staff_availability_user ON staff_availability(user_id);
CREATE INDEX idx_staff_leave_hotel ON staff_leave(hotel_id);
CREATE INDEX idx_staff_skills_user ON staff_skills(user_id);

-- ============================================================================
-- MODULE 7K -- Shift Management
-- ============================================================================
CREATE TABLE IF NOT EXISTS shift_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  shift_type VARCHAR(50) CHECK (shift_type IN ('morning','evening','night','custom')),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  break_duration_minutes INT DEFAULT 30,
  color VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  shift_template_id UUID REFERENCES shift_templates(id) ON DELETE SET NULL,
  shift_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  break_duration_minutes INT DEFAULT 30,
  status VARCHAR(50) DEFAULT 'scheduled' CHECK (status IN ('scheduled','clocked_in','on_break','clocked_out','absent','late','cancelled')),
  clock_in_time TIMESTAMPTZ,
  clock_out_time TIMESTAMPTZ,
  break_start TIMESTAMPTZ,
  break_end TIMESTAMPTZ,
  total_hours_worked DECIMAL(5,2),
  overtime_minutes INT DEFAULT 0,
  notes TEXT,
  shift_notes TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shift_handovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  from_shift_id UUID REFERENCES staff_shifts(id) ON DELETE CASCADE,
  to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  handover_notes TEXT NOT NULL,
  pending_items JSONB DEFAULT '[]'::jsonb,
  priority_alerts JSONB DEFAULT '[]'::jsonb,
  completed BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_staff_shifts_hotel ON staff_shifts(hotel_id);
CREATE INDEX idx_staff_shifts_date ON staff_shifts(shift_date);
CREATE INDEX idx_staff_shifts_user ON staff_shifts(user_id);
CREATE INDEX idx_shift_handovers_shift ON shift_handovers(from_shift_id);

-- ============================================================================
-- MODULE 7L -- Incident Reporting
-- ============================================================================
CREATE TABLE IF NOT EXISTS incident_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  incident_type VARCHAR(100) NOT NULL CHECK (incident_type IN ('guest_complaint','security','medical','fire','noise','damage','emergency','theft','accident','other')),
  severity VARCHAR(50) DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical','emergency')),
  status VARCHAR(50) DEFAULT 'reported' CHECK (status IN ('reported','assigned','investigated','resolved','closed')),
  title VARCHAR(500) NOT NULL,
  description TEXT,
  location VARCHAR(255),
  room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
  reported_by UUID REFERENCES users(id),
  assigned_to UUID REFERENCES users(id),
  witnesses JSONB DEFAULT '[]'::jsonb,
  evidence JSONB DEFAULT '[]'::jsonb,
  photos JSONB DEFAULT '[]'::jsonb,
  videos JSONB DEFAULT '[]'::jsonb,
  documents JSONB DEFAULT '[]'::jsonb,
  root_cause TEXT,
  corrective_action TEXT,
  preventive_action TEXT,
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  notification_sent BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_incidents_hotel ON incident_reports(hotel_id);
CREATE INDEX idx_incidents_status ON incident_reports(status);
CREATE INDEX idx_incidents_type ON incident_reports(incident_type);
CREATE INDEX idx_incidents_severity ON incident_reports(severity);

-- ============================================================================
-- MODULE 7M -- Asset Tracking
-- ============================================================================
CREATE TABLE IF NOT EXISTS asset_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  depreciation_method VARCHAR(50) DEFAULT 'straight_line' CHECK (depreciation_method IN ('straight_line','declining','none')),
  useful_life_years INT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(hotel_id, name)
);

CREATE TABLE IF NOT EXISTS assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  category_id UUID REFERENCES asset_categories(id) ON DELETE SET NULL,
  asset_name VARCHAR(255) NOT NULL,
  asset_tag VARCHAR(100),
  serial_number VARCHAR(255),
  qr_code VARCHAR(255),
  brand VARCHAR(100),
  model VARCHAR(100),
  location VARCHAR(255),
  room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','maintenance','retired','lost','sold')),
  purchase_date DATE,
  purchase_price DECIMAL(12,2),
  current_value DECIMAL(12,2),
  warranty_expiry DATE,
  vendor VARCHAR(255),
  vendor_contact VARCHAR(255),
  notes TEXT,
  last_maintenance_date DATE,
  next_maintenance_date DATE,
  maintenance_interval_days INT,
  assigned_to UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS asset_maintenance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  asset_id UUID REFERENCES assets(id) ON DELETE CASCADE,
  maintenance_type VARCHAR(50) CHECK (maintenance_type IN ('routine','repair','inspection','replacement','upgrade')),
  description TEXT NOT NULL,
  cost DECIMAL(10,2) DEFAULT 0,
  performed_by VARCHAR(255),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_assets_hotel ON assets(hotel_id);
CREATE INDEX idx_assets_status ON assets(status);
CREATE INDEX idx_assets_category ON assets(category_id);
CREATE INDEX idx_asset_maintenance_asset ON asset_maintenance_logs(asset_id);

-- ============================================================================
-- FOREIGN KEY for airport_transfers.vehicle_id (created after vehicles table)
-- ============================================================================
ALTER TABLE airport_transfers DROP CONSTRAINT IF EXISTS fk_airport_transfers_vehicle;
ALTER TABLE airport_transfers ADD CONSTRAINT fk_airport_transfers_vehicle
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL;

-- ============================================================================
-- RLS POLICIES
-- ============================================================================
ALTER TABLE laundry_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE laundry_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE lost_found_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE spa_treatments ENABLE ROW LEVEL SECURITY;
ALTER TABLE spa_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE spa_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE airport_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicle_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicle_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE operations_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_leave ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE shift_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE shift_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_maintenance_logs ENABLE ROW LEVEL SECURITY;

-- RLS policies (all tables use existing automation_is_tenant_accessible helper)
DO $$
DECLARE
  tables TEXT[] := ARRAY[
    'laundry_requests','laundry_inventory','lost_found_items',
    'restaurant_menus','menu_items','restaurant_tables','restaurant_orders','restaurant_reservations',
    'spa_treatments','spa_appointments','spa_memberships',
    'airport_transfers','vehicles','vehicle_bookings','vehicle_expenses',
    'operations_tasks',
    'staff_schedules','staff_availability','staff_leave','staff_skills',
    'shift_templates','staff_shifts','shift_handovers',
    'incident_reports',
    'asset_categories','assets','asset_maintenance_logs'
  ];
  t TEXT;
BEGIN
  FOREACH t IN ARRAY tables
  LOOP
    EXECUTE format('CREATE POLICY tenant_isolation ON %I FOR ALL USING (automation_is_tenant_accessible())', t);
  END LOOP;
END;
$$;

-- Grant access
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO radha_app;

COMMIT;
