import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';
import { relaySocketEvent } from '@/lib/socket/relay';
import { laundryService } from '@/lib/operations/laundry';
import { lostFoundService } from '@/lib/operations/lost-found';
import { restaurantService } from '@/lib/operations/restaurant';
import { spaService } from '@/lib/operations/spa';
import { transportService } from '@/lib/operations/transport';
import { operationsTasksService } from '@/lib/operations/tasks';
import { schedulingService } from '@/lib/operations/scheduling';
import { incidentsService } from '@/lib/operations/incidents';
import { assetsService } from '@/lib/operations/assets';
import { staffList } from '@/lib/operations';

const MODULE_SERVICES: Record<string, any> = {
  laundry: laundryService,
  'lost-found': lostFoundService,
  restaurant: restaurantService,
  spa: spaService,
  transfers: transportService,
  vehicles: transportService,
  'vehicle-bookings': transportService,
  tasks: operationsTasksService,
  schedules: schedulingService,
  availability: schedulingService,
  leave: schedulingService,
  'shift-templates': schedulingService,
  shifts: schedulingService,
  incidents: incidentsService,
  assets: assetsService,
  'asset-categories': assetsService,
  'asset-maintenance': assetsService,
  staff: null,
};

const MODULE_HELPERS: Record<string, { listFn: string; getFn: string | null; createFn: string | null; updateFn: string | null }> = {
  'laundry': { listFn: 'list', getFn: 'get', createFn: 'create', updateFn: 'update' },
  'lost-found': { listFn: 'list', getFn: 'get', createFn: 'create', updateFn: 'update' },
  'restaurant-menus': { listFn: 'listMenus', getFn: null, createFn: 'createMenu', updateFn: 'updateMenu' },
  'restaurant-items': { listFn: 'listMenuItems', getFn: null, createFn: 'createMenuItem', updateFn: 'updateMenuItem' },
  'restaurant-tables': { listFn: 'listTables', getFn: null, createFn: 'createTable', updateFn: 'updateTable' },
  'restaurant-orders': { listFn: 'listOrders', getFn: null, createFn: 'createOrder', updateFn: 'updateOrder' },
  'restaurant-reservations': { listFn: 'listReservations', getFn: null, createFn: 'createReservation', updateFn: 'updateReservation' },
  'spa-treatments': { listFn: 'listTreatments', getFn: null, createFn: 'createTreatment', updateFn: null },
  'spa-appointments': { listFn: 'listAppointments', getFn: null, createFn: 'createAppointment', updateFn: 'updateAppointment' },
  'transfers': { listFn: 'listTransfers', getFn: null, createFn: 'createTransfer', updateFn: 'updateTransfer' },
  'vehicles': { listFn: 'listVehicles', getFn: null, createFn: 'createVehicle', updateFn: 'updateVehicle' },
  'vehicle-bookings': { listFn: 'listVehicleBookings', getFn: null, createFn: 'createVehicleBooking', updateFn: null },
  'tasks': { listFn: 'list', getFn: 'get', createFn: 'create', updateFn: 'update' },
  'schedules': { listFn: 'listSchedules', getFn: null, createFn: 'createSchedule', updateFn: null },
  'availability': { listFn: 'listAvailability', getFn: null, createFn: 'setAvailability', updateFn: null },
  'leave': { listFn: 'listLeave', getFn: null, createFn: 'requestLeave', updateFn: 'approveLeave' },
  'shift-templates': { listFn: 'listShiftTemplates', getFn: null, createFn: 'createShiftTemplate', updateFn: null },
  'shifts': { listFn: 'listShifts', getFn: null, createFn: 'createShift', updateFn: null },
  'incidents': { listFn: 'list', getFn: 'get', createFn: 'create', updateFn: 'update' },
  'assets': { listFn: 'listAssets', getFn: 'getAsset', createFn: 'createAsset', updateFn: 'updateAsset' },
  'asset-categories': { listFn: 'listCategories', getFn: null, createFn: 'createCategory', updateFn: null },
  'asset-maintenance': { listFn: 'listMaintenanceLogs', getFn: null, createFn: 'createMaintenanceLog', updateFn: null },
};

function getModuleName(path: string[]): string | null {
  if (path.length === 0) return null;
  const subPath = path[path.length - 1];

  if (path[0] === 'laundry') {
    if (subPath === 'inventory') return 'laundry-inventory';
    return 'laundry';
  }
  if (path[0] === 'lost-found') return 'lost-found';
  if (path[0] === 'restaurant') return `restaurant-${subPath}`;
  if (path[0] === 'spa') return `spa-${subPath}`;
  if (path[0] === 'transfers') return 'transfers';
  if (path[0] === 'vehicles') {
    if (subPath === 'bookings') return 'vehicle-bookings';
    return 'vehicles';
  }
  if (path[0] === 'tasks') return 'tasks';
  if (path[0] === 'schedules') return 'schedules';
  if (path[0] === 'availability') return 'availability';
  if (path[0] === 'leave') return 'leave';
  if (path[0] === 'shift-templates') return 'shift-templates';
  if (path[0] === 'shifts') return 'shifts';
  if (path[0] === 'incidents') return 'incidents';
  if (path[0] === 'assets') {
    if (subPath === 'categories') return 'asset-categories';
    if (subPath === 'maintenance') return 'asset-maintenance';
    return 'assets';
  }
  if (path[0] === 'staff') return 'staff';

  return null;
}

function getService(module: string): any {
  if (module.startsWith('restaurant-')) return restaurantService;
  if (module.startsWith('spa-')) return spaService;
  if (module.startsWith('asset-')) return assetsService;
  if (module === 'transfers' || module === 'vehicles' || module === 'vehicle-bookings') return transportService;
  if (module === 'schedules' || module === 'availability' || module === 'leave' || module === 'shift-templates' || module === 'shifts') return schedulingService;
  return MODULE_SERVICES[module];
}

async function verifyAuth(req: NextRequest): Promise<{ token: any; hotelId: string } | NextResponse> {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) as any;

  const { searchParams } = new URL(req.url);
  const hotelId = searchParams.get('hotel_id') || (token as any).hotel_id;

  if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 }) as any;

  if ((token as any).role !== 'Super Admin' && (token as any).hotel_id !== hotelId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 }) as any;
  }

  return { token, hotelId };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ module: string[] }> }) {
  try {
    const auth = await verifyAuth(req);
    if (auth instanceof NextResponse) return auth;
    const { hotelId } = auth;

    const resolvedParams = await params;
    const moduleName = getModuleName(resolvedParams.module);
    if (!moduleName) return NextResponse.json({ error: 'Invalid module' }, { status: 400 });

    if (moduleName === 'staff') {
      const department = new URL(req.url).searchParams.get('department') || undefined;
      const list = await staffList(hotelId, department);
      return NextResponse.json({ success: true, data: list });
    }

    if (moduleName === 'laundry-inventory') {
      const list = await laundryService.listInventory(hotelId);
      return NextResponse.json({ success: true, data: list });
    }

    const helper = MODULE_HELPERS[moduleName];
    if (!helper || !helper.listFn) return NextResponse.json({ error: 'Module not found' }, { status: 404 });

    const service = getService(moduleName);
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (id && helper.getFn) {
      const record = await service[helper.getFn](hotelId, id);
      if (!record) return NextResponse.json({ error: 'Not found' }, { status: 404 });
      return NextResponse.json({ success: true, data: record });
    }

    const filters: Record<string, any> = {};
    const filterParams = ['status', 'category', 'department', 'severity', 'incident_type', 'date', 'type'];
    for (const key of filterParams) {
      const val = searchParams.get(key);
      if (val) filters[key] = val;
    }

    const result = await service[helper.listFn](hotelId, ...Object.values(filters));
    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error(`[Operations GET Error]:`, error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ module: string[] }> }) {
  try {
    const auth = await verifyAuth(req);
    if (auth instanceof NextResponse) return auth;
    const { hotelId, token } = auth;
    const userId = (token as any).id;

    const resolvedParams = await params;
    const moduleName = getModuleName(resolvedParams.module);
    if (!moduleName) return NextResponse.json({ error: 'Invalid module' }, { status: 400 });

    const body = await req.json();

    // Handle special operations
    if (moduleName === 'shifts') {
      const action = new URL(req.url).searchParams.get('action');
      if (action === 'clock-in') { await schedulingService.clockIn(hotelId, body.shift_id); return NextResponse.json({ success: true }); }
      if (action === 'clock-out') { await schedulingService.clockOut(hotelId, body.shift_id); return NextResponse.json({ success: true }); }
    }

    if (moduleName === 'leave') {
      const action = new URL(req.url).searchParams.get('action');
      if (action === 'approve') { await schedulingService.approveLeave(hotelId, body.id, body.status, userId); return NextResponse.json({ success: true }); }
    }

    const helper = MODULE_HELPERS[moduleName];
    if (!helper || !helper.createFn) return NextResponse.json({ error: 'Module not found' }, { status: 404 });

    const service = getService(moduleName);
    const id = await service[helper.createFn](hotelId, body, userId);
    return NextResponse.json({ success: true, id }, { status: 201 });
  } catch (error: any) {
    console.error(`[Operations POST Error]:`, error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ module: string[] }> }) {
  try {
    const auth = await verifyAuth(req);
    if (auth instanceof NextResponse) return auth;
    const { hotelId, token } = auth;
    const userId = (token as any).id;

    const resolvedParams = await params;
    const moduleName = getModuleName(resolvedParams.module);
    if (!moduleName) return NextResponse.json({ error: 'Invalid module' }, { status: 400 });

    const body = await req.json();
    const { id, ...data } = body;
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const helper = MODULE_HELPERS[moduleName];
    if (!helper || !helper.updateFn) return NextResponse.json({ error: 'Module not found' }, { status: 404 });

    const service = getService(moduleName);
    await service[helper.updateFn](hotelId, id, data, userId);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error(`[Operations PATCH Error]:`, error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ module: string[] }> }) {
  try {
    const auth = await verifyAuth(req);
    if (auth instanceof NextResponse) return auth;
    const { hotelId } = auth;

    const resolvedParams = await params;
    const moduleName = getModuleName(resolvedParams.module);
    if (!moduleName) return NextResponse.json({ error: 'Invalid module' }, { status: 400 });

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const table = moduleNameToTable(moduleName);
    if (!table) return NextResponse.json({ error: 'Delete not supported for this module' }, { status: 400 });

    await db.tenantQuery(hotelId, `DELETE FROM ${table} WHERE id = $1 AND hotel_id = $2`, [id, hotelId]);
    await relaySocketEvent(hotelId, 'pipeline', { type: `${table}_deleted`, id });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error(`[Operations DELETE Error]:`, error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

function moduleNameToTable(module: string): string | null {
  const map: Record<string, string> = {
    'laundry': 'laundry_requests',
    'laundry-inventory': 'laundry_inventory',
    'lost-found': 'lost_found_items',
    'restaurant-menus': 'restaurant_menus',
    'restaurant-items': 'menu_items',
    'restaurant-tables': 'restaurant_tables',
    'restaurant-orders': 'restaurant_orders',
    'restaurant-reservations': 'restaurant_reservations',
    'spa-treatments': 'spa_treatments',
    'spa-appointments': 'spa_appointments',
    'transfers': 'airport_transfers',
    'vehicles': 'vehicles',
    'vehicle-bookings': 'vehicle_bookings',
    'tasks': 'operations_tasks',
    'schedules': 'staff_schedules',
    'availability': 'staff_availability',
    'leave': 'staff_leave',
    'shift-templates': 'shift_templates',
    'shifts': 'staff_shifts',
    'incidents': 'incident_reports',
    'assets': 'assets',
    'asset-categories': 'asset_categories',
    'asset-maintenance': 'asset_maintenance_logs',
  };
  return map[module] || null;
}
