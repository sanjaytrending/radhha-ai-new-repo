import { sendWhatsAppMessage } from '@/lib/whatsapp/api';

export async function sendPaymentRequest(
  hotelId: string,
  conversationId: string,
  guestPhone: string,
  amount: number,
  purpose: string,
  linkUrl: string
): Promise<void> {
  const purposeLabel =
    purpose === 'deposit' ? 'deposit' :
    purpose === 'full_payment' ? 'full payment' :
    purpose === 'balance' ? 'balance payment' :
    purpose === 'refund' ? 'refund' : 'payment';

  const message = [
    `*Payment Request — ${purposeLabel.charAt(0).toUpperCase() + purposeLabel.slice(1)}*`,
    ``,
    `Dear Guest,`,
    ``,
    `A ${purposeLabel} of *₹${amount.toFixed(2)}* is requested.`,
    ``,
    `Please complete your payment using the link below:`,
    `${linkUrl}`,
    ``,
    `This link will expire in 48 hours.`,
    ``,
    `If you have any questions, please contact the front desk.`,
  ].join('\n');

  await sendWhatsAppMessage(hotelId, conversationId, guestPhone, {
    type: 'text',
    text: message,
  });
}

export async function sendPaymentConfirmation(
  hotelId: string,
  conversationId: string,
  guestPhone: string,
  bookingRef: string,
  amount: number,
  transactionId: string
): Promise<void> {
  const message = [
    `*Payment Confirmed* ✅`,
    ``,
    `Dear Guest,`,
    ``,
    `Your payment of *₹${amount.toFixed(2)}* has been received successfully.`,
    ``,
    `*Booking Reference:* ${bookingRef}`,
    `*Transaction ID:* ${transactionId}`,
    ``,
    `Thank you for your payment!`,
    ``,
    `If you have any questions, please contact the front desk.`,
  ].join('\n');

  await sendWhatsAppMessage(hotelId, conversationId, guestPhone, {
    type: 'text',
    text: message,
  });
}

export async function sendRefundNotification(
  hotelId: string,
  conversationId: string,
  guestPhone: string,
  bookingRef: string,
  amount: number
): Promise<void> {
  const message = [
    `*Refund Processed* ↩️`,
    ``,
    `Dear Guest,`,
    ``,
    `A refund of *₹${amount.toFixed(2)}* has been processed for booking *${bookingRef}*.`,
    ``,
    `The amount will be credited to your original payment method within 5-7 business days.`,
    ``,
    `If you have any questions, please contact the front desk.`,
  ].join('\n');

  await sendWhatsAppMessage(hotelId, conversationId, guestPhone, {
    type: 'text',
    text: message,
  });
}

export async function sendBalanceReminder(
  hotelId: string,
  conversationId: string,
  guestPhone: string,
  bookingRef: string,
  balanceAmount: number
): Promise<void> {
  const message = [
    `*Balance Payment Reminder*`,
    ``,
    `Dear Guest,`,
    ``,
    `This is a reminder that an outstanding balance of *₹${balanceAmount.toFixed(2)}* remains for booking *${bookingRef}*.`,
    ``,
    `Please complete the payment at your earliest convenience to avoid any inconvenience.`,
    ``,
    `Reply or contact the front desk if you need assistance.`,
  ].join('\n');

  await sendWhatsAppMessage(hotelId, conversationId, guestPhone, {
    type: 'text',
    text: message,
  });
}
