import type { Env } from '../types';
import { getEnvAdminEmails } from './auth';

export interface EmailSettingsRow {
  id: number;
  api_key: string;
  from_email: string;
  reply_to: string;
  enabled: number;
  enable_welcome: number;
  enable_password_reset: number;
  enable_chapter_updates: number;
  enable_admin_reports: number;
  updated_at: string;
}

export interface ResolvedEmailConfig {
  apiKey: string;
  apiKeySource: 'db' | 'env' | 'none';
  maskedKey: string;
  fromEmail: string;
  replyTo: string;
  enabled: boolean;
  enableWelcome: boolean;
  enablePasswordReset: boolean;
  enableChapterUpdates: boolean;
  enableAdminReports: boolean;
}

export interface EmailLogRow {
  id: string;
  email_type: string;
  recipient: string;
  subject: string;
  status: 'sent' | 'failed';
  provider_id: string;
  error_message: string;
  created_at: string;
}

let _emailTablesEnsured = false;

export async function ensureEmailTables(db: D1Database): Promise<void> {
  if (_emailTablesEnsured) return;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS email_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        api_key TEXT NOT NULL DEFAULT '',
        from_email TEXT NOT NULL DEFAULT 'Thế Giới Mới <onboarding@resend.dev>',
        reply_to TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1,
        enable_welcome INTEGER NOT NULL DEFAULT 1,
        enable_password_reset INTEGER NOT NULL DEFAULT 1,
        enable_chapter_updates INTEGER NOT NULL DEFAULT 1,
        enable_admin_reports INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO email_settings (
        id, from_email, enabled, enable_welcome, enable_password_reset, enable_chapter_updates, enable_admin_reports
      ) VALUES (1, 'Thế Giới Mới <onboarding@resend.dev>', 1, 1, 1, 1, 1)`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at INTEGER NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS email_logs (
        id TEXT PRIMARY KEY,
        email_type TEXT NOT NULL,
        recipient TEXT NOT NULL,
        subject TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
        provider_id TEXT NOT NULL DEFAULT '',
        error_message TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
  ]);
  _emailTablesEnsured = true;
}

function maskApiKey(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return 're_••••';
  return `${key.slice(0, 5)}••••••${key.slice(-4)}`;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function getEmailConfig(env: Env): Promise<ResolvedEmailConfig> {
  await ensureEmailTables(env.DB);
  const row = await env.DB.prepare('SELECT * FROM email_settings WHERE id = 1 LIMIT 1').first<EmailSettingsRow>();

  const dbKey = (row?.api_key || '').trim();
  const envKey = (env.RESEND_API_KEY || '').trim();
  const apiKey = dbKey || envKey;
  const apiKeySource: ResolvedEmailConfig['apiKeySource'] = dbKey ? 'db' : envKey ? 'env' : 'none';

  const fromEmail =
    (row?.from_email || '').trim() ||
    (env.RESEND_FROM_EMAIL || '').trim() ||
    'Thế Giới Mới <onboarding@resend.dev>';

  return {
    apiKey,
    apiKeySource,
    maskedKey: maskApiKey(apiKey),
    fromEmail,
    replyTo: (row?.reply_to || '').trim(),
    enabled: row ? Boolean(row.enabled) : true,
    enableWelcome: row ? Boolean(row.enable_welcome) : true,
    enablePasswordReset: row ? Boolean(row.enable_password_reset) : true,
    enableChapterUpdates: row ? Boolean(row.enable_chapter_updates) : true,
    enableAdminReports: row ? Boolean(row.enable_admin_reports) : true,
  };
}

export async function updateEmailConfig(
  db: D1Database,
  input: {
    newApiKey?: string;
    clearDbApiKey?: boolean;
    fromEmail: string;
    replyTo: string;
    enabled: boolean;
    enableWelcome: boolean;
    enablePasswordReset: boolean;
    enableChapterUpdates: boolean;
    enableAdminReports: boolean;
  }
): Promise<void> {
  await ensureEmailTables(db);
  const current = await db
    .prepare('SELECT api_key FROM email_settings WHERE id = 1 LIMIT 1')
    .first<{ api_key: string }>();

  let nextKey = current?.api_key || '';
  if (input.clearDbApiKey) {
    nextKey = '';
  } else if (input.newApiKey && input.newApiKey.trim().length > 0) {
    nextKey = input.newApiKey.trim();
  }

  const fromClean = input.fromEmail.trim() || 'Thế Giới Mới <onboarding@resend.dev>';
  await db
    .prepare(
      `UPDATE email_settings
       SET api_key = ?,
           from_email = ?,
           reply_to = ?,
           enabled = ?,
           enable_welcome = ?,
           enable_password_reset = ?,
           enable_chapter_updates = ?,
           enable_admin_reports = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    )
    .bind(
      nextKey,
      fromClean,
      input.replyTo.trim(),
      input.enabled ? 1 : 0,
      input.enableWelcome ? 1 : 0,
      input.enablePasswordReset ? 1 : 0,
      input.enableChapterUpdates ? 1 : 0,
      input.enableAdminReports ? 1 : 0
    )
    .run();
}

export async function getRecentEmailLogs(db: D1Database, limit = 15): Promise<EmailLogRow[]> {
  await ensureEmailTables(db);
  const res = await db
    .prepare('SELECT * FROM email_logs ORDER BY created_at DESC LIMIT ?')
    .bind(limit)
    .all<EmailLogRow>();
  return res.results || [];
}

async function writeEmailLog(
  db: D1Database,
  entry: {
    emailType: string;
    recipient: string;
    subject: string;
    status: 'sent' | 'failed';
    providerId?: string;
    errorMessage?: string;
  }
): Promise<void> {
  try {
    await ensureEmailTables(db);
    await db
      .prepare(
        `INSERT INTO email_logs (id, email_type, recipient, subject, status, provider_id, error_message)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `eml-${crypto.randomUUID().slice(0, 12)}`,
        entry.emailType,
        entry.recipient.slice(0, 180),
        entry.subject.slice(0, 200),
        entry.status,
        (entry.providerId || '').slice(0, 120),
        (entry.errorMessage || '').slice(0, 400)
      )
      .run();
  } catch {
    // Non-blocking logging
  }
}

export function buildOmniEmailHtml(opts: {
  appName?: string;
  appUrl?: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const appName = escapeHtml(opts.appName || 'Thế Giới Mới');
  const appUrl = opts.appUrl || 'https://thegioimoiomninovel.id.vn';
  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:24px 0 18px;">
           <a href="${escapeHtml(opts.ctaUrl)}"
              style="display:inline-block;padding:12px 24px;border-radius:10px;background:linear-gradient(135deg,#e5b869,#2dd4bf);background-color:#e5b869;color:#14110a;font-weight:700;text-decoration:none;font-size:15px;">
             ${escapeHtml(opts.ctaLabel)}
           </a>
         </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:24px 12px;background-color:#071014;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f3ecdc;">
  <div style="max-width:560px;margin:0 auto;background-color:#0f1e24;border:1px solid rgba(229,184,105,0.38);border-radius:16px;overflow:hidden;">
    <div style="padding:20px 24px;border-bottom:1px solid rgba(229,184,105,0.22);background-color:#0b181d;">
      <a href="${escapeHtml(appUrl)}" style="text-decoration:none;color:#e5b869;font-size:22px;font-weight:800;">
        界 ${appName}
      </a>
    </div>
    <div style="padding:24px;line-height:1.65;font-size:15px;color:#f3ecdc;">
      <h2 style="margin:0 0 14px;color:#e5b869;font-size:19px;">${escapeHtml(opts.heading)}</h2>
      ${opts.bodyHtml}
      ${ctaBlock}
      ${
        opts.footerNote
          ? `<p style="margin:18px 0 0;font-size:13px;color:#9eb3b8;">${escapeHtml(opts.footerNote)}</p>`
          : ''
      }
    </div>
    <div style="padding:14px 24px;border-top:1px solid rgba(229,184,105,0.18);background-color:#0b181d;font-size:12px;color:#9eb3b8;">
      Email tự động từ nền tảng đọc &amp; sáng tác tiểu thuyết <a href="${escapeHtml(appUrl)}" style="color:#2dd4bf;text-decoration:none;">${appName}</a>.
    </div>
  </div>
</body>
</html>`;
}

export async function sendResendEmail(
  env: Env,
  payload: {
    emailType: string;
    to: string | string[];
    subject: string;
    html: string;
    text?: string;
    bypassEnableCheck?: boolean;
  }
): Promise<{ ok: boolean; id?: string; error?: string }> {
  const cfg = await getEmailConfig(env);
  const recipients = Array.isArray(payload.to) ? payload.to.filter(Boolean) : [payload.to].filter(Boolean);
  if (recipients.length === 0) {
    return { ok: false, error: 'Không có địa chỉ email người nhận.' };
  }

  if (!cfg.apiKey) {
    return { ok: false, error: 'Chưa cấu hình RESEND_API_KEY.' };
  }
  if (!cfg.enabled && !payload.bypassEnableCheck) {
    return { ok: false, error: 'Dịch vụ gửi email đang tạm tắt trong cấu hình Admin.' };
  }

  const body: Record<string, unknown> = {
    from: cfg.fromEmail,
    to: recipients,
    subject: payload.subject,
    html: payload.html,
  };
  if (payload.text) body.text = payload.text;
  if (cfg.replyTo) body.reply_to = cfg.replyTo;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok) {
      const errMsg = data?.message || `Resend HTTP ${res.status}`;
      await writeEmailLog(env.DB, {
        emailType: payload.emailType,
        recipient: recipients.join(', '),
        subject: payload.subject,
        status: 'failed',
        errorMessage: errMsg,
      });
      return { ok: false, error: errMsg };
    }

    await writeEmailLog(env.DB, {
      emailType: payload.emailType,
      recipient: recipients.join(', '),
      subject: payload.subject,
      status: 'sent',
      providerId: data.id || '',
    });
    return { ok: true, id: data.id };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Lỗi kết nối tới API Resend.';
    await writeEmailLog(env.DB, {
      emailType: payload.emailType,
      recipient: recipients.join(', '),
      subject: payload.subject,
      status: 'failed',
      errorMessage: errMsg,
    });
    return { ok: false, error: errMsg };
  }
}

// --- PASSWORD RESET TOKEN HELPERS ---
async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function createAndSendPasswordResetEmail(
  env: Env,
  emailRaw: string
): Promise<{ ok: boolean; userNotice: string }> {
  const cfg = await getEmailConfig(env);
  if (!cfg.apiKey || !cfg.enabled || !cfg.enablePasswordReset) {
    return {
      ok: false,
      userNotice: 'Hệ thống gửi email đặt lại mật khẩu hiện chưa được kích hoạt bởi Quản trị viên.',
    };
  }

  const email = emailRaw.trim().toLowerCase();
  const user = await env.DB.prepare(
    'SELECT id, email, display_name, is_banned FROM users WHERE email = ? LIMIT 1'
  )
    .bind(email)
    .first<{ id: string; email: string; display_name: string; is_banned: number }>();

  // Always return a generic safe notice if account doesn't exist to prevent email enumeration
  const genericNotice =
    'Nếu địa chỉ email này đã đăng ký trên hệ thống, liên kết đặt lại mật khẩu đã được gửi vào hộp thư của bạn (hiệu lực 30 phút).';
  if (!user || user.is_banned) {
    return { ok: true, userNotice: genericNotice };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  // Rate limit: max 3 reset emails per 15 minutes per email
  const recentCnt = await env.DB.prepare(
    'SELECT COUNT(*) AS cnt FROM password_reset_tokens WHERE email = ? AND created_at > ?'
  )
    .bind(email, nowSec - 900)
    .first<{ cnt: number }>();

  if ((recentCnt?.cnt || 0) >= 3) {
    return {
      ok: false,
      userNotice: 'Bạn đã yêu cầu đặt lại mật khẩu quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.',
    };
  }

  const rawBytes = crypto.getRandomValues(new Uint8Array(24));
  const rawToken = Array.from(rawBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = nowSec + 30 * 60; // 30 minutes

  await env.DB.prepare(
    `INSERT INTO password_reset_tokens (id, user_id, email, token_hash, expires_at, used, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  )
    .bind(`pwr-${crypto.randomUUID().slice(0, 12)}`, user.id, user.email, tokenHash, expiresAt, nowSec)
    .run();

  const appUrl = (env.APP_URL || 'https://thegioimoiomninovel.id.vn').replace(/\/$/, '');
  const appName = env.APP_NAME || 'Thế Giới Mới';
  const resetLink = `${appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  const html = buildOmniEmailHtml({
    appName,
    appUrl,
    heading: 'Đặt lại mật khẩu tài khoản của bạn',
    bodyHtml: `
      <p>Xin chào <strong>${escapeHtml(user.display_name)}</strong>,</p>
      <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản <strong>${escapeHtml(user.email)}</strong> tại ${escapeHtml(appName)}.</p>
      <p>Bấm vào nút bên dưới để tạo mật khẩu mới (liên kết có hiệu lực trong vòng <strong>30 phút</strong>):</p>
    `,
    ctaLabel: '🔑 Đặt lại mật khẩu ngay',
    ctaUrl: resetLink,
    footerNote: 'Nếu bạn không yêu cầu thao tác này, vui lòng bỏ qua email này — tài khoản của bạn vẫn an toàn.',
  });

  const sent = await sendResendEmail(env, {
    emailType: 'password_reset',
    to: user.email,
    subject: `[${appName}] Đặt lại mật khẩu đăng nhập`,
    html,
  });

  if (!sent.ok) {
    return {
      ok: false,
      userNotice: 'Không thể gửi email lúc này. Vui lòng thử lại sau hoặc đăng nhập trực tiếp bằng Google Gmail.',
    };
  }
  return { ok: true, userNotice: genericNotice };
}

export async function verifyPasswordResetToken(
  db: D1Database,
  rawToken: string
): Promise<{ id: string; user_id: string; email: string } | null> {
  if (!rawToken || rawToken.length < 20) return null;
  await ensureEmailTables(db);
  const tokenHash = await sha256Hex(rawToken.trim());
  const nowSec = Math.floor(Date.now() / 1000);

  const row = await db
    .prepare(
      `SELECT id, user_id, email
       FROM password_reset_tokens
       WHERE token_hash = ? AND used = 0 AND expires_at > ?
       LIMIT 1`
    )
    .bind(tokenHash, nowSec)
    .first<{ id: string; user_id: string; email: string }>();

  return row || null;
}

export async function markPasswordResetTokenUsed(db: D1Database, tokenId: string, userId: string): Promise<void> {
  await ensureEmailTables(db);
  await db.batch([
    db.prepare('UPDATE password_reset_tokens SET used = 1 WHERE id = ?').bind(tokenId),
    db.prepare('UPDATE password_reset_tokens SET used = 1 WHERE user_id = ? AND used = 0').bind(userId),
  ]);
}

// --- TRANSACTIONAL EMAILS: WELCOME, NEW CHAPTER & ADMIN DMCA REPORT ---
export async function sendWelcomeEmailIfEnabled(
  env: Env,
  user: { email: string; displayName: string }
): Promise<void> {
  const cfg = await getEmailConfig(env);
  if (!cfg.apiKey || !cfg.enabled || !cfg.enableWelcome) return;

  const appUrl = (env.APP_URL || 'https://thegioimoiomninovel.id.vn').replace(/\/$/, '');
  const appName = env.APP_NAME || 'Thế Giới Mới';

  const html = buildOmniEmailHtml({
    appName,
    appUrl,
    heading: `Chào mừng đạo hữu gia nhập ${appName}!`,
    bodyHtml: `
      <p>Xin chào <strong>${escapeHtml(user.displayName)}</strong>,</p>
      <p>Tài khoản của bạn trên <strong>${escapeHtml(appName)}</strong> đã được kích hoạt thành công.</p>
      <ul style="padding-left:18px;color:#f3ecdc;">
        <li>Lưu truyện vào <strong>Tủ sách</strong> &amp; lập <strong>Bộ sưu tập</strong> cá nhân</li>
        <li>Theo dõi truyện yêu thích để nhận thông báo ngay khi có chương mới</li>
        <li>Đăng truyện sáng tác hoặc truyện Convert tại <strong>Studio</strong></li>
      </ul>
    `,
    ctaLabel: '📚 Khám phá Kho Truyện ngay',
    ctaUrl: `${appUrl}/browse`,
  });

  await sendResendEmail(env, {
    emailType: 'welcome',
    to: user.email,
    subject: `Chào mừng bạn đến với ${appName}!`,
    html,
  });
}

export async function sendNewChapterFollowerEmailsIfEnabled(
  env: Env,
  info: {
    storyId: string;
    storySlug: string;
    storyTitle: string;
    chapterNumber: number;
    chapterTitle: string;
  }
): Promise<void> {
  const cfg = await getEmailConfig(env);
  if (!cfg.apiKey || !cfg.enabled || !cfg.enableChapterUpdates) return;

  const followers = await env.DB.prepare(
    `SELECT DISTINCT u.email, u.display_name
     FROM follows f
     JOIN users u ON u.id = f.user_id
     WHERE f.target_type = 'story'
       AND f.target_id = ?
       AND f.notify_updates = 1
       AND u.is_banned = 0
     LIMIT 100`
  )
    .bind(info.storyId)
    .all<{ email: string; display_name: string }>();

  const list = (followers.results || []).filter((r) => r.email && r.email.includes('@'));
  if (list.length === 0) return;

  const appUrl = (env.APP_URL || 'https://thegioimoiomninovel.id.vn').replace(/\/$/, '');
  const appName = env.APP_NAME || 'Thế Giới Mới';
  const chapterUrl = `${appUrl}/story/${info.storySlug}/chapter/${info.chapterNumber}`;
  const subject = `[Chương mới] ${info.storyTitle} — Chương ${info.chapterNumber}: ${info.chapterTitle}`;

  // Use Resend Batch API (up to 100 individualized emails in 1 HTTP call, so recipients never see each other's emails)
  const batchPayload = list.map((f) => {
    const item: Record<string, unknown> = {
      from: cfg.fromEmail,
      to: [f.email],
      subject,
      html: buildOmniEmailHtml({
        appName,
        appUrl,
        heading: `${info.storyTitle} vừa ra chương mới!`,
        bodyHtml: `
          <p>Xin chào <strong>${escapeHtml(f.display_name)}</strong>,</p>
          <p>Bộ truyện bạn đang theo dõi vừa cập nhật chương mới:</p>
          <p style="padding:12px 14px;border-left:3px solid #e5b869;background:#0b181d;border-radius:0 8px 8px 0;">
            <strong>Chương ${info.chapterNumber}: ${escapeHtml(info.chapterTitle)}</strong>
          </p>
        `,
        ctaLabel: '📖 Đọc chương mới ngay',
        ctaUrl: chapterUrl,
        footerNote: 'Bạn nhận được email này vì đang bật Theo dõi truyện. Bạn có thể tắt nhận mail từng truyện trong Tủ sách (/library).',
      }),
    };
    if (cfg.replyTo) item.reply_to = cfg.replyTo;
    return item;
  });

  try {
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(batchPayload),
    });
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    await writeEmailLog(env.DB, {
      emailType: 'new_chapter_batch',
      recipient: `${list.length} độc giả theo dõi (${info.storySlug})`,
      subject,
      status: res.ok ? 'sent' : 'failed',
      providerId: res.ok ? `batch:${list.length}` : '',
      errorMessage: res.ok ? '' : data?.message || `Resend Batch HTTP ${res.status}`,
    });
  } catch (err) {
    await writeEmailLog(env.DB, {
      emailType: 'new_chapter_batch',
      recipient: `${list.length} độc giả theo dõi (${info.storySlug})`,
      subject,
      status: 'failed',
      errorMessage: err instanceof Error ? err.message : 'Lỗi kết nối Resend Batch API.',
    });
  }
}

export async function sendAdminReportEmailIfEnabled(
  env: Env,
  report: { targetType: string; targetId: string; reason: string; reporterEmail?: string | null }
): Promise<void> {
  const cfg = await getEmailConfig(env);
  if (!cfg.apiKey || !cfg.enabled || !cfg.enableAdminReports) return;

  const adminSet = getEnvAdminEmails(env);
  const dbAdmins = await env.DB.prepare(
    "SELECT email FROM users WHERE role IN ('admin','super_admin') AND is_banned = 0 LIMIT 10"
  ).all<{ email: string }>();
  for (const r of dbAdmins.results || []) {
    if (r.email && r.email.includes('@')) adminSet.add(r.email.trim().toLowerCase());
  }

  const recipients = Array.from(adminSet);
  if (recipients.length === 0) return;

  const appUrl = (env.APP_URL || 'https://thegioimoiomninovel.id.vn').replace(/\/$/, '');
  const appName = env.APP_NAME || 'Thế Giới Mới';

  const html = buildOmniEmailHtml({
    appName,
    appUrl,
    heading: `🛡 Báo cáo Vi phạm / DMCA mới (${report.targetType})`,
    bodyHtml: `
      <p>Hệ thống vừa ghi nhận một báo cáo nội dung cần kiểm duyệt:</p>
      <ul style="padding-left:18px;">
        <li><strong>Đối tượng:</strong> [${escapeHtml(report.targetType)}] ${escapeHtml(report.targetId)}</li>
        <li><strong>Người gửi:</strong> ${escapeHtml(report.reporterEmail || 'Khách ẩn danh')}</li>
      </ul>
      <p style="padding:12px 14px;border-left:3px solid #f43f5e;background:#0b181d;border-radius:0 8px 8px 0;white-space:pre-line;">
        ${escapeHtml(report.reason)}
      </p>
    `,
    ctaLabel: '🛡 Mở Bảng Quản Trị Admin',
    ctaUrl: `${appUrl}/admin#moderation`,
  });

  await sendResendEmail(env, {
    emailType: 'admin_report',
    to: recipients,
    subject: `[${appName} Admin] Báo cáo vi phạm / DMCA mới`,
    html,
  });
}
