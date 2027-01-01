// RR-423 · the ONLY way the owner's write (copied from almi-det RR-419 via almi-goethe RR-420, proven on the owner's line) reaches the database: Neon over WebSockets on port 443 (the Neon serverless driver + Prisma's
// Neon adapter), the RR-416/RR-418 pattern. Port 5432 to Neon does not work on the owner's network, and the owner is never asked to
// change any network, IPv6, firewall or admin setting.
//
// DET-13 · IPv4 ONLY, INSIDE THIS PROCESS. IPv6 to Neon times out on the owner's line, and Node's "happy eyeballs" gave IPv4 only
// 250 ms (RR-418, 28 Nov). So, for this process alone (nothing on the machine is changed):
//   - dns.setDefaultResultOrder("ipv4first")
//   - net.setDefaultAutoSelectFamily(false)          (no family auto-select)
//   - every lookup the WebSocket makes asks for family 4, and the socket itself is opened with family 4.
// The URL is used exactly as pasted (no query parameters are added). Every interactive transaction uses TX_LIMITS (RR-419 fix 1: timeout 45 min).
import dns, { type LookupAddress, type LookupOneOptions } from "node:dns";
import net from "node:net";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { neonConfig } from "@neondatabase/serverless";
import WebSocket from "ws";

// RR-419 fix 1: 45 minutes. The batched write needs ~30 round trips; the limit only has to cover a very slow line with room to spare.
export const TX_LIMITS = { timeout: 2_700_000, maxWait: 60_000 } as const;

/** dns.lookup, but always family 4 (whatever the caller asked for). */
export function lookup4(hostname: string, options: LookupOneOptions | number | ((...a: unknown[]) => void), cb?: (...a: unknown[]) => void): void {
  const callback = (typeof options === "function" ? options : cb) as (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;
  const opts = typeof options === "object" && options ? options : {};
  const all = Boolean((opts as { all?: boolean }).all);
  dns.lookup(hostname, { ...opts, family: 4, all } as never, ((err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => callback(err, address, family)) as never);
}

let applied = false;
/** Make THIS process prefer and use IPv4 only. Idempotent. */
export function ipv4Only(): void {
  if (applied) return;
  dns.setDefaultResultOrder("ipv4first");
  if (typeof net.setDefaultAutoSelectFamily === "function") net.setDefaultAutoSelectFamily(false);
  applied = true;
}

/** A WebSocket that resolves and connects over IPv4 only (the `ws` package, so the lookup and family are ours to set). */
export class WebSocket4 extends WebSocket {
  constructor(address: string | URL, protocols?: string | string[]) {
    super(address, protocols, { family: 4, lookup: lookup4 as never, autoSelectFamily: false } as WebSocket.ClientOptions);
  }
}

export function neonUrl(raw: string | undefined): string {
  if (!raw) throw new Error("DATABASE_URL is not set");
  const s = raw.trim();
  const u = new URL(s);
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Error("DATABASE_URL is not a postgres URL");
  if (!/\.neon\.tech$/.test(u.hostname)) throw new Error("DATABASE_URL is not a Neon host; this script only talks to Neon over port 443");
  return s;
}

export function prisma443(raw = process.env.DATABASE_URL, ws: unknown = WebSocket4): PrismaClient {
  ipv4Only();
  neonConfig.webSocketConstructor = ws as typeof globalThis.WebSocket;
  neonConfig.useSecureWebSocket = true; // wss:// → port 443
  neonConfig.wsProxy = (host: string) => `${host}/v2`; // Neon's WebSocket endpoint on the database host, port 443
  neonConfig.pipelineConnect = false;
  return new PrismaClient({ adapter: new PrismaNeon({ connectionString: neonUrl(raw), connectionTimeoutMillis: 60_000 }) });
}

export function confirmed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.RR423_CONFIRM === "YES";
}
