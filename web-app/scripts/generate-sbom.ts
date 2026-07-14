#!/usr/bin/env tsx
/**
 * Radha AI SBOM (Software Bill of Materials) Generator
 * Creates SPDX 2.3 compliant SBOM for dependency transparency
 * Usage: npx tsx scripts/generate-sbom.ts
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';
import { execSync } from 'child_process';

const WEB_APP_DIR = resolve(__dirname, '..');
const REPORT_DIR = resolve(WEB_APP_DIR, 'security-reports');

interface PackageInfo {
  name: string;
  version: string;
  licenses: string;
  repository?: string;
  publisher?: string;
  email?: string;
}

function main() {
  if (!existsSync(REPORT_DIR)) {
    mkdirSync(REPORT_DIR, { recursive: true });
  }

  const packageJson = JSON.parse(readFileSync(resolve(WEB_APP_DIR, 'package.json'), 'utf-8'));
  const allDeps = { ...packageJson.dependencies, ...packageJson.devDependencies };

  let licenseOutput = '';
  try {
    licenseOutput = execSync('npx license-checker --json', { cwd: WEB_APP_DIR, encoding: 'utf-8' });
  } catch (err: any) {
    licenseOutput = err.stdout || '{}';
  }

  let licenseData: Record<string, PackageInfo> = {};
  try {
    licenseData = JSON.parse(licenseOutput);
  } catch {
    licenseData = {};
  }

  const sbom = {
    spdxVersion: 'SPDX-2.3',
    dataLicense: 'CC0-1.0',
    SPDXID: 'SPDXRef-DOCUMENT',
    name: 'radha-ai-web-app',
    creationInfo: {
      created: new Date().toISOString(),
      creators: ['Tool: radha-ai-sbom-generator', 'Organization: Radha AI'],
    },
    packages: Object.entries(allDeps).map(([name, version]) => {
      const pkgName = `npm/${name}`;
      const pkgInfo = licenseData[pkgName] || licenseData[`${name}@${version}`] || {};
      return {
        SPDXID: `SPDXRef-${name.replace(/[@/]/g, '-')}`,
        name,
        versionInfo: String(version),
        downloadLocation: pkgInfo.repository || 'NOASSERTION',
        licenseConcluded: pkgInfo.licenses || 'NOASSERTION',
        copyrightText: 'NOASSERTION',
        supplier: pkgInfo.publisher ? `Person: ${pkgInfo.publisher}` : 'NOASSERTION',
        externalRefs: [
          {
            referenceCategory: 'PACKAGE-MANAGER',
            referenceType: 'purl',
            referenceLocator: `pkg:npm/${name}@${version}`,
          },
        ],
      };
    }),
    relationships: Object.keys(allDeps).map(name => ({
      spdxElementId: 'SPDXRef-DOCUMENT',
      relatedSpdxElement: `SPDXRef-${name.replace(/[@/]/g, '-')}`,
      relationshipType: 'DESCRIBES',
    })),
  };

  const filename = `radha-ai-sbom-${new Date().toISOString().split('T')[0]}.json`;
  const filepath = resolve(REPORT_DIR, filename);
  writeFileSync(filepath, JSON.stringify(sbom, null, 2));
  console.log(`SBOM generated: ${filepath}`);
  console.log(`Total packages: ${sbom.packages.length}`);
}

main();
