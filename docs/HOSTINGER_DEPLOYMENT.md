# JJ NEXUS — Hostinger & VPS Production Deployment Guide

This document defines the production and staging deployment guidelines and step-by-step procedures for hosting **JJ NEXUS** on Hostinger VPS or standard Linux servers.

---

## Architecture Requirements

| Component | Target Runtime | Configuration / Notes |
|---|---|---|
| **Web Application** | Node.js `>=20.0.0` | Next.js Standalone build (`output: 'standalone'`) managed by PM2 |
| **WebSocket Server** | Node.js `>=20.0.0` | Standalone Express + Socket.IO server (`websocket-server/`) managed by PM2 |
| **Database** | PostgreSQL 16 + pgvector | Supabase Session Pooler (`pooler.supabase.com:5432`) or direct connection |
| **Cache / KV** | Redis (ioredis / Upstash) | Managed Redis instance or local Redis service |
| **Background Tasks** | Trigger.dev v4 SDK / Node cron | Managed background worker |

---

## Critical Pre-Flight Checklist

### 1. Database Connection & Supabase Session Pooler
- Newer Supabase projects use IPv6 for direct connections (`db.[REF].supabase.co:5432`). If your VPS lacks IPv6 outbound routing, direct connections will hang or fail.
- **Solution:** Use the **Session Pooler** connection string (`pooler.supabase.com:5432`).
- **Important:** Always run migrations through the **Session Pooler** (port 5432), NOT the transaction pooler (port 6543), because transaction pooling breaks DDL and prepared statements.

### 2. Secrets & Build-Time Variables
- `NEXT_PUBLIC_SOCKET_SERVER_URL` is baked into Next.js at **build time**. Set this variable before executing `npm run build` (e.g. `NEXT_PUBLIC_SOCKET_SERVER_URL=https://ws.staging.yourdomain.com`).
- `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS and MUST stay strictly server-side. Ensure it is never exported as a `NEXT_PUBLIC_` variable or committed to source control.

### 3. DNS & Socket.IO CORS Setup
- Configure DNS A records for both subdomains:
  - `staging.yourdomain.com` -> VPS IP
  - `ws.staging.yourdomain.com` -> VPS IP
- Configure `ALLOWED_ORIGINS` in `websocket-server/.env` to allow cross-origin WebSocket requests:
  ```env
  ALLOWED_ORIGINS="https://staging.yourdomain.com,https://ws.staging.yourdomain.com"
  ```

---

## Step-by-Step VPS Deployment Procedure

### 1. DNS Records Setup
Point both subdomains to your VPS IP address and await DNS propagation:
- `staging.yourdomain.com`
- `ws.staging.yourdomain.com`

### 2. Environment Setup
Configure `.env` files for both applications on the VPS.

`web-app/.env`:
```env
NODE_ENV=production
PORT=3000
DATABASE_URL="postgresql://postgres.[REF]:PASSWORD@aws-0-[REGION].pooler.supabase.com:5432/postgres?sslmode=require"
SUPABASE_URL="https://[REF].supabase.co"
SUPABASE_SERVICE_ROLE_KEY="your_service_role_key"
REDIS_URL="redis://127.0.0.1:6379"
NEXTAUTH_URL="https://staging.yourdomain.com"
NEXTAUTH_SECRET="your_nextauth_secret"
JWT_SECRET="your_jwt_secret"
RELAY_SECRET="your_relay_secret"
NEXT_PUBLIC_SOCKET_SERVER_URL="https://ws.staging.yourdomain.com"
```

`websocket-server/.env`:
```env
PORT=4000
REDIS_URL="redis://127.0.0.1:6379"
RELAY_SECRET="your_relay_secret"
ALLOWED_ORIGINS="https://staging.yourdomain.com,https://ws.staging.yourdomain.com"
```

### 3. Database Migration & Infrastructure Verification
Run the database migration and infrastructure test:
```bash
cd web-app
npm ci
npm run db:migrate
npx tsx scripts/test-infrastructure.ts
```
> Note: `test-infrastructure.ts` strictly validates DB, Supabase Storage (upload/download/delete), and Redis, returning exit code 1 if any component fails.

### 4. Build Applications & Copy Standalone Assets
Build the web application and WebSocket server:
```bash
# Build Web Application
cd web-app
NEXT_PUBLIC_SOCKET_SERVER_URL="https://ws.staging.yourdomain.com" npm run build

# Build WebSocket Server
cd ../websocket-server
npm ci
npm run build
```
> Note: The web app `build` script automatically executes `node scripts/copy-standalone-assets.mjs` to copy `.next/static` and `public/` into `.next/standalone/`.

### 5. PM2 Cluster Management
Start and persist application processes using PM2:
```bash
cd ../web-app
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

Verify status:
```bash
pm2 status
```
To test resilience, kill worker process 0 (`pm2 restart 0`) and confirm auto-restart.

### 6. Nginx & SSL (Certbot) Configuration
Copy `nginx/nginx.conf` to `/etc/nginx/sites-available/jjnexus` and symlink to `/etc/nginx/sites-enabled/`:
```bash
sudo ln -s /etc/nginx/sites-available/jjnexus /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

Obtain Let's Encrypt certificates via Certbot:
```bash
sudo certbot --nginx -d staging.yourdomain.com -d ws.staging.yourdomain.com
```

### 7. End-to-End Health Check
Verify live endpoints:
```bash
curl -f https://staging.yourdomain.com/api/health
curl -f https://ws.staging.yourdomain.com/health
```

