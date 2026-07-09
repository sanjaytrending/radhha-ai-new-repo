import { db } from '@/lib/db/client';
import { sendWhatsAppMessage } from '@/lib/whatsapp/api';
import { generateBookingReference } from '@/lib/bookings';

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface Invoice {
  hotelId: string;
  hotelName: string;
  bookingId: string;
  bookingReference: string;
  guestName: string;
  guestEmail: string | null;
  checkIn: string;
  checkOut: string;
  nights: number;
  lineItems: InvoiceLineItem[];
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  invoiceNumber: string;
  invoiceDate: string;
  htmlContent: string;
}

export async function generateInvoice(
  hotelId: string,
  bookingId: string
): Promise<Invoice> {
  const bookingRes = await db.tenantQuery(
    hotelId,
    `SELECT b.id, b.booking_reference, b.check_in, b.check_out, b.total_amount, b.discount_amount, b.subtotal_amount, b.tax_amount, b.payment_status,
            g.name as guest_name, g.email as guest_email,
            rt.name as room_type_name, r.room_number,
            h.name as hotel_name, h.address as hotel_address
     FROM bookings b
     JOIN guests g ON b.guest_id = g.id
     JOIN rooms r ON b.room_id = r.id
     JOIN room_types rt ON r.room_type_id = rt.id
     JOIN hotels h ON b.hotel_id = h.id
     WHERE b.id = $1`,
    [bookingId]
  );

  if (bookingRes.rowCount === 0) {
    throw new Error('Booking not found.');
  }

  const b = bookingRes.rows[0];
  const subtotal = parseFloat(b.subtotal_amount || '0');
  const taxAmount = parseFloat(b.tax_amount || '0');
  const discountAmount = parseFloat(b.discount_amount || '0');
  const totalAmount = parseFloat(b.total_amount || '0');

  const checkIn = new Date(b.check_in);
  const checkOut = new Date(b.check_out);
  const nights = Math.ceil((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24));

  const paymentsRes = await db.tenantQuery(
    hotelId,
    `SELECT COALESCE(SUM(amount), 0) as total_paid FROM payments WHERE booking_id = $1 AND status = 'captured'`,
    [bookingId]
  );
  const amountPaid = parseFloat(paymentsRes.rows[0]?.total_paid || '0');
  const balanceDue = Math.max(0, totalAmount - amountPaid);

  const invoiceNumber = `INV-${b.booking_reference || generateBookingReference()}`;
  const invoiceDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  });

  const checkInStr = checkIn.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const checkOutStr = checkOut.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  const lineItems: InvoiceLineItem[] = [
    {
      description: `${b.room_type_name || 'Room'} (Room ${b.room_number || 'N/A'}) - ${checkInStr} to ${checkOutStr}`,
      quantity: nights,
      unitPrice: Math.round((subtotal / nights) * 100) / 100,
      amount: subtotal,
    },
  ];

  const hotelName = b.hotel_name || 'Hotel';
  const htmlContent = generateInvoiceHtml({
    hotelName,
    hotelAddress: b.hotel_address || '',
    invoiceNumber,
    invoiceDate,
    guestName: b.guest_name || 'Guest',
    guestEmail: b.guest_email || null,
    lineItems,
    subtotal,
    taxAmount,
    discountAmount,
    totalAmount,
    amountPaid,
    balanceDue,
  });

  return {
    hotelId,
    hotelName,
    bookingId: b.id,
    bookingReference: b.booking_reference || '',
    guestName: b.guest_name || 'Guest',
    guestEmail: b.guest_email,
    checkIn: b.check_in,
    checkOut: b.check_out,
    nights,
    lineItems,
    subtotal,
    taxAmount,
    discountAmount,
    totalAmount,
    amountPaid,
    balanceDue,
    invoiceNumber,
    invoiceDate,
    htmlContent,
  };
}

export async function sendInvoiceOnWhatsApp(
  hotelId: string,
  conversationId: string,
  guestPhone: string,
  bookingId: string
): Promise<{ invoice: Invoice }> {
  const invoice = await generateInvoice(hotelId, bookingId);

  const lineItemsText = invoice.lineItems
    .map((li) => `  • ${li.description}\n    ₹${li.amount.toFixed(2)}`)
    .join('\n');

  const message = [
    `*INVOICE — ${invoice.hotelName}*`,
    `Invoice #${invoice.invoiceNumber}`,
    `Date: ${invoice.invoiceDate}`,
    ``,
    `*Guest:* ${invoice.guestName}`,
    `*Booking Ref:* ${invoice.bookingReference}`,
    `*Check-in:* ${new Date(invoice.checkIn).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`,
    `*Check-out:* ${new Date(invoice.checkOut).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`,
    `*Nights:* ${invoice.nights}`,
    ``,
    `*Charges:*`,
    lineItemsText,
    ``,
    `Subtotal:        ₹${invoice.subtotal.toFixed(2)}`,
    `Tax (18% GST):   ₹${invoice.taxAmount.toFixed(2)}`,
    invoice.discountAmount > 0 ? `Discount:        -₹${invoice.discountAmount.toFixed(2)}` : null,
    `*Total Amount:   ₹${invoice.totalAmount.toFixed(2)}*`,
    invoice.amountPaid > 0 ? `Amount Paid:     ₹${invoice.amountPaid.toFixed(2)}` : null,
    invoice.balanceDue > 0 ? `*Balance Due:    ₹${invoice.balanceDue.toFixed(2)}*` : null,
    ``,
    `Thank you for choosing ${invoice.hotelName}!`,
  ]
    .filter(Boolean)
    .join('\n');

  await sendWhatsAppMessage(hotelId, conversationId, guestPhone, {
    type: 'text',
    text: message,
  });

  return { invoice };
}

function generateInvoiceHtml(data: {
  hotelName: string;
  hotelAddress: string;
  invoiceNumber: string;
  invoiceDate: string;
  guestName: string;
  guestEmail: string | null;
  lineItems: InvoiceLineItem[];
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
}): string {
  const itemsRows = data.lineItems
    .map(
      (item) => `
    <tr>
      <td style="padding:8px;border-bottom:1px solid #ddd;">${item.description}</td>
      <td style="padding:8px;border-bottom:1px solid #ddd;text-align:center;">${item.quantity}</td>
      <td style="padding:8px;border-bottom:1px solid #ddd;text-align:right;">₹${item.unitPrice.toFixed(2)}</td>
      <td style="padding:8px;border-bottom:1px solid #ddd;text-align:right;">₹${item.amount.toFixed(2)}</td>
    </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:Arial,sans-serif;max-width:700px;margin:0 auto;padding:20px;">
  <div style="border-bottom:2px solid #333;padding-bottom:10px;margin-bottom:20px;">
    <h1 style="margin:0;color:#333;">${data.hotelName}</h1>
    <p style="margin:4px 0;color:#666;">${data.hotelAddress}</p>
  </div>
  <div style="display:flex;justify-content:space-between;margin-bottom:20px;">
    <div>
      <h3 style="margin:0 0 4px;">Invoice #${data.invoiceNumber}</h3>
      <p style="margin:2px 0;color:#666;">Date: ${data.invoiceDate}</p>
    </div>
    <div style="text-align:right;">
      <p style="margin:2px 0;"><strong>${data.guestName}</strong></p>
      ${data.guestEmail ? `<p style="margin:2px 0;color:#666;">${data.guestEmail}</p>` : ''}
    </div>
  </div>
  <table style="width:100%;border-collapse:collapse;">
    <thead>
      <tr style="background:#f5f5f5;">
        <th style="padding:8px;text-align:left;">Description</th>
        <th style="padding:8px;text-align:center;">Qty</th>
        <th style="padding:8px;text-align:right;">Rate</th>
        <th style="padding:8px;text-align:right;">Amount</th>
      </tr>
    </thead>
    <tbody>${itemsRows}</tbody>
  </table>
  <div style="margin-top:20px;text-align:right;">
    <p style="margin:4px 0;">Subtotal: ₹${data.subtotal.toFixed(2)}</p>
    <p style="margin:4px 0;">Tax (18% GST): ₹${data.taxAmount.toFixed(2)}</p>
    ${data.discountAmount > 0 ? `<p style="margin:4px 0;">Discount: -₹${data.discountAmount.toFixed(2)}</p>` : ''}
    <p style="margin:4px 0;font-size:18px;font-weight:bold;">Total: ₹${data.totalAmount.toFixed(2)}</p>
    ${data.amountPaid > 0 ? `<p style="margin:4px 0;color:green;">Paid: ₹${data.amountPaid.toFixed(2)}</p>` : ''}
    ${data.balanceDue > 0 ? `<p style="margin:4px 0;color:#c00;font-weight:bold;">Balance Due: ₹${data.balanceDue.toFixed(2)}</p>` : ''}
  </div>
  <div style="border-top:1px solid #ddd;margin-top:20px;padding-top:10px;text-align:center;color:#888;font-size:12px;">
    Thank you for choosing ${data.hotelName}!
  </div>
</body>
</html>`;
}
