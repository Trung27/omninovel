import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { AppVariables, Env, StoryRow } from '../types';
import { createChapterUnlockValue, createSessionCookie, hashPassword, isAdminRole, verifyChapterUnlockValue, verifyPassword } from '../lib/auth';
import { uploadImageToR2 } from '../lib/r2';
import {
  buildStoryHtml,
  createChallenge,
  getOrBuildStoryEpub,
  importStoryFromText,
  listChallengeLeaderboard,
  listRecentChallengeVotes,
  voteChallengeEntryWithTickets,
  writeAuditLog,
} from '../lib/advanced-service';
import { slugify } from '../lib/markdown';
import {
  deleteStoryAndAssets,
  getBoardRankedStories,
  getRankedStories,
  searchStorySuggestions,
  getStoryBySlug,
  type RankingBoardType,
  type RankingPeriodType,
} from '../lib/novel-service';
import { getStudioHrefByWorkType, normalizeAudience, normalizeWorkType } from '../lib/vi-labels';
import {
  createNotification,
  isCreatorNameTakenByOtherUser,
  resolveOrCreateUserPseudByName,
} from '../lib/social-service';
import { sendAdminReportEmailIfEnabled } from '../lib/email-service';
import { checkUpstashRateLimit, invalidateOmniRedisCache } from '../lib/upstash-service';
import { deleteStoryFromPinecone } from '../lib/pinecone-service';
import { isSameOriginRequest, safeLocalPath } from '../lib/dot5-schema';
import { createImportPreview } from '../lib/import-service';
import { buildAuthorizedEpub, sha256Hex } from '../lib/dot6-service';

export const phase3ApiRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// --- EPUB 3.0 export by authorized chapter range ---
phase3ApiRoutes.get('/stories/:slug/export/epub', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) {
    return c.text('Chỉ Quản trị viên mới được tải EPUB.', 403);
  }
  const flag = await c.env.DB.prepare("SELECT enabled FROM feature_flags WHERE key = 'epub_export'").first<{
    enabled: number;
  }>().catch(() => null);
  if (flag && !flag.enabled) {
    return c.text('Tính năng xuất EPUB đang tạm tắt bởi Quản trị viên.', 403);
  }
  const story = await getStoryBySlug(c.env.DB, c.req.param('slug'));
  if (!story) return c.text('Không tìm thấy truyện.', 404);
  const unlockedChapterIds = new Set<string>();
  for (const part of String(c.req.header('cookie') || '').split(';')) {
    const match = part.trim().match(/^omninovel_unlock_([^=]+)=(.+)$/);
    if (!match) continue;
    const cid = decodeURIComponent(match[1]);
    if (await verifyChapterUnlockValue(c.env, cid, decodeURIComponent(match[2]))) {
      unlockedChapterIds.add(cid);
    }
  }
  const actorKey = user ? `u:${user.id}` : `ip:${(await sha256Hex(c.req.header('cf-connecting-ip') || 'guest')).slice(0, 24)}`;
  try {
    const result = await buildAuthorizedEpub(c.env, story, {
      user,
      ageConfirmed: getCookie(c, 'omninovel_age_ok') === '1',
      unlockedChapterIds,
      fromChapter: Number(c.req.query('from') || '1'),
      toChapter: c.req.query('to') ? Number(c.req.query('to')) : undefined,
      actorKey,
    });
    const body = result.binary.buffer.slice(result.binary.byteOffset, result.binary.byteOffset + result.binary.byteLength) as ArrayBuffer;
    return new Response(body, {
      headers: {
        'Content-Type': 'application/epub+zip',
        'Content-Disposition': `attachment; filename="${story.slug}-chuong-${result.fromChapter}-${result.toChapter}.epub"`,
        'Cache-Control': 'private, no-store',
        'X-Omni-Epub-Chapters': String(result.chapterCount),
      },
    });
  } catch (error) {
    return c.text(String((error as Error)?.message || 'Không thể xuất EPUB.'), 403);
  }
});

phase3ApiRoutes.get('/stories/:slug/export/html', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) {
    return c.text('Chỉ Quản trị viên (Admin) mới có quyền tải HTML.', 403);
  }

  const story = await getStoryBySlug(c.env.DB, c.req.param('slug'));
  if (!story) return c.text('Không tìm thấy truyện.', 404);

  const html = await buildStoryHtml(c.env, story);
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="${story.slug}.html"`,
      'Cache-Control': 'private, no-store',
    },
  });
});

// --- MULTI-CHAPTER STORY IMPORTER ---
phase3ApiRoutes.post('/stories/import', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const body = await c.req.parseBody({ all: true });
  const title = String(body.title || '').trim();
  const summary = String(body.summary || '').trim();
  const pasted = String(body.raw_content || '');
  const file = body.import_file;
  const importWorkType = normalizeWorkType(String(body.work_type || 'original'));
  if (!title || (!(file instanceof File && file.size > 0) && !pasted.trim())) {
    return c.redirect(
      getStudioHrefByWorkType(importWorkType) +
        '?err=' +
        encodeURIComponent('Vui lòng nhập tên truyện và nội dung/tệp cần nhập.')
    );
  }
  try {
    const preview = await createImportPreview(c.env, user, {
      name: file instanceof File && file.size > 0 ? file.name : 'pasted-content.md',
      type: file instanceof File ? file.type : 'text/markdown',
      bytes:
        file instanceof File && file.size > 0
          ? new Uint8Array(await file.arrayBuffer())
          : new TextEncoder().encode(pasted),
      options: {
        targetStoryId: String(body.target_story_id || '') || null,
        newStory: {
          title,
          summary,
          categoryIds: (Array.isArray(body.category_ids)
            ? body.category_ids.map(String)
            : String(body.category_ids || body.category_id || '').split(','))
            .map((id) => id.trim())
            .filter(Boolean),
          rating: String(body.rating || 'G'),
          status: String(body.status || 'ongoing'),
          workType: importWorkType,
          audience: body.audience ? normalizeAudience(String(body.audience)) : 'male',
          originalAuthor: String(body.original_author || ''),
          sourceUrl: String(body.source_url || ''),
          tags: String(body.tags || ''),
          mainCharacters: String(body.main_characters || ''),
          seoTitle: String(body.seo_title || ''),
          seoDescription: String(body.seo_description || ''),
          scheduledPublishAt: String(body.scheduled_publish_at || '') || null,
        },
        publishChapters: String(body.publish_chapters ?? '1') !== '0',
        publishStory: String(body.publish_story ?? '1') !== '0',
        duplicateStrategy: String(body.duplicate_strategy || 'skip') === 'replace' ? 'replace' : 'skip',
        applyGlossary: body.apply_glossary === '1' || body.apply_glossary === 'on',
        startChapterNumber: body.start_chapter_number ? Number(body.start_chapter_number) : null,
      },
    });
    return c.redirect(`/studio/import/${encodeURIComponent(preview.jobId)}`);
  } catch (error) {
    return c.redirect(
      getStudioHrefByWorkType(importWorkType) +
        '?err=' +
        encodeURIComponent(error instanceof Error ? error.message : 'Không thể tạo bản xem trước import.')
    );
  }
});

// --- CONTENT GATING: Age Gate & Chapter Password Unlock ---
phase3ApiRoutes.post('/age-gate/accept', async (c) => {
  const form = await c.req.parseBody();
  setCookie(c, 'omninovel_age_ok', '1', {
    httpOnly: true,
    sameSite: 'Lax',
    secure: (c.env.APP_URL || '').startsWith('https://'),
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return c.redirect(safeLocalPath(form.redirect_to, '/'));
});

phase3ApiRoutes.post('/chapters/:id/unlock', async (c) => {
  const chapterId = c.req.param('id');
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'chapter_unlock',
    actor: `${c.req.header('cf-connecting-ip') || 'anon'}:${chapterId}`,
    limit: 10,
    windowSeconds: 600,
  });
  if (!rl.allowed) {
    return c.text(`Bạn thử mật khẩu quá nhiều lần. Vui lòng đợi ${rl.retryAfterSeconds} giây.`, 429);
  }
  const form = await c.req.parseBody();
  const password = String(form.password || '');
  const redirectTo = safeLocalPath(form.redirect_to, '/');

  const row = await c.env.DB.prepare('SELECT password_hash FROM chapters WHERE id = ? LIMIT 1')
    .bind(chapterId)
    .first<{ password_hash: string | null }>();

  if (!row || !row.password_hash) return c.redirect(redirectTo);

  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) {
    return c.redirect(redirectTo + '?gate_err=' + encodeURIComponent('Mật khẩu chương không đúng.'));
  }

  setCookie(c, `omninovel_unlock_${chapterId}`, await createChapterUnlockValue(c.env, chapterId), {
    httpOnly: true,
    sameSite: 'Lax',
    secure: (c.env.APP_URL || '').startsWith('https://'),
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
  return c.redirect(redirectTo);
});

// --- WRITING CHALLENGES ---
phase3ApiRoutes.post('/challenges', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const title = String(form.title || '').trim();
  const prompt = String(form.prompt || '').trim();
  const redirectTo = safeLocalPath(form.redirect_to, '/challenges');
  if (!title || !prompt) return c.redirect(redirectTo);

  await createChallenge(c.env.DB, {
    creatorId: user.id,
    title,
    prompt,
    deadline: String(form.deadline || '') || undefined,
  });
  await invalidateOmniRedisCache(c.env).catch(() => {});
  return c.redirect(
    redirectTo.startsWith('/admin')
      ? '/admin?msg=' + encodeURIComponent(`Đã phát động thử thách "${title}"!`) + '#challenges-manage'
      : '/challenges?msg=' + encodeURIComponent(`Đã phát động thử thách "${title}"!`)
  );
});

phase3ApiRoutes.post('/challenges/:id/submit', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const challengeId = c.req.param('id');
  const form = await c.req.parseBody();
  const storyId = String(form.story_id || '');
  const note = String(form.note || '').trim();

  const ch = await c.env.DB.prepare('SELECT id, is_open FROM challenges WHERE id = ? LIMIT 1')
    .bind(challengeId)
    .first<{ id: string; is_open: number }>();
  if (!ch || !ch.is_open) {
    return c.redirect('/challenges?msg=' + encodeURIComponent('Thử thách này đã đóng nhận bài.'));
  }

  if (storyId) {
    const story = await c.env.DB.prepare(
      `SELECT id FROM stories
       WHERE id = ?
         AND (
           (is_published = 1 AND COALESCE(moderation_status, 'visible') = 'visible' AND deleted_at IS NULL)
           OR author_id = ?
         )
       LIMIT 1`
    )
      .bind(storyId, user.id)
      .first<{ id: string }>();
    if (!story) {
      return c.redirect(
        '/challenges?msg=' +
          encodeURIComponent('Chỉ gửi được truyện đã xuất bản công khai hoặc truyện của chính bạn.')
      );
    }
    await c.env.DB.prepare(
      `INSERT INTO challenge_entries (challenge_id, story_id, submitted_by, note)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(challenge_id, story_id) DO UPDATE SET note = excluded.note`
    )
      .bind(challengeId, storyId, user.id, note)
      .run();
    await invalidateOmniRedisCache(c.env).catch(() => {});
  }
  return c.redirect(`/challenges?msg=${encodeURIComponent('Đã gửi tác phẩm tham gia thử thách!')}#challenge-${challengeId}`);
});

phase3ApiRoutes.get('/challenges/:id/leaderboard', async (c) => {
  const challengeId = c.req.param('id');
  const user = c.get('user');
  const viewer = { viewerId: user?.id, isAdmin: Boolean(user && isAdminRole(user.role)) };
  const [leaderboard, recentVotes] = await Promise.all([
    listChallengeLeaderboard(c.env.DB, challengeId, viewer),
    listRecentChallengeVotes(c.env.DB, challengeId, 10, viewer),
  ]);
  return c.json({ leaderboard, recentVotes });
});

phase3ApiRoutes.post('/challenges/:id/entries/:storyId/vote', async (c) => {
  const user = c.get('user');
  const contentType = c.req.header('content-type') || '';
  const isJson = contentType.includes('application/json');

  if (!user) {
    if (isJson) {
      return c.json(
        { error: 'Vui lòng đăng nhập để dùng Phiếu Đề Cử bình chọn cho bài dự thi.', requireAuth: true },
        401
      );
    }
    return c.redirect('/auth');
  }

  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'challenge_vote',
    actor: user.id,
    limit: 20,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    const msg = `Bạn thao tác quá nhanh. Vui lòng đợi ${rl.retryAfterSeconds} giây.`;
    if (isJson) return c.json({ error: msg }, 429);
    return c.redirect('/challenges?msg=' + encodeURIComponent(msg));
  }

  const challengeId = c.req.param('id');
  const storyId = c.req.param('storyId');
  const payload = isJson
    ? ((await c.req.json().catch(() => ({}))) as Record<string, unknown>)
    : ((await c.req.parseBody().catch(() => ({}))) as Record<string, unknown>);

  const ticketCount = Math.max(1, Math.floor(Number(payload.ticket_count ?? payload.tickets ?? 1) || 1));
  const note = String(payload.note || '').trim();

  try {
    const res = await voteChallengeEntryWithTickets(c.env.DB, {
      challengeId,
      storyId,
      userId: user.id,
      userDisplayName: user.display_name,
      ticketCount,
      note,
    });

    await invalidateOmniRedisCache(c.env).catch(() => {});

    const okText = `Đã bầu +${res.ticketCount} Phiếu Đề Cử cho bài dự thi (vừa tăng hạng Thử thách vừa +${res.ticketCount} đề cử cho truyện)!`;
    if (isJson) {
      return c.json({
        ok: true,
        ...res,
        message: okText,
      });
    }
    return c.redirect(`/challenges?msg=${encodeURIComponent(okText)}#challenge-${challengeId}`);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Không thể bình chọn bài dự thi lúc này.';
    if (isJson) return c.json({ error: errMsg }, 400);
    return c.redirect(`/challenges?msg=${encodeURIComponent(errMsg)}#challenge-${challengeId}`);
  }
});

phase3ApiRoutes.post('/challenges/:id/update', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const challengeId = c.req.param('id');
  const form = await c.req.parseBody();
  const redirectTo = safeLocalPath(form.redirect_to, '/challenges');

  const ch = await c.env.DB.prepare('SELECT id, title, creator_id FROM challenges WHERE id = ? LIMIT 1')
    .bind(challengeId)
    .first<{ id: string; title: string; creator_id: string }>();
  if (!ch) return c.redirect(redirectTo);

  const isAdmin = isAdminRole(user.role);
  if (ch.creator_id !== user.id && !isAdmin) {
    return c.json({ error: 'Bạn không có quyền chỉnh sửa thiết lập thử thách này.' }, 403);
  }

  const title = String(form.title || '').trim();
  const prompt = String(form.prompt || '').trim();
  const clearDeadline = form.clear_deadline === '1' || form.clear_deadline === 'on';
  const deadlineRaw = clearDeadline ? '' : String(form.deadline || '').trim();
  const isOpen = String(form.is_open ?? '1') === '0' ? 0 : 1;

  if (!title || !prompt) {
    return c.redirect(
      redirectTo.startsWith('/admin')
        ? '/admin?msg=' + encodeURIComponent('Tên thử thách và đề bài không được để trống.') + '#challenges-manage'
        : '/challenges?msg=' + encodeURIComponent('Tên thử thách và đề bài không được để trống.')
    );
  }

  await c.env.DB.prepare(
    'UPDATE challenges SET title = ?, prompt = ?, deadline = ?, is_open = ? WHERE id = ?'
  )
    .bind(title, prompt, deadlineRaw || null, isOpen, challengeId)
    .run();

  if (isAdmin) {
    await writeAuditLog(c.env.DB, user.email, 'challenge_update', challengeId, `${title} (open=${isOpen})`);
  }

  const okMsg = encodeURIComponent(`Đã lưu thiết lập thử thách "${title}"!`);
  return c.redirect(redirectTo.startsWith('/admin') ? `/admin?msg=${okMsg}#challenges-manage` : `/challenges?msg=${okMsg}`);
});

phase3ApiRoutes.post('/challenges/:id/toggle', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const challengeId = c.req.param('id');
  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const redirectTo = safeLocalPath(form.redirect_to, '/challenges');

  const ch = await c.env.DB.prepare('SELECT id, title, creator_id, is_open FROM challenges WHERE id = ? LIMIT 1')
    .bind(challengeId)
    .first<{ id: string; title: string; creator_id: string; is_open: number }>();
  if (!ch) return c.redirect(redirectTo);

  const isAdmin = isAdminRole(user.role);
  if (ch.creator_id !== user.id && !isAdmin) {
    return c.json({ error: 'Bạn không có quyền đóng/mở thử thách này.' }, 403);
  }

  const nextOpen = ch.is_open ? 0 : 1;
  await c.env.DB.prepare('UPDATE challenges SET is_open = ? WHERE id = ?').bind(nextOpen, challengeId).run();
  if (isAdmin) {
    await writeAuditLog(
      c.env.DB,
      user.email,
      nextOpen ? 'challenge_reopen' : 'challenge_close',
      challengeId,
      ch.title
    );
  }

  const okMsg = encodeURIComponent(
    nextOpen ? `Đã mở lại nhận bài cho thử thách "${ch.title}".` : `Đã đóng nhận bài thử thách "${ch.title}".`
  );
  return c.redirect(redirectTo.startsWith('/admin') ? `/admin?msg=${okMsg}#challenges-manage` : `/challenges?msg=${okMsg}`);
});

phase3ApiRoutes.post('/challenges/:id/delete', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const challengeId = c.req.param('id');
  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const redirectTo = safeLocalPath(form.redirect_to, '/challenges');

  const ch = await c.env.DB.prepare('SELECT id, title, creator_id FROM challenges WHERE id = ? LIMIT 1')
    .bind(challengeId)
    .first<{ id: string; title: string; creator_id: string }>();
  if (!ch) return c.redirect(redirectTo);

  const isAdmin = isAdminRole(user.role);
  if (ch.creator_id !== user.id && !isAdmin) {
    return c.json({ error: 'Bạn không có quyền xóa thử thách này.' }, 403);
  }

  await c.env.DB.prepare('DELETE FROM challenges WHERE id = ?').bind(challengeId).run();
  if (isAdmin) {
    await writeAuditLog(c.env.DB, user.email, 'challenge_delete', challengeId, ch.title);
  }

  const okMsg = encodeURIComponent(`Đã xóa thử thách "${ch.title}".`);
  return c.redirect(redirectTo.startsWith('/admin') ? `/admin?msg=${okMsg}#challenges-manage` : `/challenges?msg=${okMsg}`);
});

phase3ApiRoutes.post('/challenges/:id/entries/:storyId/remove', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const challengeId = c.req.param('id');
  const storyId = c.req.param('storyId');
  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const redirectTo = safeLocalPath(form.redirect_to, '/challenges');

  const [ch, entry] = await Promise.all([
    c.env.DB.prepare('SELECT id, title, creator_id FROM challenges WHERE id = ? LIMIT 1')
      .bind(challengeId)
      .first<{ id: string; title: string; creator_id: string }>(),
    c.env.DB.prepare('SELECT submitted_by FROM challenge_entries WHERE challenge_id = ? AND story_id = ? LIMIT 1')
      .bind(challengeId, storyId)
      .first<{ submitted_by: string }>(),
  ]);
  if (!ch || !entry) return c.redirect(redirectTo);

  const isAdmin = isAdminRole(user.role);
  if (ch.creator_id !== user.id && entry.submitted_by !== user.id && !isAdmin) {
    return c.json({ error: 'Bạn không có quyền gỡ bài dự thi này.' }, 403);
  }

  await c.env.DB.prepare('DELETE FROM challenge_entries WHERE challenge_id = ? AND story_id = ?')
    .bind(challengeId, storyId)
    .run();
  await invalidateOmniRedisCache(c.env).catch(() => {});

  const okMsg = encodeURIComponent('Đã gỡ tác phẩm khỏi thử thách.');
  return c.redirect(redirectTo.startsWith('/admin') ? `/admin?msg=${okMsg}#challenges-manage` : `/challenges?msg=${okMsg}`);
});

// --- REPORTS & DMCA MODERATION ---
phase3ApiRoutes.post('/reports', async (c) => {
  const user = c.get('user');
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'submit_report',
    actor: user?.id || c.req.header('cf-connecting-ip') || 'guest',
    limit: 10,
    windowSeconds: 3600,
  });
  if (!rl.allowed) return c.text('Bạn gửi báo cáo quá nhanh. Vui lòng thử lại sau.', 429);
  const form = await c.req.parseBody();
  const targetType = ['story', 'chapter', 'comment', 'user'].includes(String(form.target_type || 'story'))
    ? String(form.target_type || 'story')
    : 'story';
  const targetId = String(form.target_id || '').slice(0, 120);
  const reason = String(form.reason || '').trim().slice(0, 2000);
  const redirectTo = safeLocalPath(form.redirect_to, '/');

  if (targetId && reason.length >= 5) {
    await c.env.DB.prepare(
      'INSERT INTO reports (id, reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(`rpt-${crypto.randomUUID().slice(0, 10)}`, user?.id || null, targetType, targetId, reason)
      .run();

    // Notify all active admin users
    const admins = await c.env.DB.prepare("SELECT id FROM users WHERE role IN ('admin','super_admin')").all<{
      id: string;
    }>();
    for (const a of admins.results || []) {
      await createNotification(c.env.DB, {
        userId: a.id,
        type: 'moderation_report',
        title: `Báo cáo vi phạm / DMCA mới (${targetType})`,
        body: reason.slice(0, 140),
        linkUrl: '/admin#moderation',
      });
    }

    const mailPromise = sendAdminReportEmailIfEnabled(c.env, {
      targetType,
      targetId,
      reason,
      reporterEmail: user?.email || null,
    });
    try {
      if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
        c.executionCtx.waitUntil(mailPromise);
      } else {
        mailPromise.catch(() => {});
      }
    } catch {
      mailPromise.catch(() => {});
    }
  }
  return c.redirect(redirectTo);
});

phase3ApiRoutes.post('/admin/reports/:id/resolve', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const id = c.req.param('id');
  const form = await c.req.parseBody();
  const status = String(form.status || 'resolved') as 'resolved' | 'dismissed';

  await c.env.DB.prepare('UPDATE reports SET status = ? WHERE id = ?').bind(status, id).run();
  await writeAuditLog(c.env.DB, user.email, `report_${status}`, id, `Cập nhật báo cáo ${id} -> ${status}`);
  return c.redirect('/admin?msg=' + encodeURIComponent(`Đã cập nhật báo cáo ${id} thành ${status}.`));
});

// --- ADMIN: WORD FILTERS ---
phase3ApiRoutes.post('/admin/word-filters', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const form = await c.req.parseBody();
  const word = String(form.word || '').trim().toLowerCase();
  const replacement = String(form.replacement || '***').trim() || '***';
  if (!word) return c.redirect('/admin');

  await c.env.DB.prepare(
    `INSERT INTO word_filters (id, word, replacement, created_by)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(word) DO UPDATE SET replacement = excluded.replacement`
  )
    .bind(`wf-${crypto.randomUUID().slice(0, 10)}`, word, replacement, user.email)
    .run();
  await writeAuditLog(c.env.DB, user.email, 'word_filter_add', word, `Thay thế thành "${replacement}"`);
  return c.redirect('/admin?msg=' + encodeURIComponent(`Đã thêm từ lọc: "${word}".`));
});

phase3ApiRoutes.post('/admin/word-filters/remove', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const form = await c.req.parseBody();
  const id = String(form.id || '');
  await c.env.DB.prepare('DELETE FROM word_filters WHERE id = ?').bind(id).run();
  await writeAuditLog(c.env.DB, user.email, 'word_filter_remove', id);
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã xóa từ lọc.'));
});

// --- ADMIN: NEWS CMS ---
phase3ApiRoutes.post('/admin/news', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const form = await c.req.parseBody();
  const title = String(form.title || '').trim();
  const bodyMd = String(form.body_md || '').trim();
  if (!title || !bodyMd) return c.redirect('/admin');

  const id = `news-${crypto.randomUUID().slice(0, 10)}`;
  const slug = `${slugify(title)}-${id.slice(-4)}`;
  await c.env.DB.prepare(
    'INSERT INTO news_posts (id, slug, title, body_md, author_id, is_published) VALUES (?, ?, ?, ?, ?, 1)'
  )
    .bind(id, slug, title, bodyMd, user.id)
    .run();
  await writeAuditLog(c.env.DB, user.email, 'news_publish', slug, title);
  return c.redirect('/news');
});

// --- ADMIN: DELETE ANY STORY / REMOVE ANY COVER / TOGGLE FEATURED ---
phase3ApiRoutes.post('/admin/stories/:id/remove-cover', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const id = c.req.param('id');
  const form = await c.req.parseBody();
  const redirectTo = safeLocalPath(form.redirect_to, '/admin');

  const story = await c.env.DB.prepare('SELECT id, title, cover_r2_key FROM stories WHERE id = ? LIMIT 1')
    .bind(id)
    .first<{ id: string; title: string; cover_r2_key: string | null }>();
  if (!story) return c.redirect('/admin?msg=' + encodeURIComponent('Không tìm thấy truyện.'));

  if (story.cover_r2_key && c.env.MEDIA_BUCKET) {
    try {
      await c.env.MEDIA_BUCKET.delete(story.cover_r2_key);
    } catch {
      // Ignore R2 delete error if key already missing
    }
  }

  await c.env.DB.prepare("UPDATE stories SET cover_r2_key = NULL, cover_url = NULL, updated_at = datetime('now') WHERE id = ?")
    .bind(id)
    .run();
  await writeAuditLog(c.env.DB, user.email, 'story_remove_cover', id, story.title);

  return c.redirect(
    redirectTo.includes('?')
      ? redirectTo
      : redirectTo === '/admin'
        ? '/admin?msg=' + encodeURIComponent(`Đã xóa ảnh bìa của truyện "${story.title}".`)
        : redirectTo
  );
});

phase3ApiRoutes.post('/admin/stories/:id/delete', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const id = c.req.param('id');

  const deleted = await deleteStoryAndAssets(c.env, id);
  if (!deleted) return c.redirect('/admin?err=' + encodeURIComponent('Không tìm thấy truyện.'));

  await writeAuditLog(c.env.DB, user.email, 'story_delete', id, deleted.title);
  await Promise.all([
    invalidateOmniRedisCache(c.env).catch(() => {}),
    deleteStoryFromPinecone(c.env, id).catch(() => {}),
  ]);

  return c.redirect('/admin?msg=' + encodeURIComponent(`Đã xóa vĩnh viễn truyện "${deleted.title}".`));
});

phase3ApiRoutes.post('/admin/stories/:id/toggle-featured', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);
  const id = c.req.param('id');
  const form = await c.req.parseBody();
  const redirectTo = safeLocalPath(form.redirect_to, '/admin');

  await c.env.DB.prepare(
    "UPDATE stories SET is_featured = CASE WHEN is_featured = 1 THEN 0 ELSE 1 END, updated_at = datetime('now') WHERE id = ?"
  )
    .bind(id)
    .run();
  await writeAuditLog(c.env.DB, user.email, 'story_toggle_featured', id);
  await invalidateOmniRedisCache(c.env).catch(() => {});

  return c.redirect(redirectTo === '/admin' ? '/admin?msg=' + encodeURIComponent('Đã cập nhật trạng thái Đề cử trang chủ.') : redirectTo);
});

// --- USER PROFILE UPDATE & PASSWORD ---
phase3ApiRoutes.post('/profile', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user) return c.redirect('/auth');

  const form = await c.req.parseBody();
  const displayName = String(form.display_name || '').trim();
  const username = String(form.username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  const bio = String(form.bio || '').trim().slice(0, 600);
  const submittedAvatarUrl = String(form.avatar_url || '').trim();
  const keepCurrentAvatar = String(form.avatar_keep || '') === '1';
  let avatarUrl: string | null = submittedAvatarUrl || null;

  if (
    submittedAvatarUrl &&
    (submittedAvatarUrl.length > 2048 ||
      submittedAvatarUrl.startsWith('data:') ||
      // https:// or a same-site path only; protocol-relative //host and
      // /\host must not become an off-site avatar URL.
      !/^(https:\/\/|\/(?![/\\]))/i.test(submittedAvatarUrl))
  ) {
    return c.redirect(
      '/profile?err=' +
        encodeURIComponent('URL ảnh đại diện không hợp lệ. Hãy dùng URL https:// ngắn hoặc tải tệp ảnh lên.')
    );
  }

  if (displayName.length < 2 || username.length < 3) {
    return c.redirect('/profile?err=' + encodeURIComponent('Tên hiển thị (>=2 ký tự) hoặc username (>=3 ký tự) không hợp lệ.'));
  }

  const taken = await c.env.DB.prepare('SELECT id FROM users WHERE username = ? AND id != ? LIMIT 1')
    .bind(username, user.id)
    .first();
  if (taken) {
    return c.redirect('/profile?err=' + encodeURIComponent(`Username "${username}" đã được sử dụng.`));
  }

  const nameTaken = await isCreatorNameTakenByOtherUser(c.env.DB, user.id, displayName);
  if (nameTaken) {
    return c.redirect(
      '/profile?err=' +
        encodeURIComponent(`Tên hiển thị / Người đăng "${displayName}" đã thuộc về tài khoản khác. Vui lòng chọn tên khác.`)
    );
  }

  if (!avatarUrl && keepCurrentAvatar) {
    const current = await c.env.DB.prepare('SELECT avatar_url FROM users WHERE id = ? LIMIT 1')
      .bind(user.id)
      .first<{ avatar_url: string | null }>();
    avatarUrl = current?.avatar_url || null;
  }

  const avatarFile = form.avatar_file;
  if (avatarFile instanceof File && avatarFile.size > 0) {
    try {
      const uploaded = await uploadImageToR2(c.env, avatarFile, 'avatars');
      avatarUrl = uploaded.url;
    } catch (err) {
      return c.redirect('/profile?err=' + encodeURIComponent(err instanceof Error ? err.message : 'Lỗi tải ảnh đại diện.'));
    }
  }

  await c.env.DB.prepare(
    `UPDATE users
     SET display_name = ?, username = ?, bio = ?, avatar_url = ?, updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(displayName, username, bio, avatarUrl, user.id)
    .run();

  return c.redirect('/profile?msg=' + encodeURIComponent('Đã cập nhật hồ sơ cá nhân thành công!'));
});

phase3ApiRoutes.post('/profile/password', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const currentPw = String(form.current_password || '');
  const nextPw = String(form.new_password || '');
  const confirmPw = String(form.confirm_password || '');

  if (nextPw.length < 6 || nextPw !== confirmPw) {
    return c.redirect('/profile?err=' + encodeURIComponent('Mật khẩu mới phải từ 6 ký tự và trùng khớp nhau.'));
  }

  // Changing an existing password requires proving the current one, and all
  // other sessions are revoked via session_version (same as /settings/password).
  const row = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id = ? LIMIT 1')
    .bind(user.id)
    .first<{ password_hash: string | null }>();
  if (row?.password_hash && !(await verifyPassword(currentPw, row.password_hash))) {
    return c.redirect('/profile?err=' + encodeURIComponent('Mật khẩu hiện tại không đúng.'));
  }

  const hashed = await hashPassword(nextPw);
  await c.env.DB.prepare(
    "UPDATE users SET password_hash = ?, session_version = COALESCE(session_version, 1) + 1, updated_at = datetime('now') WHERE id = ?"
  )
    .bind(hashed, user.id)
    .run();

  const fresh = await c.env.DB.prepare('SELECT COALESCE(session_version, 1) AS v FROM users WHERE id = ? LIMIT 1')
    .bind(user.id)
    .first<{ v: number }>();
  await createSessionCookie(c, { ...user, session_version: fresh?.v });
  return c.redirect('/profile?msg=' + encodeURIComponent('Đã cập nhật mật khẩu và thu hồi các phiên đăng nhập cũ.'));
});


// --- SEARCH SUGGESTIONS (public allowlist, Vietnamese diacritic-insensitive) ---
phase3ApiRoutes.get('/search/suggestions', async (c) => {
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'search_suggestions',
    actor: c.req.header('cf-connecting-ip') || 'anon',
    limit: 120,
    windowSeconds: 60,
  });
  if (!rl.allowed) return c.json({ query: '', stories: [], authors: [] }, 429);
  const query = String(c.req.query('q') || c.req.query('keyword') || '').trim().slice(0, 120);
  if (query.length < 2) return c.json({ query, stories: [], authors: [] });
  const limit = Math.min(Math.max(Number(c.req.query('limit')) || 8, 1), 12);
  const result = await searchStorySuggestions(c.env.DB, query, {
    ageGateAccepted: getCookie(c, 'omninovel_age_ok') === '1',
    limit,
  });
  return c.json({ query, stories: result.stories, authors: result.authors });
});

// --- LIVE RANKINGS JSON API (Views / Rating / Bookmarks / Kudos + Period + Audience + Type) ---
phase3ApiRoutes.get('/rankings', async (c) => {
  const boardRaw = c.req.query('board') || 'views';
  const board = (['views', 'nominations', 'rating', 'bookmarks', 'kudos'].includes(boardRaw)
    ? boardRaw
    : 'views') as RankingBoardType;
  const periodRaw = c.req.query('period') || 'day';
  const period = (['hour', 'day', 'week', 'month', 'all'].includes(periodRaw)
    ? periodRaw
    : 'day') as RankingPeriodType;
  const typeRaw = c.req.query('type') || 'all';
  const workType = (['all', 'original', 'translated', 'convert'].includes(typeRaw) ? typeRaw : 'all') as
    | 'all'
    | 'original'
    | 'translated'
    | 'convert';
  const audRaw = c.req.query('audience') || 'all';
  const audience = (['all', 'male', 'female'].includes(audRaw) ? audRaw : 'all') as 'all' | 'male' | 'female';
  const limit = Math.min(Math.max(Number(c.req.query('limit')) || 10, 1), 30);
  const category = c.req.query('category') || undefined;
  const status = c.req.query('status') || undefined;
  const ranked = await getBoardRankedStories(c.env.DB, { board, period, workType, audience, category, status, limit });
  // Public API allowlist: never serialize internal story columns (password_hash,
  // cover/epub R2 keys, source_url, author_id, etc.) from the s.* ranking query.
  const stories = ranked.map((story) => ({
    id: story.id,
    slug: story.slug,
    title: story.title,
    summary: story.summary,
    cover_url: story.cover_url,
    rating: story.rating,
    status: story.status,
    work_type: story.work_type,
    audience: story.audience,
    original_author: story.original_author || '',
    chapter_count: story.chapter_count,
    word_count: story.word_count,
    views: story.views,
    kudos_count: story.kudos_count,
    nominations_count: story.nominations_count || 0,
    bookmarks_count: story.bookmarks_count,
    follows_count: story.follows_count,
    comments_count: story.comments_count,
    rating_avg: story.rating_avg,
    review_count: story.review_count || 0,
    period_views: story.period_views || 0,
    period_nominations: story.period_nominations || 0,
    author_name: story.author_name || '',
    author_username: story.author_username || '',
    category_name: story.category_name || null,
    category_slug: story.category_slug || null,
    last_chapter_at: story.last_chapter_at,
    created_at: story.created_at,
    updated_at: story.updated_at,
  }));
  return c.json({ board, period, workType, audience, category: category || null, status: status || null, stories });
});
