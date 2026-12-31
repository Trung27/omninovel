import { Hono, type Context } from 'hono';
import type { AppVariables, Env } from '../types';
import { getEnvAdminEmails, isAdminRole } from '../lib/auth';
import {
  bulkAdminAction,
  getAdminDashboard,
  getAuthorAnalyticsPeriod,
  getChapterIntegrity,
  listAdminTable,
  listModerationQueue,
  maskEmail,
  mergeTags,
  parseIdList,
  performModerationActions,
  previewTagMerge,
  rowsToCsv,
  saveTaxonomyItem,
  type AdminEntity,
  type ModerationAction,
} from '../lib/admin-service';
import { canEditStory } from '../lib/social-service';
import { getAuthorAnalytics } from '../lib/advanced-service';
import { safeLocalPath } from '../lib/dot5-schema';

export const adminApiRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

type Ctx = Context<{ Bindings: Env; Variables: AppVariables }>;

function requireAdmin(c: Ctx) {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return null;
  return user;
}

function sameOriginOk(c: Ctx): boolean {
  const origin = c.req.header('Origin');
  const referer = c.req.header('Referer');
  const self = new URL(c.req.url).origin;
  if (origin && origin !== self) return false;
  if (!origin && referer) {
    try {
      if (new URL(referer).origin !== self) return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function parseBody(c: Ctx): Promise<Record<string, unknown>> {
  const type = c.req.header('Content-Type') || '';
  if (type.includes('application/json')) {
    return (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  }
  const form = await c.req.parseBody({ all: true }).catch(() => ({} as Record<string, unknown>));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(form as Record<string, unknown>)) {
    out[key] = value;
  }
  return out;
}

function wantsJson(c: Ctx, body?: Record<string, unknown>): boolean {
  return String(body?.format || '') === 'json' || (c.req.header('Accept') || '').includes('application/json');
}

function respond(c: Ctx, body: Record<string, unknown>, payload: Record<string, unknown>, status = 200) {
  const redirectTo = safeLocalPath(body.redirect_to, '');
  if (!wantsJson(c, body) && (redirectTo.startsWith('/admin') || redirectTo.startsWith('/studio') || redirectTo.startsWith('/analytics'))) {
    const url = new URL(redirectTo, new URL(c.req.url).origin);
    const msg = String(payload.message || (payload.ok === false ? 'Thao tác chưa hoàn tất.' : 'Đã xử lý.'));
    url.searchParams.set(payload.ok === false ? 'err' : 'msg', msg);
    return c.redirect(`${url.pathname}${url.search}${url.hash}`);
  }
  return c.json(payload, status as never);
}

function confirmOk(body: Record<string, unknown>): boolean {
  return ['1', 'true', 'yes', 'on'].includes(String(body.confirm || '').toLowerCase());
}

const DESTRUCTIVE = new Set(['hide', 'delete_soft', 'ban', 'role', 'delete', 'merge']);

function integrityCsvResponse(result: Awaited<ReturnType<typeof getChapterIntegrity>>) {
  const rows: Array<Record<string, unknown>> = [
    ...result.missingRanges.map((r) => ({ type: 'missing_range', chapter_number: `${r.from}-${r.to}`, detail: 'Thiếu chương trong dãy' })),
    ...result.duplicates.map((r) => ({ type: 'duplicate', chapter_number: r.chapter_number, detail: `${r.count} bản ghi` })),
    ...result.titleMismatches.map((r: any) => ({ type: 'title_mismatch', chapter_number: r.chapter_number, detail: r.title })),
    ...result.unpublished.map((r) => ({ type: 'unpublished', chapter_number: r.chapter_number, detail: `${r.title} (${r.moderation_status})` })),
  ];
  return new Response(rowsToCsv(rows, ['type', 'chapter_number', 'detail']), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="chapter-integrity-${result.story.slug}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

adminApiRoutes.get('/admin/dashboard', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  return c.json(await getAdminDashboard(c.env.DB, c.req.query('from'), c.req.query('to')));
});

adminApiRoutes.get('/admin/moderation', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  return c.json(await listModerationQueue(c.env.DB, {
    type: c.req.query('type'), status: c.req.query('status'), q: c.req.query('q'),
    reporter: c.req.query('reporter'), story: c.req.query('story'),
    from: c.req.query('from'), to: c.req.query('to'), sort: c.req.query('sort'),
    page: Number(c.req.query('page')) || 1, pageSize: Number(c.req.query('page_size')) || 25,
  }));
});

adminApiRoutes.post('/admin/moderation/action', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  if (!sameOriginOk(c)) return c.json({ error: 'Yêu cầu khác nguồn bị chặn.' }, 403);
  const body = await parseBody(c);
  const action = String(body.action || '') as ModerationAction;
  const keys = parseIdList(body.keys ?? body.key ?? body.ids, 100);
  if (!keys.length) return respond(c, body, { ok: false, message: 'Chưa chọn mục kiểm duyệt.' }, 400);
  if ((keys.length > 1 || DESTRUCTIVE.has(action)) && !confirmOk(body)) {
    return respond(c, body, { ok: false, message: 'Cần xác nhận trước khi xử lý hàng loạt/phá hủy.' }, 400);
  }
  const result = await performModerationActions(c.env.DB, user, {
    keys, action, note: String(body.note || ''), reason: String(body.reason || ''),
    requestId: crypto.randomUUID(),
  }, c.env);
  return respond(c, body, {
    ok: result.failed === 0, ...result,
    message: `Kiểm duyệt: ${result.success} thành công, ${result.failed} thất bại.`,
  }, result.failed ? 207 : 200);
});

const ENTITIES: AdminEntity[] = ['stories', 'chapters', 'users', 'categories', 'tags', 'collections', 'challenges', 'news', 'audit'];

adminApiRoutes.get('/admin/tables/:entity', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const entity = c.req.param('entity') as AdminEntity;
  if (!ENTITIES.includes(entity)) return c.json({ error: 'Bảng không hỗ trợ.' }, 404);
  return c.json(await listAdminTable(c.env.DB, entity, {
    q: c.req.query('q'), status: c.req.query('status'), workType: c.req.query('work_type'),
    categoryId: c.req.query('category_id'), uploaderId: c.req.query('uploader_id'),
    storyId: c.req.query('story_id'), role: c.req.query('role'), sort: c.req.query('sort'),
    page: Number(c.req.query('page')) || 1, pageSize: Number(c.req.query('page_size')) || 25,
    actorRole: user.role,
  }));
});

adminApiRoutes.post('/admin/bulk/:entity', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  if (!sameOriginOk(c)) return c.json({ error: 'Yêu cầu khác nguồn bị chặn.' }, 403);
  const entity = c.req.param('entity') as AdminEntity;
  if (!ENTITIES.includes(entity)) return c.json({ error: 'Bảng không hỗ trợ.' }, 404);
  const body = await parseBody(c);
  const ids = parseIdList(body.ids ?? body.id, 100);
  const action = String(body.action || '');
  // Role grants are supreme-admin only, same as the whitelist routes.
  if (action === 'role' && user.role !== 'super_admin') {
    return respond(c, body, { ok: false, message: 'Chỉ quản trị tối cao mới cấp/thay đổi vai trò.' }, 403);
  }
  if (!ids.length) return respond(c, body, { ok: false, message: 'Chưa chọn mục nào.' }, 400);
  if ((ids.length > 1 || DESTRUCTIVE.has(action)) && !confirmOk(body)) {
    return respond(c, body, { ok: false, message: 'Cần xác nhận trước khi xử lý hàng loạt/phá hủy/đổi vai trò.' }, 400);
  }
  const result = await bulkAdminAction(c.env.DB, user, {
    entity, ids, action, value: String(body.value || ''), reason: String(body.reason || ''),
    requestId: crypto.randomUUID(), protectedEmails: getEnvAdminEmails(c.env),
  }, c.env);
  return respond(c, body, {
    ok: result.failed === 0, ...result,
    message: `Quản trị hàng loạt: ${result.success} thành công, ${result.failed} thất bại.`,
  }, result.failed ? 207 : 200);
});

adminApiRoutes.get('/admin/users/:id', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const id = c.req.param('id');
  const profile = await c.env.DB.prepare(
    `SELECT id, username, display_name, email, role, is_banned, banned_reason, banned_at, created_at, updated_at
     FROM users WHERE id = ? LIMIT 1`
  ).bind(id).first<any>();
  if (!profile) return c.json({ error: 'Không tìm thấy thành viên.' }, 404);
  const [counts, reports, audit] = await Promise.all([
    c.env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM stories WHERE author_id = ?) AS stories,
        (SELECT COUNT(*) FROM comments WHERE user_id = ?) AS comments,
        (SELECT COUNT(*) FROM reports WHERE reporter_id = ?) AS reports_sent,
        (SELECT COUNT(*) FROM feedback_tickets WHERE reporter_user_id = ?) AS feedback_sent`
    ).bind(id, id, id, id).first<any>().catch(() => ({})),
    c.env.DB.prepare(
      `SELECT id, target_type, target_id, reason, status, created_at FROM reports
       WHERE reporter_id = ? ORDER BY created_at DESC LIMIT 20`
    ).bind(id).all<any>().catch(() => ({ results: [] as any[] })),
    c.env.DB.prepare(
      `SELECT id, action, target, details, COALESCE(reason, '') AS reason,
              COALESCE(result, 'success') AS result, created_at
       FROM audit_logs WHERE target_type = 'users' AND target_id = ?
       ORDER BY created_at DESC LIMIT 20`
    ).bind(id).all<any>().catch(() => ({ results: [] as any[] })),
  ]);
  return c.json({
    profile: {
      ...profile,
      email: user.role === 'super_admin' ? profile.email : maskEmail(profile.email),
    },
    counts: counts || {},
    reports: reports.results || [],
    audit: audit.results || [],
  });
});

adminApiRoutes.post('/admin/taxonomy/:entity', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  if (!sameOriginOk(c)) return c.json({ error: 'Yêu cầu khác nguồn bị chặn.' }, 403);
  const entity = c.req.param('entity');
  if (entity !== 'categories' && entity !== 'tags') return c.json({ error: 'Phân loại không hỗ trợ.' }, 404);
  const body = await parseBody(c);
  const isDelete = String(body.action || '') === 'delete';
  if (isDelete && !confirmOk(body)) return respond(c, body, { ok: false, message: 'Cần xác nhận xóa phân loại.' }, 400);
  try {
    const result = await saveTaxonomyItem(c.env.DB, user, {
      entity, id: String(body.id || '') || undefined, name: String(body.name || ''),
      slug: String(body.slug || ''), description: String(body.description || ''),
      audienceGroup: String(body.audience_group || ''), sortOrder: Number(body.sort_order) || 0,
      tagType: String(body.tag_type || ''), delete: isDelete, reason: String(body.reason || ''),
    });
    return respond(c, body, { ok: true, result, message: 'Đã lưu phân loại.' });
  } catch (err) {
    return respond(c, body, { ok: false, message: err instanceof Error ? err.message : 'Lưu phân loại thất bại.' }, 400);
  }
});

adminApiRoutes.get('/admin/tags/merge-preview', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  try {
    return c.json(await previewTagMerge(c.env.DB, c.req.query('source_id') || '', c.req.query('target_id') || ''));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không xem trước được gộp thẻ.' }, 400);
  }
});

adminApiRoutes.post('/admin/tags/merge', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  if (!sameOriginOk(c)) return c.json({ error: 'Yêu cầu khác nguồn bị chặn.' }, 403);
  const body = await parseBody(c);
  if (!confirmOk(body)) return respond(c, body, { ok: false, message: 'Cần xác nhận gộp thẻ.' }, 400);
  try {
    const result = await mergeTags(
      c.env.DB, user, String(body.source_id || ''), String(body.target_id || ''), String(body.reason || '')
    );
    return respond(c, body, { ok: true, result, message: `Đã gộp thẻ, chuyển ${result.willMove} truyện.` });
  } catch (err) {
    return respond(c, body, { ok: false, message: err instanceof Error ? err.message : 'Gộp thẻ thất bại.' }, 400);
  }
});

adminApiRoutes.get('/admin/chapters/integrity', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  try {
    const result = await getChapterIntegrity(c.env.DB, c.req.query('story_id') || '');
    if (c.req.query('format') === 'csv') return integrityCsvResponse(result);
    return c.json(result);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không kiểm tra được chương.' }, 400);
  }
});

const EXPORT_COLUMNS: Record<string, string[]> = {
  stories: ['id', 'slug', 'title', 'work_type', 'original_author', 'uploader_name', 'category_name', 'status', 'is_published', 'chapter_count', 'views', 'updated_at'],
  chapters: ['id', 'story_id', 'chapter_number', 'title', 'is_published', 'moderation_status', 'word_count', 'views', 'updated_at'],
  users: ['id', 'username', 'display_name', 'role', 'is_banned', 'story_count', 'comment_count', 'created_at'],
  categories: ['id', 'slug', 'name', 'audience_group', 'sort_order', 'story_count'],
  tags: ['id', 'slug', 'name', 'tag_type', 'canonical_name', 'actual_usage_count'],
  collections: ['id', 'slug', 'title', 'owner_name', 'is_public', 'is_featured', 'item_count', 'updated_at'],
  challenges: ['id', 'slug', 'title', 'creator_name', 'is_open', 'entry_count', 'created_at'],
  news: ['id', 'slug', 'title', 'author_name', 'is_published', 'created_at'],
  audit: ['id', 'actor_name', 'actor_role', 'action', 'target', 'result', 'reason', 'created_at'],
};

adminApiRoutes.get('/admin/export/:entity', async (c) => {
  const user = requireAdmin(c);
  if (!user) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const entity = c.req.param('entity').replace(/\.csv$/, '') as AdminEntity;
  if (!ENTITIES.includes(entity)) return c.json({ error: 'Bảng không hỗ trợ.' }, 404);
  const page = await listAdminTable(c.env.DB, entity, {
    q: c.req.query('q'), status: c.req.query('status'), workType: c.req.query('work_type'),
    categoryId: c.req.query('category_id'), storyId: c.req.query('story_id'), role: c.req.query('role'),
    sort: c.req.query('sort'), page: 1, pageSize: 100, actorRole: user.role,
  });
  const columns = EXPORT_COLUMNS[entity] || Object.keys(page.items[0] || { id: '' });
  return new Response(rowsToCsv(page.items as Array<Record<string, unknown>>, columns), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="admin-${entity}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  });
});

// Studio: chủ truyện/đồng tác giả/admin xử lý chương hàng loạt trong phạm vi truyện của mình.
adminApiRoutes.post('/studio/chapters/bulk', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  if (!sameOriginOk(c)) return c.json({ error: 'Yêu cầu khác nguồn bị chặn.' }, 403);
  const body = await parseBody(c);
  const storyId = String(body.story_id || '');
  const ids = parseIdList(body.ids ?? body.id, 100);
  const action = String(body.action || '');
  if (!storyId || !ids.length) return respond(c, body, { ok: false, message: 'Chưa chọn chương.' }, 400);
  if ((ids.length > 1 || DESTRUCTIVE.has(action)) && !confirmOk(body)) {
    return respond(c, body, { ok: false, message: 'Cần xác nhận xử lý chương hàng loạt.' }, 400);
  }
  const allowed = await canEditStory(c.env.DB, storyId, user.id, isAdminRole(user.role));
  if (!allowed) return c.json({ error: 'Bạn không có quyền quản lý truyện này.' }, 403);
  const placeholders = ids.map(() => '?').join(',');
  const owned = await c.env.DB.prepare(
    `SELECT id FROM chapters WHERE story_id = ? AND id IN (${placeholders})`
  ).bind(storyId, ...ids).all<{ id: string }>();
  const ownedIds = new Set((owned.results || []).map((r) => r.id));
  const validIds = ids.filter((id) => ownedIds.has(id));
  if (!validIds.length) return respond(c, body, { ok: false, message: 'Không có chương hợp lệ thuộc truyện này.' }, 400);
  const result = await bulkAdminAction(c.env.DB, user, {
    entity: 'chapters', ids: validIds, action, reason: String(body.reason || 'Studio bulk chapters'),
    requestId: crypto.randomUUID(),
  }, c.env);
  return respond(c, body, {
    ok: result.failed === 0, ...result, skipped: ids.length - validIds.length,
    message: `Chương hàng loạt: ${result.success} thành công, ${result.failed} thất bại.`,
  }, result.failed ? 207 : 200);
});

adminApiRoutes.get('/studio/chapters/integrity', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const storyId = c.req.query('story_id') || '';
  const allowed = storyId && await canEditStory(c.env.DB, storyId, user.id, isAdminRole(user.role));
  if (!allowed) return c.json({ error: 'Bạn không có quyền quản lý truyện này.' }, 403);
  try {
    const result = await getChapterIntegrity(c.env.DB, storyId);
    if (c.req.query('format') === 'csv') return integrityCsvResponse(result);
    return c.json(result);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không kiểm tra được chương.' }, 400);
  }
});

adminApiRoutes.get('/analytics/export', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const [analytics, period] = await Promise.all([
    getAuthorAnalytics(c.env.DB, user.id),
    getAuthorAnalyticsPeriod(c.env.DB, user.id, c.req.query('from'), c.req.query('to')),
  ]);
  const rows = (analytics.stories as unknown as Array<Record<string, unknown>>).map((s) => ({
    id: s.id, slug: s.slug, title: s.title, work_type: s.work_type || 'original',
    original_author: s.original_author || '', uploader_name: s.author_name || '',
    chapter_count: s.chapter_count, word_count: s.word_count, views: s.views,
    kudos_count: s.kudos_count, bookmarks_count: s.bookmarks_count,
    follows_count: s.follows_count, comments_count: s.comments_count, rating_avg: s.rating_avg,
    period_from: period.range.from, period_to: period.range.to,
  }));
  return new Response(rowsToCsv(rows, [
    'id', 'slug', 'title', 'work_type', 'original_author', 'uploader_name', 'chapter_count',
    'word_count', 'views', 'kudos_count', 'bookmarks_count', 'follows_count', 'comments_count',
    'rating_avg', 'period_from', 'period_to',
  ]), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="author-analytics.csv"',
      'Cache-Control': 'private, no-store',
    },
  });
});
