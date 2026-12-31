import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { AppVariables, Env, StoryRow, UserRole } from '../types';
import {
  clearSessionCookie,
  createSessionCookie,
  getEnvAdminEmails,
  hashPassword,
  isAdminRole,
  normalizeEmail,
  upsertGoogleUser,
  verifyChapterUnlockValue,
  verifyPassword,
} from '../lib/auth';
import {
  deletePrivateAttachmentFromR2,
  deleteR2Object,
  getR2Object,
  hasPrivateR2Storage,
  r2TocObjectKey,
  uploadImageToR2,
  uploadPrivateAttachmentToR2,
} from '../lib/r2';
import {
  createStory,
  deleteStoryAndAssets,
  getChapterPageCore,
  getStoryChaptersPage,
  invalidateStoryEpubCache,
  publishChapter,
  updateChapterDetails,
  updateStoryDetails,
  type ChapterAccessFilter,
} from '../lib/novel-service';
import {
  getReaderPreferences,
  normalizeReadingProgress,
  saveReaderPreferences,
} from '../lib/reader-service';
import {
  canEditStory,
  ensureUniqueInitialCreatorName,
  isCreatorNameTakenByOtherUser,
  resolveOrCreateUserPseudByName,
} from '../lib/social-service';
import { setChapterPassword, writeAuditLog } from '../lib/advanced-service';
import { getVipPaymentConfig, setStoryExclusiveOriginal, updateVipSettings } from '../lib/monetization-service';
import {
  createCoinOrder,
  createVipOrder,
  getVipEntitlement,
  getVipOrderForUser,
  planById,
} from '../lib/sepay-service';
import {
  confirmPayosWebhook,
  createPayosPaymentLink,
  getPayosConfig,
  isPayosConfirmTestPing,
  manualActivateFromPayosTransaction,
  PayosError,
  processPayosWebhook,
  savePayosConfig,
  verifyPayosWebhook,
} from '../lib/payos-service';
import {
  coinPackageById,
  evaluateChapterAccess,
  getCoinBalance,
  getCoinSettings,
  getStoryCoinConfig,
  hasUnlockedChapter,
  listCoinLedger,
  setStoryCoinConfig,
  unlockChapterWithCoins,
  updateCoinSettings,
} from '../lib/coin-service';
import {
  acceptPayoutAgreement,
  allocateVipPool,
  buildPayoutCsv,
  cancelPayoutBatch,
  createPayoutBatch,
  getPayoutItemWithProfile,
  listPayoutItems,
  markPayoutItemPaid,
  savePayoutProfile,
  transferNoteForPeriod,
  updatePayoutSettings,
  getPayoutProfile,
  type PayoutCsvRow,
} from '../lib/payout-service';
import {
  buildOmniEmailHtml,
  createAndSendPasswordResetEmail,
  markPasswordResetTokenUsed,
  sendNewChapterFollowerEmailsIfEnabled,
  sendResendEmail,
  sendWelcomeEmailIfEnabled,
  updateEmailConfig,
  verifyPasswordResetToken,
} from '../lib/email-service';
import {
  captureClientBrowserError,
  clearErrorLogs,
  sendSentryTestError,
  updateSentryConfig,
  type ClientErrorInput,
} from '../lib/sentry-service';
import {
  exchangeClerkTokenForOmniUser,
  exchangeClerkVerifiedSignUpForOmniUser,
  getClerkConfig,
  testClerkConnection,
  updateClerkConfig,
} from '../lib/clerk-service';
import {
  capturePostHogEvent,
  clearAnalyticsLogs,
  getPostHogConfig,
  sendPostHogTestEvent,
  updatePostHogConfig,
  type ClientPostHogInput,
} from '../lib/posthog-service';
import {
  checkUpstashRateLimit,
  invalidateOmniRedisCache,
  testUpstashConnection,
  touchUpstashOnlinePresence,
  updateUpstashConfig,
} from '../lib/upstash-service';
import {
  deleteStoryFromPinecone,
  syncAllStoriesToPinecone,
  syncSingleStoryToPinecone,
  testPineconeConnection,
  updatePineconeConfig,
} from '../lib/pinecone-service';
import {
  buildOfflineStoryPack,
  createChapterPackViewToken,
  deleteChapterById,
  flushPendingViews,
  getViewSettings,
  processChapterView,
  recalculateAllStoryViews,
  recordReadingHistoryOnly,
  syncOfflineChapterViews,
  syncStoryViewsFromChapters,
  toggleChapterPublishState,
  updateViewSettings,
  type ChapterViewPayload,
  type OfflineViewEntry,
} from '../lib/view-service';
import { socialApiRoutes } from './social-api';
import { phase3ApiRoutes } from './phase3-api';
import { adminApiRoutes } from './admin-api';
import { dot5ApiRoutes } from './dot5-api';
import { dot6ApiRoutes } from './dot6-api';
import { isSameOriginRequest, requireFutureScheduledPublishAt, safeLocalPath } from '../lib/dot5-schema';
import { deleteChapterAutosave, saveStoryStudioMetadata, scheduleChapterPublication } from '../lib/studio-service';
import { getStudioHrefByWorkType, normalizeAudience, normalizeWorkType } from '../lib/vi-labels';
import {
  computePackRange,
  gunzipToUtf8,
  hydrateChapterContent,
  migrateLegacyChaptersToShards,
  readRawChapterPackGzipBlob,
  rebuildChapterPack,
} from '../lib/shard-service';
import { ensureChapterTtsAudio, parseByteRange } from '../lib/tts-chapter-service';
import { purgeR2EpubCache } from '../lib/r2';
import {
  createFeedbackTicket,
  listAdminChatThreads,
  listChatMessagesForThread,
  postAdminChatMessage,
  resolveFeedbackTicket,
  updateSiteAnnouncement,
  type AdminSupportKey,
} from '../lib/support-service';
import {
  clearAllTrollBoxMessages,
  deleteTrollBoxMessage,
  getTrollBoxSnapshot,
  postTrollBoxMessage,
  updateTrollBoxSettings,
} from '../lib/trollbox-service';
import {
  ensureDailyLoginNominationTicket,
  getUserNominationStatus,
  listRecentStoryNominations,
  nominateStoryWithTickets,
} from '../lib/nomination-service';

export const apiRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

/**
 * After a story becomes exclusive or coin-locked, rebuild every pack that
 * contains a now-locked chapter so its prose leaves the public R2 pack
 * immediately (rebuildChapterPack restores locked text to D1).
 */
async function rebuildPacksForLockedChapters(
  env: Env,
  storyId: string,
  fromChapter: number
): Promise<void> {
  const rows = await env.DB.prepare(
    `SELECT DISTINCT CAST((chapter_number - 1) / 50 AS INTEGER) AS p_idx
     FROM chapters
     WHERE story_id = ? AND is_published = 1 AND chapter_number >= ?
     ORDER BY p_idx ASC`
  )
    .bind(storyId, Math.max(1, Math.round(fromChapter) || 1))
    .all<{ p_idx: number }>()
    .catch(() => ({ results: [] as { p_idx: number }[] }));
  for (const row of rows.results || []) {
    await rebuildChapterPack(env, storyId, row.p_idx, { purgePlainAfterPack: true }).catch(
      () => {}
    );
  }
}
apiRoutes.route('/', socialApiRoutes);
apiRoutes.route('/', phase3ApiRoutes);
apiRoutes.route('/', adminApiRoutes);
apiRoutes.route('/', dot5ApiRoutes);
apiRoutes.route('/', dot6ApiRoutes);

function runBackground(
  c: { executionCtx?: { waitUntil?: (promise: Promise<unknown>) => void } },
  task: Promise<unknown>
): void {
  try {
    if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
      c.executionCtx.waitUntil(task);
      return;
    }
  } catch {
    // Fallback when running outside Cloudflare Worker execution context
  }
  task.catch(() => {});
}

function resolveRequestOrigin(c: { req: { url: string }; env: Env }): string {
  try {
    const reqOrigin = new URL(c.req.url).origin;
    if (reqOrigin.startsWith('https://') || reqOrigin.startsWith('http://localhost')) {
      return reqOrigin;
    }
  } catch {}
  return (c.env.APP_URL || 'http://localhost:8787').replace(/\/$/, '');
}

// --- AUTH: Google OAuth 2.0 (Gmail) ---
apiRoutes.get('/auth/google', (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return c.redirect('/auth?error=' + encodeURIComponent('Chưa cấu hình GOOGLE_CLIENT_ID trong biến môi trường.'));
  }
  const redirectUri = `${resolveRequestOrigin(c)}/api/auth/google/callback`;
  // OAuth state (login-CSRF protection), bound to this browser via cookie.
  const state = crypto.randomUUID().replace(/-/g, '');
  const isHttps = (c.env.APP_URL || '').startsWith('https://');
  setCookie(c, 'omninovel_oauth_state', state, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    path: '/',
    maxAge: 600,
  });
  const nextRaw = safeLocalPath(c.req.query('next'), '');
  if (nextRaw) {
    setCookie(c, 'omninovel_oauth_next', nextRaw, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: isHttps,
      path: '/',
      maxAge: 600,
    });
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
  });
  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

apiRoutes.get('/auth/google/callback', async (c) => {
  const oauthErr = c.req.query('error');
  if (oauthErr) {
    const msg =
      oauthErr === 'access_denied'
        ? 'Bạn đã hủy đăng nhập Google.'
        : `Xác thực Google OAuth thất bại (${oauthErr}).`;
    return c.redirect('/auth?error=' + encodeURIComponent(msg));
  }

  const code = c.req.query('code');
  if (!code || !c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET) {
    return c.redirect('/auth?error=' + encodeURIComponent('Xác thực Google OAuth thất bại.'));
  }
  const expectedState = getCookie(c, 'omninovel_oauth_state');
  if (!expectedState || c.req.query('state') !== expectedState) {
    return c.redirect('/auth?error=' + encodeURIComponent('Phiên đăng nhập Google không hợp lệ, vui lòng thử lại.'));
  }
  const redirectUri = `${resolveRequestOrigin(c)}/api/auth/google/callback`;
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    return c.redirect('/auth?error=' + encodeURIComponent('Không thể đổi mã Google OAuth. Vui lòng thử lại.'));
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    return c.redirect('/auth?error=' + encodeURIComponent('Google không trả về token truy cập.'));
  }
  const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (!userInfoRes.ok) {
    return c.redirect('/auth?error=' + encodeURIComponent('Không thể đọc thông tin tài khoản Gmail.'));
  }
  const profile = (await userInfoRes.json()) as {
    email?: string;
    email_verified?: boolean;
    sub?: string;
    name?: string;
    picture?: string;
  };
  if (!profile.email || profile.email_verified !== true) {
    return c.redirect('/auth?error=' + encodeURIComponent('Email Google chưa được xác minh.'));
  }

  const normalizedEmail = normalizeEmail(profile.email);
  const existedBefore = await c.env.DB.prepare(
    'SELECT id FROM users WHERE (google_sub IS NOT NULL AND google_sub = ?) OR email = ? LIMIT 1'
  )
    .bind(profile.sub || '', normalizedEmail)
    .first();

  let user;
  try {
    user = await upsertGoogleUser(c.env, {
      email: profile.email,
      sub: profile.sub,
      name: profile.name,
      picture: profile.picture,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Không thể đăng nhập bằng Google.';
    return c.redirect('/auth?error=' + encodeURIComponent(errMsg));
  }

  await createSessionCookie(c, user);
  await ensureDailyLoginNominationTicket(c.env.DB, user.id, { bypassL1Cache: true }).catch(() => {});
  if (!existedBefore) {
    runBackground(c, sendWelcomeEmailIfEnabled(c.env, { email: user.email, displayName: user.display_name }));
  }
  runBackground(
    c,
    capturePostHogEvent(c.env, {
      source: 'server',
      event: existedBefore ? 'user_logged_in' : 'user_registered',
      user,
      path: '/auth',
      ip: c.req.header('cf-connecting-ip') || '',
      userAgent: c.req.header('user-agent') || '',
      properties: { auth_method: 'google_oauth' },
    })
  );
  const oauthNext = String(getCookie(c, 'omninovel_oauth_next') || '').trim();
  if (oauthNext) {
    setCookie(c, 'omninovel_oauth_next', '', { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 0 });
  }
  const safeOauthNext = safeLocalPath(oauthNext, '');
  return c.redirect(safeOauthNext || (isAdminRole(user.role) ? '/admin' : '/'));
});

// --- AUTH: Local Dev Gmail Quick Sign-In (only when ALLOW_DEV_AUTH=true) ---
apiRoutes.post('/auth/dev-gmail', async (c) => {
  if (c.env.ALLOW_DEV_AUTH !== 'true') {
    return c.json({ error: 'Dev auth is disabled in production.' }, 403);
  }
  const form = await c.req.parseBody();
  const email = normalizeEmail(String(form.email || ''));
  const nextRaw = String(form.next || '').trim();
  const safeNext = safeLocalPath(nextRaw, '');
  if (!email.includes('@')) {
    return c.redirect(
      '/auth?error=' +
        encodeURIComponent('Vui lòng nhập địa chỉ Gmail hợp lệ.') +
        (safeNext ? '&next=' + encodeURIComponent(safeNext) : '')
    );
  }
  const user = await upsertGoogleUser(c.env, {
    email,
    name: email.split('@')[0],
  });
  await createSessionCookie(c, user);
  await ensureDailyLoginNominationTicket(c.env.DB, user.id, { bypassL1Cache: true }).catch(() => {});
  return c.redirect(safeNext || (isAdminRole(user.role) ? '/admin' : '/studio'));
});

// --- AUTH: Email + Password Login / Register ---
apiRoutes.post('/auth/login', async (c) => {
  const clientIp = c.req.header('cf-connecting-ip') || 'anon';
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'auth_login',
    actor: clientIp,
    limit: 15,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return c.redirect(
      '/auth?error=' +
        encodeURIComponent(`Thao tác quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSeconds} giây.`)
    );
  }

  const form = await c.req.parseBody();
  const email = normalizeEmail(String(form.email || ''));
  const password = String(form.password || '');
  const mode = String(form.mode || 'login');
  const displayName = String(form.display_name || '').trim();
  const nextPath = String(form.next || '').trim();
  const safeNext = safeLocalPath(nextPath, '');
  const authErrRedirect = (msg: string) => {
    const qs = new URLSearchParams({ error: msg });
    if (mode === 'register') qs.set('mode', 'register');
    if (safeNext) qs.set('next', safeNext);
    return c.redirect('/auth?' + qs.toString());
  };

  if (!email.includes('@') || password.length < 6) {
    return authErrRedirect('Email không hợp lệ hoặc mật khẩu dưới 6 ký tự.');
  }

  if (mode === 'register') {
    if (String(form.agree_terms || '') !== '1') {
      return authErrRedirect('Bạn cần đồng ý với Điều Khoản và Chính Sách Bảo Mật để tạo tài khoản.');
    }
    const exists = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (exists) {
      return authErrRedirect('Email này đã được đăng ký.');
    }
    const id = `usr-${crypto.randomUUID().slice(0, 12)}`;
    const baseUser = email.split('@')[0].replace(/[^a-z0-9_]/g, '_').slice(0, 18) || 'user';
    const username = `${baseUser}_${crypto.randomUUID().slice(0, 4)}`;
    const hash = await hashPassword(password);
    // Email ownership is NOT verified by password registration, so a
    // whitelisted email must not inherit its role here (pre-hijacking).
    // Whitelist roles are granted after verified Google/Clerk sign-in.
    const role: UserRole = 'author';
    if (displayName) {
      if (displayName.length < 2) {
        return authErrRedirect('Tên người đăng cần ít nhất 2 ký tự.');
      }
      const taken = await isCreatorNameTakenByOtherUser(c.env.DB, id, displayName);
      if (taken) {
        return authErrRedirect(
          `Tên người đăng "${displayName}" đã được tài khoản khác sử dụng. Vui lòng chọn tên khác.`
        );
      }
    }
    const finalName = displayName
      ? displayName
      : await ensureUniqueInitialCreatorName(c.env.DB, id, baseUser);

    await c.env.DB.prepare(
      `INSERT INTO users (id, email, username, display_name, password_hash, role, is_verified)
       VALUES (?, ?, ?, ?, ?, ?, 0)`
    )
      .bind(id, email, username, finalName, hash, role)
      .run();

    await c.env.DB.prepare('INSERT OR IGNORE INTO pseuds (id, user_id, name, is_default) VALUES (?, ?, ?, 1)')
      .bind(`psd-${crypto.randomUUID().slice(0, 10)}`, id, finalName)
      .run();

    const newUser = {
      id,
      email,
      username,
      display_name: finalName,
      role,
      avatar_url: null,
    };
    await createSessionCookie(c, newUser);
    await ensureDailyLoginNominationTicket(c.env.DB, newUser.id, { bypassL1Cache: true }).catch(() => {});
    runBackground(c, sendWelcomeEmailIfEnabled(c.env, { email, displayName: finalName }));
    runBackground(
      c,
      capturePostHogEvent(c.env, {
        source: 'server',
        event: 'user_registered',
        user: newUser,
        path: '/auth',
        ip: c.req.header('cf-connecting-ip') || '',
        userAgent: c.req.header('user-agent') || '',
        properties: { auth_method: 'email_password' },
      })
    );
    return c.redirect(safeNext || (isAdminRole(role) ? '/admin' : '/'));
  }

  const row = await c.env.DB.prepare(
    'SELECT id, email, username, display_name, password_hash, role, avatar_url, is_banned FROM users WHERE email = ? LIMIT 1'
  )
    .bind(email)
    .first<{
      id: string;
      email: string;
      username: string;
      display_name: string;
      password_hash: string | null;
      role: UserRole;
      avatar_url: string | null;
      is_banned: number;
    }>();

  if (!row || row.is_banned || !(await verifyPassword(password, row.password_hash))) {
    return authErrRedirect('Sai email hoặc mật khẩu.');
  }

  const loggedInUser = {
    id: row.id,
    email: row.email,
    username: row.username,
    display_name: row.display_name,
    role: row.role,
    avatar_url: row.avatar_url,
  };
  await createSessionCookie(c, loggedInUser);
  await ensureDailyLoginNominationTicket(c.env.DB, loggedInUser.id, { bypassL1Cache: true }).catch(() => {});
  runBackground(
    c,
    capturePostHogEvent(c.env, {
      source: 'server',
      event: 'user_logged_in',
      user: loggedInUser,
      path: '/auth',
      ip: c.req.header('cf-connecting-ip') || '',
      userAgent: c.req.header('user-agent') || '',
      properties: { auth_method: 'email_password' },
    })
  );
  return c.redirect(safeNext || (isAdminRole(row.role) ? '/admin' : '/'));
});

apiRoutes.post('/auth/logout', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  clearSessionCookie(c);
  const clerkCfg = await getClerkConfig(c.env).catch(() => null);
  if (clerkCfg?.isReady) {
    return c.redirect('/auth?clerk_signout=1');
  }
  return c.redirect('/');
});

// --- AUTH: Clerk JWT Session / Verified OAuth SignUp Exchange ---
apiRoutes.post('/auth/clerk/exchange', async (c) => {
  let token = '';
  let signUpId = '';
  let nextRaw = '';
  try {
    const body = (await c.req.json()) as { token?: string; signUpId?: string; next?: string };
    token = String(body.token || '').trim();
    signUpId = String(body.signUpId || '').trim();
    nextRaw = String(body.next || '').trim();
  } catch {
    return c.json({ ok: false, error: 'Dữ liệu phiên Clerk không hợp lệ.' }, 400);
  }

  if (!token && !signUpId) {
    return c.json({ ok: false, error: 'Thiếu mã phiên đăng nhập Clerk.' }, 400);
  }

  try {
    const { user, isNewUser } = token
      ? await exchangeClerkTokenForOmniUser(c.env, token)
      : await exchangeClerkVerifiedSignUpForOmniUser(c.env, signUpId);
    await createSessionCookie(c, user);
    await ensureDailyLoginNominationTicket(c.env.DB, user.id, { bypassL1Cache: true }).catch(() => {});
    if (isNewUser) {
      runBackground(c, sendWelcomeEmailIfEnabled(c.env, { email: user.email, displayName: user.display_name }));
    }
    runBackground(
      c,
      capturePostHogEvent(c.env, {
        source: 'server',
        event: isNewUser ? 'user_registered' : 'user_logged_in',
        user,
        path: '/auth',
        ip: c.req.header('cf-connecting-ip') || '',
        userAgent: c.req.header('user-agent') || '',
        properties: { auth_method: 'clerk_oauth' },
      })
    );
    const safeNext = safeLocalPath(nextRaw, '');
    return c.json({
      ok: true,
      redirectTo: safeNext || (isAdminRole(user.role) ? '/admin' : '/'),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Xác thực Clerk thất bại.';
    return c.json({ ok: false, error: msg }, 401);
  }
});

// --- AUTH: Forgot Password & Reset Password via Resend Email ---
apiRoutes.post('/auth/forgot-password', async (c) => {
  const clientIp = c.req.header('cf-connecting-ip') || 'anon';
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'forgot_pw',
    actor: clientIp,
    limit: 5,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return c.redirect(
      '/forgot-password?err=' +
        encodeURIComponent(`Bạn đã gửi quá nhiều yêu cầu. Vui lòng đợi ${rl.retryAfterSeconds} giây.`)
    );
  }

  const form = await c.req.parseBody();
  const email = normalizeEmail(String(form.email || ''));
  if (!email.includes('@')) {
    return c.redirect('/forgot-password?err=' + encodeURIComponent('Vui lòng nhập địa chỉ email hợp lệ.'));
  }

  const res = await createAndSendPasswordResetEmail(c.env, email);
  if (!res.ok) {
    return c.redirect('/forgot-password?err=' + encodeURIComponent(res.userNotice));
  }
  return c.redirect('/forgot-password?msg=' + encodeURIComponent(res.userNotice));
});

apiRoutes.post('/auth/reset-password', async (c) => {
  const form = await c.req.parseBody();
  const token = String(form.token || '').trim();
  const newPassword = String(form.new_password || '');
  const confirmPassword = String(form.confirm_password || '');

  if (newPassword.length < 6 || newPassword !== confirmPassword) {
    return c.redirect(
      `/reset-password?token=${encodeURIComponent(token)}&err=` +
        encodeURIComponent('Mật khẩu mới phải từ 6 ký tự và hai ô mật khẩu phải trùng khớp.')
    );
  }

  const verified = await verifyPasswordResetToken(c.env.DB, token);
  if (!verified) {
    return c.redirect(
      '/forgot-password?err=' +
        encodeURIComponent('Liên kết đặt lại mật khẩu đã hết hạn hoặc không hợp lệ. Vui lòng yêu cầu liên kết mới.')
    );
  }

  const hashed = await hashPassword(newPassword);
  await c.env.DB.prepare(
    "UPDATE users SET password_hash = ?, session_version = COALESCE(session_version, 1) + 1, updated_at = datetime('now') WHERE id = ?"
  )
    .bind(hashed, verified.user_id)
    .run()
    .catch(async () => {
      await c.env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(hashed, verified.user_id)
        .run();
    });
  await markPasswordResetTokenUsed(c.env.DB, verified.id, verified.user_id);

  return c.redirect(
    '/auth?msg=' + encodeURIComponent('Đã đặt lại mật khẩu mới thành công! Bạn có thể đăng nhập ngay bên dưới.')
  );
});

// --- STORIES & CHAPTERS ---
apiRoutes.post('/stories', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user) return c.redirect('/auth');

  const body = await c.req.parseBody({ all: true });
  const title = String(body.title || '').trim();
  const summary = String(body.summary || '').trim();
  const workType = normalizeWorkType(String(body.work_type || 'original'));
  if (!title) {
    return c.redirect(getStudioHrefByWorkType(workType) + '?err=' + encodeURIComponent('Vui lòng nhập tên truyện.'));
  }
  try {
    // Reject a malformed/past schedule before creating anything: dropping
    // it silently used to strand the story as a forever-draft.
    requireFutureScheduledPublishAt(body.scheduled_publish_at, 'Lịch đăng truyện');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Lịch đăng truyện không hợp lệ.' }, 400);
  }

  let coverR2Key: string | null = null;
  let coverUrl: string | null = null;
  const coverFile = body.cover;
  if (coverFile instanceof File && coverFile.size > 0) {
    const uploaded = await uploadImageToR2(c.env, coverFile, 'covers');
    coverR2Key = uploaded.key;
    coverUrl = uploaded.url;
  }

  let resolvedPseudId = String(body.pseud_id || '') || null;
  if (resolvedPseudId) {
    const ownPseud = await c.env.DB.prepare('SELECT id FROM pseuds WHERE id = ? AND user_id = ? LIMIT 1')
      .bind(resolvedPseudId, user.id)
      .first();
    if (!ownPseud) resolvedPseudId = null;
  }
  const creatorAlias = String(body.translator_name || body.converter_name || '').trim();
  if ((workType === 'convert' || workType === 'translated') && creatorAlias.length >= 2) {
    try {
      resolvedPseudId = await resolveOrCreateUserPseudByName(c.env.DB, user.id, creatorAlias, 'Người đăng');
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Tên người đăng không hợp lệ.';
      return c.redirect(getStudioHrefByWorkType(workType) + '?err=' + encodeURIComponent(errMsg));
    }
  }

  const isDraft =
    body.is_draft === '1' ||
    body.is_draft === 'on' ||
    String(body.is_published ?? '1') === '0';
  const shouldPublish = !isDraft && !String(body.scheduled_publish_at || '');

  const created = await createStory(c.env.DB, {
    authorId: user.id,
    pseudId: resolvedPseudId,
    title,
    summary,
    categoryId: String(body.category_id || '') || null,
    rating: (String(body.rating || 'G') as StoryRow['rating']) || 'G',
    status: 'ongoing',
    workType,
    audience: body.audience ? normalizeAudience(String(body.audience)) : undefined,
    originalAuthor: String(body.original_author || ''),
    sourceUrl: String(body.source_url || ''),
    coverR2Key,
    coverUrl,
    tagsRaw: String(body.tags || ''),
    isPublished: shouldPublish,
  });
  const categoryIds = Array.isArray(body.category_ids)
    ? body.category_ids.map(String)
    : String(body.category_ids || body.category_id || '').split(',').map((id) => id.trim()).filter(Boolean);
  const metadata = await saveStoryStudioMetadata(c.env.DB, created.id, {
    categoryIds,
    mainCharacters: String(body.main_characters || ''),
    seoTitle: String(body.seo_title || ''),
    seoDescription: String(body.seo_description || ''),
    scheduledPublishAt: String(body.scheduled_publish_at || '') || null,
    coverCropJson: String(body.cover_crop_json || ''),
  }, c.env);
  if (!metadata.scheduled && shouldPublish) {
    await c.env.DB.prepare("UPDATE stories SET is_published = 1 WHERE id = ?").bind(created.id).run();
  }

  runBackground(c, invalidateOmniRedisCache(c.env));
  runBackground(c, syncSingleStoryToPinecone(c.env, created.id));
  runBackground(
    c,
    capturePostHogEvent(c.env, {
      source: 'server',
      event: 'story_created',
      user,
      path: `/story/${created.slug}`,
      ip: c.req.header('cf-connecting-ip') || '',
      userAgent: c.req.header('user-agent') || '',
      properties: { story_id: created.id, story_slug: created.slug, title, work_type: workType, is_draft: isDraft },
    })
  );

  if (metadata.scheduled) {
    return c.redirect(`/studio/story/${created.id}?msg=${encodeURIComponent('Đã lưu truyện và hẹn giờ xuất bản.')}`);
  }
  if (isDraft) {
    return c.redirect(`/studio/story/${created.id}?msg=${encodeURIComponent('Đã lưu bản nháp truyện (chưa công khai).')}`);
  }
  return c.redirect(`/story/${created.slug}`);
});

apiRoutes.post('/chapters', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user) return c.redirect('/auth');

  const body = await c.req.parseBody();
  const storyId = String(body.story_id || '');
  const title = String(body.title || '').trim();
  const contentMd = String(body.content_md || '').trim();

  const allowed = await canEditStory(c.env.DB, storyId, user.id, isAdminRole(user.role));
  if (!allowed) {
    return c.json({ error: 'Bạn không có quyền đăng chương cho truyện này.' }, 403);
  }

  const scheduledAt = String(body.scheduled_publish_at || '');
  try {
    requireFutureScheduledPublishAt(scheduledAt, 'Lịch đăng chương');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Lịch đăng chương không hợp lệ.' }, 400);
  }
  const isDraft = body.is_draft === '1' || body.is_draft === 'on' || Boolean(scheduledAt);
  const created = await publishChapter(c.env, {
    storyId,
    title,
    contentMd,
    authorNoteTop: String(body.author_note_top || ''),
    authorNoteBottom: String(body.author_note_bottom || ''),
    isVip: body.is_vip === '1' || body.is_vip === 'on',
    isPublished: !isDraft,
  });
  if (scheduledAt) await scheduleChapterPublication(c.env.DB, created.id, scheduledAt, c.env);
  if (body.draft_key) await deleteChapterAutosave(c.env.DB, user.id, String(body.draft_key)).catch(() => {});

  const chapterPassword = String(body.chapter_password || '').trim();
  if (chapterPassword) {
    await setChapterPassword(c.env, created.id, chapterPassword);
  }

  if (isDraft) {
    const redirectTo = safeLocalPath(body.redirect_to, '');
    return c.redirect(
      redirectTo ||
        `/studio/story/${storyId}?msg=` +
          encodeURIComponent(scheduledAt ? 'Đã lưu chương và hẹn giờ xuất bản.' : 'Đã lưu chương mới ở chế độ Bản nháp (ẩn).')
    );
  }

  const storyRow = await c.env.DB.prepare('SELECT title FROM stories WHERE id = ? LIMIT 1')
    .bind(storyId)
    .first<{ title: string }>();
  if (storyRow) {
    runBackground(
      c,
      sendNewChapterFollowerEmailsIfEnabled(c.env, {
        storyId,
        storySlug: created.storySlug,
        storyTitle: storyRow.title,
        chapterNumber: created.chapterNumber,
        chapterTitle: title,
      })
    );
  }

  runBackground(c, invalidateOmniRedisCache(c.env));
  runBackground(
    c,
    capturePostHogEvent(c.env, {
      source: 'server',
      event: 'chapter_published',
      user,
      path: `/story/${created.storySlug}/chapter/${created.chapterNumber}`,
      ip: c.req.header('cf-connecting-ip') || '',
      userAgent: c.req.header('user-agent') || '',
      properties: {
        story_id: storyId,
        story_slug: created.storySlug,
        chapter_id: created.id,
        chapter_number: created.chapterNumber,
      },
    })
  );

  if (created.chapterNumber === 1) {
    runBackground(c, syncSingleStoryToPinecone(c.env, storyId));
  }
  const redirectTo = safeLocalPath(body.redirect_to, '');
  return c.redirect(redirectTo || `/story/${created.storySlug}/chapter/${created.chapterNumber}`);
});

// --- AUTHOR / CO-AUTHOR STORY & CHAPTER MANAGEMENT (Update / Delete Story, Update Chapter) ---
apiRoutes.post('/stories/:id/update', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const storyId = c.req.param('id');

  const allowed = await canEditStory(c.env.DB, storyId, user.id, isAdminRole(user.role));
  if (!allowed) {
    return c.json({ error: 'Bạn không có quyền chỉnh sửa tác phẩm này.' }, 403);
  }

  const body = await c.req.parseBody({ all: true });
  const title = String(body.title || '').trim();
  const summary = String(body.summary || '').trim();
  if (!title) {
    return c.redirect(`/studio/story/${storyId}?err=` + encodeURIComponent('Tên truyện không được để trống.'));
  }
  try {
    // Validate before updateStoryDetails can publish the story: a dropped
    // malformed/past schedule used to make it public immediately.
    requireFutureScheduledPublishAt(body.scheduled_publish_at, 'Lịch đăng truyện');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Lịch đăng truyện không hợp lệ.' }, 400);
  }

  let newCoverR2Key: string | null | undefined = undefined;
  let newCoverUrl: string | null | undefined = undefined;
  const coverFile = body.cover;
  if (coverFile instanceof File && coverFile.size > 0) {
    try {
      const uploaded = await uploadImageToR2(c.env, coverFile, 'covers');
      newCoverR2Key = uploaded.key;
      newCoverUrl = uploaded.url;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi tải ảnh bìa mới.';
      return c.redirect(`/studio/story/${storyId}?err=` + encodeURIComponent(msg));
    }
  }

  const workType = normalizeWorkType(String(body.work_type || 'original'));
  let resolvedPseudId = String(body.pseud_id || '') || null;
  if (resolvedPseudId) {
    const ownPseud = await c.env.DB.prepare('SELECT id FROM pseuds WHERE id = ? AND user_id = ? LIMIT 1')
      .bind(resolvedPseudId, user.id)
      .first();
    if (!ownPseud) resolvedPseudId = null;
  }
  const creatorAlias = String(body.translator_name || body.converter_name || '').trim();
  if ((workType === 'convert' || workType === 'translated') && creatorAlias.length >= 2) {
    try {
      resolvedPseudId = await resolveOrCreateUserPseudByName(c.env.DB, user.id, creatorAlias, 'Người đăng');
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Tên người đăng không hợp lệ.';
      return c.redirect(`/studio/story/${storyId}?err=` + encodeURIComponent(errMsg));
    }
  }

  try {
    await updateStoryDetails(c.env, storyId, {
      title,
      updateSlug: body.update_slug === '1' || body.update_slug === 'on',
      summary,
      categoryId: String(body.category_id || '') || null,
      rating: (String(body.rating || 'G') as StoryRow['rating']) || 'G',
      status: (String(body.status || 'ongoing') as StoryRow['status']) || 'ongoing',
      workType,
      audience: normalizeAudience(String(body.audience || 'male')),
      pseudId: resolvedPseudId,
      originalAuthor: String(body.original_author || ''),
      sourceUrl: String(body.source_url || ''),
      isPublished: String(body.is_published ?? '1') !== '0',
      newCoverR2Key,
      newCoverUrl,
      removeCover: body.remove_cover === '1' || body.remove_cover === 'on',
      tagsRaw: String(body.tags ?? ''),
    });
    const categoryIds = Array.isArray(body.category_ids)
      ? body.category_ids.map(String)
      : String(body.category_ids || body.category_id || '').split(',').map((id) => id.trim()).filter(Boolean);
    await saveStoryStudioMetadata(c.env.DB, storyId, {
      categoryIds,
      mainCharacters: String(body.main_characters || ''),
      seoTitle: String(body.seo_title || ''),
      seoDescription: String(body.seo_description || ''),
      scheduledPublishAt: String(body.scheduled_publish_at || '') || null,
      coverCropJson: String(body.cover_crop_json || ''),
    }, c.env);

    runBackground(c, invalidateOmniRedisCache(c.env));
    runBackground(c, syncSingleStoryToPinecone(c.env, storyId));
    return c.redirect(
      `/studio/story/${storyId}?msg=` + encodeURIComponent('Đã lưu thay đổi thông tin tác phẩm thành công!')
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Không thể cập nhật tác phẩm.';
    return c.redirect(`/studio/story/${storyId}?err=` + encodeURIComponent(msg));
  }
});

apiRoutes.post('/stories/:id/delete', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const storyId = c.req.param('id');

  const story = await c.env.DB.prepare('SELECT id, author_id, title, work_type FROM stories WHERE id = ? LIMIT 1')
    .bind(storyId)
    .first<{ id: string; author_id: string; title: string; work_type?: string }>();
  if (!story) {
    return c.redirect('/studio?msg=' + encodeURIComponent('Không tìm thấy tác phẩm cần xóa.'));
  }

  // Only primary author (owner) or Admin can permanently delete an entire story
  if (story.author_id !== user.id && !isAdminRole(user.role)) {
    return c.json({ error: 'Chỉ chủ sở hữu tác phẩm hoặc Quản trị viên mới có quyền xóa vĩnh viễn truyện.' }, 403);
  }

  const deleted = await deleteStoryAndAssets(c.env, storyId);
  runBackground(c, deleteStoryFromPinecone(c.env, storyId));
  runBackground(c, invalidateOmniRedisCache(c.env));
  if (isAdminRole(user.role) && story.author_id !== user.id) {
    await writeAuditLog(c.env.DB, user.email, 'story_delete', storyId, story.title);
  }

  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const customRedirect = safeLocalPath(form.redirect_to, '');
  if (customRedirect) return c.redirect(customRedirect);

  const dest = getStudioHrefByWorkType(deleted?.workType);
  return c.redirect(`${dest}?msg=` + encodeURIComponent(`Đã xóa vĩnh viễn tác phẩm "${story.title}".`));
});

apiRoutes.post('/chapters/:id/update', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const chapterId = c.req.param('id');

  const ch = await c.env.DB.prepare('SELECT id, story_id FROM chapters WHERE id = ? LIMIT 1')
    .bind(chapterId)
    .first<{ id: string; story_id: string }>();
  if (!ch) return c.text('Không tìm thấy chương.', 404);

  const allowed = await canEditStory(c.env.DB, ch.story_id, user.id, isAdminRole(user.role));
  if (!allowed) {
    return c.json({ error: 'Bạn không có quyền chỉnh sửa chương này.' }, 403);
  }

  const body = await c.req.parseBody();
  const scheduledAt = String(body.scheduled_publish_at || '');
  try {
    requireFutureScheduledPublishAt(scheduledAt, 'Lịch đăng chương');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Lịch đăng chương không hợp lệ.' }, 400);
  }
  const isDraft =
    body.is_draft === '1' || body.is_draft === 'on' || String(body.is_published || '1') === '0' || Boolean(scheduledAt);

  try {
    const updated = await updateChapterDetails(c.env, chapterId, {
      chapterNumber: Number(body.chapter_number),
      title: String(body.title || ''),
      contentMd: String(body.content_md || ''),
      authorNoteTop: String(body.author_note_top || ''),
      authorNoteBottom: String(body.author_note_bottom || ''),
      isVip: body.is_vip === '1' || body.is_vip === 'on',
      isPublished: !isDraft,
    });

    await scheduleChapterPublication(c.env.DB, chapterId, scheduledAt || null, c.env);
    if (body.draft_key) await deleteChapterAutosave(c.env.DB, user.id, String(body.draft_key)).catch(() => {});
    const clearPassword = body.clear_password === '1' || body.clear_password === 'on';
    const newPassword = String(body.chapter_password || '').trim();
    if (clearPassword) {
      await setChapterPassword(c.env, chapterId, '');
    } else if (newPassword) {
      await setChapterPassword(c.env, chapterId, newPassword);
    }

    const settings = await getViewSettings(c.env.DB, true);
    if (settings.story_views_sync_mode === 'recalculate_sum') {
      await syncStoryViewsFromChapters(c.env.DB, updated.storyId);
    }

    const feedbackId = String(body.feedback_id || '').trim();
    let feedbackResolved = false;
    if (feedbackId) {
      // Only close the ticket when it actually points at the chapter just
      // edited, or the actor is an admin / can manage the ticket's story.
      // A bare feedback_id from the form must not close someone else's
      // ticket by editing an unrelated chapter.
      const ticket = await c.env.DB.prepare(
        'SELECT chapter_id, story_id FROM feedback_tickets WHERE id = ? LIMIT 1'
      )
        .bind(feedbackId)
        .first<{ chapter_id: string | null; story_id: string | null }>()
        .catch(() => null);
      const ticketMatchesChapter = Boolean(ticket && ticket.chapter_id === chapterId);
      const actorCanResolve =
        ticketMatchesChapter ||
        isAdminRole(user.role) ||
        Boolean(
          ticket?.story_id &&
            (await canEditStory(c.env.DB, ticket.story_id, user.id, false).catch(() => false))
        );
      if (ticket && actorCanResolve) {
        const resolved = await resolveFeedbackTicket(c.env.DB, {
          id: feedbackId,
          status: 'resolved',
          resolvedBy: user.display_name,
          actorUserId: user.id,
          adminNote: `Đã chỉnh sửa Chương ${updated.chapterNumber}`,
        }).catch(() => null);
        feedbackResolved = Boolean(resolved);
      }
    }

    const afterAction = String(body.after_action || 'stay');
    if (afterAction === 'read' && updated.isPublished) {
      return c.redirect(`/story/${updated.storySlug}/chapter/${updated.chapterNumber}`);
    }
    if (afterAction === 'manage_story') {
      return c.redirect(
        `/studio/story/${updated.storyId}?msg=` +
          encodeURIComponent(`Đã cập nhật Chương ${updated.chapterNumber} thành công!`)
      );
    }
    return c.redirect(
      `/studio/chapter/${chapterId}?msg=` +
        encodeURIComponent(
          feedbackResolved
            ? `Đã lưu Chương ${updated.chapterNumber} và tự động đóng phiếu báo lỗi #${feedbackId}!`
            : `Đã lưu chỉnh sửa Chương ${updated.chapterNumber} thành công!`
        )
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lỗi cập nhật chương.';
    return c.redirect(`/studio/chapter/${chapterId}?err=` + encodeURIComponent(msg));
  }
});

// --- VALID VIEW TRACKING (Browser Trigger + sendBeacon/Fetch + Anti-Cheat + Cooldown + Batch Buffer) ---
apiRoutes.post('/chapters/:id/view', async (c) => {
  const chapterId = c.req.param('id');
  let payload: ChapterViewPayload = {};
  try {
    const raw = await c.req.text();
    payload = (raw ? JSON.parse(raw) : {}) as ChapterViewPayload;
  } catch {
    return c.json({ counted: false, reason: 'invalid_payload', message: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }

  const result = await processChapterView(c, chapterId, payload);
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) {
    return c.json(
      user && result.nomination ? { ok: true, nomination: result.nomination } : { ok: true },
      200
    );
  }
  return c.json(result, 200);
});

// --- READER PREFERENCES + PARAGRAPH PROGRESS (Đợt 3) ---
apiRoutes.get('/reader/preferences', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập để đồng bộ cài đặt đọc.' }, 401);
  return c.json({ preferences: await getReaderPreferences(c.env.DB, user.id) });
});

apiRoutes.post('/reader/preferences', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập để đồng bộ cài đặt đọc.' }, 401);
  let payload: Record<string, unknown> = {};
  try {
    payload = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }
  const preferences = await saveReaderPreferences(c.env.DB, user.id, payload);
  return c.json({ ok: true, preferences });
});

apiRoutes.get('/reader/progress', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập.' }, 401);
  const storyId = String(c.req.query('story_id') || '').trim().slice(0, 80);
  if (!storyId) return c.json({ error: 'Thiếu story_id.' }, 400);
  const row = await c.env.DB.prepare(
    `SELECT last_chapter_id, last_chapter_number, scroll_percent,
            paragraph_index, paragraph_hash, paragraph_offset, updated_at
     FROM reading_history WHERE user_id = ? AND story_id = ? LIMIT 1`
  )
    .bind(user.id, storyId)
    .first();
  return c.json({ progress: row || null });
});

apiRoutes.post('/reader/progress', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Cần đăng nhập để đồng bộ tiến độ.' }, 401);
  let payload: Record<string, unknown> = {};
  try {
    payload = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }
  const progress = normalizeReadingProgress(payload);
  if (!progress) return c.json({ error: 'Tiến độ đọc không hợp lệ.' }, 400);

  const row = await c.env.DB.prepare(
    `SELECT s.id AS story_id, s.author_id, s.is_published AS story_published, s.rating,
            s.work_type, COALESCE(s.is_exclusive_original, 0) AS is_exclusive_original,
            ch.id AS chapter_id, ch.chapter_number, ch.is_published AS chapter_published,
            ch.is_vip, ch.password_hash, ch.published_at
     FROM stories s
     JOIN chapters ch ON ch.story_id = s.id
     WHERE s.id = ? AND ch.id = ? AND ch.chapter_number = ?
     LIMIT 1`
  )
    .bind(progress.storyId, progress.chapterId, progress.chapterNumber)
    .first<{
      story_id: string;
      author_id: string;
      story_published: number;
      rating: string;
      work_type: string;
      is_exclusive_original: number;
      chapter_id: string;
      chapter_number: number;
      chapter_published: number;
      is_vip: number;
      password_hash: string | null;
      published_at: string;
    }>();
  if (!row) return c.json({ error: 'Không tìm thấy chương.' }, 404);

  const canManage = await canEditStory(c.env.DB, row.story_id, user.id, isAdminRole(user.role));
  const isOwnerOrAdmin = canManage || user.id === row.author_id || isAdminRole(user.role);
  if ((!row.story_published || !row.chapter_published) && !isOwnerOrAdmin) {
    return c.json({ error: 'Chương đang tạm ẩn.' }, 404);
  }
  if (!isOwnerOrAdmin && (row.rating === 'E' || row.rating === 'M') && getCookie(c, 'omninovel_age_ok') !== '1') {
    return c.json({ error: 'Cần xác nhận độ tuổi trước khi đọc.' }, 403);
  }
  if (
    !isOwnerOrAdmin &&
    row.password_hash &&
    !(await verifyChapterUnlockValue(c.env, row.chapter_id, getCookie(c, `omninovel_unlock_${row.chapter_id}`)))
  ) {
    return c.json({ error: 'Chương đang khóa mật khẩu.' }, 403);
  }
  // Coin-lock / VIP early-access chapters: progress may only be recorded
  // by a reader who can actually open the chapter. (Review eligibility
  // separately counts only real chapter_reads, never this self-declared
  // last_chapter_number.)
  if (
    !isOwnerOrAdmin &&
    row.work_type === 'original' &&
    Number(row.is_exclusive_original) === 1 &&
    row.chapter_published
  ) {
    const [cfg, coinSettings, entitlement, unlocked] = await Promise.all([
      getStoryCoinConfig(c.env.DB, row.story_id).catch(() => null),
      getCoinSettings(c.env.DB).catch(() => null),
      getVipEntitlement(c.env.DB, user.id).catch(() => null),
      hasUnlockedChapter(c.env.DB, user.id, row.chapter_id).catch(() => false),
    ]);
    if (!coinSettings) return c.json({ error: 'Chương đang khóa xu.' }, 402);
    const access = evaluateChapterAccess({
      story: row as never,
      chapterNumber: row.chapter_number,
      publishedAt: row.published_at,
      config: cfg,
      settings: coinSettings,
      isVipActive: Boolean(entitlement?.active),
      hasUnlocked: unlocked,
      isOwnerOrAdmin,
    });
    if (!access.allowed) {
      return c.json(
        {
          error:
            access.reason === 'early_access'
              ? 'Chương đang trong thời gian đọc sớm VIP.'
              : 'Chương đang khóa xu.',
        },
        402
      );
    }
  }

  await recordReadingHistoryOnly(
    c.env.DB,
    progress.storyId,
    progress.chapterId,
    progress.chapterNumber,
    user.id,
    progress.scrollPercent,
    {
      index: progress.paragraphIndex,
      hash: progress.paragraphHash,
      offset: progress.paragraphOffset,
    }
  );
  return c.json({ ok: true });
});

// --- OFFLINE 50-CHAPTER DOWNLOAD PACK (With Signed Offline Sync Token) ---
apiRoutes.get('/stories/:slug/offline-pack', async (c) => {
  const slug = c.req.param('slug');
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) {
    return c.json({ error: 'Chỉ Quản trị viên mới được tải gói đọc ngoại tuyến.' }, 403);
  }
  const from = Number(c.req.query('from') || '1');
  const limit = Number(c.req.query('limit') || '50');

  const pack = await buildOfflineStoryPack(c.env, slug, user, from, limit, getCookie(c, 'omninovel_age_ok') === '1');
  if (!pack) {
    return c.json({ error: 'Không tìm thấy truyện để tải đọc offline.' }, 404);
  }
  return c.json(pack, 200);
});

// --- LIGHTWEIGHT STORY TABLE OF CONTENTS (MỤC LỤC) FOR READER DRAWER (EDGE-CACHED) ---
apiRoutes.get('/stories/:slug/toc', async (c) => {
  const slug = c.req.param('slug');
  const user = c.get('user');
  const story = await c.env.DB.prepare(
    'SELECT id, slug, title, author_id, is_published, chapter_count, updated_at FROM stories WHERE slug = ? LIMIT 1'
  )
    .bind(slug)
    .first<{
      id: string;
      slug: string;
      title: string;
      author_id: string;
      is_published: number;
      chapter_count: number;
      updated_at: string;
    }>();
  if (!story) {
    return c.json({ error: 'Không tìm thấy truyện.' }, 404);
  }

  const canManage = user ? await canEditStory(c.env.DB, story.id, user.id, isAdminRole(user.role)) : false;
  if (!story.is_published && !canManage) {
    return c.json({ error: 'Tác phẩm đang tạm ẩn.' }, 404);
  }

  const paginated =
    c.req.query('page') !== undefined ||
    c.req.query('page_size') !== undefined ||
    c.req.query('q') !== undefined ||
    c.req.query('sort') !== undefined ||
    c.req.query('access') !== undefined ||
    c.req.query('focus') !== undefined;
  if (paginated) {
    const accessRaw = String(c.req.query('access') || 'all');
    const access = (['free', 'locked', 'vip', 'password'].includes(accessRaw)
      ? accessRaw
      : 'all') as ChapterAccessFilter;
    const [pageResult, readsRes] = await Promise.all([
      getStoryChaptersPage(c.env.DB, story.id, {
        includeDrafts: canManage,
        page: Number(c.req.query('page') || '1'),
        pageSize: Number(c.req.query('page_size') || '50'),
        sort: c.req.query('sort') === 'desc' ? 'desc' : 'asc',
        q: String(c.req.query('q') || ''),
        access,
        focusChapter: Number(c.req.query('focus') || '0') || undefined,
        knownPublishedCount: story.chapter_count,
      }),
      user
        ? c.env.DB.prepare('SELECT chapter_id FROM chapter_reads WHERE user_id = ? AND story_id = ?')
            .bind(user.id, story.id)
            .all<{ chapter_id: string }>()
        : Promise.resolve({ results: [] as { chapter_id: string }[] }),
    ]);
    const readSet = new Set((readsRes.results || []).map((r) => r.chapter_id));
    return c.json({
      slug: story.slug,
      title: story.title,
      total: pageResult.totalChapters,
      filtered: pageResult.filteredCount,
      page: pageResult.page,
      pageSize: pageResult.pageSize,
      totalPages: pageResult.totalPages,
      sort: pageResult.sort,
      q: pageResult.q,
      access: pageResult.access,
      firstChapterNum: pageResult.firstChapterNum,
      lastChapterNum: pageResult.lastChapterNum,
      latest: pageResult.latestChapters.map((ch) => ({
        n: ch.chapter_number,
        t: ch.title,
        r: readSet.has(ch.id) ? 1 : 0,
        v: ch.is_vip ? 1 : 0,
        p: ch.password_hash ? 1 : 0,
        h: ch.is_published ? 0 : 1,
      })),
      chapters: pageResult.chapters.map((ch) => ({
        n: ch.chapter_number,
        t: ch.title,
        r: readSet.has(ch.id) ? 1 : 0,
        v: ch.is_vip ? 1 : 0,
        p: ch.password_hash ? 1 : 0,
        h: ch.is_published ? 0 : 1,
      })),
    });
  }

  const cache = typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default : undefined;
  const verKey = encodeURIComponent(`${story.chapter_count || 0}-${story.updated_at || ''}`);
  const baseCacheReq = new Request(
    `https://toc-cache.omninovel.internal/story/${story.id}/v/${verKey}/m/${canManage ? 1 : 0}`
  );

  type RawTocRow = { id: string; chapter_number: number; title: string; is_published: number; is_vip: number };
  let rawChapters: RawTocRow[] | null = null;

  if (cache) {
    const hit = await cache.match(baseCacheReq).catch(() => undefined);
    if (hit) {
      if (!user && story.is_published && !canManage) {
        const guestBody = await hit.text();
        const parsed = JSON.parse(guestBody) as RawTocRow[];
        const chapters = parsed.map((ch) => ({
          n: ch.chapter_number,
          t: ch.title,
          r: 0,
          v: ch.is_vip ? 1 : 0,
          h: 0,
        }));
        return c.json(
          { slug: story.slug, title: story.title, total: chapters.length, chapters },
          200,
          { 'Cache-Control': 'public, max-age=300' }
        );
      }
      rawChapters = (await hit.json().catch(() => null)) as RawTocRow[] | null;
    }
  }

  if (!rawChapters && !canManage && c.env.MEDIA_BUCKET) {
    const r2Toc = await c.env.MEDIA_BUCKET.get(r2TocObjectKey(story.id)).catch(() => null);
    if (r2Toc) {
      try {
        const jsonStr = await gunzipToUtf8(await r2Toc.arrayBuffer());
        const parsed = JSON.parse(jsonStr) as {
          chapters?: { id?: string; n: number; t: string; v?: number; h?: number }[];
        };
        if (Array.isArray(parsed.chapters)) {
          rawChapters = parsed.chapters.map((it) => ({
            id: '',
            chapter_number: it.n,
            title: it.t,
            is_published: it.h ? 0 : 1,
            is_vip: it.v ? 1 : 0,
          }));
        }
      } catch {}
    }
  }

  const [chaptersRes, readsRes] = await Promise.all([
    rawChapters
      ? Promise.resolve({ results: rawChapters })
      : c.env.DB.prepare(
          canManage
            ? 'SELECT id, chapter_number, title, is_published, is_vip FROM chapters WHERE story_id = ? ORDER BY chapter_number ASC'
            : 'SELECT id, chapter_number, title, is_published, is_vip FROM chapters WHERE story_id = ? AND is_published = 1 ORDER BY chapter_number ASC'
        )
          .bind(story.id)
          .all<RawTocRow>(),
    user
      ? c.env.DB.prepare(
          `SELECT ch.chapter_number AS chapter_number
           FROM chapter_reads cr JOIN chapters ch ON ch.id = cr.chapter_id
           WHERE cr.user_id = ? AND cr.story_id = ?`
        )
          .bind(user.id, story.id)
          .all<{ chapter_number: number }>()
      : Promise.resolve({ results: [] as { chapter_number: number }[] }),
  ]);

  const list = chaptersRes.results || [];
  if (!rawChapters && cache) {
    c.executionCtx.waitUntil(
      cache
        .put(
          baseCacheReq,
          new Response(JSON.stringify(list), {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'public, max-age=600',
            },
          })
        )
        .catch(() => {})
    );
  }

  const readSet = new Set((readsRes.results || []).map((r) => r.chapter_number));
  const chapters = list.map((ch) => ({
    n: ch.chapter_number,
    t: ch.title,
    r: readSet.has(ch.chapter_number) ? 1 : 0,
    v: ch.is_vip ? 1 : 0,
    h: ch.is_published ? 0 : 1,
  }));

  return c.json(
    { slug: story.slug, title: story.title, total: chapters.length, chapters },
    200,
    !user && story.is_published && !canManage ? { 'Cache-Control': 'public, max-age=300' } : undefined
  );
});

// --- ZERO-CPU 10-CHAPTER GZIP BLOB PACK PASSTHROUGH (Content-Encoding: gzip -> Browser auto-gunzip + IndexedDB cache) ---
apiRoutes.get('/stories/:storyId/chapter-pack/:packIndex', async (c) => {
  const storyId = c.req.param('storyId');
  const packIndex = Number(c.req.param('packIndex'));
  if (!storyId || !Number.isInteger(packIndex) || packIndex < 0 || packIndex > 10000) {
    return c.json({ error: 'Chỉ số gói chương không hợp lệ.' }, 400);
  }

  const story = await c.env.DB.prepare(
    'SELECT id, author_id, is_published, rating, work_type, is_exclusive_original FROM stories WHERE id = ? LIMIT 1'
  )
    .bind(storyId)
    .first<{ id: string; author_id: string; is_published: number; rating: string; work_type: string; is_exclusive_original: number }>();
  if (!story || !story.is_published) {
    return c.json({ error: 'Không tìm thấy tác phẩm.' }, 404);
  }
  // Coin-lock / VIP early-access chapters of exclusive originals must never
  // leak through the public 10-chapter pack: owners/admins only for packs
  // that contain a locked or still-early chapter.
  if (story.work_type === 'original' && Number(story.is_exclusive_original) === 1) {
    const packUser = c.get('user');
    const isOwnerOrAdmin = Boolean(packUser && (packUser.id === story.author_id || isAdminRole(packUser.role)));
    if (!isOwnerOrAdmin) {
      const { startChapter: packStart, endChapter: packEnd } = computePackRange(packIndex);
      const [cfg, coinSettings] = await Promise.all([
        getStoryCoinConfig(c.env.DB, story.id),
        getCoinSettings(c.env.DB),
      ]);
      // Only chapters actually published in this pack window can block it:
      // a lock_from_chapter pointing at not-yet-published chapters must not
      // 403 a pack that contains only free chapters.
      const inPack = await c.env.DB.prepare(
        `SELECT chapter_number, published_at FROM chapters
         WHERE story_id = ? AND is_published = 1 AND chapter_number BETWEEN ? AND ?`
      )
        .bind(story.id, packStart, packEnd)
        .all<{ chapter_number: number; published_at: string }>()
        .catch(() => ({ results: [] as Array<{ chapter_number: number; published_at: string }> }));
      const lockedInPack = (inPack.results || []).some(
        (ch) =>
          !evaluateChapterAccess({
            story: story as never,
            chapterNumber: ch.chapter_number,
            publishedAt: ch.published_at,
            config: cfg,
            settings: coinSettings,
            isVipActive: false,
            hasUnlocked: false,
            isOwnerOrAdmin: false,
          }).allowed
      );
      if (lockedInPack) {
        return c.json({ error: 'Gói chương chứa chương khóa xu/đọc sớm VIP, hãy đọc trực tiếp trên trang chương.' }, 403);
      }
    }
  }
  if (
    (story.rating === 'E' || story.rating === 'M') &&
    getCookie(c, 'omninovel_age_ok') !== '1'
  ) {
    return c.json({ error: 'Nội dung cần xác nhận độ tuổi trước khi đọc.' }, 403);
  }

  let pack = await readRawChapterPackGzipBlob(c.env, storyId, packIndex);
  if (!pack) {
    // Lazy self-heal: if public chapters exist in this 10-chapter window, build Gzip BLOB pack on first access
    const built = await rebuildChapterPack(c.env, storyId, packIndex, { purgePlainAfterPack: true });
    if (built.packedChapters > 0) {
      pack = await readRawChapterPackGzipBlob(c.env, storyId, packIndex);
    }
  }

  if (!pack) {
    return c.json({ error: 'Gói chương chưa có chương công khai hoặc cần mở khóa riêng.' }, 404);
  }

  const { startChapter, endChapter } = computePackRange(packIndex);
  const packViewToken = await createChapterPackViewToken(c.env, storyId, startChapter, endChapter);
  // ETag carries a hash of the exact pack bytes: an edit that keeps the
  // same compressed size/chapter count must not answer 304 with stale text.
  const packDigest = await crypto.subtle.digest(
    'SHA-256',
    pack.gzipBytes as BufferSource
  );
  const packHash = [...new Uint8Array(packDigest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
  const etag = `W/"cp-${storyId}-${packIndex}-${packHash}-${pack.compressedBytes}-${pack.chapterCount}"`;

  const ifNoneMatch = c.req.header('if-none-match') || '';
  if (ifNoneMatch === '*' || ifNoneMatch.split(',').map((v) => v.trim()).includes(etag)) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'X-Omni-Pack-Token': packViewToken,
      },
    });
  }

  // Stream raw Gzip binary bytes directly from D1 BLOB with Content-Encoding: gzip + encodeBody: 'manual'
  // (`encodeBody: 'manual'` tells Cloudflare Workers runtime NOT to re-compress the already-gzipped bytes -> 0ms CPU!)
  const rawBody = pack.gzipBytes.buffer.slice(
    pack.gzipBytes.byteOffset,
    pack.gzipBytes.byteOffset + pack.gzipBytes.byteLength
  ) as ArrayBuffer;

  return new Response(rawBody, {
    status: 200,
    encodeBody: 'manual',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': 'gzip',
      'Content-Length': String(rawBody.byteLength),
      'Cache-Control': 'private, max-age=300',
      ETag: etag,
      'X-Omni-Pack-Token': packViewToken,
      'X-Omni-Pack-Range': `${pack.startChapter}-${pack.endChapter}`,
      'X-Omni-Pack-Count': String(pack.chapterCount),
    },
  } as ResponseInit);
});

// --- OFFLINE READING BATCH VIEW SYNC ---
apiRoutes.post('/chapters/views/sync', async (c) => {
  let body: { entries?: OfflineViewEntry[]; deviceId?: string; offlineToken?: string } = {};
  try {
    const raw = await c.req.text();
    body = (raw ? JSON.parse(raw) : {}) as {
      entries?: OfflineViewEntry[];
      deviceId?: string;
      offlineToken?: string;
    };
  } catch {
    return c.json({ accepted: 0, skipped: 0, error: 'Dữ liệu đồng bộ offline không hợp lệ.' }, 400);
  }

  const entries = Array.isArray(body.entries) ? body.entries : [];
  if (entries.length === 0) {
    return c.json({ accepted: 0, skipped: 0, details: [] });
  }
  const result = await syncOfflineChapterViews(c, entries, {
    deviceId: body.deviceId,
    offlineToken: body.offlineToken,
  });
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) {
    return c.json(
      user && result.nominationTicketsAwarded
        ? { ok: true, nominationTicketsAwarded: result.nominationTicketsAwarded }
        : { ok: true }
    );
  }
  return c.json(result);
});

// --- CHAPTER HIDE / SHOW / DELETE (Respects story_views_sync_mode: independent vs recalculate_sum) ---
apiRoutes.post('/chapters/:id/toggle-publish', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const chapterId = c.req.param('id');

  const ch = await c.env.DB.prepare('SELECT story_id FROM chapters WHERE id = ? LIMIT 1')
    .bind(chapterId)
    .first<{ story_id: string }>();
  if (!ch) return c.text('Không tìm thấy chương.', 404);

  const allowed = await canEditStory(c.env.DB, ch.story_id, user.id, isAdminRole(user.role));
  if (!allowed) return c.json({ error: 'Bạn không có quyền ẩn/hiện chương này.' }, 403);

  const updated = await toggleChapterPublishState(c.env, chapterId);
  if (!updated) return c.text('Không tìm thấy chương.', 404);
  await invalidateStoryEpubCache(c.env, updated.storyId);
  runBackground(c, invalidateOmniRedisCache(c.env));

  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const redirectTo = safeLocalPath(form.redirect_to, '');
  return c.redirect(redirectTo || `/story/${updated.storySlug}`);
});

apiRoutes.post('/chapters/:id/delete', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const chapterId = c.req.param('id');

  const ch = await c.env.DB.prepare('SELECT story_id FROM chapters WHERE id = ? LIMIT 1')
    .bind(chapterId)
    .first<{ story_id: string }>();
  if (!ch) return c.text('Không tìm thấy chương.', 404);

  const allowed = await canEditStory(c.env.DB, ch.story_id, user.id, isAdminRole(user.role));
  if (!allowed) return c.json({ error: 'Bạn không có quyền xóa chương này.' }, 403);

  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const redirectTo = safeLocalPath(form.redirect_to, '');

  const deleted = await deleteChapterById(c.env, chapterId);
  if (!deleted) return c.text('Không tìm thấy chương.', 404);
  await invalidateStoryEpubCache(c.env, deleted.storyId);
  runBackground(c, invalidateOmniRedisCache(c.env));

  if (redirectTo) return c.redirect(redirectTo);
  return c.redirect(`/story/${deleted.storySlug}`);
});

// --- ADMIN: VIEW COUNTING, BATCH FLUSH & ANTI-CHEAT SETTINGS ---
apiRoutes.post('/admin/views/settings', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);

  const form = await c.req.parseBody();
  await updateViewSettings(c.env.DB, {
    min_read_seconds: Number(form.min_read_seconds),
    min_scroll_percent: Number(form.min_scroll_percent),
    cooldown_seconds: Number(form.cooldown_minutes) * 60,
    cooldown_mode: String(form.cooldown_mode) === 'end_of_day' ? 'end_of_day' : 'fixed',
    min_chapter_words: Number(form.min_chapter_words),
    batch_mode: String(form.batch_mode) === 'direct' ? 'direct' : 'buffered',
    batch_flush_interval_seconds: Number(form.batch_flush_minutes) * 60,
    story_views_sync_mode: String(form.story_views_sync_mode) === 'recalculate_sum' ? 'recalculate_sum' : 'independent',
    velocity_limit_2m: Number(form.velocity_limit_2m),
    subnet_velocity_limit_2m: Number(form.subnet_velocity_limit_2m || 60),
  });
  await writeAuditLog(c.env.DB, user.email, 'view_settings_update', 'view_settings', 'Cập nhật cấu hình tính lượt đọc & chống gian lận');
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã lưu cấu hình tính lượt đọc & Anti-Cheat!'));
});

apiRoutes.post('/admin/views/flush', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);

  const res = await flushPendingViews(c.env);
  await writeAuditLog(
    c.env.DB,
    user.email,
    'views_batch_flush',
    'pending_view_events',
    `Đồng bộ ${res.flushedViews} lượt đọc (${res.chaptersUpdated} chương, ${res.storiesUpdated} truyện), hủy ${res.rejectedViews} lượt gian lận`
  );
  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(
        `Đã đồng bộ lô lượt đọc: +${res.flushedViews} hợp lệ (${res.chaptersUpdated} chương), hủy ${res.rejectedViews} lượt nghi vấn gian lận.`
      )
  );
});

apiRoutes.post('/admin/views/recalculate-all', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);

  const count = await recalculateAllStoryViews(c.env.DB);
  runBackground(c, invalidateOmniRedisCache(c.env));
  await writeAuditLog(c.env.DB, user.email, 'views_recalculate_sum', 'stories', `Đồng bộ lại tổng lượt đọc theo SUM(chapters.views) cho ${count} truyện`);
  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(`Đã đồng bộ lại tổng lượt đọc ngoài bìa theo SUM(chapters.views) cho ${count} tác phẩm.`)
  );
});

// --- INTERCONNECTED READER ENGAGEMENT (Kudos / Follow / Bookmark) ---
apiRoutes.post('/stories/:id/kudos', async (c) => {
  const storyId = c.req.param('id');
  const user = c.get('user');
  const actorKey = user ? `u:${user.id}` : `ip:${c.req.header('cf-connecting-ip') || 'guest'}`;

  // Conditional delete/insert: counter moves only when this call changed
  // the row (changes = 1) — double-clicks cannot drift it or break the PK.
  const removed = await c.env.DB.prepare(
    'DELETE FROM story_kudos WHERE story_id = ? AND actor_key = ?'
  )
    .bind(storyId, actorKey)
    .run();
  let active = false;
  if (Number(removed.meta?.changes || 0) === 1) {
    await c.env.DB.prepare('UPDATE stories SET kudos_count = MAX(0, kudos_count - 1) WHERE id = ?')
      .bind(storyId)
      .run();
  } else {
    const inserted = await c.env.DB.prepare(
      'INSERT OR IGNORE INTO story_kudos (story_id, actor_key, user_id) VALUES (?, ?, ?)'
    )
      .bind(storyId, actorKey, user?.id || null)
      .run();
    active = true;
    if (Number(inserted.meta?.changes || 0) === 1) {
      await c.env.DB.prepare('UPDATE stories SET kudos_count = kudos_count + 1 WHERE id = ?')
        .bind(storyId)
        .run();
    }
  }

  const row = await c.env.DB.prepare('SELECT kudos_count FROM stories WHERE id = ?')
    .bind(storyId)
    .first<{ kudos_count: number }>();
  return c.json({ active, count: row?.kudos_count || 0 });
});

apiRoutes.post('/stories/:id/follow', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Vui lòng đăng nhập.' }, 401);
  const storyId = c.req.param('id');

  const removed = await c.env.DB.prepare(
    "DELETE FROM follows WHERE user_id = ? AND target_type = 'story' AND target_id = ?"
  )
    .bind(user.id, storyId)
    .run();
  let active = false;
  if (Number(removed.meta?.changes || 0) === 1) {
    await c.env.DB.prepare('UPDATE stories SET follows_count = MAX(0, follows_count - 1) WHERE id = ?')
      .bind(storyId)
      .run();
  } else {
    const inserted = await c.env.DB.prepare(
      "INSERT OR IGNORE INTO follows (user_id, target_type, target_id, notify_updates) VALUES (?, 'story', ?, 1)"
    )
      .bind(user.id, storyId)
      .run();
    active = true;
    if (Number(inserted.meta?.changes || 0) === 1) {
      await c.env.DB.prepare('UPDATE stories SET follows_count = follows_count + 1 WHERE id = ?')
        .bind(storyId)
        .run();
    }
  }

  const row = await c.env.DB.prepare('SELECT follows_count FROM stories WHERE id = ?')
    .bind(storyId)
    .first<{ follows_count: number }>();
  return c.json({ active, count: row?.follows_count || 0 });
});

apiRoutes.post('/follows/:storyId/toggle-notify', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const storyId = c.req.param('storyId');

  await c.env.DB.prepare(
    `UPDATE follows
     SET notify_updates = CASE WHEN notify_updates = 1 THEN 0 ELSE 1 END
     WHERE user_id = ? AND target_type = 'story' AND target_id = ?`
  )
    .bind(user.id, storyId)
    .run();

  return c.redirect('/library?msg=' + encodeURIComponent('Đã cập nhật cài đặt nhận thông báo chương mới qua Email.'));
});

apiRoutes.post('/stories/:id/bookmark', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Vui lòng đăng nhập.' }, 401);
  const storyId = c.req.param('id');

  const removed = await c.env.DB.prepare(
    'DELETE FROM bookmarks WHERE user_id = ? AND story_id = ?'
  )
    .bind(user.id, storyId)
    .run();
  let active = false;
  if (Number(removed.meta?.changes || 0) === 1) {
    await c.env.DB.prepare('UPDATE stories SET bookmarks_count = MAX(0, bookmarks_count - 1) WHERE id = ?')
      .bind(storyId)
      .run();
  } else {
    const inserted = await c.env.DB.prepare(
      'INSERT OR IGNORE INTO bookmarks (id, user_id, story_id) VALUES (?, ?, ?)'
    )
      .bind(`bmk-${crypto.randomUUID().slice(0, 10)}`, user.id, storyId)
      .run();
    active = true;
    if (Number(inserted.meta?.changes || 0) === 1) {
      await c.env.DB.prepare('UPDATE stories SET bookmarks_count = bookmarks_count + 1 WHERE id = ?')
        .bind(storyId)
        .run();
    }
  }

  const row = await c.env.DB.prepare('SELECT bookmarks_count FROM stories WHERE id = ?')
    .bind(storyId)
    .first<{ bookmarks_count: number }>();
  return c.json({ active, count: row?.bookmarks_count || 0 });
});

// --- PHIẾU ĐỀ CỬ (FREE DAILY NOMINATION TICKETS & STORY NOMINATION) ---
apiRoutes.get('/nominations/me', async (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Vui lòng đăng nhập để xem Ví Phiếu Đề Cử.', requireAuth: true }, 401);
  }
  const status = await getUserNominationStatus(c.env.DB, user.id);
  return c.json({ status });
});

apiRoutes.get('/stories/:id/nominations', async (c) => {
  const storyId = c.req.param('id');
  const limit = Math.min(Math.max(Number(c.req.query('limit')) || 10, 1), 30);
  const recent = await listRecentStoryNominations(c.env.DB, storyId, limit);
  return c.json({ nominations: recent });
});

apiRoutes.post('/stories/:id/nominate', async (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Vui lòng đăng nhập để dùng Phiếu Đề Cử.', requireAuth: true }, 401);
  }

  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'nominate_story',
    actor: user.id,
    limit: 20,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return c.json({ error: `Bạn thao tác quá nhanh. Vui lòng đợi ${rl.retryAfterSeconds} giây.` }, 429);
  }

  const storyId = c.req.param('id');
  const contentType = c.req.header('content-type') || '';
  let payload: Record<string, unknown> = {};
  if (contentType.includes('application/json')) {
    payload = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  } else {
    payload = (await c.req.parseBody().catch(() => ({}))) as Record<string, unknown>;
  }

  const ticketCount = Math.max(1, Math.floor(Number(payload.ticket_count ?? payload.tickets ?? 1) || 1));
  const note = String(payload.note || '').trim();

  try {
    const res = await nominateStoryWithTickets(c.env.DB, {
      userId: user.id,
      userDisplayName: user.display_name,
      storyId,
      ticketCount,
      note,
    });

    runBackground(c, invalidateOmniRedisCache(c.env));
    runBackground(
      c,
      capturePostHogEvent(c.env, {
        source: 'server',
        event: 'story_nominated',
        user,
        path: `/story/${storyId}`,
        ip: c.req.header('cf-connecting-ip') || '',
        userAgent: c.req.header('user-agent') || '',
        properties: { story_id: storyId, ticket_count: res.ticketCount },
      })
    );

    const recent = await listRecentStoryNominations(c.env.DB, storyId, 10);
    return c.json({
      ok: true,
      ticketCount: res.ticketCount,
      balance: res.balance,
      storyNominationsCount: res.storyNominationsCount,
      recent,
      message: `Đã gửi thành công ${res.ticketCount} Phiếu Đề Cử!`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Không thể gửi Phiếu Đề Cử lúc này.';
    return c.json({ error: msg }, 400);
  }
});

// --- ADMIN: Multi-Gmail Admin Whitelist & Feature Flags ---
apiRoutes.post('/admin/whitelist', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  const email = normalizeEmail(String(form.email || ''));
  const roleRaw = String(form.role || 'admin');
  const role = (['admin', 'super_admin', 'moderator'].includes(roleRaw) ? roleRaw : 'admin') as
    | 'admin'
    | 'super_admin'
    | 'moderator';
  const note = String(form.note || '').trim();

  if (!email.includes('@')) {
    return c.redirect('/admin?msg=' + encodeURIComponent('Email không hợp lệ.'));
  }
  // Only a super_admin may grant super_admin or touch a root admin email;
  // otherwise a plain admin could promote themselves via the whitelist.
  if ((role === 'super_admin' || getEnvAdminEmails(c.env).has(email)) && user.role !== 'super_admin') {
    return c.redirect('/admin?msg=' + encodeURIComponent('Chỉ quản trị tối cao mới cấp được quyền tối cao.'));
  }

  await c.env.DB.prepare(
    `INSERT INTO admin_whitelist (email, role, note, added_by_email)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET role = excluded.role, note = excluded.note`
  )
    .bind(email, role, note, user.email)
    .run();

  // Immediately upgrade an existing VERIFIED account if already registered.
  await c.env.DB.prepare(
    "UPDATE users SET role = ?, updated_at = datetime('now') WHERE email = ? AND COALESCE(is_verified, 0) = 1"
  )
    .bind(role, email)
    .run();

  return c.redirect('/admin?msg=' + encodeURIComponent(`Đã cấp quyền ${role} cho Gmail ${email}.`));
});

apiRoutes.post('/admin/whitelist/remove', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  const email = normalizeEmail(String(form.email || ''));
  if (getEnvAdminEmails(c.env).has(email) && user.role !== 'super_admin') {
    return c.redirect('/admin?msg=' + encodeURIComponent('Chỉ quản trị tối cao mới gỡ được quyền của email gốc.'));
  }
  if (email === user.email) {
    return c.redirect('/admin?msg=' + encodeURIComponent('Không thể tự gỡ quyền của chính bạn.'));
  }

  await c.env.DB.prepare('DELETE FROM admin_whitelist WHERE email = ?').bind(email).run();
  await c.env.DB.prepare(
    "UPDATE users SET role = 'author', updated_at = datetime('now') WHERE email = ? AND role != 'super_admin'"
  )
    .bind(email)
    .run();

  return c.redirect('/admin?msg=' + encodeURIComponent(`Đã gỡ ${email} khỏi danh sách quản trị.`));
});

apiRoutes.post('/admin/flags/toggle', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);

  const form = await c.req.parseBody();
  const key = String(form.key || '');
  await c.env.DB.prepare(
    "UPDATE feature_flags SET enabled = CASE WHEN enabled = 1 THEN 0 ELSE 1 END, updated_at = datetime('now') WHERE key = ?"
  )
    .bind(key)
    .run();

  return c.redirect('/admin?msg=' + encodeURIComponent(`Đã cập nhật trạng thái feature flag: ${key}.`));
});

// --- ADMIN: RESEND EMAIL SERVICE SETTINGS & TEST SENDER ---
apiRoutes.post('/admin/email/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  await updateEmailConfig(c.env.DB, {
    newApiKey: String(form.api_key || '').trim(),
    clearDbApiKey: form.clear_api_key === '1' || form.clear_api_key === 'on',
    fromEmail: String(form.from_email || '').trim(),
    replyTo: String(form.reply_to || '').trim(),
    enabled: form.enabled === '1' || form.enabled === 'on',
    enableWelcome: form.enable_welcome === '1' || form.enable_welcome === 'on',
    enablePasswordReset: form.enable_password_reset === '1' || form.enable_password_reset === 'on',
    enableChapterUpdates: form.enable_chapter_updates === '1' || form.enable_chapter_updates === 'on',
    enableAdminReports: form.enable_admin_reports === '1' || form.enable_admin_reports === 'on',
  });

  await writeAuditLog(c.env.DB, user.email, 'resend_settings_update', 'email_settings', 'Cập nhật cấu hình dịch vụ gửi email Resend');
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã lưu cấu hình dịch vụ gửi email Resend!') + '#resend-email');
});

apiRoutes.post('/admin/email/test', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  const toEmail = normalizeEmail(String(form.to_email || user.email));
  if (!toEmail.includes('@')) {
    return c.redirect('/admin?msg=' + encodeURIComponent('Địa chỉ email nhận thử không hợp lệ.') + '#resend-email');
  }

  const appName = c.env.APP_NAME || 'Thế Giới Mới';
  const appUrl = (c.env.APP_URL || 'https://omninovel.thegioimoi.workers.dev').replace(/\/$/, '');
  const html = buildOmniEmailHtml({
    appName,
    appUrl,
    heading: '✅ Kết nối Resend Email thành công!',
    bodyHtml: `
      <p>Xin chào Quản trị viên <strong>${user.display_name}</strong>,</p>
      <p>Đây là email kiểm tra được gửi trực tiếp từ hệ thống <strong>${appName}</strong> thông qua dịch vụ <strong>Resend API</strong> trên Cloudflare Workers.</p>
      <p>Các tính năng gửi mail tự động (Quên mật khẩu, Chào mừng thành viên mới, Báo chương mới cho người theo dõi, Cảnh báo DMCA) đã sẵn sàng hoạt động!</p>
    `,
    ctaLabel: '🛡 Quay lại Bảng Quản Trị',
    ctaUrl: `${appUrl}/admin`,
  });

  const sent = await sendResendEmail(c.env, {
    emailType: 'admin_test',
    to: toEmail,
    subject: `[${appName}] Kiểm tra kết nối gửi email Resend`,
    html,
    bypassEnableCheck: true,
  });

  if (!sent.ok) {
    return c.redirect(
      '/admin?msg=' +
        encodeURIComponent(`Gửi thử thất bại: ${sent.error}`) +
        '#resend-email'
    );
  }

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(`Đã gửi email thử nghiệm thành công tới ${toEmail}! (Mã Resend: ${sent.id || 'OK'})`) +
      '#resend-email'
  );
});

// --- SENTRY ERROR MONITORING: CLIENT TELEMETRY + ADMIN SETTINGS & TEST ---
apiRoutes.post('/telemetry/client-error', async (c) => {
  let payload: ClientErrorInput = {};
  try {
    const raw = await c.req.text();
    if (!raw || raw.length > 8000) return c.json({ ok: false }, 400);
    payload = JSON.parse(raw) as ClientErrorInput;
  } catch {
    return c.json({ ok: false }, 400);
  }

  const user = c.get('user');
  const ua = c.req.header('user-agent') || '';
  const ip = c.req.header('cf-connecting-ip') || '';
  runBackground(c, captureClientBrowserError(c.env, payload, { user, userAgent: ua, ip }));
  return c.json({ ok: true }, 202);
});

apiRoutes.post('/admin/sentry/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  const updated = await updateSentryConfig(c.env.DB, {
    newDsn: String(form.dsn || '').trim(),
    clearDbDsn: form.clear_dsn === '1' || form.clear_dsn === 'on',
    environment: String(form.environment || 'production').trim(),
    enabled: form.enabled === '1' || form.enabled === 'on',
    captureServer: form.capture_server === '1' || form.capture_server === 'on',
    captureClient: form.capture_client === '1' || form.capture_client === 'on',
  });

  if (!updated.ok) {
    return c.redirect('/admin?msg=' + encodeURIComponent(`Lỗi lưu cấu hình Sentry: ${updated.error}`) + '#sentry-monitoring');
  }

  await writeAuditLog(c.env.DB, user.email, 'sentry_settings_update', 'sentry_settings', 'Cập nhật cấu hình giám sát lỗi Sentry');
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã lưu cấu hình theo dõi lỗi Sentry!') + '#sentry-monitoring');
});

apiRoutes.post('/admin/sentry/test', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const res = await sendSentryTestError(c.env, user);
  if (!res.ok) {
    return c.redirect('/admin?msg=' + encodeURIComponent(`Gửi thử lên Sentry thất bại: ${res.error}`) + '#sentry-monitoring');
  }

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(`Đã gửi sự kiện thử nghiệm lên Sentry thành công! (Event ID: ${res.eventId})`) +
      '#sentry-monitoring'
  );
});

apiRoutes.post('/admin/sentry/clear-logs', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);

  await clearErrorLogs(c.env.DB);
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã xóa nhật ký lỗi lưu nội bộ.') + '#sentry-monitoring');
});

// --- ADMIN: CLERK AUTHENTICATION SERVICE SETTINGS & CONNECTION TEST ---
apiRoutes.post('/admin/clerk/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  const res = await updateClerkConfig(c.env.DB, {
    newPublishableKey: String(form.publishable_key || '').trim(),
    newSecretKey: String(form.secret_key || '').trim(),
    clearDbKeys: form.clear_keys === '1' || form.clear_keys === 'on',
    enabled: form.enabled === '1' || form.enabled === 'on',
    keepLegacyForm: form.keep_legacy_form === '1' || form.keep_legacy_form === 'on',
  });

  if (!res.ok) {
    return c.redirect('/admin?msg=' + encodeURIComponent(`Lỗi lưu cấu hình Clerk: ${res.error}`) + '#clerk-auth');
  }

  await writeAuditLog(c.env.DB, user.email, 'clerk_settings_update', 'clerk_settings', 'Cập nhật cấu hình xác thực người dùng Clerk');
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã lưu cấu hình xác thực người dùng Clerk!') + '#clerk-auth');
});

apiRoutes.post('/admin/clerk/test', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const res = await testClerkConnection(c.env);
  if (!res.ok) {
    return c.redirect('/admin?msg=' + encodeURIComponent(`Kiểm tra Clerk thất bại: ${res.error}`) + '#clerk-auth');
  }

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(
        `Kết nối Clerk API thành công! (Domain: ${res.frontendApi} · Tổng người dùng trên Clerk: ${res.totalUsers})${
          res.warning ? ' — ' + res.warning : ''
        }`
      ) +
      '#clerk-auth'
  );
});

// --- POSTHOG PRODUCT ANALYTICS: FIRST-PARTY EDGE BEACON + ADMIN SETTINGS & TEST ---
apiRoutes.post('/telemetry/posthog', async (c) => {
  let payload: ClientPostHogInput = {};
  try {
    const raw = await c.req.text();
    if (!raw || raw.length > 6000) return c.json({ ok: false }, 400);
    payload = JSON.parse(raw) as ClientPostHogInput;
  } catch {
    return c.json({ ok: false }, 400);
  }

  const cfg = await getPostHogConfig(c.env);
  const user = c.get('user');
  const ua = c.req.header('user-agent') || '';
  const ip = c.req.header('cf-connecting-ip') || '';
  const cfInfo = (c.req.raw as Request & { cf?: { colo?: string } }).cf;

  const extraProps: Record<string, unknown> = {
    ...(payload.properties && typeof payload.properties === 'object' ? payload.properties : {}),
  };
  if (payload.title) extraProps.page_title = String(payload.title).slice(0, 160);
  if (payload.theme) extraProps.ui_theme = String(payload.theme).slice(0, 32);
  if (payload.screenWidth) extraProps.$screen_width = Number(payload.screenWidth) || undefined;
  if (payload.screenHeight) extraProps.$screen_height = Number(payload.screenHeight) || undefined;

  const presenceActor = user ? `u:${user.id}` : String(payload.deviceId || ip || '');
  if (presenceActor) {
    runBackground(c, touchUpstashOnlinePresence(c.env, presenceActor));
  }

  if (cfg.enabled && cfg.isReady && cfg.captureEdge) {
    runBackground(
      c,
      capturePostHogEvent(c.env, {
        source: 'browser',
        event: String(payload.event || '$pageview'),
        user,
        deviceId: String(payload.deviceId || ''),
        url: String(payload.url || ''),
        path: String(payload.path || ''),
        referrer: String(payload.referrer || ''),
        ip,
        userAgent: ua,
        colo: cfInfo?.colo || 'edge',
        properties: extraProps,
      })
    );
  }

  return c.json({
    ok: true,
    sdk:
      cfg.enabled && cfg.isReady && cfg.enableWebSdk
        ? {
            k: cfg.projectApiKey,
            h: cfg.apiHost,
            u: user
              ? { id: user.id, email: user.email, name: user.display_name, role: user.role }
              : null,
          }
        : null,
  });
});

apiRoutes.post('/admin/posthog/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  const customHost = String(form.custom_host || '').trim();
  const selectedHost = String(form.api_host || 'https://us.i.posthog.com').trim();
  const res = await updatePostHogConfig(c.env.DB, {
    newProjectApiKey: String(form.project_api_key || '').trim(),
    clearDbKey: form.clear_key === '1' || form.clear_key === 'on',
    apiHost: customHost || selectedHost,
    enabled: form.enabled === '1' || form.enabled === 'on',
    captureEdge: form.capture_edge === '1' || form.capture_edge === 'on',
    enableWebSdk: form.enable_web_sdk === '1' || form.enable_web_sdk === 'on',
  });

  if (!res.ok) {
    return c.redirect(
      '/admin?msg=' + encodeURIComponent(`Lỗi lưu cấu hình PostHog: ${res.error}`) + '#posthog-analytics'
    );
  }

  await writeAuditLog(
    c.env.DB,
    user.email,
    'posthog_settings_update',
    'posthog_settings',
    'Cập nhật cấu hình phân tích hành vi người dùng PostHog'
  );
  return c.redirect(
    '/admin?msg=' + encodeURIComponent('Đã lưu cấu hình phân tích hành vi PostHog thành công!') + '#posthog-analytics'
  );
});

// --- ADMIN: VIP/SUPPORT PAYMENT CONFIG + ORIGINAL-EXCLUSIVE LABEL ---
apiRoutes.post('/admin/vip/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  await updateVipSettings(c.env.DB, {
    enabled: form.enabled === '1' || form.enabled === 'on',
    bankName: String(form.bank_name || ''),
    bankAccount: String(form.bank_account || ''),
    bankHolder: String(form.bank_holder || ''),
    momoNumber: String(form.momo_number || ''),
    momoHolder: String(form.momo_holder || ''),
    transferNote: String(form.transfer_note || ''),
    contactNote: String(form.contact_note || ''),
  });
  // Audit without echoing account numbers into the log.
  await writeAuditLog(
    c.env.DB,
    user.email,
    'vip_settings_update',
    'vip_settings',
    `Cập nhật cấu hình thanh toán VIP (mở đăng ký: ${form.enabled === '1' || form.enabled === 'on' ? 'bật' : 'tắt'})`
  );
  return c.redirect(
    '/admin?msg=' + encodeURIComponent('Đã lưu cấu hình thanh toán VIP. Trang /vip chỉ mở đăng ký khi thông tin nhận tiền đã điền đủ.') + '#vip-payment'
  );
});


// --- VIP ORDERS + PAYOS AUTOMATIC ACTIVATION (KienlongBank) ---
apiRoutes.post('/vip/orders', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Bạn cần đăng nhập trước khi đăng ký VIP.' }, 401);
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const plan = planById(String((body as Record<string, unknown>).plan || ''));
  if (!plan) return c.json({ error: 'Gói VIP không hợp lệ.' }, 400);
  const order = await createVipOrder(c.env.DB, user.id, plan);
  try {
    const link = await createPayosPaymentLink(c.env, order, new URL(c.req.url).origin);
    return c.json({
      order: {
        id: order.id,
        planId: order.plan_id,
        amountVnd: order.amount_vnd,
        paymentCode: order.payment_code,
        status: order.status,
        expiresAt: order.expires_at,
        checkoutUrl: link.checkoutUrl,
      },
    });
  } catch (err) {
    const message = err instanceof PayosError ? err.message : 'Không tạo được link thanh toán payOS, vui lòng thử lại.';
    return c.json({ error: message }, err instanceof PayosError && err.code === 'not_configured' ? 503 : 502);
  }
});

apiRoutes.get('/vip/orders/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Bạn cần đăng nhập.' }, 401);
  const order = await getVipOrderForUser(c.env.DB, c.req.param('id'), user.id);
  if (!order) return c.json({ error: 'Không tìm thấy đơn VIP.' }, 404);
  const entitlement = await getVipEntitlement(c.env.DB, user.id);
  return c.json({
    order: { id: order.id, planId: order.plan_id, amountVnd: order.amount_vnd, paymentCode: order.payment_code, status: order.status, expiresAt: order.expires_at, paidAt: order.paid_at },
    entitlement,
  });
});


// --- COIN (XU) TOP-UP + CHAPTER UNLOCK (exclusive originals only) ---
apiRoutes.post('/coin/orders', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Bạn cần đăng nhập trước khi nạp xu.' }, 401);
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const pkg = coinPackageById(String((body as Record<string, unknown>).package || ''));
  if (!pkg) return c.json({ error: 'Gói nạp xu không hợp lệ.' }, 400);
  const order = await createCoinOrder(c.env.DB, user.id, pkg);
  try {
    const link = await createPayosPaymentLink(c.env, order, new URL(c.req.url).origin);
    return c.json({
      order: {
        id: order.id,
        packageId: pkg.id,
        amountVnd: order.amount_vnd,
        coins: pkg.coins,
        bonusCoins: pkg.bonusCoins,
        totalCoins: pkg.coins + pkg.bonusCoins,
        paymentCode: order.payment_code,
        status: order.status,
        expiresAt: order.expires_at,
        checkoutUrl: link.checkoutUrl,
      },
    });
  } catch (err) {
    const message = err instanceof PayosError ? err.message : 'Không tạo được link thanh toán payOS, vui lòng thử lại.';
    return c.json({ error: message }, err instanceof PayosError && err.code === 'not_configured' ? 503 : 502);
  }
});

apiRoutes.get('/coin/orders/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Bạn cần đăng nhập.' }, 401);
  const order = await getVipOrderForUser(c.env.DB, c.req.param('id'), user.id);
  if (!order || order.order_type !== 'coin') return c.json({ error: 'Không tìm thấy đơn nạp xu.' }, 404);
  return c.json({
    order: { id: order.id, amountVnd: order.amount_vnd, coinsAmount: order.coins_amount, paymentCode: order.payment_code, status: order.status, expiresAt: order.expires_at, paidAt: order.paid_at },
    balance: await getCoinBalance(c.env.DB, user.id),
  });
});

apiRoutes.get('/coin/balance', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Bạn cần đăng nhập.' }, 401);
  const [balance, ledger, entitlement] = await Promise.all([
    getCoinBalance(c.env.DB, user.id),
    listCoinLedger(c.env.DB, user.id, 30),
    getVipEntitlement(c.env.DB, user.id),
  ]);
  return c.json({ balance, ledger, entitlement });
});

apiRoutes.post('/chapters/:chapterId/unlock-coin', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Bạn cần đăng nhập để mở khóa chương.' }, 401);
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const row = await c.env.DB.prepare(
    `SELECT s.id AS story_id, s.slug, s.author_id, s.work_type, s.is_exclusive_original,
            s.is_published AS story_published,
            COALESCE(s.moderation_status, 'visible') AS story_moderation,
            ch.id AS chapter_id, ch.chapter_number, ch.is_published, ch.published_at,
            COALESCE(ch.moderation_status, 'visible') AS chapter_moderation
     FROM chapters ch JOIN stories s ON s.id = ch.story_id
     WHERE ch.id = ? LIMIT 1`
  )
    .bind(c.req.param('chapterId'))
    .first<Record<string, unknown>>()
    .catch(() => null);
  if (!row || !row.is_published) return c.json({ error: 'Không tìm thấy chương.' }, 404);
  // Owner / co-author / admin already read their own chapters for free:
  // never debit coins or record author revenue for a self-unlock.
  const canManage =
    isAdminRole(user.role) ||
    String(row.author_id || '') === user.id ||
    (await canEditStory(c.env.DB, String(row.story_id), user.id, false).catch(() => false));
  if (canManage) {
    return c.json({
      ok: true,
      alreadyUnlocked: true,
      pricePaid: 0,
      balance: await getCoinBalance(c.env.DB, user.id).catch(() => 0),
      redirectTo: `/story/${row.slug}/chapter/${row.chapter_number}`,
    });
  }
  // Hidden / moderated story or chapter cannot be unlocked by readers.
  if (
    !row.story_published ||
    String(row.story_moderation || 'visible') !== 'visible' ||
    String(row.chapter_moderation || 'visible') !== 'visible'
  ) {
    return c.json({ error: 'Không tìm thấy chương.' }, 404);
  }
  const entitlement = await getVipEntitlement(c.env.DB, user.id);
  const res = await unlockChapterWithCoins(c.env.DB, {
    userId: user.id,
    story: {
      id: String(row.story_id),
      work_type: String(row.work_type || ''),
      is_exclusive_original: Number(row.is_exclusive_original || 0),
      author_id: String(row.author_id || ''),
    } as never,
    chapterId: String(row.chapter_id),
    chapterNumber: Number(row.chapter_number),
    publishedAt: String(row.published_at || ''),
    isVipActive: Boolean(entitlement?.active),
  });
  if (!res.ok) return c.json({ error: res.error, code: res.code }, res.code === 'insufficient' ? 402 : 400);
  return c.json({
    ok: true,
    alreadyUnlocked: res.alreadyUnlocked,
    pricePaid: res.pricePaid,
    balance: res.balance,
    redirectTo: `/story/${row.slug}/chapter/${row.chapter_number}`,
  });
});

// Author/admin: set coin-lock config. Server refuses non-exclusive stories.
apiRoutes.post('/admin/stories/coin-config', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Bạn cần đăng nhập.' }, 401);
  const form = await c.req.parseBody();
  const storyId = String(form.story_id || '').trim();
  if (!storyId) return c.redirect('/admin?err=' + encodeURIComponent('Hãy chọn một truyện gốc độc quyền.') + '#coin-vip');
  // Money config: the story's own author/managers, or the supreme admin.
  // A plain admin who does not manage this story cannot set its coin lock.
  const canManage =
    user.role === 'super_admin' || (await canEditStory(c.env.DB, storyId, user.id, false));
  if (!canManage) return c.json({ error: 'Không có quyền quản lý truyện này.' }, 403);
  const res = await setStoryCoinConfig(c.env.DB, {
    storyId,
    lockFromChapter: Number(form.lock_from_chapter || 0),
    priceCoins: form.price_coins === undefined ? 3 : Number(form.price_coins),
    updatedBy: user.email,
  });
  if (!res.ok) return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#coin-vip');
  if (Number(form.lock_from_chapter || 0) > 0) {
    await rebuildPacksForLockedChapters(c.env, storyId, Number(form.lock_from_chapter || 0));
  }
  await writeAuditLog(
    c.env.DB, user.email, 'story_coin_config', storyId,
    `Khóa xu từ chương ${Number(form.lock_from_chapter || 0)}, giá ${res.priceCoins} xu/chương`
  );
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã lưu cấu hình khóa xu cho truyện.') + '#coin-vip');
});

apiRoutes.post('/admin/coin/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);
  const form = await c.req.parseBody();
  const res = await updateCoinSettings(c.env.DB, {
    authorSharePercent: Number(form.author_share_percent || 60),
    vipPoolSharePercent: Number(form.vip_pool_share_percent || 50),
    defaultPriceCoins: form.default_price_coins === undefined ? 3 : Number(form.default_price_coins),
  });
  if (!res.ok) return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#coin-vip');
  await writeAuditLog(c.env.DB, user.email, 'coin_settings_update', 'coin_settings', 'Cập nhật tỷ lệ chia doanh thu tác giả / giá xu mặc định');
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã lưu cấu hình xu & chia doanh thu tác giả.') + '#coin-vip');
});

// payOS webhook: HMAC-SHA256 over the alphabet-sorted `data` object with the
// channel Checksum Key. Only a verified webhook may mark an order paid;
// returnUrl/cancelUrl are display-only. Answer 2xx once authenticated (even
// for unmatched transfers, logged for admin) so payOS does not retry forever.
apiRoutes.post('/payos/webhook', async (c) => {
  const payload = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!payload) return c.json({ success: false, message: 'Invalid payload' }, 400);
  // confirm-webhook test ping (docs sample): acknowledge, never fulfil.
  if (isPayosConfirmTestPing(payload.data as never)) {
    return c.json({ success: true });
  }
  const cfg = await getPayosConfig(c.env);
  if (!cfg.configured) return c.json({ success: false, message: 'payOS not configured' }, 503);
  const data = await verifyPayosWebhook(payload, cfg.checksumKey);
  if (!data) return c.json({ success: false, message: 'Invalid signature' }, 400);
  await processPayosWebhook(c.env.DB, data);
  return c.json({ success: true });
});

// Reader cancelled on the payOS checkout page: retire the pending order so a
// fresh attempt mints a new payment link instead of reusing a cancelled one.
apiRoutes.post('/payment/orders/:id/cancel', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Bạn cần đăng nhập.' }, 401);
  if (!isSameOriginRequest(c.req)) return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  const order = await getVipOrderForUser(c.env.DB, c.req.param('id'), user.id);
  if (!order) return c.json({ error: 'Không tìm thấy đơn.' }, 404);
  if (order.status === 'pending') {
    await c.env.DB.prepare("UPDATE vip_orders SET status = 'cancelled', payos_checkout_url = NULL WHERE id = ? AND status = 'pending'")
      .bind(order.id)
      .run()
      .catch(() => undefined);
    order.status = 'cancelled';
  }
  return c.json({ order: { id: order.id, status: order.status } });
});

// Supreme admin only: save payOS channel keys (blank field = keep stored).
apiRoutes.post('/admin/payos/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới cấu hình được payOS.' }, 403);
  if (c.env.PAYOS_CLIENT_ID && c.env.PAYOS_API_KEY && c.env.PAYOS_CHECKSUM_KEY) {
    return c.redirect('/admin?err=' + encodeURIComponent('Khóa payOS đang đặt bằng biến môi trường PAYOS_* trên Cloudflare, hãy đổi tại đó.') + '#vip-payment');
  }
  const form = await c.req.parseBody();
  const res = await savePayosConfig(c.env.DB, {
    clientId: String(form.client_id || ''),
    apiKey: String(form.api_key || ''),
    checksumKey: String(form.checksum_key || ''),
  });
  if (!res.ok) return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#vip-payment');
  await writeAuditLog(c.env.DB, user.email, 'payos_settings_update', 'payos_settings', `Cập nhật khóa kênh thanh toán payOS (đủ khóa: ${res.configured ? 'có' : 'chưa'})`);
  return c.redirect('/admin?msg=' + encodeURIComponent(res.configured ? 'Đã lưu khóa payOS. Hãy bấm "Đăng ký webhook với payOS" để kích hoạt nhận thông báo thanh toán.' : 'Đã lưu, nhưng chưa đủ 3 khóa payOS nên thanh toán tự động chưa mở.') + '#vip-payment');
});

// Supreme admin only: register this site's webhook URL with payOS.
apiRoutes.post('/admin/payos/confirm-webhook', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới đăng ký webhook payOS.' }, 403);
  const webhookUrl = `${new URL(c.req.url).origin}/api/payos/webhook`;
  const res = await confirmPayosWebhook(c.env, webhookUrl);
  if (!res.ok) return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#vip-payment');
  await writeAuditLog(c.env.DB, user.email, 'payos_webhook_confirm', 'payos_settings', `Đăng ký webhook payOS: ${webhookUrl}`);
  return c.redirect('/admin?msg=' + encodeURIComponent('payOS đã xác nhận webhook. Giờ tạo một đơn VIP/nạp xu và chuyển thử số tiền nhỏ để kiểm chứng.') + '#vip-payment');
});

apiRoutes.post('/admin/payos/manual-activate', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);
  const form = await c.req.parseBody();
  const txKey = String(form.tx_key || '').trim();
  const orderId = String(form.order_id || '').trim();
  const res = await manualActivateFromPayosTransaction(c.env.DB, txKey, orderId);
  if (!res.ok) {
    return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#vip-payment');
  }
  await writeAuditLog(
    c.env.DB,
    user.email,
    'payos_manual_activate',
    orderId,
    `Kích hoạt thủ công từ giao dịch payOS chưa khớp${res.vipUntil ? `, hạn VIP tới ${res.vipUntil}` : `, cộng ${res.coinsCredited || 0} xu`}`
  );
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã kích hoạt đơn từ giao dịch payOS chưa khớp.') + '#vip-payment');
});

apiRoutes.post('/admin/stories/exclusive', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  const storyId = String(form.story_id || '').trim();
  const exclusive = form.exclusive === '1' || form.exclusive === 'on';
  if (!storyId) {
    return c.redirect('/admin?err=' + encodeURIComponent('Hãy chọn một truyện gốc.') + '#vip-payment');
  }
  const res = await setStoryExclusiveOriginal(c.env.DB, storyId, exclusive);
  if (!res.ok) {
    return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#vip-payment');
  }
  if (exclusive) {
    // Recent chapters just entered the VIP early-access window; pull them
    // out of any public pack that already contains them.
    await rebuildPacksForLockedChapters(c.env, storyId, 1);
  }
  await writeAuditLog(
    c.env.DB,
    user.email,
    exclusive ? 'story_exclusive_on' : 'story_exclusive_off',
    storyId,
    `${exclusive ? 'Gắn' : 'Gỡ'} nhãn Độc quyền: ${res.title}`
  );
  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(`${exclusive ? 'Đã gắn' : 'Đã gỡ'} nhãn Độc quyền cho “${res.title}”.`) +
      '#vip-payment'
  );
});

// --- Author payout management (chi trả tác giả) ---------------------------
// Receiving details are private: author endpoints only ever touch the
// signed-in user's own profile; full details leave the server only via
// admin payout reveal/CSV, both audit-logged. Money moves manually.

apiRoutes.post('/studio/payout/profile', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  const res = await savePayoutProfile(c.env.DB, user.id, {
    bankName: String(form.bank_name || ''),
    bankAccount: String(form.bank_account || ''),
    bankHolder: String(form.bank_holder || ''),
    momoPhone: String(form.momo_phone || ''),
    momoHolder: String(form.momo_holder || ''),
    clearBank: String(form.clear_bank || '') === '1',
    clearMomo: String(form.clear_momo || '') === '1',
  });
  if (!res.ok) return c.redirect('/studio/payout?err=' + encodeURIComponent(res.error));
  await writeAuditLog(c.env.DB, user.email, 'payout_profile_update', user.id, 'Tác giả cập nhật thông tin nhận tiền (không ghi số tài khoản vào nhật ký)');
  return c.redirect('/studio/payout?msg=' + encodeURIComponent('Đã lưu thông tin nhận tiền.'));
});

apiRoutes.post('/studio/payout/agreement', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const form = await c.req.parseBody();
  if (String(form.agree || '') !== '1') {
    return c.redirect('/studio/payout?err=' + encodeURIComponent('Hãy tích chọn đồng ý thỏa thuận tác giả.'));
  }
  await acceptPayoutAgreement(c.env.DB, user.id);
  await writeAuditLog(c.env.DB, user.email, 'payout_agreement_accept', user.id, 'Tác giả đồng ý thỏa thuận chi trả');
  return c.redirect('/studio/payout?msg=' + encodeURIComponent('Đã ghi nhận đồng ý thỏa thuận tác giả.'));
});

apiRoutes.post('/admin/payout/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);
  const form = await c.req.parseBody();
  const res = await updatePayoutSettings(c.env.DB, {
    payoutMinVnd: Number(form.payout_min_vnd || 0),
    payoutDay: Number(form.payout_day || 0),
  });
  if (!res.ok) return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#author-payout');
  await writeAuditLog(
    c.env.DB, user.email, 'payout_settings_update', 'coin_settings',
    `Ngưỡng chi ${Number(form.payout_min_vnd || 0).toLocaleString('vi-VN')}đ, ngày chi ${Number(form.payout_day || 0)} hằng tháng`
  );
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã lưu cấu hình chi trả tác giả.') + '#author-payout');
});

apiRoutes.post('/admin/payout/batches', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);
  const form = await c.req.parseBody();
  const res = await createPayoutBatch(c.env.DB, {
    periodLabel: String(form.period_label || ''),
    note: String(form.note || ''),
    createdBy: user.email,
  });
  if (!res.ok) return c.redirect('/admin?err=' + encodeURIComponent(res.error || 'Không tạo được đợt chi.') + '#author-payout');
  await writeAuditLog(
    c.env.DB, user.email, 'payout_batch_create', res.batchId || '',
    `Tạo đợt chi kỳ ${String(form.period_label || '')}: ${res.itemCount} tác giả, tổng ${res.totalVnd.toLocaleString('vi-VN')}đ, bỏ qua ${res.skipped.length} tác giả chưa đủ điều kiện`
  );
  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(`Đã tạo đợt chi: ${res.itemCount} tác giả, tổng ${res.totalVnd.toLocaleString('vi-VN')}đ. Xuất CSV hoặc xem đầy đủ từng khoản để chuyển tiền thủ công.`) +
      '#author-payout'
  );
});

apiRoutes.post('/admin/payout/batches/:batchId/cancel', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);
  const batchId = c.req.param('batchId');
  const res = await cancelPayoutBatch(c.env.DB, batchId);
  if (!res.ok) return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#author-payout');
  await writeAuditLog(c.env.DB, user.email, 'payout_batch_cancel', batchId, `Hủy đợt chi chưa chi, trả ${res.releasedVnd.toLocaleString('vi-VN')}đ về chờ chi`);
  return c.redirect('/admin?msg=' + encodeURIComponent('Đã hủy đợt chi, các khoản đã trả về trạng thái chờ chi.') + '#author-payout');
});

apiRoutes.post('/admin/payout/items/:itemId/mark-paid', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);
  const form = await c.req.parseBody();
  const itemId = c.req.param('itemId');
  const res = await markPayoutItemPaid(c.env.DB, {
    itemId,
    method: String(form.method || ''),
    txnRef: String(form.txn_ref || ''),
    paidDate: String(form.paid_date || ''),
    note: String(form.note || ''),
  });
  if (!res.ok) return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#author-payout');
  await writeAuditLog(
    c.env.DB, user.email, 'payout_item_paid', itemId,
    `Đánh dấu đã chi ${res.amountVnd.toLocaleString('vi-VN')}đ qua ${String(form.method || '')}, mã giao dịch ${String(form.txn_ref || '').slice(0, 60)}`
  );
  return c.redirect(
    '/admin?msg=' + encodeURIComponent(`Đã đánh dấu chi ${res.amountVnd.toLocaleString('vi-VN')}đ.${res.batchCompleted ? ' Đợt chi đã hoàn thành.' : ''}`) + '#author-payout'
  );
});

apiRoutes.post('/admin/payout/vip-pool/allocate', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);
  const form = await c.req.parseBody();
  const res = await allocateVipPool(c.env.DB, {
    authorId: String(form.author_id || ''),
    storyId: String(form.story_id || '') || null,
    amountVnd: Number(form.amount_vnd || 0),
    periodLabel: String(form.period_label || ''),
    note: String(form.note || ''),
    createdBy: user.email,
  });
  if (!res.ok) return c.redirect('/admin?err=' + encodeURIComponent(res.error) + '#author-payout');
  await writeAuditLog(
    c.env.DB, user.email, 'vip_pool_allocate', res.allocationId,
    `Phân bổ ${Number(form.amount_vnd || 0).toLocaleString('vi-VN')}đ quỹ VIP kỳ ${String(form.period_label || '')}, quỹ còn ${res.availableAfterVnd.toLocaleString('vi-VN')}đ`
  );
  return c.redirect(
    '/admin?msg=' + encodeURIComponent(`Đã phân bổ quỹ VIP. Quỹ còn phân bổ được ${res.availableAfterVnd.toLocaleString('vi-VN')}đ.`) + '#author-payout'
  );
});

// Full receiving details for one item — admin only, audit-logged, no-store.
apiRoutes.get('/admin/payout/items/:itemId/reveal', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);
  const found = await getPayoutItemWithProfile(c.env.DB, c.req.param('itemId'));
  if (!found) return c.text('Không tìm thấy khoản chi.', 404);
  const { item, profile } = found;
  await writeAuditLog(
    c.env.DB, user.email, 'payout_profile_reveal', item.id,
    `Admin xem thông tin nhận tiền đầy đủ của tác giả @${item.username} để chi kỳ ${item.period_label}`
  );
  const lines = [
    `Chi trả tác giả — kỳ ${item.period_label}`,
    `Tác giả: ${item.display_name || item.username} (@${item.username})`,
    `Số tiền: ${Number(item.amount_vnd || 0).toLocaleString('vi-VN')}đ`,
    `Nội dung chuyển khoản gợi ý: ${transferNoteForPeriod(item.period_label)}`,
    '',
    profile?.bank_account
      ? `Ngân hàng: ${profile.bank_name}\nSố tài khoản: ${profile.bank_account}\nTên chủ tài khoản: ${profile.bank_holder}`
      : 'Ngân hàng: (chưa có)',
    '',
    profile?.momo_phone
      ? `MoMo: ${profile.momo_phone}${profile.momo_holder ? `\nTên chủ ví: ${profile.momo_holder}` : ''}`
      : 'MoMo: (chưa có)',
    '',
    'Sau khi chuyển tiền xong, quay lại /admin#author-payout để đánh dấu đã chi kèm mã giao dịch.',
  ];
  return c.text(lines.join('\n'), 200, {
    'Cache-Control': 'no-store, private',
    'Content-Type': 'text/plain; charset=utf-8',
  });
});

apiRoutes.get('/admin/payout/batches/:batchId/csv', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);
  const batchId = c.req.param('batchId');
  const items = await listPayoutItems(c.env.DB, batchId);
  if (items.length === 0) return c.text('Không tìm thấy đợt chi.', 404);
  const rows: PayoutCsvRow[] = [];
  for (const item of items) {
    const profile = await getPayoutProfile(c.env.DB, item.author_id);
    const useBank = Boolean(profile?.bank_account);
    rows.push({
      authorName: item.display_name || item.username,
      username: item.username,
      channel: useBank ? 'Chuyển khoản ngân hàng' : profile?.momo_phone ? 'MoMo' : 'Chưa có thông tin',
      bankName: useBank ? profile?.bank_name || '' : '',
      account: useBank ? profile?.bank_account || '' : profile?.momo_phone || '',
      holder: useBank ? profile?.bank_holder || '' : profile?.momo_holder || '',
      amountVnd: Number(item.amount_vnd || 0),
      transferNote: transferNoteForPeriod(item.period_label),
      status: item.status === 'paid' ? `Đã chi (${item.txn_ref})` : item.status === 'cancelled' ? 'Đã hủy' : 'Chờ chi',
    });
  }
  await writeAuditLog(
    c.env.DB, user.email, 'payout_csv_export', batchId,
    `Xuất CSV danh sách chi kỳ ${items[0].period_label} (${items.length} tác giả, gồm thông tin nhận tiền đầy đủ)`
  );
  const periodSlug = items[0].period_label.replace(/[^0-9A-Za-z]+/g, '-');
  return c.text(buildPayoutCsv(rows), 200, {
    'Cache-Control': 'no-store, private',
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="omninovel-chi-tra-${periodSlug}.csv"`,
  });
});


apiRoutes.post('/admin/posthog/test', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const res = await sendPostHogTestEvent(c.env, user);
  if (!res.ok) {
    return c.redirect(
      '/admin?msg=' + encodeURIComponent(`Gửi sự kiện thử tới PostHog thất bại: ${res.error}`) + '#posthog-analytics'
    );
  }

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(
        `Đã gửi sự kiện thử nghiệm (omninovel_admin_test) tới PostHog thành công! (${res.apiHost}) — Hãy mở tab Activity trên PostHog để xem trực tiếp.`
      ) +
      '#posthog-analytics'
  );
});

apiRoutes.post('/admin/posthog/clear-logs', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);

  await clearAnalyticsLogs(c.env.DB);
  return c.redirect(
    '/admin?msg=' + encodeURIComponent('Đã xóa nhật ký sự kiện phân tích nội bộ.') + '#posthog-analytics'
  );
});

// --- ADMIN: UPSTASH REDIS (EDGE CACHE, RATE LIMITING, COOLDOWN & ONLINE PRESENCE) ---
apiRoutes.post('/admin/upstash/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  const res = await updateUpstashConfig(c.env.DB, {
    newRestUrl: String(form.rest_url || '').trim(),
    newRestToken: String(form.rest_token || '').trim(),
    clearDbKeys: form.clear_keys === '1' || form.clear_keys === 'on',
    enabled: form.enabled === '1' || form.enabled === 'on',
    enableCache: form.enable_cache === '1' || form.enable_cache === 'on',
    enableRateLimit: form.enable_ratelimit === '1' || form.enable_ratelimit === 'on',
    enableViewCooldown: form.enable_view_cooldown === '1' || form.enable_view_cooldown === 'on',
    enablePresence: form.enable_presence === '1' || form.enable_presence === 'on',
  });

  if (!res.ok) {
    return c.redirect(
      '/admin?msg=' + encodeURIComponent(`Lỗi lưu cấu hình Upstash Redis: ${res.error}`) + '#upstash-redis'
    );
  }

  await writeAuditLog(
    c.env.DB,
    user.email,
    'upstash_settings_update',
    'upstash_settings',
    'Cập nhật cấu hình dịch vụ bộ nhớ đệm Upstash Redis'
  );
  return c.redirect(
    '/admin?msg=' + encodeURIComponent('Đã lưu cấu hình Upstash Redis thành công!') + '#upstash-redis'
  );
});

apiRoutes.post('/admin/upstash/test', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const res = await testUpstashConnection(c.env);
  if (!res.ok) {
    return c.redirect(
      '/admin?msg=' + encodeURIComponent(`Kiểm tra Upstash Redis thất bại: ${res.error}`) + '#upstash-redis'
    );
  }

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(
        `Kết nối Upstash Redis thành công! (Host: ${res.host} · PING: ${res.pingMs}ms · Tổng Key: ${res.totalKeys} · Online 5 phút: ${res.onlineReaders})`
      ) +
      '#upstash-redis'
  );
});

apiRoutes.post('/admin/upstash/flush-cache', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Không có quyền quản trị.' }, 403);

  const deletedCount = await invalidateOmniRedisCache(c.env);
  await writeAuditLog(c.env.DB, user.email, 'upstash_flush_cache', 'redis_cache', `Làm mới bộ đệm Redis (${deletedCount} khóa)`);
  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(`Đã làm mới toàn bộ bộ đệm Cache trên Upstash Redis (${deletedCount} khóa được xóa).`) +
      '#upstash-redis'
  );
});

// --- ADMIN: PINECONE VECTOR DB (AI SEMANTIC SEARCH & SIMILAR STORY RECOMMENDATIONS) ---
apiRoutes.post('/admin/pinecone/settings', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const form = await c.req.parseBody();
  const res = await updatePineconeConfig(c.env.DB, {
    newApiKey: String(form.api_key || '').trim(),
    newIndexHost: String(form.index_host || '').trim(),
    indexName: String(form.index_name || 'omninovel-stories').trim(),
    namespace: String(form.namespace || 'stories').trim(),
    embedModel: String(form.embed_model || 'multilingual-e5-large').trim(),
    clearDbKeys: form.clear_keys === '1' || form.clear_keys === 'on',
    enabled: form.enabled === '1' || form.enabled === 'on',
    enableSemanticSearch: form.enable_semantic_search === '1' || form.enable_semantic_search === 'on',
    enableRecommendations: form.enable_recommendations === '1' || form.enable_recommendations === 'on',
    autoSync: form.auto_sync === '1' || form.auto_sync === 'on',
  });

  if (!res.ok) {
    return c.redirect(
      '/admin?msg=' + encodeURIComponent(`Lỗi lưu cấu hình Pinecone: ${res.error}`) + '#pinecone-vector'
    );
  }

  await writeAuditLog(
    c.env.DB,
    user.email,
    'pinecone_settings_update',
    'pinecone_settings',
    'Cập nhật cấu hình cơ sở dữ liệu Vector Pinecone'
  );
  const msg = res.autoProvisionNote
    ? `Đã lưu cấu hình Pinecone! (${res.autoProvisionNote})`
    : 'Đã lưu cấu hình Pinecone Vector DB thành công!';
  return c.redirect('/admin?msg=' + encodeURIComponent(msg) + '#pinecone-vector');
});

apiRoutes.post('/admin/pinecone/test', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const res = await testPineconeConnection(c.env);
  if (!res.ok) {
    return c.redirect(
      '/admin?msg=' + encodeURIComponent(`Kiểm tra Pinecone thất bại: ${res.error}`) + '#pinecone-vector'
    );
  }

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(
        `Kết nối Pinecone Vector DB thành công! (Index: ${res.indexName} · Host: ${res.indexHost} · Chiều: ${res.dimension} · Tổng Vector: ${res.totalVectors})${
          res.note ? ' — ' + res.note : ''
        }`
      ) +
      '#pinecone-vector'
  );
});

apiRoutes.post('/admin/pinecone/sync-all', async (c) => {
  const user = c.get('user');
  if (!user || user.role !== 'super_admin') return c.json({ error: 'Chỉ quản trị tối cao mới thực hiện được thao tác này.' }, 403);

  const res = await syncAllStoriesToPinecone(c.env);
  if (!res.ok) {
    return c.redirect(
      '/admin?msg=' + encodeURIComponent(`Đồng bộ Vector thất bại: ${res.error}`) + '#pinecone-vector'
    );
  }

  await invalidateOmniRedisCache(c.env).catch(() => {});
  await writeAuditLog(
    c.env.DB,
    user.email,
    'pinecone_sync_all',
    'pinecone_vectors',
    `Đồng bộ ${res.syncedCount} truyện lên Pinecone (${res.indexHost})`
  );
  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(
        `Đã đồng bộ thành công ${res.syncedCount} tác phẩm lên cơ sở dữ liệu Vector (${res.indexHost})!`
      ) +
      '#pinecone-vector'
  );
});

// --- ADMIN: 10-DATABASE D1 SHARDING & 10-CHAPTER GZIP BLOB PACKING ---
apiRoutes.post('/admin/shards/migrate-legacy', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Chỉ Quản trị viên.' }, 403);

  const res = await migrateLegacyChaptersToShards(c.env, 40);
  const rawMb = (res.bytesMoved / (1024 * 1024)).toFixed(2);
  const compMb = (res.compressedBytes / (1024 * 1024)).toFixed(2);
  await writeAuditLog(
    c.env.DB,
    user.email,
    'd1_gzip_blob_pack',
    'content_shards',
    `packed_ch=${res.migrated},packs=${res.packsBuilt},remaining=${res.remaining},raw_mb=${rawMb},gzip_mb=${compMb}`
  );
  const msg =
    res.migrated > 0
      ? `Đã gom & nén Gzip BLOB ${res.migrated} chương thành ${res.packsBuilt} gói (${rawMb} MB chữ → ${compMb} MB BLOB)!` +
        (res.remaining > 0
          ? ` Còn ${res.remaining} chương chưa đóng gói — bấm thêm lần nữa để nén tiếp.`
          : ' Toàn bộ chương công khai đã được đóng gói Gzip BLOB 10 chương/cục!')
      : 'Toàn bộ chương đã được nén Gzip BLOB 10 chương/cục trên 9 Shard D1.';
  return c.redirect('/admin?msg=' + encodeURIComponent(msg) + '#d1-sharding');
});

// --- ADMIN: CLOUDFLARE R2 STORAGE MANAGEMENT ---
apiRoutes.post('/admin/r2/delete', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Chỉ Quản trị viên.' }, 403);
  if (!c.env.MEDIA_BUCKET && !c.env.PRIVATE_BUCKET) {
    return c.redirect('/admin?msg=' + encodeURIComponent('Cloudflare R2 chưa được gắn.') + '#r2-storage');
  }
  const body = await c.req.parseBody();
  const key = String(body.key || '').trim().replace(/^\/+/, '');
  if (!key || key.length > 500) {
    return c.redirect('/admin?msg=' + encodeURIComponent('Khóa tệp R2 không hợp lệ.') + '#r2-storage');
  }
  await deleteR2Object(c.env, key);
  if (key.startsWith('epubs/') || key.startsWith('epub/')) {
    await c.env.DB.prepare('UPDATE stories SET epub_r2_key = NULL WHERE epub_r2_key = ?').bind(key).run().catch(() => {});
  } else if (key.startsWith('covers/')) {
    await c.env.DB.prepare('UPDATE stories SET cover_r2_key = NULL WHERE cover_r2_key = ?').bind(key).run().catch(() => {});
  }
  await writeAuditLog(c.env.DB, user.email, 'r2_delete_object', key, 'manual_admin_delete');
  return c.redirect('/admin?msg=' + encodeURIComponent(`Đã xóa tệp R2: ${key}`) + '#r2-storage');
});

apiRoutes.post('/admin/r2/purge-epub', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Chỉ Quản trị viên.' }, 403);
  const deleted = await purgeR2EpubCache(c.env);
  await writeAuditLog(c.env.DB, user.email, 'r2_purge_epub', 'epub/', `deleted=${deleted}`);
  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(deleted > 0 ? `Đã dọn ${deleted} tệp bộ nhớ đệm EPUB trên R2.` : 'Không có tệp EPUB đệm nào trên R2.') +
      '#r2-storage'
  );
});

// --- HOMEPAGE ANNOUNCEMENT, /FEEDBACK TICKETS & 2-ADMIN DIRECT AVATAR CHAT ---
apiRoutes.post('/feedback', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  const ip = c.req.header('cf-connecting-ip') || 'guest';
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'submit_feedback',
    actor: user?.id || ip,
    limit: 8,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return c.redirect(
      '/feedback?err=' +
        encodeURIComponent(`Bạn gửi góp ý quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSeconds} giây.`)
    );
  }
  const body = await c.req.parseBody();
  const ticketType = String(body.ticket_type || 'web') === 'chapter' ? 'chapter' : 'web';
  let attachment: { key: string; name: string; type: string; size: number } | null = null;
  try {
    const screenshot = body.screenshot;
    if (screenshot instanceof File && screenshot.size > 0) {
      attachment = await uploadPrivateAttachmentToR2(c.env, screenshot, user?.id || ip);
    }
    const ticket = await createFeedbackTicket(c.env, {
      ticketType,
      category: String(body.category || ''),
      body: String(body.body || ''),
      pageUrl: String(body.page_url || ''),
      chapterId: body.chapter_id ? String(body.chapter_id) : null,
      storyId: body.story_id ? String(body.story_id) : null,
      storySlug: body.story_slug ? String(body.story_slug) : null,
      chapterNumber: body.chapter_number ? Number(body.chapter_number) : null,
      reporterUser: user,
      reporterName: body.reporter_name ? String(body.reporter_name) : undefined,
      reporterContact: body.reporter_contact ? String(body.reporter_contact) : undefined,
      errorType: String(body.error_type || ''),
      severity: String(body.severity || 'normal'),
      paragraphIndex:
        body.paragraph_index !== undefined && String(body.paragraph_index) !== ''
          ? Number(body.paragraph_index)
          : null,
      paragraphId: body.paragraph_id ? String(body.paragraph_id) : null,
      paragraphExcerpt: body.paragraph_excerpt ? String(body.paragraph_excerpt) : null,
      suggestedFix: String(body.suggested_fix || ''),
      attachment,
    });
    if (ticket.deduplicated && attachment) {
      await deletePrivateAttachmentFromR2(c.env, attachment.key);
    }
    const msg = ticket.deduplicated
      ? `Lỗi này đã có phiếu #${ticket.id} đang mở; báo cáo của bạn đã được ghi nhận để tăng mức ưu tiên.`
      : ticketType === 'chapter'
        ? `Đã gửi báo lỗi chương (#${ticket.id}). Cảm ơn bạn đã giúp sửa nội dung!`
        : `Đã gửi góp ý trang web (#${ticket.id}). Cảm ơn bạn!`;
    if (user) {
      return c.redirect(`/feedback/tickets/${encodeURIComponent(ticket.id)}?msg=` + encodeURIComponent(msg));
    }
    return c.redirect(`/feedback?type=${ticketType}&msg=` + encodeURIComponent(msg));
  } catch (err) {
    if (attachment) await deletePrivateAttachmentFromR2(c.env, attachment.key);
    const errMsg = err instanceof Error ? err.message : 'Không thể gửi góp ý lúc này.';
    return c.redirect(`/feedback?type=${ticketType}&err=` + encodeURIComponent(errMsg));
  }
});

apiRoutes.post('/admin/announcement', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Chỉ Quản trị viên.' }, 403);

  const body = await c.req.parseBody();
  const enabled = String(body.enabled || '1') === '1';
  const badge = String(body.badge || '📢 Thông báo');
  const style = String(body.style || 'gold');
  const content = String(body.content || '');
  const ctaLabel = String(body.cta_label || '');
  const ctaUrl = String(body.cta_url || '');

  await updateSiteAnnouncement(c.env.DB, {
    enabled,
    badge,
    style,
    content,
    ctaLabel,
    ctaUrl,
    updatedBy: user.email,
  });

  await invalidateOmniRedisCache(c.env);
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

  await writeAuditLog(
    c.env.DB,
    user.email,
    'update_announcement',
    'site_announcement',
    `enabled=${enabled ? 1 : 0},style=${style}`
  );

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent('Đã cập nhật Thanh thông báo nổi đầu Trang chủ!') +
      '#site-announcement'
  );
});

apiRoutes.post('/admin/feedback/:id/resolve', async (c) => {
  if (!isSameOriginRequest(c.req)) return c.text('Yêu cầu không cùng nguồn.', 403);
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Chỉ Quản trị viên.' }, 403);

  const id = c.req.param('id');
  const body = await c.req.parseBody();
  const statusRaw = String(body.status || 'resolved');
  const status = (['resolved', 'dismissed', 'open', 'in_progress'].includes(statusRaw)
    ? statusRaw
    : 'resolved') as 'resolved' | 'dismissed' | 'open' | 'in_progress';
  const redirectTo = safeLocalPath(body.redirect_to, '/admin#feedback-center');

  await resolveFeedbackTicket(c.env.DB, {
    id,
    status,
    resolvedBy: user.display_name,
    actorUserId: user.id,
    adminNote: body.admin_note ? String(body.admin_note) : undefined,
  });

  const sep = redirectTo.includes('?') ? '&' : '?';
  const [basePart, hashPart] = redirectTo.split('#');
  return c.redirect(
    `${basePart}${sep}msg=${encodeURIComponent('Đã cập nhật trạng thái phiếu góp ý!')}${hashPart ? '#' + hashPart : ''}`
  );
});

function getOrCreateChatGuestKey(c: Context<{ Bindings: Env; Variables: AppVariables }>): string {
  let gid = getCookie(c, 'omni_chat_guest');
  if (!gid || !/^[a-zA-Z0-9_-]{8,48}$/.test(gid)) {
    gid = 'g_' + crypto.randomUUID().replace(/-/g, '').slice(0, 18);
    setCookie(c, 'omni_chat_guest', gid, {
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      secure: (c.env.APP_URL || '').startsWith('https://'),
      maxAge: 60 * 60 * 24 * 180,
    });
  }
  return gid;
}

apiRoutes.get('/support/chat', async (c) => {
  const user = c.get('user');
  const adminKey: AdminSupportKey = c.req.query('admin') === 'phuc' ? 'phuc' : 'trung';
  const viewerIsAdmin = Boolean(user && isAdminRole(user.role));

  if (viewerIsAdmin) {
    const threads = await listAdminChatThreads(c.env.DB, adminKey, 40);
    const requestedThread = String(c.req.query('thread') || '').trim();
    const activeThreadKey = requestedThread || (threads[0]?.thread_key ?? '');
    const messages = activeThreadKey
      ? await listChatMessagesForThread(c.env.DB, adminKey, activeThreadKey, true)
      : [];
    return c.json({ adminKey, threads, activeThreadKey, messages });
  }

  const threadKey = user ? `user:${user.id}` : `guest:${getOrCreateChatGuestKey(c)}`;
  const messages = await listChatMessagesForThread(c.env.DB, adminKey, threadKey, false);
  return c.json({ adminKey, threadKey, messages });
});

apiRoutes.post('/support/chat', async (c) => {
  const user = c.get('user');
  const ip = c.req.header('cf-connecting-ip') || 'guest';
  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'admin_chat_msg',
    actor: user?.id || ip,
    limit: 20,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return c.json({ error: `Bạn nhắn quá nhanh. Vui lòng đợi ${rl.retryAfterSeconds} giây.` }, 429);
  }

  const payload = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const adminKey: AdminSupportKey = payload.admin === 'phuc' ? 'phuc' : 'trung';
  const bodyText = String(payload.body || '').trim();
  const viewerIsAdmin = Boolean(user && isAdminRole(user.role));

  if (viewerIsAdmin && payload.thread) {
    const threadKey = String(payload.thread).trim();
    const msg = await postAdminChatMessage(c.env.DB, {
      adminKey,
      threadKey,
      visitorName: 'Độc giả',
      senderRole: 'admin',
      senderName: adminKey === 'phuc' ? 'Phạm Anh Phúc' : 'Hoàng Ngọc Trung',
      body: bodyText,
    });
    return c.json({ message: msg }, 201);
  }

  const threadKey = user ? `user:${user.id}` : `guest:${getOrCreateChatGuestKey(c)}`;
  const visitorName = user
    ? user.display_name
    : String(payload.visitor_name || '').trim() || 'Độc giả';

  const msg = await postAdminChatMessage(c.env.DB, {
    adminKey,
    threadKey,
    visitorUserId: user?.id || null,
    visitorName,
    senderRole: 'visitor',
    senderName: visitorName,
    body: bodyText,
  });
  return c.json({ message: msg }, 201);
});

apiRoutes.post('/admin/chat/reply', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Chỉ Quản trị viên.' }, 403);

  const body = await c.req.parseBody();
  const adminKey: AdminSupportKey = String(body.admin_key || '') === 'phuc' ? 'phuc' : 'trung';
  const threadKey = String(body.thread_key || '').trim();
  const visitorName = String(body.visitor_name || 'Độc giả').trim();
  const visitorUserId = String(body.visitor_user_id || '').trim() || null;
  const text = String(body.body || '').trim();

  if (threadKey && text) {
    await postAdminChatMessage(c.env.DB, {
      adminKey,
      threadKey,
      visitorUserId,
      visitorName,
      senderRole: 'admin',
      senderName: adminKey === 'phuc' ? 'Phạm Anh Phúc' : 'Hoàng Ngọc Trung',
      body: text,
    });
  }

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent(`Đã gửi tin nhắn phản hồi tới ${visitorName}!`) +
      '#admin-chat-center'
  );
});

// --- COMMUNITY TROLL BOX (ADAPTIVE LIGHTWEIGHT POLLING + CLOUDFLARE DURABLE OBJECTS WEBSOCKET) ---
apiRoutes.get('/trollbox', async (c) => {
  const afterSeq = Math.max(0, Number(c.req.query('after_seq')) || 0);
  const snap = await getTrollBoxSnapshot(c.env);

  if (afterSeq > 0 && afterSeq >= snap.latestSeq) {
    return c.json({
      unchanged: true,
      enabled: snap.enabled,
      latestSeq: snap.latestSeq,
      onlineCount: snap.onlineCount,
      recommendWs: snap.recommendWs,
      transportMode: snap.transportMode,
      doBound: snap.doBound,
    });
  }

  const deltaMessages =
    afterSeq > 0 ? snap.messages.filter((m) => m.seq > afterSeq) : snap.messages;

  return c.json({
    unchanged: false,
    enabled: snap.enabled,
    incremental: afterSeq > 0,
    messages: deltaMessages,
    latestSeq: snap.latestSeq,
    onlineCount: snap.onlineCount,
    recommendWs: snap.recommendWs,
    transportMode: snap.transportMode,
    doBound: snap.doBound,
  });
});

apiRoutes.get('/trollbox/ws', async (c) => {
  // Missing/wrong Upgrade is always 426, checked before the DO binding so
  // the contract holds even if the binding is absent.
  const upgrade = c.req.header('Upgrade');
  if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
    return c.text('Expected WebSocket Upgrade', 426);
  }
  if (!c.env.TROLL_BOX_DO) {
    return c.json({ error: 'Durable Object TrollBoxRoom chưa được gắn.' }, 503);
  }
  const id = c.env.TROLL_BOX_DO.idFromName('global-trollbox');
  const stub = c.env.TROLL_BOX_DO.get(id);
  return stub.fetch(c.req.raw);
});

apiRoutes.post('/trollbox', async (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Vui lòng đăng nhập để tham gia tán gẫu.', requireAuth: true }, 401);
  }

  const rl = await checkUpstashRateLimit(c.env, {
    scope: 'trollbox_post',
    actor: user.id,
    limit: 12,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return c.json({ error: `Bạn nhắn quá nhanh. Đợi ${rl.retryAfterSeconds} giây nhé!` }, 429);
  }

  const payload = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const created = await postTrollBoxMessage(c.env, user, String(payload.body || ''));
    await invalidateOmniRedisCache(c.env);
    return c.json({ message: created }, 201);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'Không thể gửi tin nhắn Troll Box.' },
      400
    );
  }
});

apiRoutes.delete('/trollbox/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Chưa đăng nhập.' }, 401);

  const id = c.req.param('id');
  const row = await c.env.DB.prepare('SELECT user_id FROM trollbox_messages WHERE id = ? LIMIT 1')
    .bind(id)
    .first<{ user_id: string }>();
  if (!row) return c.json({ ok: true });

  const canRemove = isAdminRole(user.role) || user.role === 'moderator' || row.user_id === user.id;
  if (!canRemove) {
    return c.json({ error: 'Không có quyền xóa tin nhắn này.' }, 403);
  }

  await deleteTrollBoxMessage(c.env, id);
  await invalidateOmniRedisCache(c.env);
  return c.json({ ok: true, id });
});

apiRoutes.post('/admin/trollbox/settings', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Chỉ Quản trị viên.' }, 403);

  const body = await c.req.parseBody();
  const enabled = String(body.enabled || '1') === '1';
  const transportMode = String(body.transport_mode || 'auto');
  const doOnlineThreshold = Number(body.do_online_threshold) || 15;

  await updateTrollBoxSettings(c.env.DB, {
    enabled,
    transportMode,
    doOnlineThreshold,
  });
  await invalidateOmniRedisCache(c.env);
  await writeAuditLog(
    c.env.DB,
    user.email,
    'update_trollbox_settings',
    'trollbox_settings',
    `enabled=${enabled ? 1 : 0},mode=${transportMode},threshold=${doOnlineThreshold}`
  );

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent('Đã lưu cấu hình Khu Tán Gẫu (Troll Box)!') +
      '#trollbox-admin'
  );
});

apiRoutes.post('/admin/trollbox/clear', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) return c.json({ error: 'Chỉ Quản trị viên.' }, 403);

  await clearAllTrollBoxMessages(c.env);
  await invalidateOmniRedisCache(c.env);
  await writeAuditLog(c.env.DB, user.email, 'clear_trollbox', 'trollbox_messages', 'all');

  return c.redirect(
    '/admin?msg=' +
      encodeURIComponent('Đã dọn sạch toàn bộ tin nhắn trong Troll Box!') +
      '#trollbox-admin'
  );
});

// --- VIETNAMESE TTS AUDIO PROXY (GUARANTEED VIETNAMESE VOICE ON ALL BROWSERS) ---
apiRoutes.get('/tts', async (c) => {
  // TTS priority for VIP: the proxy has no queue, so priority = a much
  // higher rate-limit budget keyed by user instead of shared IP.
  const ttsUser = c.get('user');
  const ttsEntitlement = ttsUser ? await getVipEntitlement(c.env.DB, ttsUser.id).catch(() => null) : null;
  const isVip = Boolean(ttsEntitlement?.active);
  const rl = await checkUpstashRateLimit(c.env, {
    scope: isVip ? 'tts_proxy_vip' : 'tts_proxy',
    actor: isVip && ttsUser ? `u:${ttsUser.id}` : c.req.header('cf-connecting-ip') || 'anon',
    limit: isVip ? 1200 : 240,
    windowSeconds: 600,
  });
  if (!rl.allowed) return c.json({ error: 'Bạn nghe đọc quá nhanh, vui lòng đợi ít phút.' }, 429);
  const raw = String(c.req.query('q') || '').replace(/\s+/g, ' ').trim();
  if (!raw) {
    return c.json({ error: 'Thiếu nội dung cần đọc.' }, 400);
  }
  const text = raw.slice(0, 200);
  const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=${encodeURIComponent(text)}`;
  try {
    const upstream = await fetch(ttsUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Referer: 'https://translate.google.com/',
      },
    });
    if (!upstream.ok) {
      return c.json({ error: 'Không thể tạo giọng đọc lúc này.' }, 502);
    }
    const audioBuf = await upstream.arrayBuffer();
    return new Response(audioBuf, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch {
    return c.json({ error: 'Lỗi kết nối dịch vụ giọng đọc.' }, 502);
  }
});

// --- CONTINUOUS CHAPTER TTS (lock-screen / background listening) ---
// One merged MP3 per chapter so the OS keeps a single <audio> element
// playing with the screen off. Authorization mirrors the chapter page
// exactly and fails closed: age gate, VIP chapter, password, coin lock /
// VIP early access, draft/hidden story. Audio is cached in R2 under a
// private prefix and only served here after the same checks.
async function authorizeChapterTts(c: Context<{ Bindings: Env; Variables: AppVariables }>) {
  const slug = c.req.param('slug');
  const num = Number(c.req.param('num'));
  if (!slug || !Number.isInteger(num) || num < 1) return { error: 'Số chương không hợp lệ.', status: 404 as const };
  const user = c.get('user');
  let core: Awaited<ReturnType<typeof getChapterPageCore>>;
  try {
    core = await getChapterPageCore(c.env.DB, slug, num);
  } catch {
    return { error: 'Máy chủ đang bận, vui lòng thử lại.', status: 503 as const };
  }
  const story = core.story;
  const chapter = core.chapter;
  if (!story || !chapter) return { error: 'Không tìm thấy chương này.', status: 404 as const };
  const canManage = user
    ? user.id === story.author_id || isAdminRole(user.role)
      ? true
      : await canEditStory(c.env.DB, story.id, user.id, false).catch(() => false)
    : false;
  const isOwnerOrAdmin = Boolean(canManage || (user && (user.id === story.author_id || isAdminRole(user.role))));
  if (!story.is_published && !canManage) return { error: 'Tác phẩm này đang tạm ẩn.', status: 404 as const };
  if (!chapter.is_published && !canManage) return { error: 'Không tìm thấy chương này.', status: 404 as const };
  if (!isOwnerOrAdmin) {
    if ((story.rating === 'E' || story.rating === 'M') && getCookie(c, 'omninovel_age_ok') !== '1') {
      return { error: 'Cần xác nhận độ tuổi để nghe chương này.', status: 403 as const };
    }
    if (chapter.is_vip && !user) return { error: 'Chương VIP cần đăng nhập.', status: 403 as const };
    if (
      chapter.password_hash &&
      !(await verifyChapterUnlockValue(c.env, chapter.id, getCookie(c, `omninovel_unlock_${chapter.id}`)))
    ) {
      return { error: 'Chương có mật khẩu.', status: 403 as const };
    }
    if (story.work_type === 'original' && Number(story.is_exclusive_original) === 1 && chapter.is_published) {
      const [entitlement, unlocked] = await Promise.all([
        getVipEntitlement(c.env.DB, user?.id).catch(() => null),
        hasUnlockedChapter(c.env.DB, user?.id, chapter.id).catch(() => false),
      ]);
      const access = evaluateChapterAccess({
        story,
        chapterNumber: chapter.chapter_number,
        publishedAt: chapter.published_at,
        config: core.coinConfig,
        settings: core.coinSettings || (await getCoinSettings(c.env.DB)),
        isVipActive: Boolean(entitlement?.active),
        hasUnlocked: unlocked,
        isOwnerOrAdmin,
      });
      if (!access.allowed) {
        return {
          error:
            access.reason === 'early_access'
              ? 'Chương đang trong thời gian đọc sớm VIP.'
              : 'Chương đang khóa xu.',
          status: 402 as const,
        };
      }
    }
  }
  await hydrateChapterContent(c.env, chapter);
  if (!chapter.content_md) return { error: 'Chương chưa có nội dung để đọc.', status: 404 as const };
  return { story, chapter, user };
}

async function chapterTtsRateLimit(c: Context<{ Bindings: Env; Variables: AppVariables }>, userId?: string) {
  const entitlement = userId ? await getVipEntitlement(c.env.DB, userId).catch(() => null) : null;
  const isVip = Boolean(entitlement?.active);
  return checkUpstashRateLimit(c.env, {
    scope: isVip ? 'tts_chapter_vip' : 'tts_chapter',
    actor: userId ? `u:${userId}` : c.req.header('cf-connecting-ip') || 'anon',
    limit: isVip ? 240 : 60,
    windowSeconds: 600,
  });
}

apiRoutes.get('/tts/chapter/:slug/:num/meta', async (c) => {
  const auth = await authorizeChapterTts(c);
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const rl = await chapterTtsRateLimit(c, auth.user?.id);
  if (!rl.allowed) return c.json({ error: 'Bạn nghe đọc quá nhanh, vui lòng đợi ít phút.' }, 429);
  try {
    const audio = await ensureChapterTtsAudio(
      c.env,
      auth.story.id,
      auth.chapter.id,
      auth.chapter.title || `Chương ${auth.chapter.chapter_number}`,
      auth.chapter.content_md
    );
    return c.json(
      {
        audioUrl: `/api/tts/chapter/${encodeURIComponent(auth.story.slug)}/${auth.chapter.chapter_number}/audio`,
        durationSeconds: audio.durationSeconds,
        bytes: audio.bytes,
        cached: audio.cached,
        prepareMs: audio.prepareMs,
        timings: audio.timings,
      },
      200,
      { 'Cache-Control': 'private, no-store' }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Không thể chuẩn bị audio chương.';
    const status = message.includes('quá dài') || message.includes('chưa có nội dung') ? 422 : 502;
    return c.json({ error: message }, status);
  }
});

apiRoutes.get('/tts/chapter/:slug/:num/audio', async (c) => {
  const auth = await authorizeChapterTts(c);
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  // Range requests are seeks/resumes of an already-prepared chapter (the
  // meta call that prepared it was rate-limited); counting every Range
  // like a fresh meta exhausts the budget during normal listening.
  // Authorization above still runs for every request.
  if (!c.req.header('range')) {
    const rl = await chapterTtsRateLimit(c, auth.user?.id);
    if (!rl.allowed) return c.json({ error: 'Bạn nghe đọc quá nhanh, vui lòng đợi ít phút.' }, 429);
  }
  if (!hasPrivateR2Storage(c.env)) return c.json({ error: 'Kho audio chưa sẵn sàng.' }, 503);
  let audio;
  try {
    audio = await ensureChapterTtsAudio(
      c.env,
      auth.story.id,
      auth.chapter.id,
      auth.chapter.title || `Chương ${auth.chapter.chapter_number}`,
      auth.chapter.content_md
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Không thể chuẩn bị audio chương.';
    return c.json({ error: message }, 502);
  }
  const range = parseByteRange(c.req.header('range'), audio.bytes);
  if (range === 'invalid') {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${audio.bytes}`, 'Cache-Control': 'private, no-store' },
    });
  }
  const object = await getR2Object(
    c.env,
    audio.key,
    range ? { range: { offset: range.start, length: range.end - range.start + 1 } } : undefined
  );
  if (!object) return c.json({ error: 'Không tìm thấy audio chương.' }, 404);
  const headers = new Headers({
    'Content-Type': 'audio/mpeg',
    'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes',
    ETag: object.httpEtag,
  });
  if (range) {
    headers.set('Content-Range', `bytes ${range.start}-${range.end}/${audio.bytes}`);
    headers.set('Content-Length', String(range.end - range.start + 1));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(audio.bytes));
  return new Response(object.body, { status: 200, headers });
});
