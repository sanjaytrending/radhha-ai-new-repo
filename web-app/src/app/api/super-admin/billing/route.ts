import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';
import { processSubscriptionLifecycle } from '@/trigger/cronJobs';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const limit = parseInt(searchParams.get('limit') || '10', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    // Fetch invoices and transactions bypassing RLS via security definers
    const invoicesRes = await db.query('SELECT * FROM get_super_admin_invoices($1, $2, $3)', [search, limit, offset]);
    const transactionsRes = await db.query('SELECT * FROM get_super_admin_billing_transactions($1, $2)', [limit, offset]);

    return NextResponse.json({
      success: true,
      invoices: invoicesRes.rows,
      transactions: transactionsRes.rows,
      pagination: {
        total: invoicesRes.rows.length > 0 ? parseInt(invoicesRes.rows[0].total_count || '0', 10) : 0,
        limit,
        offset
      }
    });
  } catch (error: any) {
    console.error('[GET Super Admin Billing Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role, id: userId } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { 
      action, 
      hotelId, 
      invoiceId, 
      amount, 
      discountAmount, 
      couponCode, 
      taxAmount, 
      billingPeriodStart, 
      billingPeriodEnd,
      paymentMethod,
      transactionId,
      reason = 'Billing adjustments'
    } = body;

    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    if (action === 'create-invoice') {
      if (!hotelId || !amount) {
        return NextResponse.json({ error: 'Missing hotelId or amount' }, { status: 400 });
      }

      const invoiceNumber = 'INV-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      const amtVal = parseFloat(amount);
      const discVal = parseFloat(discountAmount || '0.00');
      const taxRate = 18.00; // 18% GST standard
      const taxableAmount = amtVal - discVal;
      const taxVal = parseFloat(((taxableAmount * taxRate) / 100).toFixed(2));
      const totalVal = taxableAmount + taxVal;

      const pStart = billingPeriodStart ? new Date(billingPeriodStart) : new Date();
      const pEnd = billingPeriodEnd ? new Date(billingPeriodEnd) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      const invRes = await db.query(
        `INSERT INTO invoices (hotel_id, invoice_number, amount, tax_amount, discount_amount, total_amount, status, gst_rate, billing_period_start, billing_period_end)
         VALUES ($1, $2, $3, $4, $5, $6, 'unpaid', $7, $8, $9)
         RETURNING *`,
        [hotelId, invoiceNumber, amtVal, taxVal, discVal, totalVal, taxRate, pStart, pEnd]
      );

      writeAuditLog(
        userId,
        hotelId,
        'create_invoice',
        'invoices',
        invRes.rows[0].id,
        null,
        ipAddress,
        userAgent,
        { reason, invoiceNumber, total_amount: totalVal }
      );

      return NextResponse.json({ success: true, invoice: invRes.rows[0] });
    } 
    
    else if (action === 'record-payment') {
      if (!invoiceId || !amount) {
        return NextResponse.json({ error: 'Missing invoiceId or amount' }, { status: 400 });
      }

      // Check invoice
      const invRes = await db.query('SELECT hotel_id, invoice_number FROM invoices WHERE id = $1', [invoiceId]);
      if (!invRes.rowCount || invRes.rowCount === 0) {
        return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
      }
      const invoice = invRes.rows[0];

      const client = await db.getClient();
      try {
        await client.query('BEGIN');

        // Insert transaction
        const txRes = await client.query(
          `INSERT INTO billing_transactions (hotel_id, invoice_id, amount, transaction_type, status, payment_method, transaction_id, metadata)
           VALUES ($1, $2, $3, 'payment', 'completed', $4, $5, $6)
           RETURNING *`,
          [invoice.hotel_id, invoiceId, parseFloat(amount), paymentMethod || 'Stripe', transactionId || '', JSON.stringify({ reason })]
        );

        // Update invoice to paid
        await client.query(
          `UPDATE invoices SET status = 'paid', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
          [invoiceId]
        );

        // Also make sure subscription status is active
        await client.query(
          `UPDATE subscriptions SET status = 'active', current_period_end = CURRENT_TIMESTAMP + INTERVAL '30 days', updated_at = CURRENT_TIMESTAMP WHERE hotel_id = $1`,
          [invoice.hotel_id]
        );

        await client.query('COMMIT');

        writeAuditLog(
          userId,
          invoice.hotel_id,
          'record_payment',
          'billing_transactions',
          txRes.rows[0].id,
          null,
          ipAddress,
          userAgent,
          { reason, invoiceNumber: invoice.invoice_number, amount }
        );

        return NextResponse.json({ success: true, transaction: txRes.rows[0] });
      } catch (innerErr: any) {
        await client.query('ROLLBACK').catch(() => {});
        throw innerErr;
      } finally {
        client.release();
      }
    } 
    
    else if (action === 'process-refund') {
      if (!invoiceId || !amount) {
        return NextResponse.json({ error: 'Missing invoiceId or amount' }, { status: 400 });
      }

      const invRes = await db.query('SELECT hotel_id, invoice_number, status FROM invoices WHERE id = $1', [invoiceId]);
      if (!invRes.rowCount || invRes.rowCount === 0) {
        return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
      }
      const invoice = invRes.rows[0];

      const client = await db.getClient();
      try {
        await client.query('BEGIN');

        const txRes = await client.query(
          `INSERT INTO billing_transactions (hotel_id, invoice_id, amount, transaction_type, status, payment_method, transaction_id, metadata)
           VALUES ($1, $2, $3, 'refund', 'completed', $4, $5, $6)
           RETURNING *`,
          [invoice.hotel_id, invoiceId, -Math.abs(parseFloat(amount)), paymentMethod || 'Manual', transactionId || '', JSON.stringify({ reason })]
        );

        // Update invoice to refunded
        await client.query(
          `UPDATE invoices SET status = 'refunded', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
          [invoiceId]
        );

        await client.query('COMMIT');

        writeAuditLog(
          userId,
          invoice.hotel_id,
          'process_refund',
          'billing_transactions',
          txRes.rows[0].id,
          null,
          ipAddress,
          userAgent,
          { reason, invoiceNumber: invoice.invoice_number, amount }
        );

        return NextResponse.json({ success: true, transaction: txRes.rows[0] });
      } catch (innerErr: any) {
        await client.query('ROLLBACK').catch(() => {});
        throw innerErr;
      } finally {
        client.release();
      }
    } 
    
    else if (action === 'apply-coupon') {
      if (!hotelId || !couponCode) {
        return NextResponse.json({ error: 'Missing hotelId or couponCode' }, { status: 400 });
      }

      // Record transaction representing the applied coupon
      const txRes = await db.query(
        `INSERT INTO billing_transactions (hotel_id, amount, transaction_type, status, metadata)
         VALUES ($1, 0.00, 'coupon_applied', 'completed', $2)
         RETURNING *`,
        [hotelId, JSON.stringify({ couponCode, reason })]
      );

      writeAuditLog(
        userId,
        hotelId,
        'apply_coupon',
        'billing_transactions',
        txRes.rows[0].id,
        null,
        ipAddress,
        userAgent,
        { reason, couponCode }
      );

      return NextResponse.json({ success: true, transaction: txRes.rows[0] });
    } 
    
    else if (action === 'process-subscriptions') {
      const result = await processSubscriptionLifecycle();

      writeAuditLog(
        userId,
        userId,
        'process_subscriptions_manually',
        'cron',
        userId,
        null,
        ipAddress,
        userAgent,
        { reason, result }
      );

      return NextResponse.json({ success: true, result });
    }
    
    else {
      return NextResponse.json({ error: `Unsupported billing action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    console.error('[POST Super Admin Billing Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
