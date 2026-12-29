import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import type { AppVariables, Env } from '../types';
import { createSessionCookie, isAdminRole, isStaffRole } from '../lib/auth';
import { ensureDot5Schema, isSameOriginRequest, safeLocalPath } from '../lib/dot5-schema';
import {
  cancelAccountDeletion,
  changeOwnPassword,
  confirmEmailChange,
  createStoryRequest,
  donateToStoryRequest,
  exportOwnData,
  getStoryRequest,
  getUserSettings,
  listStoryRequests,
  requestAccountDeletion,
  requestEmailChange,
  revokeAllSessions,
  saveUserSettings,
  toggleUploaderFollow,
  transitionStoryRequest,
} from '../lib/dot5-service';
import {
  commitImportJob,
  createImportPreview,
  getImportJob,
  rollbackImportPreview,
  type ImportOptions,
} from '../lib/import-service';
import {
  getTtsPreferences,
  normalizeListeningPosition,
  saveListeningPosition,
  saveTtsPreferences,
} from '../lib/reader-service';
import { getPrivateAttachmentFromR2, uploadImageToR2 } from '../lib/r2';
import { canEditStory } from '../lib/social-service';
import {
  checkChapterDuplicateContent,
  checkStoryDuplicate,
  createMergedChapterDraft,
  createSplitChapterDraft,
  deleteChapterAutosave,
  deleteGlossaryTerm,
  getChapterAutosave,
  listGlossaryTerms,
  listTagSuggestions,
  saveChapterAutosave,
  upsertGlossaryTerm,
} from '../lib/studio-service';
import {
  getFeedbackTicketById,
  getReporterFeedbackTicket,
  listReporterFeedbackTickets,
} from '../lib/support-service';
import { checkUpstashRateLimit } from '../lib/upstash-service';

export const dot5ApiRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function requireSameOrigin(c: any): Response | null {
  return isSameOriginRequest(c.req) ? null : c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
}

function bool(value: unknown): boolean {
  return value === true || value === 'true' || value === '1' || value === 'on';
}

async function readPayload(c: any): Promise<Record<string, unknown>> {
  const contentType = c.req.header('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  }
  return (await c.req.parseBody().catch(() => ({}))) as Record<string, unknown>;
}

function errorResponse(c: any, error: unknown, fallback: string) {
  return c.json({ error: error instanceof Error ? error.message : fallback }, 400);
}

dot5ApiRoutes.get('/settings', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  return c.json({ settings: await getUserSettings(c.env.DB, user.id) });
});

dot5ApiRoutes.post('/settings', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const payload = await readPayload(c);
  const settings = await saveUserSettings(c.env.DB, user.id, {
    notify_comments: bool(payload.notify_comments),
    notify_replies: bool(payload.notify_replies),
    notify_likes: bool(payload.notify_likes),
    notify_chapters: bool(payload.notify_chapters),
    notify_requests: bool(payload.notify_requests),
    notify_tickets: bool(payload.notify_tickets),
    email_notifications: bool(payload.email_notifications),
    profile_public: bool(payload.profile_public),
    show_library: bool(payload.show_library),
    show_following: bool(payload.show_following),
  });
  if ((c.req.header('content-type') || '').includes('application/json')) {
    return c.json({ ok: true, settings });
  }
  return c.redirect('/settings?msg=' + encodeURIComponent('Đã lưu cài đặt.'));
});

dot5ApiRoutes.post('/settings/email', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const payload = await readPayload(c);
  try {
    await requestEmailChange(
      c.env,
      user,
      String(payload.new_email || ''),
      String(payload.current_password || '')
    );
    return c.redirect(
      '/settings?msg=' + encodeURIComponent('Đã gửi liên kết xác minh tới email mới (hiệu lực 30 phút).')
    );
  } catch (error) {
    return c.redirect(
      '/settings?err=' + encodeURIComponent(error instanceof Error ? error.message : 'Không thể đổi email.')
    );
  }
});

dot5ApiRoutes.post('/settings/password', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const payload = await readPayload(c);
  if (String(payload.new_password || '') !== String(payload.confirm_password || '')) {
    return c.redirect('/settings?err=' + encodeURIComponent('Hai ô mật khẩu mới chưa trùng khớp.'));
  }
  try {
    const sessionVersion = await changeOwnPassword(
      c.env.DB,
      user,
      String(payload.current_password || ''),
      String(payload.new_password || '')
    );
    await createSessionCookie(c, { ...user, session_version: sessionVersion });
    return c.redirect(
      '/settings?msg=' + encodeURIComponent('Đã đổi mật khẩu và thu hồi các phiên đăng nhập cũ.')
    );
  } catch (error) {
    return c.redirect(
      '/settings?err=' + encodeURIComponent(error instanceof Error ? error.message : 'Không thể đổi mật khẩu.')
    );
  }
});

dot5ApiRoutes.post('/settings/sessions/revoke', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const sessionVersion = await revokeAllSessions(c.env.DB, user);
  await createSessionCookie(c, { ...user, session_version: sessionVersion });
  return c.redirect('/settings?msg=' + encodeURIComponent('Đã thu hồi mọi phiên đăng nhập cũ.'));
});

dot5ApiRoutes.get('/settings/export', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const data = await exportOwnData(c.env.DB, user);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="omninovel-data-export.json"',
      'Cache-Control': 'private, no-store',
    },
  });
});

dot5ApiRoutes.post('/settings/delete-account', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const payload = await readPayload(c);
  if (String(payload.confirm || '').trim().toUpperCase() !== 'XOA') {
    return c.redirect('/settings?err=' + encodeURIComponent('Hãy nhập XOA để xác nhận yêu cầu xóa tài khoản.'));
  }
  try {
    const scheduledAt = await requestAccountDeletion(
      c.env.DB,
      user,
      String(payload.current_password || '')
    );
    return c.redirect(
      '/settings?msg=' +
        encodeURIComponent(`Đã ghi nhận yêu cầu xóa tài khoản, dự kiến xử lý sau ${scheduledAt} UTC. Bạn có thể hủy trước hạn.`)
    );
  } catch (error) {
    return c.redirect(
      '/settings?err=' + encodeURIComponent(error instanceof Error ? error.message : 'Không thể yêu cầu xóa tài khoản.')
    );
  }
});

dot5ApiRoutes.post('/settings/delete-account/cancel', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  await cancelAccountDeletion(c.env.DB, user);
  return c.redirect('/settings?msg=' + encodeURIComponent('Đã hủy yêu cầu xóa tài khoản.'));
});

dot5ApiRoutes.post('/uploaders/:userId/follow', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập để theo dõi người đăng.' }, 401);
  try {
    return c.json(await toggleUploaderFollow(c.env.DB, user, c.req.param('userId')));
  } catch (error) {
    return errorResponse(c, error, 'Không thể cập nhật theo dõi.');
  }
});

dot5ApiRoutes.get('/requests', async (c) => {
  const result = await listStoryRequests(c.env.DB, {
    status: c.req.query('status'),
    workType: c.req.query('work_type'),
    query: c.req.query('q'),
    page: Number(c.req.query('page') || 1),
    pageSize: Number(c.req.query('page_size') || 20),
  });
  return c.json(result);
});

dot5ApiRoutes.post('/requests', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'story_request_create',
    actor: user.id,
    limit: 5,
    windowSeconds: 86400,
  });
  if (!rl.allowed) return c.redirect('/requests?err=' + encodeURIComponent('Bạn đã tạo quá nhiều yêu cầu hôm nay.'));
  const payload = await readPayload(c);
  try {
    const request = await createStoryRequest(c.env.DB, user, {
      originalTitle: String(payload.original_title || ''),
      vietnameseTitle: String(payload.vietnamese_title || ''),
      originalAuthor: String(payload.original_author || ''),
      workType: String(payload.work_type || 'convert'),
      description: String(payload.description || ''),
      sourceUrl: String(payload.source_url || ''),
      deadlineDays: Number(payload.deadline_days || 30),
    });
    if ((c.req.header('content-type') || '').includes('application/json')) {
      return c.json({ request }, 201);
    }
    return c.redirect(`/requests/${encodeURIComponent(String(request.id))}?msg=` + encodeURIComponent('Đã tạo yêu cầu truyện.'));
  } catch (error) {
    if ((c.req.header('content-type') || '').includes('application/json')) {
      return errorResponse(c, error, 'Không thể tạo yêu cầu.');
    }
    return c.redirect('/requests?err=' + encodeURIComponent(error instanceof Error ? error.message : 'Không thể tạo yêu cầu.'));
  }
});

dot5ApiRoutes.get('/requests/:id', async (c) => {
  const request = await getStoryRequest(c.env.DB, c.req.param('id'));
  if (!request) return c.json({ error: 'Không tìm thấy yêu cầu.' }, 404);
  const { duplicate_key, ...publicRequest } = request as Record<string, unknown>;
  return c.json({ request: publicRequest });
});

dot5ApiRoutes.post('/requests/:id/donate', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const payload = await readPayload(c);
  try {
    const result = await donateToStoryRequest(
      c.env.DB,
      user,
      c.req.param('id'),
      Number(payload.amount || 1)
    );
    if ((c.req.header('content-type') || '').includes('application/json')) return c.json(result);
    return c.redirect(
      `/requests/${encodeURIComponent(c.req.param('id'))}?msg=` +
        encodeURIComponent(`Đã giữ phiếu trong escrow nội bộ. Tổng escrow hiện ${result.escrowTotal} phiếu.`)
    );
  } catch (error) {
    if ((c.req.header('content-type') || '').includes('application/json')) {
      return errorResponse(c, error, 'Không thể ủng hộ yêu cầu.');
    }
    return c.redirect(
      `/requests/${encodeURIComponent(c.req.param('id'))}?err=` +
        encodeURIComponent(error instanceof Error ? error.message : 'Không thể ủng hộ yêu cầu.')
    );
  }
});

for (const action of ['claim', 'complete', 'cancel'] as const) {
  dot5ApiRoutes.post(`/requests/:id/${action}`, async (c) => {
    const originError = requireSameOrigin(c);
    if (originError) return originError;
    const user = c.get('user');
    if (!user) return c.redirect('/auth');
    const payload = await readPayload(c);
    const nextStatus = action === 'claim' ? 'in_progress' : action === 'complete' ? 'completed' : 'cancelled';
    try {
      const changed = await transitionStoryRequest(
        c.env.DB,
        c.req.param('id'),
        nextStatus,
        user,
        String(payload.note || ''),
        payload.completed_story_id ? String(payload.completed_story_id) : null
      );
      if (!changed) throw new Error('Trạng thái yêu cầu đã thay đổi, vui lòng tải lại trang.');
      return c.redirect(
        `/requests/${encodeURIComponent(c.req.param('id'))}?msg=` + encodeURIComponent('Đã cập nhật yêu cầu truyện.')
      );
    } catch (error) {
      return c.redirect(
        `/requests/${encodeURIComponent(c.req.param('id'))}?err=` +
          encodeURIComponent(error instanceof Error ? error.message : 'Không thể cập nhật yêu cầu.')
      );
    }
  });
}

dot5ApiRoutes.get('/feedback/tickets', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  return c.json({ tickets: await listReporterFeedbackTickets(c.env.DB, user.id) });
});

dot5ApiRoutes.get('/feedback/tickets/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const result = await getReporterFeedbackTicket(c.env.DB, c.req.param('id'), user.id);
  if (!result) return c.json({ error: 'Không tìm thấy phiếu của bạn.' }, 404);
  return c.json(result);
});

dot5ApiRoutes.get('/feedback/tickets/:id/attachment', async (c) => {
  const user = c.get('user');
  if (!user) return c.text('Cần đăng nhập.', 401);
  await ensureDot5Schema(c.env.DB);
  const ticket = await getFeedbackTicketById(c.env.DB, c.req.param('id'));
  if (!ticket?.attachment_r2_key) return c.text('Không có ảnh đính kèm.', 404);
  const storyAllowed = ticket.story_id
    ? await canEditStory(c.env.DB, ticket.story_id, user.id, isAdminRole(user.role))
    : false;
  if (ticket.reporter_user_id !== user.id && !isStaffRole(user.role) && !storyAllowed) {
    return c.text('Bạn không có quyền xem ảnh đính kèm này.', 403);
  }
  const object = await getPrivateAttachmentFromR2(c.env, ticket.attachment_r2_key);
  if (!object) return c.text('Không tìm thấy ảnh đính kèm.', 404);
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set(
    'Content-Disposition',
    `inline; filename="${(ticket.attachment_name || 'screenshot').replace(/["\r\n]/g, '')}"`
  );
  return new Response(object.body, { headers });
});

dot5ApiRoutes.get('/reader/tts-preferences', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  await ensureDot5Schema(c.env.DB);
  return c.json({ preferences: await getTtsPreferences(c.env.DB, user.id) });
});

dot5ApiRoutes.post('/reader/tts-preferences', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  await ensureDot5Schema(c.env.DB);
  const payload = await readPayload(c);
  return c.json({ ok: true, preferences: await saveTtsPreferences(c.env.DB, user.id, payload as any) });
});

dot5ApiRoutes.get('/reader/listening-position', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  await ensureDot5Schema(c.env.DB);
  const storyId = String(c.req.query('story_id') || '').slice(0, 80);
  const row = await c.env.DB
    .prepare(
      `SELECT listening_chapter_id, listening_chapter_number, listening_paragraph_index,
              listening_paragraph_id, listening_updated_at
       FROM reading_history WHERE user_id = ? AND story_id = ? LIMIT 1`
    )
    .bind(user.id, storyId)
    .first();
  return c.json({ position: row || null });
});

dot5ApiRoutes.post('/reader/listening-position', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  await ensureDot5Schema(c.env.DB);
  const payload = await readPayload(c);
  const position = normalizeListeningPosition(payload);
  if (!position) return c.json({ error: 'Vị trí nghe không hợp lệ.' }, 400);
  try {
    await saveListeningPosition(c.env.DB, user.id, position);
    return c.json({ ok: true });
  } catch (error) {
    return errorResponse(c, error, 'Không thể lưu vị trí nghe.');
  }
});

dot5ApiRoutes.get('/studio/story-duplicate', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  return c.json(
    await checkStoryDuplicate(c.env.DB, {
      title: String(c.req.query('title') || ''),
      slug: String(c.req.query('slug') || ''),
      excludeStoryId: String(c.req.query('exclude_story_id') || ''),
    })
  );
});

dot5ApiRoutes.get('/studio/tags', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  return c.json({ tags: await listTagSuggestions(c.env.DB, String(c.req.query('q') || '')) });
});

dot5ApiRoutes.post('/studio/chapter-duplicate', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const payload = await readPayload(c);
  const storyId = String(payload.story_id || '');
  const allowed = await canEditStory(c.env.DB, storyId, user.id, isAdminRole(user.role));
  if (!allowed) return c.json({ error: 'Bạn không có quyền kiểm tra truyện này.' }, 403);
  return c.json(
    await checkChapterDuplicateContent(c.env.DB, {
      storyId,
      chapterId: payload.chapter_id ? String(payload.chapter_id) : null,
      title: String(payload.title || ''),
      contentMd: String(payload.content_md || ''),
    })
  );
});

dot5ApiRoutes.get('/studio/autosave', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  return c.json({ draft: await getChapterAutosave(c.env.DB, user.id, String(c.req.query('draft_key') || '')) });
});

dot5ApiRoutes.post('/studio/autosave', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const payload = await readPayload(c);
  try {
    const draft = await saveChapterAutosave(c.env.DB, user, {
      draftKey: String(payload.draft_key || ''),
      storyId: payload.story_id ? String(payload.story_id) : null,
      chapterId: payload.chapter_id ? String(payload.chapter_id) : null,
      title: String(payload.title || ''),
      contentMd: String(payload.content_md || ''),
      authorNoteTop: String(payload.author_note_top || ''),
      authorNoteBottom: String(payload.author_note_bottom || ''),
      settings: (payload.settings || {}) as Record<string, unknown>,
    });
    return c.json({ ok: true, updatedAt: draft.updated_at });
  } catch (error) {
    return errorResponse(c, error, 'Không thể lưu nháp tự động.');
  }
});

dot5ApiRoutes.post('/studio/autosave/delete', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const payload = await readPayload(c);
  await deleteChapterAutosave(c.env.DB, user.id, String(payload.draft_key || ''));
  return c.json({ ok: true });
});

dot5ApiRoutes.post('/studio/chapter-image', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const body = await c.req.parseBody();
  const storyId = String(body.story_id || '');
  if (storyId) {
    const allowed = await canEditStory(c.env.DB, storyId, user.id, isAdminRole(user.role));
    if (!allowed) return c.json({ error: 'Bạn không có quyền chèn ảnh vào truyện này.' }, 403);
  }
  const file = body.image;
  if (!(file instanceof File) || file.size === 0) return c.json({ error: 'Chưa chọn ảnh.' }, 400);
  try {
    const uploaded = await uploadImageToR2(c.env, file, 'chapter-images');
    return c.json({ ok: true, url: uploaded.url, markdown: `![Ảnh minh họa](${uploaded.url})` });
  } catch (error) {
    return errorResponse(c, error, 'Không thể tải ảnh.');
  }
});

dot5ApiRoutes.post('/studio/chapters/:id/split', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const payload = await readPayload(c);
  try {
    const created = await createSplitChapterDraft(c.env, user, c.req.param('id'), String(payload.marker || ''));
    return c.redirect(
      `/studio/chapter/${encodeURIComponent(created.id)}?msg=` +
        encodeURIComponent('Đã tạo chương nháp từ phần tách; chương gốc vẫn giữ nguyên để bạn kiểm tra.')
    );
  } catch (error) {
    return c.redirect(
      `/studio/chapter/${encodeURIComponent(c.req.param('id'))}?err=` +
        encodeURIComponent(error instanceof Error ? error.message : 'Không thể tách chương.')
    );
  }
});

dot5ApiRoutes.post('/studio/chapters/merge', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const payload = await readPayload(c);
  const rawIds = payload.chapter_ids;
  const chapterIds = Array.isArray(rawIds)
    ? rawIds.map(String)
    : String(rawIds || '').split(',').map((id) => id.trim()).filter(Boolean);
  try {
    const created = await createMergedChapterDraft(c.env, user, chapterIds);
    return c.redirect(
      `/studio/chapter/${encodeURIComponent(created.id)}?msg=` +
        encodeURIComponent('Đã tạo chương nháp gộp; các chương gốc vẫn giữ nguyên.')
    );
  } catch (error) {
    return c.redirect('/studio?err=' + encodeURIComponent(error instanceof Error ? error.message : 'Không thể gộp chương.'));
  }
});

dot5ApiRoutes.get('/studio/glossary', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  return c.json({
    terms: await listGlossaryTerms(c.env.DB, user.id, c.req.query('story_id') || null),
  });
});

dot5ApiRoutes.post('/studio/glossary', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const payload = await readPayload(c);
  try {
    const term = await upsertGlossaryTerm(c.env.DB, user, {
      id: payload.id ? String(payload.id) : undefined,
      storyId: payload.story_id ? String(payload.story_id) : null,
      sourceTerm: String(payload.source_term || ''),
      targetTerm: String(payload.target_term || ''),
      note: String(payload.note || ''),
    });
    if ((c.req.header('content-type') || '').includes('application/json')) return c.json({ term });
    return c.redirect(safeLocalPath((payload as any).redirect_to, '/convert-studio#glossary'));
  } catch (error) {
    if ((c.req.header('content-type') || '').includes('application/json')) {
      return errorResponse(c, error, 'Không thể lưu thuật ngữ.');
    }
    return c.redirect(
      '/convert-studio?err=' + encodeURIComponent(error instanceof Error ? error.message : 'Không thể lưu thuật ngữ.')
    );
  }
});

dot5ApiRoutes.post('/studio/glossary/:id/delete', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  await deleteGlossaryTerm(c.env.DB, user.id, c.req.param('id'));
  const payload = await readPayload(c).catch(() => ({}));
  return c.redirect(safeLocalPath((payload as any).redirect_to, '/convert-studio#glossary'));
});

function parseCategoryIds(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return String(value || '').split(',').map((id) => id.trim()).filter(Boolean);
}

dot5ApiRoutes.post('/studio/import/preview', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'import_preview',
    actor: user.id,
    limit: 10,
    windowSeconds: 3600,
  });
  if (!rl.allowed) return c.json({ error: 'Bạn tạo bản xem trước import quá nhanh.' }, 429);
  const body = await c.req.parseBody({ all: true });
  const file = body.import_file;
  const pasted = String(body.raw_content || '');
  let name = 'pasted-content.md';
  let type = 'text/markdown';
  let bytes: Uint8Array;
  if (file instanceof File && file.size > 0) {
    name = file.name;
    type = file.type;
    bytes = new Uint8Array(await file.arrayBuffer());
  } else if (pasted.trim()) {
    bytes = new TextEncoder().encode(pasted);
  } else {
    return c.redirect('/convert-studio?err=' + encodeURIComponent('Hãy chọn tệp hoặc dán nội dung cần import.'));
  }
  const targetStoryId = String(body.target_story_id || '') || null;
  const options: ImportOptions = {
    targetStoryId,
    newStory: targetStoryId
      ? null
      : {
          title: String(body.title || ''),
          summary: String(body.summary || ''),
          categoryIds: parseCategoryIds(body.category_ids || body.category_id),
          rating: String(body.rating || 'G'),
          status: String(body.status || 'ongoing'),
          workType: String(body.work_type || 'convert'),
          audience: String(body.audience || 'male'),
          originalAuthor: String(body.original_author || ''),
          sourceUrl: String(body.source_url || ''),
          tags: String(body.tags || ''),
          mainCharacters: String(body.main_characters || ''),
          seoTitle: String(body.seo_title || ''),
          seoDescription: String(body.seo_description || ''),
          scheduledPublishAt: String(body.scheduled_publish_at || '') || null,
        },
    publishChapters: bool(body.publish_chapters ?? '1'),
    publishStory: bool(body.publish_story ?? '1'),
    duplicateStrategy: String(body.duplicate_strategy || 'skip') === 'replace' ? 'replace' : 'skip',
    applyGlossary: bool(body.apply_glossary),
    startChapterNumber: body.start_chapter_number ? Number(body.start_chapter_number) : null,
  };
  try {
    const preview = await createImportPreview(c.env, user, { name, type, bytes, options });
    if ((c.req.header('accept') || '').includes('application/json')) {
      return c.json({ jobId: preview.jobId, report: preview.report });
    }
    return c.redirect(`/studio/import/${encodeURIComponent(preview.jobId)}`);
  } catch (error) {
    if ((c.req.header('accept') || '').includes('application/json')) {
      return errorResponse(c, error, 'Không thể tạo bản xem trước import.');
    }
    return c.redirect(
      '/convert-studio?err=' + encodeURIComponent(error instanceof Error ? error.message : 'Không thể import.')
    );
  }
});

dot5ApiRoutes.get('/studio/import/:jobId', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const job = await getImportJob(c.env.DB, user, c.req.param('jobId'));
  if (!job) return c.json({ error: 'Không tìm thấy phiên import.' }, 404);
  const { payload_json, options_json, ...safeJob } = job as Record<string, unknown>;
  return c.json({
    job: safeJob,
    options: JSON.parse(String(options_json || '{}')),
    report: JSON.parse(String(job.report_json || '{}')),
  });
});

dot5ApiRoutes.post('/studio/import/:jobId/commit', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const payload = await readPayload(c);
  let mapping;
  if (Array.isArray(payload.mapping)) {
    mapping = payload.mapping as any;
  } else if (typeof payload.mapping_json === 'string' && payload.mapping_json) {
    try {
      mapping = JSON.parse(payload.mapping_json);
    } catch {
      return c.redirect(`/studio/import/${c.req.param('jobId')}?err=` + encodeURIComponent('Mapping chương không hợp lệ.'));
    }
  }
  try {
    const result = await commitImportJob(c.env, user, c.req.param('jobId'), mapping);
    if ((c.req.header('content-type') || '').includes('application/json')) return c.json(result);
    return c.redirect(
      `/studio/story/${encodeURIComponent(result.storyId)}?msg=` +
        encodeURIComponent(`Import hoàn tất: ${result.imported} chương, bỏ qua ${result.skipped}, lỗi ${result.errors}.`)
    );
  } catch (error) {
    if ((c.req.header('content-type') || '').includes('application/json')) {
      return errorResponse(c, error, 'Import thất bại và đã rollback.');
    }
    return c.redirect(
      `/studio/import/${encodeURIComponent(c.req.param('jobId'))}?err=` +
        encodeURIComponent(error instanceof Error ? error.message : 'Import thất bại và đã rollback.')
    );
  }
});

dot5ApiRoutes.post('/studio/import/:jobId/rollback', async (c) => {
  const originError = requireSameOrigin(c);
  if (originError) return originError;
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  try {
    await rollbackImportPreview(c.env.DB, user, c.req.param('jobId'));
    return c.redirect('/convert-studio?msg=' + encodeURIComponent('Đã hủy bản xem trước import, chưa ghi dữ liệu.'));
  } catch (error) {
    return c.redirect(
      `/studio/import/${encodeURIComponent(c.req.param('jobId'))}?err=` +
        encodeURIComponent(error instanceof Error ? error.message : 'Không thể hủy import.')
    );
  }
});
