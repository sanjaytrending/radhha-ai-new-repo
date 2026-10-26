import { spawnSync, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const ROOT_DIR = path.join(__dirname, '..');
const WEB_APP_DIR = path.join(ROOT_DIR, 'web-app');

function runCommand(cmd: string, args: string[], cwd: string = ROOT_DIR): boolean {
  console.log(`[local:launch] Running: ${cmd} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, { stdio: 'inherit', shell: true, cwd });
  return res.status === 0;
}

function checkDockerRunning(): boolean {
  try {
    const res = spawnSync('docker', ['info'], { stdio: 'ignore' });
    return res.status === 0;
  } catch {
    return false;
  }
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function launch() {
  console.log('\n=============================================================');
  console.log('             JJ NEXUS — LOCAL DEVELOPMENT ORCHESTRATOR        ');
  console.log('=============================================================\n');

  // 1. Check Docker status
  console.log('[local:launch] Step 1: Checking Docker Daemon status...');
  if (!checkDockerRunning()) {
    console.error('\n\x1b[31m[Error] Docker daemon is not running. Please start Docker Desktop and try again.\x1b[0m\n');
    process.exit(1);
  }
  console.log('[local:launch] Docker daemon is running.');

  // 2. Start local Docker Compose services
  console.log('\n[local:launch] Step 2: Starting PostgreSQL, Redis, and MailHog containers...');
  const dockerStarted = runCommand('docker', ['compose', '-f', 'docker-compose.local.yml', 'up', '-d']);
  if (!dockerStarted) {
    console.error('\n\x1b[31m[Error] Failed to start Docker Compose containers.\x1b[0m\n');
    process.exit(1);
  }

  // 3. Wait for services to be healthy
  console.log('\n[local:launch] Step 3: Waiting for database and cache services to become ready...');
  let retries = 10;
  let healthy = false;
  while (retries > 0) {
    console.log(`[local:launch] Health checking pg_isready... (${retries} attempts remaining)`);
    const pgRes = spawnSync('docker', ['exec', 'jjnexus-postgres-local', 'pg_isready', '-U', 'postgres', '-d', 'jjnexus'], { stdio: 'ignore' });
    const redisRes = spawnSync('docker', ['exec', 'jjnexus-redis-local', 'redis-cli', 'ping'], { stdio: 'ignore' });
    
    if (pgRes.status === 0 && redisRes.status === 0) {
      healthy = true;
      break;
    }
    retries--;
    await sleep(2000);
  }

  if (!healthy) {
    console.error('\n\x1b[31m[Error] Postgres or Redis containers failed to pass healthchecks in time.\x1b[0m\n');
    process.exit(1);
  }
  console.log('[local:launch] Local Postgres and Redis services are healthy.');

  // 4. Handle .env setup
  const envPath = path.join(WEB_APP_DIR, '.env');
  const envExamplePath = path.join(WEB_APP_DIR, '.env.example');
  if (!fs.existsSync(envPath)) {
    console.log('\n[local:launch] Step 4: Copying .env.example to .env...');
    if (fs.existsSync(envExamplePath)) {
      fs.copyFileSync(envExamplePath, envPath);
      console.log('[local:launch] .env file created.');
    } else {
      console.warn('[Warning] .env.example not found. Please set up your environment variables manually.');
    }
  } else {
    console.log('\n[local:launch] Step 4: .env file already exists. Skipping copy.');
  }

  // 5. Build/migrate database
  console.log('\n[local:launch] Step 5: Running database setup (migrations and seeds)...');
  const dbSetupDone = runCommand('npm', ['run', 'db:setup'], WEB_APP_DIR);
  if (!dbSetupDone) {
    console.error('\n\x1b[31m[Error] Database migrations and seeding failed.\x1b[0m\n');
    process.exit(1);
  }

  // 6. Launch development servers
  console.log('\n[local:launch] Step 6: Starting web app and websocket servers concurrently...');
  const child = spawn('npx', ['concurrently', '--kill-others', '"npm run dev --prefix websocket-server"', '"npm run dev --prefix web-app"'], {
    stdio: 'inherit',
    shell: true,
    cwd: ROOT_DIR
  });

  child.on('error', (err) => {
    console.error('[local:launch] Error starting development servers:', err);
  });
}

launch().catch((err) => {
  console.error('[local:launch] Launch script error:', err);
});
