# Radha AI — Local Setup Guide

Welcome to the Radha AI development onboarding guide. This document explains how to set up, configure, and launch the entire application stack on your local developer machine.

---

## 🛠️ Prerequisites

Before starting, ensure your machine has the following tools installed:

1. **Node.js (v18.x or newer)**: Node v20 recommended.
2. **Docker & Docker Compose**: Used to run PostgreSQL, Redis, and MailHog.
3. **npm (v9.x or newer)**: Installed automatically with Node.

---

## 🚀 Quickstart (One-Command Launch)

We have automated the local boot process using a single orchestrator command.

### Step 1: Copy Environment Variables
Copy the template configuration into your active development environment:
```bash
cp web-app/.env.example web-app/.env
```
*(By default, this file contains preconfigured offline development fallbacks so you don't need real API keys to run the application).*

### Step 2: Boot the Stack
Run the local orchestrator from the project root directory:
```bash
npm run local
```

This single command will:
1. Check if the **Docker daemon** is active.
2. Spin up the **PostgreSQL (with pgvector)**, **Redis**, and **MailHog** services in the background.
3. Wait for database and cache systems to pass healthchecks.
4. Run the full database migration sequence and seed the database with demo hotel parameters.
5. Launch the **Real-Time Websocket Server** and **Next.js Web Client** concurrently.

Once complete, open your browser and navigate to:
- **Web Portal**: [http://localhost:3000](http://localhost:3000)
- **Real-Time Server**: [http://localhost:4000](http://localhost:4000)
- **MailHog UI (Email Viewer)**: [http://localhost:8025](http://localhost:8025)

---

## 🔑 Default Demo Accounts

The database comes prepopulated with a fully working demo hotel schema:

| Email | Password | Role | Assigned Hotel |
| :--- | :--- | :--- | :--- |
| `admin@hotel.com` | `password123` | **Hotel Admin** | `Sanjay Grand Hotel` |

Log in at [http://localhost:3000/login](http://localhost:3000/login) to view dashboards, conversations, analytics, and billing modules.

---

## 🔌 Offline Development & Mock Modes

Radha AI contains advanced enterprise modules that traditionally depend on external paid APIs. To make local onboarding seamless, the system runs with local fallbacks out-of-the-box:

### 1. Mock AI & Embedding Generator
- **Flag**: `AI_ALLOW_MOCK_FALLBACK=true` (in `.env`)
- **Behavior**: If AI keys are empty or set to placeholders, Radha AI intercepts chat messages and vector embeddings, returning structured mock text replies and randomized 1536-dimension float arrays. This lets you upload documents and test conversational flow completely offline.

### 2. Mock WhatsApp Outbound
- **Flag**: `WHATSAPP_DEV_MODE=true` (in `.env`)
- **Behavior**: All outbound messages bypass Meta's Graph API, log to terminal, and immediately resolve to `'sent'` state in the database.

### 3. SMTP & MailHog
- **Flags**: `EMAIL_PROVIDER=smtp`, `SMTP_HOST=localhost`, `SMTP_PORT=1025`
- **Behavior**: All platform registration emails, transaction alerts, and reservation receipts are captured by the local MailHog server. Open [http://localhost:8025](http://localhost:8025) to view emails in real-time.
