# Radha AI — Local Troubleshooting Guide

This guide helps resolve common issues encountered when setting up or running the Radha AI codebase in a local development environment.

---

## 🐋 Docker & Database Connectivity Issues

### Error: "Docker daemon is not running"
- **Cause**: The local orchestrator cannot communicate with Docker.
- **Resolution**:
  1. Open **Docker Desktop** (or start Docker daemon via command line).
  2. Run `docker info` in your terminal to verify Docker is working.
  3. Re-run `npm run local`.

### Error: "Port 5432 is already in use" or "Port 6379 is already in use"
- **Cause**: You have another local installation of PostgreSQL or Redis running on your host machine.
- **Resolution**:
  - Stop the local Postgres service:
    - **Windows**: Open `services.msc`, locate `postgresql`, right-click and select **Stop**.
    - **macOS (Homebrew)**: Run `brew services stop postgresql`
    - **Linux**: Run `sudo systemctl stop postgresql`
  - Stop the local Redis service:
    - **Windows**: Locate Redis service and stop it.
    - **macOS (Homebrew)**: Run `brew services stop redis`
    - **Linux**: Run `sudo systemctl stop redis-server`
  - Alternatively, modify ports mapping in `docker-compose.local.yml` and update `DATABASE_URL` / `REDIS_URL` in `.env`.

---

## 🔑 Security and Encryption Validation Errors

### Error: "Invalid Key Length" or Encryption failures on startup
- **Cause**: The `ENCRYPTION_KEY` env variable is missing or does not meet length constraints.
- **Resolution**:
  - Ensure `ENCRYPTION_KEY` in `web-app/.env` is a **64-character hexadecimal string** (32 bytes).
  - You can generate a valid key using this command:
    ```bash
    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
    ```

### Error: "JWT_SECRET must be at least 32 characters"
- **Cause**: The NextAuth or JWT secret string is too short.
- **Resolution**:
  - Open `web-app/.env` and update `JWT_SECRET`, `NEXTAUTH_SECRET`, and `INTERNAL_API_SECRET` to be long, randomized strings (at least 32 characters long).

---

## 🗄️ Database Migrations Out of Sync

### Error: "Relation ... does not exist" or column mismatch
- **Cause**: The database schema was modified or is out of sync with recent code changes.
- **Resolution**:
  - Wipe and rebuild the database cleanly:
    ```bash
    cd web-app
    npm run db:setup
    ```
  - This drops the existing database and applies the entire migration sequence and seeds cleanly.

---

## 🤖 Webhook Verification failures (WhatsApp/Stripe)

### Issue: Inbound WhatsApp messages don't reach localhost
- **Cause**: Local ports are not exposed to the public internet, preventing webhook dispatches from Meta.
- **Resolution**:
  1. Use a tunneling service like **ngrok** or **localtunnel**:
     ```bash
     ngrok http 3000
     ```
  2. Copy the forwarding HTTPS URL provided by ngrok.
  3. Update the webhook callback URL in your Facebook Developer Dashboard.
  4. Ensure your webhook verify token matches the token configured in `.env`.
