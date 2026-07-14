#!/usr/bin/env tsx
/**
 * OWASP ZAP DAST Scanner Integration
 * Runs passive and active scanning against Radha AI endpoints
 * Requires: ZAP running on localhost:8080 (zap.sh -daemon -port 8080)
 * Usage: npx tsx scripts/run-zap-scan.ts [--target=http://localhost:3000]
 */

import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';

const REPORT_DIR = resolve(__dirname, '..', 'security-reports');
const ZAP_API_KEY = process.env.ZAP_API_KEY || '';
const ZAP_HOST = process.env.ZAP_HOST || 'http://localhost:8080';

interface ZAPAlert {
  alert: string;
  risk: string;
  confidence: string;
  url: string;
  param: string;
  evidence: string;
  description: string;
  solution: string;
  cweid: string;
  wascId: string;
}

interface ZAPReport {
  target: string;
  scanDate: string;
  summary: { critical: number; high: number; medium: number; low: number; informational: number };
  alerts: ZAPAlert[];
}

async function fetchZAP(path: string): Promise<any> {
  const url = `${ZAP_HOST}/JSON/${path}${path.includes('?') ? '&' : '?'}apikey=${ZAP_API_KEY}`;
  try {
    const res = await fetch(url);
    return await res.json();
  } catch (err) {
    console.error(`ZAP API error: ${err}`);
    return null;
  }
}

async function runScan(target: string) {
  if (!existsSync(REPORT_DIR)) {
    mkdirSync(REPORT_DIR, { recursive: true });
  }

  console.log(`Starting ZAP DAST scan against: ${target}`);
  console.log(`ZAP API: ${ZAP_HOST}`);

  // Check ZAP is running
  const version = await fetchZAP('core/view/version');
  if (!version) {
    console.error('ZAP is not running. Start it with: zap.sh -daemon -port 8080');
    process.exit(1);
  }
  console.log(`ZAP version: ${version.version || 'unknown'}`);

  // Spider the target
  console.log('Starting spider...');
  const spider = await fetchZAP(`spider/action/scan?url=${encodeURIComponent(target)}&maxChildren=5&recurse=true`);
  const scanId = spider?.scan;
  if (scanId) {
    let progress = 0;
    while (progress < 100) {
      const status = await fetchZAP(`spider/view/status?scanId=${scanId}`);
      progress = parseInt(status?.status || '0');
      process.stdout.write(`\rSpider progress: ${progress}%`);
      await new Promise(r => setTimeout(r, 2000));
    }
    console.log('\nSpider complete.');
  }

  // Active scan
  console.log('Starting active scan...');
  const ascanner = await fetchZAP(`ascanner/action/scan?url=${encodeURIComponent(target)}&recurse=true&inScopeOnly=false`);
  const ascannerId = ascanner?.scan;
  if (ascannerId) {
    let progress = 0;
    while (progress < 100) {
      const status = await fetchZAP(`ascanner/view/status?scanId=${ascannerId}`);
      progress = parseInt(status?.status || '0');
      process.stdout.write(`\rActive scan progress: ${progress}%`);
      await new Promise(r => setTimeout(r, 3000));
    }
    console.log('\nActive scan complete.');
  }

  // Fetch alerts
  const alerts = await fetchZAP(`core/view/alerts?baseurl=${encodeURIComponent(target)}&start=0&count=200`);
  const alertList: ZAPAlert[] = alerts?.alerts || [];

  const summary = { critical: 0, high: 0, medium: 0, low: 0, informational: 0 };
  for (const a of alertList) {
    const risk = a.risk?.toLowerCase() || 'informational';
    if (risk.includes('critical')) summary.critical++;
    else if (risk.includes('high')) summary.high++;
    else if (risk.includes('medium')) summary.medium++;
    else if (risk.includes('low')) summary.low++;
    else summary.informational++;
  }

  const report: ZAPReport = {
    target,
    scanDate: new Date().toISOString(),
    summary,
    alerts: alertList,
  };

  const filename = `zap-scan-${new Date().toISOString().split('T')[0]}.json`;
  const filepath = resolve(REPORT_DIR, filename);
  writeFileSync(filepath, JSON.stringify(report, null, 2));
  console.log(`\nZAP scan report saved: ${filepath}`);
  console.log(`Summary: C:${summary.critical} H:${summary.high} M:${summary.medium} L:${summary.low} I:${summary.informational}`);
}

const target = process.argv.find(a => a.startsWith('--target='))?.split('=')[1] || 'http://localhost:3000';
runScan(target).catch(console.error);
