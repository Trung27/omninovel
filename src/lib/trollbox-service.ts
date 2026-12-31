import type { Env, SessionUser, UserRole } from '../types';
import { applyWordFilters } from './advanced-service';
import { getOrSetOmniCache, getUpstashLiveMetrics } from './upstash-service';

export type TrollBoxTransportMode = 'auto' | 'light_poll' | 'realtime_do';

export interface TrollBoxMessageRow {
  seq: number;
  id: string;
  user_id: string;
  author_name: string;
  author_role: UserRole;
  body: string;
  created_at: string;
}

export interface TrollBoxSettingsRow {
  id: number;
  enabled: boolean;
  transport_mode: TrollBoxTransportMode;
  do_online_threshold: number;
  updated_at: string;
}

export interface TrollBoxSnapshot {
  enabled: boolean;
  messages: TrollBoxMessageRow[];
  latestSeq: number;
  onlineCount: number;
  transportMode: TrollBoxTransportMode;
  doBound: boolean;
  recommendWs: boolean;
  doThreshold: number;
}

const TROLLBOX_REDIS_KEY = 'omni:cache:trollbox:v1';
const MAX_STORED_TROLLBOX_MSGS = 120;
const VISIBLE_TROLLBOX_MSGS = 35;

let _trollboxTablesEnsured = false;
let _l1TrollboxState: {
  expiresAt: number;
  settings: TrollBoxSettingsRow;
  messages: TrollBoxMessageRow[];
  latestSeq: number;
} | null = null;
let _l1OnlineEstimate: { expiresAt: number; count: number } | null = null;

export async function ensureTrollBoxTables(db: D1Database): Promise<void> {
  if (_trollboxTablesEnsured) return;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS trollbox_messages (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_role TEXT NOT NULL DEFAULT 'reader',
        body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_trollbox_seq ON trollbox_messages(seq DESC)`),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS trollbox_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        enabled INTEGER NOT NULL DEFAULT 1,
        transport_mode TEXT NOT NULL DEFAULT 'auto',
        do_online_threshold INTEGER NOT NULL DEFAULT 15,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO trollbox_settings (id, enabled, transport_mode, do_online_threshold)
       VALUES (1, 1, 'auto', 15)`
    ),
  ]);
  _trollboxTablesEnsured = true;
}

function invalidateLocalTrollboxCache(): void {
  _l1TrollboxState = null;
}

export async function getTrollBoxSettings(db: D1Database): Promise<TrollBoxSettingsRow> {
  await ensureTrollBoxTables(db);
  const row = await db
    .prepare('SELECT * FROM trollbox_settings WHERE id = 1 LIMIT 1')
    .first<{
      id: number;
      enabled: number;
      transport_mode: string;
      do_online_threshold: number;
      updated_at: string;
    }>();

  if (!row) {
    return {
      id: 1,
      enabled: true,
      transport_mode: 'auto',
      do_online_threshold: 15,
      updated_at: '',
    };
  }

  const mode = (['auto', 'light_poll', 'realtime_do'].includes(row.transport_mode)
    ? row.transport_mode
    : 'auto') as TrollBoxTransportMode;

  return {
    id: 1,
    enabled: Boolean(row.enabled),
    transport_mode: mode,
    do_online_threshold: Math.max(2, Math.min(500, Number(row.do_online_threshold) || 15)),
    updated_at: row.updated_at || '',
  };
}

export async function updateTrollBoxSettings(
  db: D1Database,
  input: {
    enabled: boolean;
    transportMode: string;
    doOnlineThreshold: number;
  }
): Promise<void> {
  await ensureTrollBoxTables(db);
  const mode = ['auto', 'light_poll', 'realtime_do'].includes(input.transportMode)
    ? input.transportMode
    : 'auto';
  const threshold = Math.max(2, Math.min(500, Math.floor(Number(input.doOnlineThreshold) || 15)));
  await db
    .prepare(
      `UPDATE trollbox_settings
       SET enabled = ?,
           transport_mode = ?,
           do_online_threshold = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    )
    .bind(input.enabled ? 1 : 0, mode, threshold)
    .run();
  invalidateLocalTrollboxCache();
}

async function estimateCurrentOnlineReaders(env: Env): Promise<number> {
  const now = Date.now();
  if (_l1OnlineEstimate && _l1OnlineEstimate.expiresAt > now) {
    return _l1OnlineEstimate.count;
  }
  let count = 1;
  try {
    const up = await getUpstashLiveMetrics(env);
    if (up.reachable && typeof up.onlineReaders5m === 'number') {
      count = Math.max(1, up.onlineReaders5m);
    }
  } catch {}
  _l1OnlineEstimate = { expiresAt: now + 20_000, count };
  return count;
}

async function loadCachedTrollBoxCore(env: Env): Promise<{
  settings: TrollBoxSettingsRow;
  messages: TrollBoxMessageRow[];
  latestSeq: number;
}> {
  const now = Date.now();
  if (_l1TrollboxState && _l1TrollboxState.expiresAt > now) {
    return _l1TrollboxState;
  }

  const data = await getOrSetOmniCache(env, TROLLBOX_REDIS_KEY, 45, async () => {
    await ensureTrollBoxTables(env.DB);
    const [settings, msgsRes] = await Promise.all([
      getTrollBoxSettings(env.DB),
      env.DB.prepare(
        `SELECT seq, id, user_id, author_name, author_role, body, created_at
         FROM trollbox_messages
         ORDER BY seq DESC
         LIMIT ?`
      )
        .bind(VISIBLE_TROLLBOX_MSGS)
        .all<TrollBoxMessageRow>(),
    ]);
    const desc = msgsRes.results || [];
    const asc = desc.slice().reverse();
    const latestSeq = asc.length > 0 ? asc[asc.length - 1].seq : 0;
    return { settings, messages: asc, latestSeq };
  });

  _l1TrollboxState = {
    expiresAt: now + 8_000,
    settings: data.settings,
    messages: data.messages,
    latestSeq: data.latestSeq,
  };
  return _l1TrollboxState;
}

export async function getTrollBoxSnapshot(env: Env): Promise<TrollBoxSnapshot> {
  const [core, onlineCount] = await Promise.all([
    loadCachedTrollBoxCore(env),
    estimateCurrentOnlineReaders(env),
  ]);

  const doBound = Boolean(env.TROLL_BOX_DO);
  const recommendWs =
    doBound &&
    core.settings.enabled &&
    (core.settings.transport_mode === 'realtime_do' ||
      (core.settings.transport_mode === 'auto' && onlineCount >= core.settings.do_online_threshold));

  return {
    enabled: core.settings.enabled,
    messages: core.messages,
    latestSeq: core.latestSeq,
    onlineCount,
    transportMode: core.settings.transport_mode,
    doBound,
    recommendWs,
    doThreshold: core.settings.do_online_threshold,
  };
}

async function broadcastToDurableObject(env: Env, eventPayload: Record<string, unknown>): Promise<void> {
  if (!env.TROLL_BOX_DO) return;
  try {
    const id = env.TROLL_BOX_DO.idFromName('global-trollbox');
    const stub = env.TROLL_BOX_DO.get(id);
    await stub.fetch('https://trollbox.internal/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(eventPayload),
    });
  } catch {}
}

export async function postTrollBoxMessage(
  env: Env,
  user: SessionUser,
  rawBody: string
): Promise<TrollBoxMessageRow> {
  // Fresh settings read (not the L1/Redis snapshot cache): when the box is
  // disabled in admin, posting must stop immediately, not just hide the UI.
  const settings = await getTrollBoxSettings(env.DB);
  if (!settings.enabled) {
    throw new Error('Khu tán gẫu đang tạm tắt.');
  }
  const trimmed = rawBody.replace(/\s+/g, ' ').trim();
  if (!trimmed) {
    throw new Error('Vui lòng nhập nội dung tán gẫu.');
  }
  if (trimmed.length > 280) {
    throw new Error('Tin nhắn Troll Box tối đa 280 ký tự.');
  }

  const cleanBody = await applyWordFilters(env.DB, trimmed);
  const id = `tb-${crypto.randomUUID().slice(0, 10)}`;

  await env.DB.prepare(
    `INSERT INTO trollbox_messages (id, user_id, author_name, author_role, body)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(id, user.id, user.display_name, user.role, cleanBody)
    .run();

  // Keep table compact (prune older than latest MAX_STORED_TROLLBOX_MSGS rows occasionally)
  await env.DB.prepare(
    `DELETE FROM trollbox_messages
     WHERE seq NOT IN (SELECT seq FROM trollbox_messages ORDER BY seq DESC LIMIT ?)`
  )
    .bind(MAX_STORED_TROLLBOX_MSGS)
    .run()
    .catch(() => {});

  const created = await env.DB.prepare(
    'SELECT seq, id, user_id, author_name, author_role, body, created_at FROM trollbox_messages WHERE id = ? LIMIT 1'
  )
    .bind(id)
    .first<TrollBoxMessageRow>();

  invalidateLocalTrollboxCache();

  if (created) {
    await broadcastToDurableObject(env, {
      type: 'new_message',
      message: created,
    });
  }

  return created!;
}

export async function deleteTrollBoxMessage(env: Env, id: string): Promise<void> {
  await ensureTrollBoxTables(env.DB);
  await env.DB.prepare('DELETE FROM trollbox_messages WHERE id = ?').bind(id).run();
  invalidateLocalTrollboxCache();
  await broadcastToDurableObject(env, {
    type: 'delete_message',
    id,
  });
}

export async function clearAllTrollBoxMessages(env: Env): Promise<void> {
  await ensureTrollBoxTables(env.DB);
  await env.DB.prepare('DELETE FROM trollbox_messages').run();
  invalidateLocalTrollboxCache();
  await broadcastToDurableObject(env, {
    type: 'clear_all',
  });
}

/**
 * Hibernatable Cloudflare Durable Object for Real-Time Community Troll Box
 * Activated automatically when online traffic crosses threshold (or forced in /admin).
 * Uses WebSocket Hibernation (`state.acceptWebSocket`) so idle sockets consume ~0 CPU/RAM.
 */
export class TrollBoxRoom implements DurableObject {
  private state: DurableObjectState;

  constructor(state: DurableObjectState, _env: Env) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/broadcast' && request.method === 'POST') {
      const payload = await request.text();
      const sockets = this.state.getWebSockets();
      let sent = 0;
      for (const ws of sockets) {
        try {
          ws.send(payload);
          sent++;
        } catch {}
      }
      return Response.json({ ok: true, sent, wsOnline: sockets.length });
    }

    if (url.pathname === '/stats') {
      return Response.json({ wsOnline: this.state.getWebSockets().length });
    }

    const upgrade = request.headers.get('Upgrade');
    if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket Upgrade', { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.state.acceptWebSocket(server);

    const wsOnline = this.state.getWebSockets().length;
    const presenceMsg = JSON.stringify({ type: 'presence', wsOnline });
    for (const ws of this.state.getWebSockets()) {
      try {
        ws.send(presenceMsg);
      } catch {}
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const text = typeof message === 'string' ? message : '';
    if (text === 'ping' || text.includes('"ping"')) {
      try {
        ws.send(
          JSON.stringify({
            type: 'pong',
            wsOnline: this.state.getWebSockets().length,
          })
        );
      } catch {}
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {}
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, 'WebSocket Error');
    } catch {}
  }
}
