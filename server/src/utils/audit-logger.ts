import crypto from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const GENESIS_HASH = '0'.repeat(64);

// Persist the chain head across restarts so the HMAC chain stays continuous and
// the verifier does not see a false break (seq reset to 0 / genesis prev_hmac)
// every time the backend process restarts.
const STATE_PATH =
  process.env.AUDIT_CHAIN_STATE ??
  join(process.env.SECURE_STORAGE_DIR ?? '/secure_storage', '.audit-chain-state.json');

let prevHmac = GENESIS_HASH;
let seq = 0;

try {
  const saved = JSON.parse(readFileSync(STATE_PATH, 'utf8')) as { seq?: number; prevHmac?: string };
  if (typeof saved.seq === 'number' && typeof saved.prevHmac === 'string') {
    seq = saved.seq;
    prevHmac = saved.prevHmac;
  }
} catch {
  // No prior state (first boot) — start the chain from genesis.
}

const rawKey = process.env.LOG_HMAC_KEY;
const key = rawKey ? Buffer.from(rawKey, 'hex') : null;

if (!key) {
  process.stderr.write('[audit-logger] LOG_HMAC_KEY not set — HMAC chaining disabled\n');
}

// Deterministic stringification (key sort) so server and verifier produce
// the same byte sequence regardless of object construction order.
function stableStringify(obj: Record<string, unknown>): string {
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(obj).sort()) sorted[k] = obj[k];
  return JSON.stringify(sorted);
}

function computeHmac(data: string): string {
  if (!key) return 'no-key';
  return crypto.createHmac('sha256', key).update(data).digest('hex');
}

export function emitAuditLog(payload: Record<string, unknown>): void {
  seq++;
  const entry: Record<string, unknown> = {
    log_type: 'AUDIT',
    seq,
    ts: new Date().toISOString(),
    prev_hmac: prevHmac,
    ...payload,
  };
  const hmac = computeHmac(stableStringify(entry));
  prevHmac = hmac;

  // Persist before emitting so a crash can't advance the visible chain past the
  // saved head. Single-threaded, low-volume audit path — sync write is fine.
  try {
    writeFileSync(STATE_PATH, JSON.stringify({ seq, prevHmac }));
  } catch (err) {
    process.stderr.write(`[audit-logger] failed to persist chain state: ${String(err)}\n`);
  }

  process.stdout.write(JSON.stringify({ ...entry, hmac }) + '\n');
}
