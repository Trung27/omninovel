import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppVariables, CollectionRow, Env } from '../types';
import { isAdminRole, normalizeEmail, verifyChapterUnlockValue } from '../lib/auth';
import {
  addStoryToCollection,
  addStoryToSeries,
  canEditStory,
  checkChapterReadAccess,
  createCollection,
  createNotification,
  createPseud,
  createSeries,
  deleteCollectionById,
  listComments,
  listCommentsPage,
  postComment,
  reportComment,
  toggleCommentLike,
  updateOwnComment,
  removeStoryFromCollection,
  renamePseud,
  toggleCollectionFeatured,
  toggleCollectionLike,
  updateCollectionDetails,
  upsertStoryReview,
  voteStoryReview,
  wrangleTagSynonym,
} from '../lib/social-service';
import { writeAuditLog } from '../lib/advanced-service';
import { checkUpstashRateLimit, invalidateOmniRedisCache } from '../lib/upstash-service';
import { isSameOriginRequest, safeLocalPath } from '../lib/dot5-schema';
import { extractParagraphAnchors } from '../lib/markdown';
import { hydrateChapterContent } from '../lib/shard-service';

export const socialApiRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// --- COMMENTS (Chapter + Paragraph-Level JSON/Form API) ---
socialApiRoutes.get('/stories/:storyId/comments', async (c) => {
  const storyId = c.req.param('storyId');
  const chapterId = c.req.query('chapter_id') || null;
  const pRaw = c.req.query('paragraph_index');
  const paragraphIndex = pRaw !== undefined && pRaw !== '' ? Number(pRaw) : null;
  const paragraphId = c.req.query('paragraph_id') || null;
  const user = c.get('user');
  const story = await c.env.DB.prepare(
    'SELECT author_id, is_published, rating FROM stories WHERE id = ? LIMIT 1'
  )
    .bind(storyId)
    .first<{ author_id: string; is_published: number; rating: string }>();
  if (!story) return c.json({ error: 'Không tìm thấy truyện.' }, 404);
  const canManage = user
    ? await canEditStory(c.env.DB, storyId, user.id, isAdminRole(user.role))
    : false;
  if (!story.is_published && !canManage) return c.json({ error: 'Truyện đang tạm ẩn.' }, 404);

  const ageConfirmed = getCookie(c, 'omninovel_age_ok') === '1';
  let passwordUnlocked = false;
  let currentParagraphs;
  if (chapterId) {
    const chapter = await c.env.DB.prepare('SELECT * FROM chapters WHERE id = ? AND story_id = ? LIMIT 1')
      .bind(chapterId, storyId)
      .first<any>();
    if (!chapter || (!chapter.is_published && !canManage)) {
      return c.json({ error: 'Không tìm thấy chương.' }, 404);
    }
    passwordUnlocked = await verifyChapterUnlockValue(
      c.env,
      chapterId,
      getCookie(c, `omninovel_unlock_${chapterId}`)
    ).catch(() => false);
    const gate = await checkChapterReadAccess(c.env.DB, {
      storyId,
      chapterId,
      viewerUserId: user?.id || null,
      viewerRole: user?.role || null,
      ageConfirmed,
      passwordUnlocked,
    });
    const paragraphMode = paragraphIndex !== null || Boolean(paragraphId);
    if (!gate.allowed && (paragraphMode || gate.reason === 'hidden' || gate.reason === 'not_found')) {
      return c.json({ error: gate.message }, gate.status as 400 | 402 | 403 | 404);
    }
    if (paragraphMode && gate.allowed) {
      const hydrated = await hydrateChapterContent(c.env, chapter).catch(() => null);
      currentParagraphs = extractParagraphAnchors(hydrated?.content_md || chapter.content_md || '');
    }
  }
  // Story-wide lists span chapters: resolve which password chapters this
  // browser has actually unlocked so their excerpts may be shown.
  const passwordUnlockedChapterIds: string[] = [];
  if (!chapterId) {
    const cookieHeader = c.req.header('cookie') || '';
    for (const part of cookieHeader.split(';')) {
      const eq = part.indexOf('=');
      if (eq < 1) continue;
      const name = part.slice(0, eq).trim();
      if (!name.startsWith('omninovel_unlock_')) continue;
      const unlockedChapterId = name.slice('omninovel_unlock_'.length);
      const value = decodeURIComponent(part.slice(eq + 1).trim());
      if (await verifyChapterUnlockValue(c.env, unlockedChapterId, value).catch(() => false)) {
        passwordUnlockedChapterIds.push(unlockedChapterId);
      }
    }
  }
  const result = await listCommentsPage(c.env.DB, {
    storyId,
    chapterId,
    paragraphIndex: Number.isFinite(paragraphIndex) ? paragraphIndex : null,
    paragraphId,
    currentParagraphs,
    viewerUserId: user?.id || null,
    viewerRole: user?.role || null,
    ageConfirmed,
    passwordUnlocked,
    passwordUnlockedChapterIds,
    storyAuthorId: story.author_id,
    storyOnly: c.req.query('story_only') === '1',
    sort: (c.req.query('sort') as 'best' | 'newest' | 'oldest') || 'best',
    page: Number(c.req.query('page') || 1),
    pageSize: Number(c.req.query('page_size') || 20),
  });
  return c.json(result);
});

socialApiRoutes.post('/stories/:storyId/comments', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  if (!user) return c.json({ error: 'Vui lòng đăng nhập để bình luận.' }, 401);
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'post_comment',
    actor: user.id,
    limit: 10,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return c.json({ error: `Bạn bình luận quá nhanh. Vui lòng đợi ${rl.retryAfterSeconds} giây.` }, 429);
  }
  const storyId = c.req.param('storyId');
  const contentType = c.req.header('content-type') || '';
  const payload = (
    contentType.includes('application/json') ? await c.req.json() : await c.req.parseBody()
  ) as Record<string, unknown>;
  const chapterId = payload.chapter_id ? String(payload.chapter_id) : null;
  const pRaw = payload.paragraph_index;
  const paragraphIndex =
    pRaw !== undefined && pRaw !== null && String(pRaw) !== '' ? Number(pRaw) : null;
  const parentId = payload.parent_id ? String(payload.parent_id) : null;
  const body = String(payload.body || '');
  const bool = (value: unknown) => value === true || value === 'true' || value === '1' || value === 'on';
  const isPrivate = bool(payload.is_private);
  const isSpoiler = bool(payload.is_spoiler);
  try {
    const story = await c.env.DB.prepare('SELECT author_id, is_published FROM stories WHERE id = ? LIMIT 1')
      .bind(storyId)
      .first<{ author_id: string; is_published: number }>();
    if (!story) throw new Error('Không tìm thấy truyện.');
    const canManage = await canEditStory(c.env.DB, storyId, user.id, isAdminRole(user.role));
    if (!story.is_published && !canManage) throw new Error('Truyện đang tạm ẩn.');
    let paragraphId = payload.paragraph_id ? String(payload.paragraph_id) : null;
    let paragraphExcerpt = payload.paragraph_excerpt ? String(payload.paragraph_excerpt) : null;
    let resolvedIndex = Number.isFinite(paragraphIndex) ? paragraphIndex : null;
    const ageConfirmed = getCookie(c, 'omninovel_age_ok') === '1';
    let passwordUnlocked = false;
    if (chapterId) {
      const chapter = await c.env.DB.prepare('SELECT * FROM chapters WHERE id = ? AND story_id = ? LIMIT 1')
        .bind(chapterId, storyId)
        .first<any>();
      if (!chapter || (!chapter.is_published && !canManage)) throw new Error('Không tìm thấy chương.');
      passwordUnlocked = await verifyChapterUnlockValue(
        c.env,
        chapterId,
        getCookie(c, `omninovel_unlock_${chapterId}`)
      ).catch(() => false);
      const gate = await checkChapterReadAccess(c.env.DB, {
        storyId,
        chapterId,
        viewerUserId: user.id,
        viewerRole: user.role,
        ageConfirmed,
        passwordUnlocked,
      });
      const paragraphMode = resolvedIndex !== null || Boolean(paragraphId);
      if (!gate.allowed && (paragraphMode || gate.reason === 'hidden' || gate.reason === 'not_found')) {
        // postComment re-checks (incl. replies inheriting a paragraph anchor);
        // never hydrate a locked chapter to build an excerpt here.
        throw new Error(gate.message || 'Bạn chưa có quyền đọc chương này.');
      }
      if (resolvedIndex !== null || paragraphId) {
        const hydrated = await hydrateChapterContent(c.env, chapter).catch(() => null);
        const paragraphs = extractParagraphAnchors(hydrated?.content_md || chapter.content_md || '');
        const anchor =
          paragraphs.find((item) => paragraphId && item.id === paragraphId) ||
          paragraphs.find((item) => item.index === resolvedIndex);
        if (!anchor || anchor.kind === 'scene-break') throw new Error('Đoạn văn không còn tồn tại.');
        resolvedIndex = anchor.index;
        paragraphId = anchor.id;
        paragraphExcerpt = anchor.excerpt;
      }
    }
    const comment = await postComment(c.env.DB, {
      storyId,
      chapterId,
      paragraphIndex: resolvedIndex,
      paragraphId,
      paragraphExcerpt,
      parentId,
      userId: user.id,
      userName: user.display_name,
      body,
      isPrivate,
      isSpoiler,
      viewerRole: user.role,
      ageConfirmed,
      passwordUnlocked,
    });
    if (!isPrivate) {
      try {
        c.executionCtx.waitUntil(invalidateOmniRedisCache(c.env));
      } catch {
        await invalidateOmniRedisCache(c.env);
      }
    }
    if (contentType.includes('application/json')) return c.json({ comment }, 201);
    return c.redirect(safeLocalPath(payload.redirect_to, '/'));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Không thể gửi bình luận.';
    if (contentType.includes('application/json')) return c.json({ error: msg }, 400);
    const redirectTo = safeLocalPath(payload.redirect_to, '/');
    return c.redirect(`${redirectTo}${redirectTo.includes('?') ? '&' : '?'}error=${encodeURIComponent(msg)}`);
  }
});

socialApiRoutes.post('/comments/:commentId/like', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  if (!user) return c.json({ error: 'Vui lòng đăng nhập để thích bình luận.' }, 401);
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'comment_like',
    actor: user.id,
    limit: 60,
    windowSeconds: 60,
  });
  if (!rl.allowed) return c.json({ error: 'Bạn thao tác quá nhanh.' }, 429);
  try {
    return c.json(
      await toggleCommentLike(c.env.DB, {
        commentId: c.req.param('commentId'),
        userId: user.id,
        userName: user.display_name,
      })
    );
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không thể thích bình luận.' }, 400);
  }
});

socialApiRoutes.post('/comments/:commentId/update', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  if (!user) return c.json({ error: 'Vui lòng đăng nhập.' }, 401);
  const payload = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const comment = await updateOwnComment(c.env.DB, {
      commentId: c.req.param('commentId'),
      userId: user.id,
      body: String(payload.body || ''),
      isSpoiler: payload.is_spoiler === true || payload.is_spoiler === '1',
      delete: payload.delete === true || payload.delete === '1',
    });
    return c.json({ ok: true, comment });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không thể cập nhật bình luận.' }, 400);
  }
});

socialApiRoutes.post('/comments/:commentId/report', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const user = c.get('user');
  if (!user) return c.json({ error: 'Vui lòng đăng nhập để báo cáo.' }, 401);
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'comment_report',
    actor: user.id,
    limit: 10,
    windowSeconds: 300,
  });
  if (!rl.allowed) return c.json({ error: 'Bạn báo cáo quá nhanh.' }, 429);
  const payload = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const report = await reportComment(c.env.DB, {
      commentId: c.req.param('commentId'),
      reporterId: user.id,
      reason: String(payload.reason || ''),
    });
    return c.json({ ok: true, reportId: report.id });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Không thể báo cáo bình luận.' }, 400);
  }
});

// --- REVIEWS (1-5 Stars) ---
socialApiRoutes.post('/stories/:storyId/reviews', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const storyId = c.req.param('storyId');
  const form = await c.req.parseBody();
  const story = await c.env.DB.prepare('SELECT slug, is_published, author_id FROM stories WHERE id = ? LIMIT 1')
    .bind(storyId)
    .first<{ slug: string; is_published: number; author_id: string }>();
  if (!story) return c.text('Không tìm thấy truyện.', 404);
  const canManage = await canEditStory(c.env.DB, storyId, user.id, isAdminRole(user.role));
  if (!story.is_published && !canManage) return c.text('Truyện đang tạm ẩn.', 404);
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'story_review',
    actor: user.id,
    limit: 6,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    const msg = `Bạn đánh giá quá nhanh. Vui lòng đợi ${rl.retryAfterSeconds} giây.`;
    return c.redirect(`/story/${story.slug}?tab=reviews&err=${encodeURIComponent(msg)}#reviews`);
  }
  try {
    await upsertStoryReview(c.env.DB, {
      storyId,
      userId: user.id,
      userName: user.display_name,
      ratingScore: Number(form.rating_score || 5),
      title: String(form.title || ''),
      body: String(form.body || ''),
      isSpoiler: form.is_spoiler === '1' || form.is_spoiler === 'on',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Không thể lưu đánh giá.';
    return c.redirect(`/story/${story.slug}?tab=reviews&err=${encodeURIComponent(msg)}#reviews`);
  }
  try {
    c.executionCtx.waitUntil(invalidateOmniRedisCache(c.env));
  } catch {}
  return c.redirect(`/story/${story.slug}?tab=reviews#reviews`);
});

socialApiRoutes.post('/reviews/:reviewId/vote', async (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Vui lòng đăng nhập để bình chọn bài đánh giá.', requireAuth: true }, 401);
  }

  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'review_vote',
    actor: user.id,
    limit: 30,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return c.json({ error: `Bạn thao tác quá nhanh. Vui lòng đợi ${rl.retryAfterSeconds} giây.` }, 429);
  }

  const reviewId = c.req.param('reviewId');
  const payload = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const rawVote = Number(payload.vote);
  const vote: 1 | -1 = rawVote === -1 ? -1 : 1;

  try {
    const result = await voteStoryReview(c.env.DB, {
      reviewId,
      userId: user.id,
      vote,
    });
    return c.json(result);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'Không thể bình chọn đánh giá lúc này.' },
      400
    );
  }
});

// --- BOOKMARK NOTES / REC / PRIVATE (AO3 Style) ---
socialApiRoutes.post('/bookmarks/:storyId/meta', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const storyId = c.req.param('storyId');
  const form = await c.req.parseBody();
  const notes = String(form.notes || '').trim();
  const isPrivate = form.is_private === '1' || form.is_private === 'on' ? 1 : 0;
  const isRec = form.is_rec === '1' || form.is_rec === 'on' ? 1 : 0;

  const exists = await c.env.DB.prepare('SELECT id FROM bookmarks WHERE user_id = ? AND story_id = ?')
    .bind(user.id, storyId)
    .first();

  if (exists) {
    await c.env.DB.prepare(
      `UPDATE bookmarks SET notes = ?, is_private = ?, is_rec = ?, updated_at = datetime('now')
       WHERE user_id = ? AND story_id = ?`
    )
      .bind(notes, isPrivate, isRec, user.id, storyId)
      .run();
  } else {
    // Conditional insert: a double-submit must not double-count or break
    // the UNIQUE(user_id, story_id) constraint.
    const inserted = await c.env.DB.prepare(
      `INSERT OR IGNORE INTO bookmarks (id, user_id, story_id, notes, is_private, is_rec)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(`bmk-${crypto.randomUUID().slice(0, 10)}`, user.id, storyId, notes, isPrivate, isRec)
      .run();
    if (Number(inserted.meta?.changes || 0) === 1) {
      await c.env.DB.prepare('UPDATE stories SET bookmarks_count = bookmarks_count + 1 WHERE id = ?')
        .bind(storyId)
        .run();
    }
  }

  return c.redirect(safeLocalPath(form.redirect_to, '/library'));
});

// --- SERIES ---
socialApiRoutes.post('/series', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const title = String(form.title || '').trim();
  if (!title) return c.redirect('/studio?msg=' + encodeURIComponent('Nhập tên Series.'));

  const created = await createSeries(c.env.DB, {
    authorId: user.id,
    title,
    description: String(form.description || ''),
  });
  const initialStoryId = String(form.story_id || '');
  if (initialStoryId) {
    await addStoryToSeries(c.env.DB, created.id, initialStoryId, user.id);
  }
  return c.redirect(`/series/${created.slug}`);
});

socialApiRoutes.post('/series/:id/items', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const seriesId = c.req.param('id');
  const form = await c.req.parseBody();
  const storyId = String(form.story_id || '');
  const ser = await c.env.DB.prepare('SELECT slug, author_id FROM series WHERE id = ? LIMIT 1')
    .bind(seriesId)
    .first<{ slug: string; author_id: string }>();
  if (!ser || (ser.author_id !== user.id && !isAdminRole(user.role))) {
    return c.json({ error: 'Không có quyền sửa Series này.' }, 403);
  }
  if (storyId && !(await addStoryToSeries(c.env.DB, seriesId, storyId, user.id))) {
    return c.redirect(
      `/series/${ser.slug}?err=` +
        encodeURIComponent('Chỉ thêm được truyện đã xuất bản công khai hoặc truyện của chính bạn.')
    );
  }
  return c.redirect(`/series/${ser.slug}`);
});

// --- COLLECTIONS / BOOKLISTS ---
socialApiRoutes.post('/collections', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const title = String(form.title || '').trim();
  if (!title) return c.redirect('/collections');

  const created = await createCollection(c.env.DB, {
    ownerId: user.id,
    title,
    description: String(form.description || ''),
    collectionType: (String(form.collection_type || 'booklist') as CollectionRow['collection_type']) || 'booklist',
    isPublic: form.is_public !== '0',
    tasteTags: String(form.taste_tags || ''),
  });
  await invalidateOmniRedisCache(c.env).catch(() => {});
  return c.redirect(`/collections/${created.slug}?msg=` + encodeURIComponent('Đã tạo bộ sưu tập mới! Bạn có thể thêm truyện ngay bên dưới.'));
});

socialApiRoutes.post('/collections/items', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const collectionId = String(form.collection_id || '');
  const storyId = String(form.story_id || '');
  const curatorNote = String(form.curator_note || '');
  const redirectRaw = safeLocalPath(form.redirect_to, '');

  const col = await c.env.DB.prepare('SELECT id, slug, title, owner_id FROM collections WHERE id = ? LIMIT 1')
    .bind(collectionId)
    .first<{ id: string; slug: string; title: string; owner_id: string }>();
  if (!col || (col.owner_id !== user.id && !isAdminRole(user.role))) {
    return c.json({ error: 'Không có quyền chỉnh sửa bộ sưu tập này.' }, 403);
  }
  if (storyId) {
    const added = await addStoryToCollection(c.env.DB, col.id, storyId, curatorNote, user.id);
    if (!added) {
      const target = redirectRaw || `/collections/${col.slug}`;
      const sep = target.includes('?') ? '&' : '?';
      return c.redirect(
        `${target}${sep}err=` +
          encodeURIComponent('Chỉ thêm được truyện đã xuất bản công khai hoặc truyện của chính bạn.')
      );
    }
    await invalidateOmniRedisCache(c.env).catch(() => {});
  }
  const target = redirectRaw || `/collections/${col.slug}`;
  const sep = target.includes('?') ? '&' : '?';
  return c.redirect(`${target}${sep}msg=` + encodeURIComponent(`Đã thêm truyện vào bộ sưu tập "${col.title}"!`));
});

socialApiRoutes.post('/collections/quick-create-add', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const title = String(form.title || '').trim();
  const storyId = String(form.story_id || '').trim();
  const curatorNote = String(form.curator_note || '').trim();
  const redirectRaw = safeLocalPath(form.redirect_to, '');

  if (!title) {
    const fallback = redirectRaw || '/collections';
    const sep = fallback.includes('?') ? '&' : '?';
    return c.redirect(`${fallback}${sep}msg=` + encodeURIComponent('Vui lòng nhập tên bộ sưu tập.'));
  }

  const created = await createCollection(c.env.DB, {
    ownerId: user.id,
    title,
    description: '',
    collectionType: 'booklist',
    isPublic: form.is_public !== '0',
  });
  if (storyId) {
    await addStoryToCollection(c.env.DB, created.id, storyId, curatorNote, user.id);
  }
  const target = redirectRaw || `/collections/${created.slug}`;
  const sep = target.includes('?') ? '&' : '?';
  return c.redirect(`${target}${sep}msg=` + encodeURIComponent(`Đã tạo bộ sưu tập "${title}" và lưu truyện thành công!`));
});

socialApiRoutes.post('/collections/:id/items', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const collectionId = String(form.collection_id || c.req.param('id') || '');
  const storyId = String(form.story_id || '');
  const curatorNote = String(form.curator_note || '');
  const redirectRaw = safeLocalPath(form.redirect_to, '');

  const col = await c.env.DB.prepare('SELECT id, slug, title, owner_id FROM collections WHERE id = ? LIMIT 1')
    .bind(collectionId)
    .first<{ id: string; slug: string; title: string; owner_id: string }>();
  if (!col || (col.owner_id !== user.id && !isAdminRole(user.role))) {
    return c.json({ error: 'Không có quyền chỉnh sửa bộ sưu tập này.' }, 403);
  }
  if (storyId) {
    const added = await addStoryToCollection(c.env.DB, col.id, storyId, curatorNote, user.id);
    if (!added) {
      const target = redirectRaw || `/collections/${col.slug}`;
      const sep = target.includes('?') ? '&' : '?';
      return c.redirect(
        `${target}${sep}err=` +
          encodeURIComponent('Chỉ thêm được truyện đã xuất bản công khai hoặc truyện của chính bạn.')
      );
    }
    await invalidateOmniRedisCache(c.env).catch(() => {});
  }
  const target = redirectRaw || `/collections/${col.slug}`;
  const sep = target.includes('?') ? '&' : '?';
  return c.redirect(`${target}${sep}msg=` + encodeURIComponent(`Đã thêm truyện vào bộ sưu tập "${col.title}"!`));
});

socialApiRoutes.post('/collections/:id/items/remove', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const collectionId = c.req.param('id');
  const form = await c.req.parseBody();
  const storyId = String(form.story_id || '');
  const redirectRaw = safeLocalPath(form.redirect_to, '');

  const col = await c.env.DB.prepare('SELECT id, slug, title, owner_id FROM collections WHERE id = ? LIMIT 1')
    .bind(collectionId)
    .first<{ id: string; slug: string; title: string; owner_id: string }>();
  if (!col || (col.owner_id !== user.id && !isAdminRole(user.role))) {
    return c.json({ error: 'Không có quyền chỉnh sửa bộ sưu tập này.' }, 403);
  }
  if (storyId) {
    await removeStoryFromCollection(c.env.DB, col.id, storyId);
    await invalidateOmniRedisCache(c.env).catch(() => {});
  }
  const target = redirectRaw || `/collections/${col.slug}`;
  const sep = target.includes('?') ? '&' : '?';
  return c.redirect(`${target}${sep}msg=` + encodeURIComponent(`Đã gỡ truyện khỏi bộ sưu tập "${col.title}".`));
});

socialApiRoutes.post('/collections/:id/update', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const collectionId = c.req.param('id');
  const form = await c.req.parseBody();

  const col = await c.env.DB.prepare('SELECT id, slug, owner_id FROM collections WHERE id = ? LIMIT 1')
    .bind(collectionId)
    .first<{ id: string; slug: string; owner_id: string }>();
  if (!col) {
    return c.redirect('/collections?msg=' + encodeURIComponent('Không tìm thấy bộ sưu tập.'));
  }
  if (col.owner_id !== user.id && !isAdminRole(user.role)) {
    return c.json({ error: 'Chỉ người tạo bộ sưu tập hoặc Quản trị viên mới có quyền chỉnh sửa.' }, 403);
  }

  const title = String(form.title || '').trim();
  if (!title) {
    return c.redirect(`/collections/${col.slug}?msg=` + encodeURIComponent('Tên bộ sưu tập không được để trống.'));
  }

  await updateCollectionDetails(c.env.DB, col.id, {
    title: title.slice(0, 150),
    description: String(form.description || '').slice(0, 1000),
    collectionType: String(form.collection_type || 'booklist') as CollectionRow['collection_type'],
    isPublic: String(form.is_public ?? '1') !== '0',
    tasteTags: form.taste_tags !== undefined ? String(form.taste_tags) : undefined,
  });
  await invalidateOmniRedisCache(c.env).catch(() => {});

  return c.redirect(`/collections/${col.slug}?msg=` + encodeURIComponent('Đã cập nhật thông tin bộ sưu tập!'));
});

socialApiRoutes.post('/collections/:id/delete', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const collectionId = c.req.param('id');
  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const redirectRaw = safeLocalPath(form.redirect_to, '');

  const col = await c.env.DB.prepare('SELECT id, title, owner_id FROM collections WHERE id = ? LIMIT 1')
    .bind(collectionId)
    .first<{ id: string; title: string; owner_id: string }>();
  if (!col) {
    return c.redirect('/collections?msg=' + encodeURIComponent('Không tìm thấy bộ sưu tập cần xóa.'));
  }
  if (col.owner_id !== user.id && !isAdminRole(user.role)) {
    return c.json({ error: 'Chỉ người tạo bộ sưu tập hoặc Quản trị viên mới có quyền xóa.' }, 403);
  }

  await deleteCollectionById(c.env.DB, col.id);
  await invalidateOmniRedisCache(c.env).catch(() => {});
  const target = redirectRaw || '/collections';
  const sep = target.includes('?') ? '&' : '?';
  return c.redirect(`${target}${sep}msg=` + encodeURIComponent(`Đã xóa bộ sưu tập "${col.title}".`));
});

socialApiRoutes.post('/collections/:id/like', async (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Vui lòng đăng nhập để lưu Bộ sưu tập hợp gu.', requireAuth: true }, 401);
  }

  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'collection_like',
    actor: user.id,
    limit: 30,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return c.json({ error: `Bạn thao tác quá nhanh. Vui lòng đợi ${rl.retryAfterSeconds} giây.` }, 429);
  }

  try {
    const res = await toggleCollectionLike(c.env.DB, {
      collectionId: c.req.param('id'),
      userId: user.id,
      userName: user.display_name,
    });
    await invalidateOmniRedisCache(c.env).catch(() => {});
    return c.json(res);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'Không thể cập nhật lượt thích bộ sưu tập.' },
      400
    );
  }
});

socialApiRoutes.post('/admin/collections/:id/toggle-featured', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) {
    return c.json({ error: 'Chỉ Quản trị viên mới có quyền ghim Bộ sưu tập nổi bật ngoài Trang chủ.' }, 403);
  }

  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const redirectRaw = safeLocalPath(form.redirect_to, '/admin#collections-manage');
  const toggled = await toggleCollectionFeatured(c.env.DB, c.req.param('id'));
  if (!toggled) {
    return c.redirect('/collections?msg=' + encodeURIComponent('Không tìm thấy bộ sưu tập.'));
  }

  await writeAuditLog(
    c.env.DB,
    user.email,
    toggled.isFeatured ? 'collection_pin_home' : 'collection_unpin_home',
    c.req.param('id'),
    toggled.title
  );
  await invalidateOmniRedisCache(c.env).catch(() => {});
  try {
    const cache = typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default : undefined;
    if (cache) {
      const origin = new URL(c.req.url).origin;
      await Promise.all([
        cache.delete(new Request(`${origin}/?__guest_edge_v10=0`, { method: 'GET' })),
        cache.delete(new Request(`${origin}/?__guest_edge_v10=1`, { method: 'GET' })),
      ]);
    }
  } catch {}

  const [basePart, hashPart] = redirectRaw.split('#');
  const sep = basePart.includes('?') ? '&' : '?';
  const msg = toggled.isFeatured
    ? `Đã ghim Bộ sưu tập "${toggled.title}" lên mục Nổi bật ngoài Trang chủ!`
    : `Đã bỏ ghim Bộ sưu tập "${toggled.title}" khỏi Trang chủ.`;
  return c.redirect(`${basePart}${sep}msg=${encodeURIComponent(msg)}${hashPart ? '#' + hashPart : ''}`);
});

// --- NOTIFICATIONS ---
socialApiRoutes.post('/notifications/read-all', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  await c.env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').bind(user.id).run();
  return c.redirect('/notifications');
});

socialApiRoutes.post('/notifications/:id/read', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  await c.env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
    .bind(c.req.param('id'), user.id)
    .run();
  return c.redirect('/notifications');
});

// --- PSEUDS (Creator / Poster Names — Globally Unique Across Accounts) & CO-AUTHORS ---
socialApiRoutes.post('/pseuds', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const redirectRaw = safeLocalPath(form.redirect_to, '/studio');
  const redirectBase = redirectRaw.startsWith('/') ? redirectRaw : '/studio';
  const sep = redirectBase.includes('?') ? '&' : '?';
  try {
    const created = await createPseud(c.env.DB, user.id, String(form.name || ''), String(form.bio || ''));
    return c.redirect(
      `${redirectBase}${sep}msg=` + encodeURIComponent(`Đã tạo tên Người đăng mới: "${created.name}"!`)
    );
  } catch (err) {
    return c.redirect(
      `${redirectBase}${sep}err=` +
        encodeURIComponent(err instanceof Error ? err.message : 'Lỗi tạo tên người đăng.')
    );
  }
});

socialApiRoutes.post('/pseuds/:id/rename', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const pseudId = c.req.param('id');
  const form = await c.req.parseBody();
  const redirectRaw = safeLocalPath(form.redirect_to, '/profile');
  const redirectBase = redirectRaw.startsWith('/') ? redirectRaw : '/profile';
  const sep = redirectBase.includes('?') ? '&' : '?';
  try {
    const updated = await renamePseud(
      c.env.DB,
      user.id,
      pseudId,
      String(form.name || ''),
      form.bio !== undefined ? String(form.bio) : undefined
    );
    await invalidateOmniRedisCache(c.env);
    return c.redirect(
      `${redirectBase}${sep}msg=` +
        encodeURIComponent(`Đã đổi tên Người đăng thành "${updated.name}"!`)
    );
  } catch (err) {
    return c.redirect(
      `${redirectBase}${sep}err=` +
        encodeURIComponent(err instanceof Error ? err.message : 'Không thể đổi tên người đăng.')
    );
  }
});

socialApiRoutes.post('/stories/:storyId/coauthors', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const storyId = c.req.param('storyId');
  // Only the story owner (or admin) may invite coauthors — a coauthor must
  // not be able to widen access further on their own.
  const ownerRow = await c.env.DB.prepare('SELECT author_id FROM stories WHERE id = ? LIMIT 1')
    .bind(storyId)
    .first<{ author_id: string }>();
  const allowed = Boolean(ownerRow) && (ownerRow!.author_id === user.id || isAdminRole(user.role));
  if (!allowed) return c.json({ error: 'Chỉ chủ truyện mới mời được đồng tác giả.' }, 403);

  const form = await c.req.parseBody();
  const targetEmail = normalizeEmail(String(form.email || ''));
  const targetUser = await c.env.DB.prepare('SELECT id, display_name FROM users WHERE email = ? LIMIT 1')
    .bind(targetEmail)
    .first<{ id: string; display_name: string }>();

  if (!targetUser) {
    return c.redirect('/studio?msg=' + encodeURIComponent(`Không tìm thấy thành viên với email ${targetEmail}.`));
  }

  await c.env.DB.prepare('INSERT OR IGNORE INTO story_coauthors (story_id, user_id) VALUES (?, ?)')
    .bind(storyId, targetUser.id)
    .run();

  const story = await c.env.DB.prepare('SELECT slug, title FROM stories WHERE id = ? LIMIT 1')
    .bind(storyId)
    .first<{ slug: string; title: string }>();

  if (story) {
    await createNotification(c.env.DB, {
      userId: targetUser.id,
      type: 'coauthor_invite',
      title: `${user.display_name} đã thêm bạn làm Đồng tác giả`,
      body: `Bạn hiện có thể đăng chương cho tác phẩm "${story.title}".`,
      linkUrl: `/story/${story.slug}`,
    });
  }

  return c.redirect('/studio?msg=' + encodeURIComponent(`Đã thêm ${targetUser.display_name} làm đồng tác giả.`));
});

// --- USER MUTE / BLOCK ---
socialApiRoutes.post('/mutes', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const targetType = String(form.target_type || 'tag') as 'user' | 'tag' | 'story';
  const targetValue = String(form.target_value || '').trim().toLowerCase();
  if (!targetValue) return c.redirect('/library');

  await c.env.DB.prepare(
    'INSERT OR IGNORE INTO user_mutes (id, user_id, target_type, target_value) VALUES (?, ?, ?, ?)'
  )
    .bind(`mut-${crypto.randomUUID().slice(0, 10)}`, user.id, targetType, targetValue)
    .run();

  return c.redirect(safeLocalPath(form.redirect_to, '/library'));
});

socialApiRoutes.post('/mutes/remove', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  await c.env.DB.prepare('DELETE FROM user_mutes WHERE id = ? AND user_id = ?')
    .bind(String(form.id || ''), user.id)
    .run();
  return c.redirect('/library');
});

// --- ADMIN: AO3 TAG WRANGLING ---
socialApiRoutes.post('/admin/tags/wrangle', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const form = await c.req.parseBody();
  try {
    await wrangleTagSynonym(c.env.DB, String(form.synonym_tag_id || ''), String(form.canonical_tag_id || ''));
    await invalidateOmniRedisCache(c.env).catch(() => {});
    return c.redirect('/admin?msg=' + encodeURIComponent('Đã gộp Tag đồng nghĩa vào Tag chuẩn (Canonical) thành công.'));
  } catch (err) {
    return c.redirect('/admin?msg=' + encodeURIComponent(err instanceof Error ? err.message : 'Lỗi gộp tag.'));
  }
});
