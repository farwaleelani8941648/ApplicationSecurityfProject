import express from 'express';
import crypto from 'node:crypto';
import axios from 'axios';

const LOKI_URL = process.env.LOKI_URL ?? 'http://loki:3100';
const KEY_HEX = process.env.LOG_HMAC_KEY;
const key = KEY_HEX ? Buffer.from(KEY_HEX, 'hex') : null;
const VERIFY_INTERVAL_MS = 30_000;

if (!key) {
  console.warn('[verifier] LOG_HMAC_KEY not set — HMAC verification disabled');
}

interface ChainState {
  prevHmac: string;
  lastSeq: number;
  lastVerifiedTs: string;
}
const chains = new Map<string, ChainState>();
const reportedBreaches = new Set<string>(); // "source:seq"

function stableStringify(obj: Record<string, unknown>): string {
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(obj).sort()) sorted[k] = obj[k];
  return JSON.stringify(sorted);
}

function computeHmac(data: string): string {
  if (!key) return 'no-key';
  return crypto.createHmac('sha256', key).update(data).digest('hex');
}

function getChain(source: string): ChainState {
  if (!chains.has(source)) {
    // On startup, look back 24h to catch recent entries.
    chains.set(source, {
      prevHmac: '0'.repeat(64),
      lastSeq: 0,
      lastVerifiedTs: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    });
  }
  return chains.get(source)!;
}

// ── Transparent proxy ────────────────────────────────────────────────────────
// Alloy sends Snappy-compressed protobuf by default — we forward it as-is so
// Loki always receives the logs regardless of the content type.

const app = express();

// Read the raw body without any decompression — Alloy sends Snappy-encoded
// protobuf which Express's body-parser doesn't understand.
// We stream the bytes directly and forward them unchanged to Loki.
app.post('/loki/api/v1/push', (req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    const headers: Record<string, string> = {};
    if (req.headers['content-type'])     headers['Content-Type']     = req.headers['content-type'] as string;
    if (req.headers['content-encoding']) headers['Content-Encoding'] = req.headers['content-encoding'] as string;

    axios
      .post(`${LOKI_URL}/loki/api/v1/push`, body, {
        headers,
        decompress: false,
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
      })
      .then(() => res.sendStatus(204))
      .catch((err) => {
        console.error('[verifier] Failed to forward to Loki:', err?.message);
        res.status(502).json({ error: 'upstream_loki_unavailable' });
      });
  });
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.listen(3101, () => console.log('[verifier] Listening on :3101'));

// ── Background HMAC chain verifier ───────────────────────────────────────────
// Every 30 s, queries Loki for AUDIT entries newer than the last verified one,
// re-computes the HMAC chain, and writes a breach event back to Loki when
// an inconsistency is detected.

interface AuditEntry {
  log_type: string;
  seq: number;
  ts: string;
  prev_hmac: string;
  hmac: string;
  [key: string]: unknown;
}

async function verifySource(source: string): Promise<void> {
  const chain = getChain(source);

  const startNs = new Date(chain.lastVerifiedTs).getTime() * 1_000_000;
  const endNs   = Date.now() * 1_000_000;

  const res = await axios.get<{
    data: { result: { stream: Record<string, string>; values: [string, string][] }[] };
  }>(`${LOKI_URL}/loki/api/v1/query_range`, {
    params: {
      query:     `{source="${source}",log_type="AUDIT"}`,
      start:     startNs,
      end:       endNs,
      limit:     1000,
      direction: 'forward',
    },
  });

  const streams = res.data.data.result;
  if (!streams.length) return;

  const entries: AuditEntry[] = [];
  for (const stream of streams) {
    for (const [, line] of stream.values) {
      try {
        const parsed = JSON.parse(line) as AuditEntry;
        if (parsed.log_type === 'AUDIT' && parsed.seq > chain.lastSeq) {
          entries.push(parsed);
        }
      } catch { /* skip non-JSON lines */ }
    }
  }
  if (!entries.length) return;

  entries.sort((a, b) => a.seq - b.seq);

  for (const entry of entries) {
    const { hmac: claimed, ...withoutHmac } = entry as Record<string, unknown> & {
      hmac: string;
    };

    const expectedHmac = computeHmac(
      stableStringify(withoutHmac as Record<string, unknown>)
    );
    const hmacOk  = !key || claimed === expectedHmac;
    const chainOk = (withoutHmac.prev_hmac as string) === chain.prevHmac;

    if (hmacOk && chainOk) {
      chain.prevHmac        = claimed;
      chain.lastSeq         = entry.seq;
      chain.lastVerifiedTs  = entry.ts;
    } else {
      const reason    = !hmacOk ? 'HMAC_INVALID' : 'CHAIN_BROKEN';
      const breachKey = `${source}:${entry.seq}`;

      if (!reportedBreaches.has(breachKey)) {
        reportedBreaches.add(breachKey);
        console.error(
          JSON.stringify({
            alert: 'INTEGRITY_BREACH',
            reason,
            source,
            seq: entry.seq,
            detected_at: new Date().toISOString(),
          })
        );
        await writeBreach(source, entry.seq, reason);
      }
      break; // Stop at first breach to avoid cascade of false errors.
    }
  }
}

async function writeBreach(
  source: string,
  seq: number,
  reason: string
): Promise<void> {
  const tsNs = (Date.now() * 1_000_000).toString();
  await axios.post(
    `${LOKI_URL}/loki/api/v1/push`,
    {
      streams: [
        {
          stream: { log_type: 'INTEGRITY_CHECK', integrity_status: 'quarantine', source },
          values: [
            [
              tsNs,
              JSON.stringify({
                log_type:         'INTEGRITY_CHECK',
                integrity_status: 'quarantine',
                reason,
                source,
                seq,
                detected_at:      new Date().toISOString(),
              }),
            ],
          ],
        },
      ],
    },
    { headers: { 'Content-Type': 'application/json' } }
  );
}

async function runVerification(): Promise<void> {
  if (!key) return;
  try {
    await verifySource('app-server');
  } catch (err) {
    console.error('[verifier] Verification run failed:', err);
  }
}

// Initial run after 15 s (give Loki time to ingest first entries).
setTimeout(() => { runVerification().catch(console.error); }, 15_000);
setInterval(() => { runVerification().catch(console.error); }, VERIFY_INTERVAL_MS);
