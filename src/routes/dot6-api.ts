import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppVariables, Env } from '../types';
import { isAdminRole } from '../lib/auth';
import { isSameOriginRequest } from '../lib/dot5-schema';
import {
  assignAbVariant,
  ensureDot6Schema,
  getPersonalizationEnabled,
  getRecommendations,
  resyncFtsBatch,
  validatePushSubscription,
} from '../lib/dot6-service';
import { syncStoryFts } from '../lib/novel-service';

export const dot6ApiRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function publicStory(story: Record<string, unknown>) {
  return {
    id: story.id,
    slug: story.slug,
    title: story.title,
    summary: String(story.summary || '').slice(0, 320),
    cover_url: story.cover_url || null,
    author_name: story.author_name || '',
    author_username: story.author_username || '',
    original_author: story.original_author || '',
    category_name: story.category_name || '',
    category_slug: story.category_slug || '',
    status: story.status,
    work_type: story.work_type || 'original',
    rating: story.rating,
    chapter_count: Number(story.chapter_count || 0),
    views: Number(story.views || 0),
    rating_avg: Number(story.rating_avg || 0),
    review_count: Number(story.review_count || 0),
    last_chapter_at: story.last_chapter_at || story.updated_at || null,
  };
}

dot6ApiRoutes.get('/recommendations', async (c) => {
  const user = c.get('user');
  const parseIds = (raw: string | undefined) => String(raw || '').split(',').map((v) => v.trim()).filter(Boolean).slice(0, 200);
  const items = await getRecommendations(c.env.DB, {
    user,
    guestStoryIds: parseIds(c.req.query('ids')),
    guestHiddenIds: parseIds(c.req.query('hidden')),
    ageConfirmed: getCookie(c, 'omninovel_age_ok') === '1',
    limit: Number(c.req.query('limit') || 8),
  });
  c.header('Cache-Control', 'private, no-store');
  return c.json({
    enabled: user ? await getPersonalizationEnabled(c.env.DB, user.id) : true,
    items: items.map((item) => ({ story: publicStory(item.story as unknown as Record<string, unknown>), reason: item.reason, source: item.source })),
  });
});

dot6ApiRoutes.post('/personalization/hide', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập để đồng bộ lựa chọn ẩn truyện.' }, 401);
  const body = await c.req.json().catch(() => ({})) as { storyId?: string; hidden?: boolean };
  const storyId = String(body.storyId || '').trim();
  if (!storyId) return c.json({ error: 'Thiếu truyện.' }, 400);
  await ensureDot6Schema(c.env.DB);
  if (body.hidden === false) {
    await c.env.DB.prepare('DELETE FROM personalization_hidden WHERE user_id = ? AND story_id = ?').bind(user.id, storyId).run();
  } else {
    await c.env.DB.prepare('INSERT OR IGNORE INTO personalization_hidden (user_id, story_id) VALUES (?, ?)').bind(user.id, storyId).run();
  }
  return c.json({ ok: true, hidden: body.hidden !== false });
});

dot6ApiRoutes.post('/personalization/settings', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const body = await c.req.json().catch(() => ({})) as { enabled?: boolean; clearSignals?: boolean };
  await ensureDot6Schema(c.env.DB);
  const current = await c.env.DB.prepare('SELECT enabled, signals_cleared_at FROM personalization_settings WHERE user_id = ?')
    .bind(user.id).first<{ enabled: number; signals_cleared_at: string | null }>().catch(() => null);
  const enabled = typeof body.enabled === 'boolean' ? body.enabled : current ? Boolean(current.enabled) : true;
  await c.env.DB.prepare(
    `INSERT INTO personalization_settings (user_id, enabled, signals_cleared_at, updated_at)
     VALUES (?, ?, CASE WHEN ? THEN datetime('now') ELSE ? END, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET enabled = excluded.enabled,
       signals_cleared_at = CASE WHEN ? THEN datetime('now') ELSE personalization_settings.signals_cleared_at END,
       updated_at = datetime('now')`
  ).bind(user.id, enabled ? 1 : 0, body.clearSignals ? 1 : 0, current?.signals_cleared_at || null, body.clearSignals ? 1 : 0).run();
  if (body.clearSignals) {
    await c.env.DB.prepare('DELETE FROM personalization_hidden WHERE user_id = ?').bind(user.id).run().catch(() => {});
  }
  return c.json({ ok: true, enabled, cleared: Boolean(body.clearSignals) });
});

dot6ApiRoutes.get('/push/status', async (c) => {
  const user = c.get('user');
  await ensureDot6Schema(c.env.DB);
  const count = user
    ? await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM push_subscriptions WHERE user_id = ?').bind(user.id).first<{ cnt: number }>().catch(() => ({ cnt: 0 }))
    : { cnt: 0 };
  c.header('Cache-Control', 'private, no-store');
  return c.json({
    configured: Boolean(c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY && c.env.VAPID_SUBJECT),
    publicKey: c.env.VAPID_PUBLIC_KEY || null,
    subscriptions: Number(count?.cnt || 0),
    note: c.env.VAPID_PUBLIC_KEY
      ? 'Có thể đăng ký nhận thông báo; máy chủ chỉ gửi khi đã cấu hình đủ VAPID.'
      : 'Push chưa được cấu hình VAPID trên máy chủ; hệ thống không giả lập gửi thông báo.',
  });
});

dot6ApiRoutes.post('/push/subscribe', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập để đăng ký push.' }, 401);
  if (!c.env.VAPID_PUBLIC_KEY || !c.env.VAPID_PRIVATE_KEY || !c.env.VAPID_SUBJECT) {
    return c.json({ error: 'Push chưa được cấu hình VAPID trên máy chủ.' }, 503);
  }
  const body = await c.req.json().catch(() => null);
  const subscription = validatePushSubscription(body);
  if (!subscription) return c.json({ error: 'Đăng ký push không hợp lệ.' }, 400);
  await ensureDot6Schema(c.env.DB);
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh,
       auth = excluded.auth, user_agent = excluded.user_agent, last_seen_at = datetime('now')`
  ).bind(`push-${crypto.randomUUID()}`, user.id, subscription.endpoint, subscription.p256dh, subscription.auth, String(c.req.header('user-agent') || '').slice(0, 300)).run();
  return c.json({ ok: true });
});

dot6ApiRoutes.post('/push/unsubscribe', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const body = await c.req.json().catch(() => ({})) as { endpoint?: string };
  await ensureDot6Schema(c.env.DB);
  if (body.endpoint) {
    await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').bind(user.id, String(body.endpoint)).run();
  } else {
    await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(user.id).run();
  }
  return c.json({ ok: true });
});

dot6ApiRoutes.post('/ab/event', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({})) as { experiment?: string; event?: string; anonId?: string };
  const experiment = String(body.experiment || 'home_blocks_v1').slice(0, 80);
  const event = String(body.event || '').slice(0, 80);
  if (!/^[a-z0-9_-]+$/i.test(experiment) || !/^[a-z0-9_-]+$/i.test(event)) return c.json({ error: 'Sự kiện không hợp lệ.' }, 400);
  const anonId = String(body.anonId || '').slice(0, 100);
  const variant = assignAbVariant(user?.id || anonId || 'guest', experiment);
  await ensureDot6Schema(c.env.DB);
  await c.env.DB.prepare(
    'INSERT INTO ab_events (id, user_id, anon_id, experiment, variant, event) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(`ab-${crypto.randomUUID()}`, user?.id || null, anonId, experiment, variant, event).run().catch(() => {});
  return c.json({ ok: true, variant });
});

dot6ApiRoutes.post('/admin/fts/resync', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Chỉ quản trị viên.' }, 403);
  const body = await c.req.json().catch(() => ({})) as { limit?: number };
  const result = await resyncFtsBatch(c.env.DB, syncStoryFts, Number(body.limit || 25), { force: true });
  return c.json({ ok: true, ...result });
});
