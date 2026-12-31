import type { Env, StoryRow } from '../types';
import { getOrSetOmniCache } from './upstash-service';

const PINECONE_API_VERSION = '2025-04';
const PINECONE_CONTROL_URL = 'https://api.pinecone.io';

export interface PineconeSettingsRow {
  id: number;
  api_key: string;
  index_host: string;
  index_name: string;
  namespace: string;
  embed_model: string;
  enabled: number;
  enable_semantic_search: number;
  enable_recommendations: number;
  auto_sync: number;
  last_synced_count: number;
  last_synced_at: string;
  updated_at: string;
}

export interface ResolvedPineconeConfig {
  apiKey: string;
  keySource: 'db' | 'env' | 'none';
  indexHost: string;
  indexUrl: string;
  indexName: string;
  namespace: string;
  embedModel: string;
  enabled: boolean;
  enableSemanticSearch: boolean;
  enableRecommendations: boolean;
  autoSync: boolean;
  lastSyncedCount: number;
  lastSyncedAt: string;
  isReady: boolean;
}

export interface PineconeLiveStats {
  reachable: boolean;
  totalVectors: number | null;
  namespaceVectors: number | null;
  dimension: number | null;
  indexFullness: number | null;
  error?: string;
}

interface PineconeControlIndexInfo {
  name: string;
  host?: string;
  dimension?: number;
  metric?: string;
  status?: { ready?: boolean; state?: string };
  embed?: { model?: string };
}

let _pineconeTablesEnsured = false;
let _pineconeConfigCache: { expiresAt: number; value: ResolvedPineconeConfig } | null = null;

export async function ensurePineconeTables(db: D1Database): Promise<void> {
  if (_pineconeTablesEnsured) return;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS pinecone_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        api_key TEXT NOT NULL DEFAULT '',
        index_host TEXT NOT NULL DEFAULT '',
        index_name TEXT NOT NULL DEFAULT 'omninovel-stories',
        namespace TEXT NOT NULL DEFAULT 'stories',
        embed_model TEXT NOT NULL DEFAULT 'multilingual-e5-large',
        enabled INTEGER NOT NULL DEFAULT 1,
        enable_semantic_search INTEGER NOT NULL DEFAULT 1,
        enable_recommendations INTEGER NOT NULL DEFAULT 1,
        auto_sync INTEGER NOT NULL DEFAULT 1,
        last_synced_count INTEGER NOT NULL DEFAULT 0,
        last_synced_at TEXT NOT NULL DEFAULT '',
        last_sync_attempt_at TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO pinecone_settings (
        id, api_key, index_host, index_name, namespace, embed_model,
        enabled, enable_semantic_search, enable_recommendations, auto_sync
      ) VALUES (
        1, '', '', 'omninovel-stories', 'stories', 'multilingual-e5-large',
        1, 1, 1, 1
      )`
    ),
  ]);
  // Older installs predate the attempt stamp used to throttle cron resyncs.
  await db
    .prepare("ALTER TABLE pinecone_settings ADD COLUMN last_sync_attempt_at TEXT NOT NULL DEFAULT ''")
    .run()
    .catch(() => {});
  _pineconeTablesEnsured = true;
}

export function normalizePineconeHost(rawHost?: string): { host: string; url: string } | null {
  const trimmed = (rawHost || '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProto);
    if (!u.hostname || !u.hostname.includes('.')) return null;
    return {
      host: u.host,
      url: `https://${u.host}`,
    };
  } catch {
    return null;
  }
}


export async function getPineconeConfig(env: Env): Promise<ResolvedPineconeConfig> {
  if (_pineconeConfigCache && Date.now() < _pineconeConfigCache.expiresAt) {
    return _pineconeConfigCache.value;
  }

  await ensurePineconeTables(env.DB);
  const row = await env.DB.prepare('SELECT * FROM pinecone_settings WHERE id = 1 LIMIT 1').first<PineconeSettingsRow>();

  const dbKey = (row?.api_key || '').trim();
  const envKey = (env.PINECONE_API_KEY || '').trim();
  const apiKey = dbKey || envKey;
  const keySource: ResolvedPineconeConfig['keySource'] = dbKey ? 'db' : envKey ? 'env' : 'none';

  const rawHost = (row?.index_host || '').trim() || (env.PINECONE_INDEX_HOST || '').trim();
  const parsedHost = normalizePineconeHost(rawHost);
  const indexHost = parsedHost?.host || '';
  const indexUrl = parsedHost?.url || '';

  const indexName = (row?.index_name || 'omninovel-stories').trim() || 'omninovel-stories';
  const namespace = (row?.namespace || 'stories').trim() || 'stories';
  const embedModel = (row?.embed_model || 'multilingual-e5-large').trim() || 'multilingual-e5-large';

  const enabled = row ? Boolean(row.enabled) : true;
  const enableSemanticSearch = row ? Boolean(row.enable_semantic_search) : true;
  const enableRecommendations = row ? Boolean(row.enable_recommendations) : true;
  const autoSync = row ? Boolean(row.auto_sync) : true;
  const lastSyncedCount = row?.last_synced_count || 0;
  const lastSyncedAt = row?.last_synced_at || '';

  const isReady = Boolean(enabled && apiKey.length >= 16 && indexUrl);

  const resolved: ResolvedPineconeConfig = {
    apiKey,
    keySource,
    indexHost,
    indexUrl,
    indexName,
    namespace,
    embedModel,
    enabled,
    enableSemanticSearch,
    enableRecommendations,
    autoSync,
    lastSyncedCount,
    lastSyncedAt,
    isReady,
  };
  _pineconeConfigCache = { expiresAt: Date.now() + 60_000, value: resolved };
  return resolved;
}

async function fetchPineconeWithTimeout(
  url: string,
  apiKey: string,
  init: { method?: string; body?: unknown },
  timeoutMs = 5000
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: init.method || 'POST',
      headers: {
        'Api-Key': apiKey,
        'X-Pinecone-Api-Version': PINECONE_API_VERSION,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Automatically discovers an existing Pinecone Serverless index on the user's account,
 * or creates a free `omninovel-stories` index (1024 dims, cosine, AWS us-east-1) if none exists.
 */
export async function discoverOrProvisionPineconeIndex(
  apiKey: string,
  preferredName = 'omninovel-stories',
  preferredModel = 'multilingual-e5-large'
): Promise<{ ok: boolean; host?: string; indexName?: string; embedModel?: string; createdNew?: boolean; error?: string }> {
  try {
    const listRes = await fetchPineconeWithTimeout(
      `${PINECONE_CONTROL_URL}/indexes`,
      apiKey,
      { method: 'GET' },
      6000
    );
    if (!listRes.ok) {
      const txt = (await listRes.text().catch(() => '')).slice(0, 200);
      return {
        ok: false,
        error: `Pinecone từ chối API Key (HTTP ${listRes.status}${txt ? ': ' + txt : ''}).`,
      };
    }

    const listData = (await listRes.json().catch(() => ({}))) as { indexes?: PineconeControlIndexInfo[] };
    const indexes = Array.isArray(listData.indexes) ? listData.indexes : [];

    const exact = indexes.find((ix) => ix.name === preferredName && ix.host);
    const dim1024 = indexes.find((ix) => ix.dimension === 1024 && ix.host);
    const anyReady = indexes.find((ix) => Boolean(ix.host));
    const chosen = exact || dim1024 || anyReady;

    if (chosen && chosen.host) {
      const detectedModel = chosen.embed?.model || preferredModel;
      return {
        ok: true,
        host: chosen.host,
        indexName: chosen.name,
        embedModel: detectedModel,
        createdNew: false,
      };
    }

    // No index exists yet -> auto-provision free AWS us-east-1 Serverless Index (1024 dims for multilingual-e5-large)
    const cleanName =
      preferredName
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'omninovel-stories';

    const createRes = await fetchPineconeWithTimeout(
      `${PINECONE_CONTROL_URL}/indexes`,
      apiKey,
      {
        method: 'POST',
        body: {
          name: cleanName,
          dimension: 1024,
          metric: 'cosine',
          spec: {
            serverless: {
              cloud: 'aws',
              region: 'us-east-1',
            },
          },
        },
      },
      10_000
    );

    if (!createRes.ok) {
      const errBody = (await createRes.text().catch(() => '')).slice(0, 220);
      return {
        ok: false,
        error: `Không thể tự động tạo Index trên Pinecone (HTTP ${createRes.status}: ${errBody}). Hãy tạo Index 1024 chiều (cosine) trên Pinecone Console và dán Index Host vào.`,
      };
    }

    const created = (await createRes.json()) as PineconeControlIndexInfo;
    return {
      ok: true,
      host: created.host || '',
      indexName: created.name || cleanName,
      embedModel: preferredModel,
      createdNew: true,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Lỗi kết nối tới Pinecone Control Plane API.',
    };
  }
}

export async function updatePineconeConfig(
  db: D1Database,
  input: {
    newApiKey?: string;
    newIndexHost?: string;
    indexName?: string;
    namespace?: string;
    embedModel?: string;
    clearDbKeys?: boolean;
    enabled: boolean;
    enableSemanticSearch: boolean;
    enableRecommendations: boolean;
    autoSync: boolean;
  }
): Promise<{ ok: boolean; autoProvisionNote?: string; error?: string }> {
  await ensurePineconeTables(db);
  const current = await db
    .prepare('SELECT api_key, index_host, index_name, embed_model FROM pinecone_settings WHERE id = 1 LIMIT 1')
    .first<{ api_key: string; index_host: string; index_name: string; embed_model: string }>();

  let nextApiKey = current?.api_key || '';
  let nextHost = current?.index_host || '';
  let nextIndexName = (input.indexName || current?.index_name || 'omninovel-stories').trim() || 'omninovel-stories';
  let nextModel = (input.embedModel || current?.embed_model || 'multilingual-e5-large').trim() || 'multilingual-e5-large';
  const nextNamespace = (input.namespace || 'stories').trim().replace(/[^A-Za-z0-9_-]/g, '_') || 'stories';
  let autoProvisionNote = '';

  if (input.clearDbKeys) {
    nextApiKey = '';
    nextHost = '';
  } else {
    if (input.newApiKey && input.newApiKey.trim().length > 0) {
      const candidateKey = input.newApiKey.trim();
      if (candidateKey.length < 16 || /\s/.test(candidateKey)) {
        return {
          ok: false,
          error: 'PINECONE_API_KEY không hợp lệ. Mã chuẩn thường bắt đầu bằng pcsk_...',
        };
      }
      nextApiKey = candidateKey;
    }

    if (input.newIndexHost !== undefined && input.newIndexHost.trim().length > 0) {
      const parsed = normalizePineconeHost(input.newIndexHost);
      if (!parsed) {
        return {
          ok: false,
          error: 'PINECONE_INDEX_HOST không hợp lệ. Ví dụ chuẩn: https://omninovel-xxxx.svc.aped-xxxx.pinecone.io',
        };
      }
      nextHost = parsed.host;
    }

    // If we have an API Key but Index Host is still empty, auto-discover or auto-create Serverless Index!
    if (nextApiKey && !nextHost) {
      const discovered = await discoverOrProvisionPineconeIndex(nextApiKey, nextIndexName, nextModel);
      if (!discovered.ok) {
        return { ok: false, error: discovered.error };
      }
      if (discovered.host) {
        nextHost = discovered.host;
        nextIndexName = discovered.indexName || nextIndexName;
        nextModel = discovered.embedModel || nextModel;
        autoProvisionNote = discovered.createdNew
          ? `Đã tự động khởi tạo Serverless Index mới "${nextIndexName}" (${nextHost}) trên Pinecone!`
          : `Đã tự động nhận diện Index "${nextIndexName}" (${nextHost}) trên Pinecone!`;
      }
    }
  }

  await db
    .prepare(
      `UPDATE pinecone_settings
       SET api_key = ?,
           index_host = ?,
           index_name = ?,
           namespace = ?,
           embed_model = ?,
           enabled = ?,
           enable_semantic_search = ?,
           enable_recommendations = ?,
           auto_sync = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    )
    .bind(
      nextApiKey,
      nextHost,
      nextIndexName,
      nextNamespace,
      nextModel,
      input.enabled ? 1 : 0,
      input.enableSemanticSearch ? 1 : 0,
      input.enableRecommendations ? 1 : 0,
      input.autoSync ? 1 : 0
    )
    .run();

  _pineconeConfigCache = null;
  return { ok: true, autoProvisionNote: autoProvisionNote || undefined };
}

/**
 * Generates dense embeddings via Pinecone Hosted Inference (`multilingual-e5-large` / `llama-text-embed-v2`).
 */
export async function embedTextsWithPinecone(
  cfg: Pick<ResolvedPineconeConfig, 'apiKey' | 'embedModel'>,
  texts: string[],
  inputType: 'passage' | 'query',
  timeoutMs = 5500
): Promise<{ ok: boolean; vectors?: number[][]; error?: string }> {
  if (texts.length === 0) return { ok: true, vectors: [] };
  const model = cfg.embedModel || 'multilingual-e5-large';

  try {
    const res = await fetchPineconeWithTimeout(
      `${PINECONE_CONTROL_URL}/embed`,
      cfg.apiKey,
      {
        method: 'POST',
        body: {
          model,
          parameters: {
            input_type: inputType,
            truncate: 'END',
          },
          inputs: texts.map((t) => ({ text: t.slice(0, 2200) || 'tiểu thuyết' })),
        },
      },
      timeoutMs
    );

    if (!res.ok) {
      const errTxt = (await res.text().catch(() => '')).slice(0, 200);
      return { ok: false, error: `Pinecone Embed HTTP ${res.status}: ${errTxt}` };
    }

    const json = (await res.json()) as {
      data?: Array<{ values?: number[] }>;
    };
    const vectors = (json.data || []).map((item) => (Array.isArray(item.values) ? item.values : []));
    if (vectors.length !== texts.length || vectors.some((v) => v.length === 0)) {
      return { ok: false, error: 'Pinecone Embed không trả về đủ vector hợp lệ.' };
    }
    return { ok: true, vectors };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Lỗi kết nối Pinecone Inference API.' };
  }
}

interface StoryForEmbedding {
  id: string;
  slug: string;
  title: string;
  summary: string;
  rating: string;
  status: string;
  work_type: string;
  audience?: string;
  is_published: number;
  updated_at: string;
  author_name: string;
  category_name: string;
  category_slug: string;
  tags_list: string;
  sample_excerpt: string;
}

function buildStoryEmbeddingPassage(s: StoryForEmbedding): string {
  const parts = [
    `Tên truyện: ${s.title}`,
    `Tác giả: ${s.author_name || ' Ẩn danh'}`,
    s.category_name ? `Thể loại chính: ${s.category_name}` : '',
    `Phân loại: ${s.work_type === 'convert' ? 'Truyện Convert' : s.work_type === 'translated' ? 'Truyện Dịch' : 'Truyện Sáng Tác'} · ${s.audience === 'female' ? 'Truyện Nữ' : 'Truyện Nam'}`,
    s.tags_list ? `Thẻ nội dung: ${s.tags_list}` : '',
    `Tóm tắt cốt truyện: ${s.summary || ''}`,
    s.sample_excerpt ? `Trích đoạn mở đầu: ${s.sample_excerpt}` : '',
  ].filter(Boolean);
  return parts.join('\n').slice(0, 2000);
}

const STORY_EMBEDDING_SELECT = `
  SELECT s.id, s.slug, s.title, s.summary, s.rating, s.status,
         COALESCE(s.work_type, 'original') AS work_type,
         COALESCE(s.audience, 'male') AS audience,
         s.is_published, s.updated_at,
         COALESCE(p.name, u.display_name) AS author_name,
         COALESCE(c.name, '') AS category_name,
         COALESCE(c.slug, '') AS category_slug,
         COALESCE((
           SELECT GROUP_CONCAT(t.name, ', ')
           FROM story_tags st
           JOIN tags t ON t.id = st.tag_id
           WHERE st.story_id = s.id
         ), '') AS tags_list,
         COALESCE((
           SELECT SUBSTR(ch.content_md, 1, 500)
           FROM chapters ch
           WHERE ch.story_id = s.id AND ch.is_published = 1
           ORDER BY ch.chapter_number ASC
           LIMIT 1
         ), '') AS sample_excerpt
  FROM stories s
  JOIN users u ON u.id = s.author_id
  LEFT JOIN pseuds p ON p.id = s.pseud_id
  LEFT JOIN categories c ON c.id = s.category_id`;

async function loadStoryForEmbedding(db: D1Database, storyId: string): Promise<StoryForEmbedding[]> {
  const res = await db
    .prepare(`${STORY_EMBEDDING_SELECT} WHERE s.id = ? LIMIT 1`)
    .bind(storyId)
    .all<StoryForEmbedding>();
  return res.results || [];
}

export interface StoryEmbeddingCursor {
  updatedAt: string;
  id: string;
}

/**
 * One cursor page of published stories, newest first. The (updated_at, id)
 * cursor is stable across ties, so bulk sync can page through the whole
 * catalog instead of stopping at a fixed row cap.
 */
export async function loadPublishedStoriesForEmbeddingPage(
  db: D1Database,
  cursor: StoryEmbeddingCursor | null,
  pageSize: number
): Promise<StoryForEmbedding[]> {
  const limit = Math.max(1, Math.floor(pageSize) || 1);
  const stmt = cursor
    ? db
        .prepare(
          `${STORY_EMBEDDING_SELECT}
           WHERE s.is_published = 1
             AND (s.updated_at < ? OR (s.updated_at = ? AND s.id < ?))
           ORDER BY s.updated_at DESC, s.id DESC
           LIMIT ?`
        )
        .bind(cursor.updatedAt, cursor.updatedAt, cursor.id, limit)
    : db
        .prepare(
          `${STORY_EMBEDDING_SELECT}
           WHERE s.is_published = 1
           ORDER BY s.updated_at DESC, s.id DESC
           LIMIT ?`
        )
        .bind(limit);
  const res = await stmt.all<StoryForEmbedding>();
  return res.results || [];
}

/**
 * Syncs a single story into Pinecone (or deletes its vector if unpublished).
 */
export async function syncSingleStoryToPinecone(env: Env, storyId: string): Promise<void> {
  const cfg = await getPineconeConfig(env);
  if (!cfg.isReady || !cfg.autoSync) return;

  const rows = await loadStoryForEmbedding(env.DB, storyId);
  const story = rows[0];
  if (!story || !story.is_published) {
    await deleteStoryFromPinecone(env, storyId);
    return;
  }

  const passage = buildStoryEmbeddingPassage(story);
  const emb = await embedTextsWithPinecone(cfg, [passage], 'passage', 5000);
  if (!emb.ok || !emb.vectors?.[0]) return;

  await fetchPineconeWithTimeout(
    `${cfg.indexUrl}/vectors/upsert`,
    cfg.apiKey,
    {
      method: 'POST',
      body: {
        namespace: cfg.namespace,
        vectors: [
          {
            id: story.id,
            values: emb.vectors[0],
            metadata: {
              story_id: story.id,
              slug: story.slug,
              title: story.title.slice(0, 160),
              category: story.category_slug || '',
              rating: story.rating || 'G',
              status: story.status || 'ongoing',
              work_type: story.work_type || 'original',
            },
          },
        ],
      },
    },
    5000
  ).catch(() => {});
}

export async function deleteStoryFromPinecone(env: Env, storyId: string): Promise<void> {
  const cfg = await getPineconeConfig(env);
  if (!cfg.isReady) return;

  await fetchPineconeWithTimeout(
    `${cfg.indexUrl}/vectors/delete`,
    cfg.apiKey,
    {
      method: 'POST',
      body: {
        ids: [storyId],
        namespace: cfg.namespace,
      },
    },
    4000
  ).catch(() => {});
}

/**
 * Bulk-embeds and upserts ALL published stories into Pinecone Vector DB:
 * cursor pages of 100 stories, embedded/upserted in batches of 20.
 */
export async function syncAllStoriesToPinecone(
  env: Env
): Promise<{ ok: boolean; syncedCount?: number; indexHost?: string; error?: string }> {
  let cfg = await getPineconeConfig(env);
  if (!cfg.apiKey) {
    return {
      ok: false,
      error: 'Vui lòng nhập PINECONE_API_KEY và bấm Lưu cấu hình trước.',
    };
  }

  if (!cfg.indexUrl) {
    const discovered = await discoverOrProvisionPineconeIndex(cfg.apiKey, cfg.indexName, cfg.embedModel);
    if (!discovered.ok || !discovered.host) {
      return { ok: false, error: discovered.error || 'Chưa tìm thấy Index Host sẵn sàng trên Pinecone.' };
    }
    await updatePineconeConfig(env.DB, {
      newIndexHost: discovered.host,
      indexName: discovered.indexName,
      embedModel: discovered.embedModel,
      enabled: cfg.enabled,
      enableSemanticSearch: cfg.enableSemanticSearch,
      enableRecommendations: cfg.enableRecommendations,
      autoSync: cfg.autoSync,
    });
    cfg = await getPineconeConfig(env);
  }

  // Page through every published story with an (updated_at, id) cursor;
  // each page is embedded/upserted in batches of 20. No fixed catalog cap:
  // a 311-story catalog syncs 311/311, and larger catalogs keep paging.
  const pageSize = 100;
  const batchSize = 20;
  let cursor: StoryEmbeddingCursor | null = null;
  let totalUpserted = 0;

  for (;;) {
    const stories = await loadPublishedStoriesForEmbeddingPage(env.DB, cursor, pageSize);
    if (stories.length === 0) break;

    for (let i = 0; i < stories.length; i += batchSize) {
      const chunk = stories.slice(i, i + batchSize);
      const passages = chunk.map(buildStoryEmbeddingPassage);
      const emb = await embedTextsWithPinecone(cfg, passages, 'passage', 10_000);
      if (!emb.ok || !emb.vectors) {
        return { ok: false, error: emb.error || 'Không thể tạo Vector Embedding cho danh sách truyện.' };
      }

      const vectorsPayload = chunk.map((st, idx) => ({
        id: st.id,
        values: emb.vectors![idx],
        metadata: {
          story_id: st.id,
          slug: st.slug,
          title: st.title.slice(0, 160),
          category: st.category_slug || '',
          rating: st.rating || 'G',
          status: st.status || 'ongoing',
          work_type: st.work_type || 'original',
        },
      }));

      const upRes = await fetchPineconeWithTimeout(
        `${cfg.indexUrl}/vectors/upsert`,
        cfg.apiKey,
        {
          method: 'POST',
          body: {
            namespace: cfg.namespace,
            vectors: vectorsPayload,
          },
        },
        8000
      );

      if (!upRes.ok) {
        const errTxt = (await upRes.text().catch(() => '')).slice(0, 220);
        return {
          ok: false,
          error: `Pinecone Upsert HTTP ${upRes.status}: ${errTxt}`,
        };
      }

      totalUpserted += chunk.length;
    }

    if (stories.length < pageSize) break;
    const last = stories[stories.length - 1];
    cursor = { updatedAt: last.updated_at, id: last.id };
  }

  await env.DB.prepare(
    `UPDATE pinecone_settings
     SET last_synced_count = ?,
         last_synced_at = datetime('now'),
         updated_at = datetime('now')
     WHERE id = 1`
  )
    .bind(totalUpserted)
    .run();
  _pineconeConfigCache = null;

  return { ok: true, syncedCount: totalUpserted, indexHost: cfg.indexHost };
}

/**
 * Cron self-heal: when the last bulk sync covered fewer stories than are
 * published (e.g. the old 300-row cap on a 311-story catalog), run one full
 * cursor-paged sync. Attempts are stamped and throttled to one per 6 hours
 * so a failing sync cannot retry on every cron tick.
 */
export async function maybeSyncAllStoriesToPinecone(env: Env): Promise<void> {
  const cfg = await getPineconeConfig(env);
  if (!cfg.isReady || !cfg.autoSync) return;
  const row = await env.DB.prepare(
    `SELECT last_synced_count, COALESCE(last_sync_attempt_at, '') AS last_sync_attempt_at,
            (SELECT COUNT(*) FROM stories WHERE is_published = 1) AS published_count
     FROM pinecone_settings WHERE id = 1 LIMIT 1`
  ).first<{ last_synced_count: number; last_sync_attempt_at: string; published_count: number }>();
  if (!row || row.published_count <= row.last_synced_count) return;
  const attemptAt = row.last_sync_attempt_at ? Date.parse(row.last_sync_attempt_at.replace(' ', 'T') + 'Z') : 0;
  if (attemptAt && Date.now() - attemptAt < 6 * 60 * 60 * 1000) return;
  await env.DB.prepare(
    "UPDATE pinecone_settings SET last_sync_attempt_at = datetime('now') WHERE id = 1"
  ).run();
  const res = await syncAllStoriesToPinecone(env);
  if (!res.ok) {
    console.warn(`[cron] pinecone full sync failed: ${res.error || 'unknown'}`);
  }
}

/**
 * Queries Pinecone Vector DB using natural-language Vietnamese query text (AI Semantic Search).
 */
export async function searchPineconeSemanticStories(
  env: Env,
  queryText: string,
  filters?: {
    category?: string;
    rating?: string;
    status?: string;
    workType?: string;
    topK?: number;
  }
): Promise<{ id: string; score: number }[]> {
  const cleanQ = (queryText || '').trim();
  if (cleanQ.length < 2) return [];

  const cfg = await getPineconeConfig(env);
  if (!cfg.isReady || !cfg.enableSemanticSearch) return [];

  const emb = await embedTextsWithPinecone(cfg, [cleanQ], 'query', 2600);
  if (!emb.ok || !emb.vectors?.[0]) return [];

  const metaFilter: Record<string, unknown> = {};
  if (filters?.category) metaFilter.category = { $eq: filters.category };
  if (filters?.rating && ['G', 'T', 'M', 'E'].includes(filters.rating)) {
    metaFilter.rating = { $eq: filters.rating };
  }
  if (filters?.status && ['ongoing', 'completed', 'hiatus', 'oneshot'].includes(filters.status)) {
    metaFilter.status = { $eq: filters.status };
  }
  if (
    filters?.workType === 'original' ||
    filters?.workType === 'translated' ||
    filters?.workType === 'convert'
  ) {
    metaFilter.work_type = { $eq: filters.workType };
  }

  try {
    const qRes = await fetchPineconeWithTimeout(
      `${cfg.indexUrl}/query`,
      cfg.apiKey,
      {
        method: 'POST',
        body: {
          namespace: cfg.namespace,
          vector: emb.vectors[0],
          topK: Math.min(Math.max(filters?.topK || 16, 1), 30),
          includeValues: false,
          includeMetadata: false,
          ...(Object.keys(metaFilter).length > 0 ? { filter: metaFilter } : {}),
        },
      },
      2600
    );
    if (!qRes.ok) return [];

    const data = (await qRes.json()) as {
      matches?: Array<{ id?: string; score?: number }>;
    };
    return (data.matches || [])
      .filter((m) => Boolean(m.id) && (typeof m.score !== 'number' || m.score >= 0.45))
      .map((m) => ({ id: String(m.id), score: Number(m.score || 0) }));
  } catch {
    return [];
  }
}

/**
 * Queries Pinecone by existing story vector ID (`id: storyId`) to recommend semantically similar novels
 * with ZERO embedding overhead (cached in L1 + Upstash Redis for 5 minutes).
 */
export async function getSimilarStoriesByVector(
  env: Env,
  storyId: string,
  limit = 4
): Promise<StoryRow[]> {
  const cfg = await getPineconeConfig(env);
  if (!cfg.isReady || !cfg.enableRecommendations) return [];

  const cacheKey = `omni:cache:pinecone:sim:${storyId}`;
  const matchedIds = await getOrSetOmniCache<string[]>(
    env,
    cacheKey,
    300,
    async () => {
      try {
        const res = await fetchPineconeWithTimeout(
          `${cfg.indexUrl}/query`,
          cfg.apiKey,
          {
            method: 'POST',
            body: {
              namespace: cfg.namespace,
              id: storyId,
              topK: limit + 2,
              includeValues: false,
              includeMetadata: false,
            },
          },
          2000
        );
        if (!res.ok) return [];
        const json = (await res.json()) as { matches?: Array<{ id?: string; score?: number }> };
        return (json.matches || [])
          .filter((m) => m.id && m.id !== storyId && (typeof m.score !== 'number' || m.score >= 0.4))
          .map((m) => String(m.id))
          .slice(0, limit);
      } catch {
        return [];
      }
    },
    15_000
  );

  if (!matchedIds || matchedIds.length === 0) return [];

  const placeholders = matchedIds.map(() => '?').join(',');
  const dbRes = await env.DB.prepare(
    `SELECT s.*,
            COALESCE(p.name, u.display_name) AS author_name,
            u.username AS author_username,
            c.name AS category_name,
            c.slug AS category_slug
     FROM stories s
     JOIN users u ON u.id = s.author_id
     LEFT JOIN pseuds p ON p.id = s.pseud_id
     LEFT JOIN categories c ON c.id = s.category_id
     WHERE s.is_published = 1 AND s.id IN (${placeholders})`
  )
    .bind(...matchedIds)
    .all<StoryRow>();

  const byId = new Map((dbRes.results || []).map((row) => [row.id, row]));
  return matchedIds.map((id) => byId.get(id)).filter((x): x is StoryRow => Boolean(x));
}

export async function getPineconeLiveStats(env: Env): Promise<PineconeLiveStats> {
  const cfg = await getPineconeConfig(env);
  if (!cfg.apiKey || !cfg.indexUrl) {
    return {
      reachable: false,
      totalVectors: null,
      namespaceVectors: null,
      dimension: null,
      indexFullness: null,
    };
  }

  try {
    const res = await fetchPineconeWithTimeout(
      `${cfg.indexUrl}/describe_index_stats`,
      cfg.apiKey,
      { method: 'POST', body: {} },
      2400
    );
    if (!res.ok) {
      return {
        reachable: false,
        totalVectors: null,
        namespaceVectors: null,
        dimension: null,
        indexFullness: null,
        error: `HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      dimension?: number;
      indexFullness?: number;
      totalVectorCount?: number;
      namespaces?: Record<string, { vectorCount?: number }>;
    };
    const nsCount = data.namespaces?.[cfg.namespace]?.vectorCount ?? 0;
    return {
      reachable: true,
      totalVectors: typeof data.totalVectorCount === 'number' ? data.totalVectorCount : nsCount,
      namespaceVectors: nsCount,
      dimension: typeof data.dimension === 'number' ? data.dimension : 1024,
      indexFullness: typeof data.indexFullness === 'number' ? data.indexFullness : 0,
    };
  } catch (err) {
    return {
      reachable: false,
      totalVectors: null,
      namespaceVectors: null,
      dimension: null,
      indexFullness: null,
      error: err instanceof Error ? err.message : 'Lỗi kết nối Pinecone Index.',
    };
  }
}

export async function testPineconeConnection(
  env: Env
): Promise<{
  ok: boolean;
  indexHost?: string;
  indexName?: string;
  totalVectors?: number;
  dimension?: number;
  note?: string;
  error?: string;
}> {
  let cfg = await getPineconeConfig(env);
  if (!cfg.apiKey) {
    return {
      ok: false,
      error: 'Vui lòng nhập PINECONE_API_KEY và bấm Lưu cấu hình trước.',
    };
  }

  let note = '';
  if (!cfg.indexUrl) {
    const discovered = await discoverOrProvisionPineconeIndex(cfg.apiKey, cfg.indexName, cfg.embedModel);
    if (!discovered.ok || !discovered.host) {
      return { ok: false, error: discovered.error || 'Chưa tìm thấy Index Host trên tài khoản Pinecone.' };
    }
    await updatePineconeConfig(env.DB, {
      newIndexHost: discovered.host,
      indexName: discovered.indexName,
      embedModel: discovered.embedModel,
      enabled: cfg.enabled,
      enableSemanticSearch: cfg.enableSemanticSearch,
      enableRecommendations: cfg.enableRecommendations,
      autoSync: cfg.autoSync,
    });
    cfg = await getPineconeConfig(env);
    note = discovered.createdNew
      ? `Đã tự tạo Index mới "${cfg.indexName}"`
      : `Đã tự kết nối Index "${cfg.indexName}"`;
  }

  const stats = await getPineconeLiveStats(env);
  if (!stats.reachable) {
    return {
      ok: false,
      error: stats.error || 'Không thể kết nối tới Index Host của Pinecone (nếu Index vừa mới tạo, hãy đợi 15 giây rồi bấm lại).',
    };
  }

  return {
    ok: true,
    indexHost: cfg.indexHost,
    indexName: cfg.indexName,
    totalVectors: stats.totalVectors ?? 0,
    dimension: stats.dimension ?? 1024,
    note: note || undefined,
  };
}
