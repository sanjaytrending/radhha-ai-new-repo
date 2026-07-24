import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import {
  generatePMSReport,
  exportReportToCSV,
  exportReportToExcel,
  exportReportToPDF
} from '@/lib/analytics/reports';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];


/**
 * GET: Retrieves a generated report summary. 
 * Supports file formats export: ?export=csv | excel | pdf
 */
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Manager access required.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get('report_type');
    const date = searchParams.get('date');
    const exportFormat = searchParams.get('export');



    if (!hotelId || !reportType || !date) {
      return NextResponse.json(
        { error: 'hotel_id, report_type, and date are required.' },
        { status: 400 }
      );
    }

    // Query pre-aggregated reports table
    const query = `
      SELECT id, hotel_id, report_type, date::text, generated_from::text, generated_to::text, data
      FROM pms_reports
      WHERE hotel_id = $1 AND report_type = $2 AND date = CAST($3 AS DATE)
      LIMIT 1
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId, reportType, date]);

    if (result.rowCount === 0) {
      return NextResponse.json(
        { error: 'Report not found. You must compile it first.' },
        { status: 404 }
      );
    }

    const report = result.rows[0];

    // If an export format is requested, return formatting string
    if (exportFormat) {
      const filename = `pms_report_${reportType}_${date.replace(/-/g, '')}`;
      
      if (exportFormat === 'csv') {
        const csvContent = exportReportToCSV(report);
        return new Response(csvContent, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename=${filename}.csv`,
          },
        });
      }

      if (exportFormat === 'excel') {
        const excelContent = exportReportToExcel(report);
        return new Response(excelContent, {
          headers: {
            'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
            'Content-Disposition': `attachment; filename=${filename}.xls`,
          },
        });
      }

      if (exportFormat === 'pdf') {
        const pdf = exportReportToPDF(report);
        // `Buffer` is a valid `Response` body at runtime, but the current TS lib
        // types `BodyInit` against `ArrayBuffer` only. Cast at the boundary.
        return new Response(pdf as unknown as BodyInit, {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename=${filename}.pdf`,
          },
        });
      }
    }

    return NextResponse.json({
      success: true,
      report,
    });

  } catch (error: any) {
    console.error('[GET PMS Report Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}

/**
 * POST: Compiles a report for a hotel.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized: Session required.' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Manager access required.' }, { status: 403 });
    }

    const body = await req.json();
    const { report_type, date } = body;

    // Enforce hotel_id from session
    const hotel_id = sessionHotelId;

    if (!report_type || !date) {
      return NextResponse.json(
        { error: 'Missing report_type or date parameters.' },
        { status: 400 }
      );
    }

    if (!['daily', 'weekly', 'monthly'].includes(report_type)) {
      return NextResponse.json({ error: 'Invalid report_type.' }, { status: 400 });
    }

    const report = await generatePMSReport(hotel_id, report_type, date);

    return NextResponse.json({
      success: true,
      message: `Report compiled successfully.`,
      report,
    });

  } catch (error: any) {
    console.error('[POST PMS Report Aggregation Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}

