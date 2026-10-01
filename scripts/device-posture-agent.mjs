#!/usr/bin/env node
/**
 * CloudSentinel device posture agent (Windows).
 *
 * Reads this machine's security status from Windows itself and reports it to
 * the CloudSentinel API, which rescores the signed-in user's sessions from
 * this device. Nothing is assumed: a reading the agent cannot take is sent as
 * null / "unknown" and counts as not verified.
 *
 *   Endpoint protection  Windows Security Center (root/SecurityCenter2): is any
 *                        registered antivirus product enabled? Readable without
 *                        admin rights. Note this is antivirus/endpoint
 *                        protection status, not a full EDR telemetry check.
 *   Disk encryption      BitLocker protection status of the system drive, from
 *                        the Shell property System.Volume.BitLockerProtection
 *                        (readable without admin rights).
 *   Patch level          Days since the most recent installed update
 *                        (Get-HotFix): <= 35 current, <= 65 one cycle behind,
 *                        otherwise outdated.
 *
 * Usage (run on the same machine you signed in from):
 *   node scripts/device-posture-agent.mjs --user admin
 *   node scripts/device-posture-agent.mjs --user admin --interval 300   # re-report every 5 min
 *
 * Needs DEVICE_POSTURE_SECRET (read from the environment, or from .env in the
 * project root). --server defaults to http://localhost:3001.
 */
import { execFileSync } from 'child_process';
import { existsSync } from 'fs';
import { hostname } from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const projectEnv = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');
if (!process.env.DEVICE_POSTURE_SECRET && existsSync(projectEnv)) process.loadEnvFile(projectEnv);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const server = arg('server', 'http://localhost:3001');
const username = arg('user', process.env.CLOUDSENTINEL_USERNAME);
const intervalSeconds = Number(arg('interval', '0'));
const secret = process.env.DEVICE_POSTURE_SECRET;

if (process.platform !== 'win32') {
  console.error('This agent reads Windows security status and only runs on Windows.');
  process.exit(2);
}
if (!username) {
  console.error('Pass the dashboard username: --user <name>');
  process.exit(2);
}
if (!secret) {
  console.error('DEVICE_POSTURE_SECRET is not set (environment or project .env).');
  process.exit(2);
}

function powershell(script) {
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
    }).trim();
    return out ? JSON.parse(out) : null;
  } catch {
    return undefined; // could not read
  }
}

/** Security Center productState: bits 12-15 of the middle byte flag "enabled". */
function readEndpointProtection() {
  const raw = powershell(
    'Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct '
    + '| Select-Object displayName, productState | ConvertTo-Json -Compress'
  );
  if (raw === undefined || raw === null) return { active: false, products: null };
  const products = (Array.isArray(raw) ? raw : [raw]).map((p) => ({
    name: p.displayName,
    enabled: ((p.productState >> 8) & 0x10) === 0x10,
    upToDate: (p.productState & 0x10) === 0,
  }));
  return { active: products.some((p) => p.enabled), products };
}

/**
 * System.Volume.BitLockerProtection: 1 = on, 6 = on (locked); 2 = off,
 * 3 = encrypting, 4 = decrypting, 5 = suspended, 0/empty = not protected or
 * BitLocker unavailable (e.g. Windows Home). Only 1 and 6 count as encrypted.
 */
function readDiskEncryption() {
  const raw = powershell(
    '$v = (New-Object -ComObject Shell.Application).NameSpace("$env:SystemDrive\\").Self'
    + '.ExtendedProperty("System.Volume.BitLockerProtection"); ConvertTo-Json @{ value = $v } -Compress'
  );
  if (raw === undefined) return { encrypted: null, bitLockerProtection: null };
  const value = raw?.value ?? null;
  return { encrypted: value === 1 || value === 6, bitLockerProtection: value };
}

function readPatchLevel() {
  const raw = powershell(
    'Get-HotFix | Where-Object InstalledOn | Sort-Object InstalledOn -Descending | Select-Object -First 1 '
    + 'HotFixID, @{n="InstalledOn";e={$_.InstalledOn.ToString("o")}} | ConvertTo-Json -Compress'
  );
  if (!raw?.InstalledOn) return { osPatch: 'unknown', latestUpdate: null, daysSinceUpdate: null };
  const days = Math.floor((Date.now() - new Date(raw.InstalledOn).getTime()) / 86400000);
  const osPatch = days <= 35 ? 'current' : days <= 65 ? '1-behind' : 'outdated';
  return { osPatch, latestUpdate: raw.HotFixID, daysSinceUpdate: days };
}

async function reportOnce() {
  const protection = readEndpointProtection();
  const disk = readDiskEncryption();
  const patch = readPatchLevel();

  const report = {
    username,
    source: 'windows-agent',
    hostname: hostname(),
    edrActive: protection.active,
    diskEncrypted: disk.encrypted,
    osPatch: patch.osPatch,
    details: {
      endpointProtectionProducts: protection.products,
      bitLockerProtection: disk.bitLockerProtection,
      latestUpdate: patch.latestUpdate,
      daysSinceUpdate: patch.daysSinceUpdate,
    },
  };

  console.log(`[${new Date().toISOString()}] Readings from ${report.hostname}:`);
  console.log(`  Endpoint protection: ${protection.active ? 'active' : 'not active'}`
    + (protection.products ? ` (${protection.products.map((p) => `${p.name}: ${p.enabled ? 'on' : 'off'}`).join(', ')})` : ' (could not read)'));
  console.log(`  Disk encryption:     ${disk.encrypted === null ? 'could not read' : disk.encrypted ? 'BitLocker on' : `not encrypted (BitLocker status ${disk.bitLockerProtection ?? 'unavailable'})`}`);
  console.log(`  Patch level:         ${patch.osPatch}${patch.latestUpdate ? ` (${patch.latestUpdate}, ${patch.daysSinceUpdate} days ago)` : ''}`);

  const res = await fetch(`${server}/api/v1/device-posture`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CloudSentinel-Token': secret },
    body: JSON.stringify(report),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`  Server refused the report (${res.status}): ${body.error?.message ?? res.statusText}`);
    return false;
  }
  for (const s of body.data.sessions) {
    console.log(`  Session ${s.sessionId}: device ${s.deviceStatus}, trust score ${s.trustScore} `
      + `(identity ${s.subScores.identity}, device ${s.subScores.device}, behaviour ${s.subScores.behavior}, network ${s.subScores.network})`);
  }
  return true;
}

const ok = await reportOnce();
if (intervalSeconds > 0) {
  console.log(`Reporting every ${intervalSeconds}s. Press Ctrl+C to stop.`);
  setInterval(reportOnce, intervalSeconds * 1000);
} else {
  // exitCode rather than process.exit(): exiting while fetch's sockets are
  // still closing trips a libuv assertion on Windows.
  process.exitCode = ok ? 0 : 1;
}
