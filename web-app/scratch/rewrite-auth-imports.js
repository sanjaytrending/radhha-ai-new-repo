const fs = require('fs');
const path = require('path');

const files = [
  "src/app/api/whatsapp/templates/route.ts",
  "src/app/api/whatsapp/accounts/route.ts",
  "src/app/api/security/events/route.ts",
  "src/app/api/rooms/route.ts",
  "src/app/api/payments/verify/route.ts",
  "src/app/api/payments/refund/route.ts",
  "src/app/api/payments/order/route.ts",
  "src/app/api/analytics/summary/route.ts",
  "src/app/api/knowledge/upload/route.ts",
  "src/app/api/analytics/reports/route.ts",
  "src/app/api/analytics/kpi/route.ts",
  "src/app/api/guests/[id]/timeline/route.ts",
  "src/app/api/analytics/aggregate/route.ts",
  "src/app/api/dashboard/stats/route.ts",
  "src/app/api/dashboard/notifications/route.ts",
  "src/app/api/dashboard/audit-logs/route.ts",
  "src/app/api/chat/takeover/route.ts",
  "src/app/api/chat/messages/route.ts",
  "src/app/api/bookings/[id]/route.ts",
  "src/app/api/bookings/route.ts",
  "src/app/api/bookings/blocks/route.ts",
  "src/app/api/auth/socket-token/route.ts",
  "src/app/api/auth/session/revoke/route.ts",
  "src/app/api/auth/send-verification/route.ts",
  "src/app/api/auth/mfa/setup/route.ts",
  "src/app/api/auth/mfa/disable/route.ts",
  "src/app/api/auth/mfa/confirm/route.ts",
  "src/app/api/security/log-event/route.ts",
  "src/app/api/auth/csrf/route.ts",
  "src/app/api/auth/change-password/route.ts"
];

for (const relPath of files) {
  const filePath = path.join(process.cwd(), relPath);
  if (!fs.existsSync(filePath)) {
    console.warn(`File not found: ${relPath}`);
    continue;
  }
  let content = fs.readFileSync(filePath, 'utf8');
  
  // Replace imports like:
  // import { authOptions } from '../../auth/[...nextauth]/route';
  // or relative imports referencing [...nextauth]/route
  const updatedContent = content.replace(
    /import\s+\{\s*authOptions\s*\}\s+from\s+['"].*?\[\.\.\.nextauth\]\/route['"];/g,
    "import { authOptions } from '@/lib/auth';"
  );
  
  if (content !== updatedContent) {
    fs.writeFileSync(filePath, updatedContent, 'utf8');
    console.log(`Updated imports in: ${relPath}`);
  } else {
    console.log(`No match in: ${relPath}`);
  }
}
