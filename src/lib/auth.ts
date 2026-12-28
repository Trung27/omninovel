import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppVariables, Env, SessionUser, UserRole } from '../types';
import { ensureUniqueInitialCreatorName } from './social-service';

const SESSION_COOKIE = 'omninovel_session';
const encoder = new TextEncoder();

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function getEnvAdminEmails(env: Env): Set<string> {
  const raw = env.ADMIN_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((e) => normalizeEmail(e))
      .filter((e) => e.includes('@'))
  );
}

/**
 * Resolves the effective role for an email using BOTH:
 * 1) ADMIN_EMAILS environment variable (always super_admin)
 * 2) admin_whitelist SQL table (managed dynamically in Admin Panel)
 */
export async function resolveWhitelistedRole(env: Env, email: string): Promise<UserRole | null> {
  const normalized = normalizeEmail(email);
  if (getEnvAdminEmails(env).has(normalized)) {
    return 'super_admin';
  }
  const row = await env.DB.prepare(
    'SELECT role FROM admin_whitelist WHERE email = ? LIMIT 1'
  )
    .bind(normalized)
    .first<{ role: UserRole }>();
  return row ? row.role : null;
}

export function isAdminRole(role?: UserRole | null): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isStaffRole(role?: UserRole | null): boolean {
  return role === 'moderator' || role === 'admin' || role === 'super_admin';
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hmacSign(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  return toBase64Url(new Uint8Array(sig));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const baseKey = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    baseKey,
    256
  );
  return `${toBase64Url(salt)}.${toBase64Url(new Uint8Array(derived))}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored || !stored.includes('.')) return false;
  const [saltB64, hashB64] = stored.split('.');
  const salt = fromBase64Url(saltB64);
  const baseKey = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    baseKey,
    256
  );
  return toBase64Url(new Uint8Array(derived)) === hashB64;
}

function getSecret(env: Env): string {
  return env.SESSION_SECRET || 'dev-only-insecure-secret-set-SESSION_SECRET';
}

export async function createSessionCookie(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  user: SessionUser
): Promise<void> {
  let sessionVersion = Math.max(1, Math.floor(Number(user.session_version) || 1));
  if (!user.session_version) {
    const row = await c.env.DB.prepare(
      'SELECT COALESCE(session_version, 1) AS session_version FROM users WHERE id = ? LIMIT 1'
    )
      .bind(user.id)
      .first<{ session_version: number }>()
      .catch(() => null);
    sessionVersion = Math.max(1, Math.floor(Number(row?.session_version) || 1));
  }
  const payload = {
    uid: user.id,
    v: sessionVersion,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14, // 14 days
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await hmacSign(getSecret(c.env), body);
  setCookie(c, SESSION_COOKIE, `${body}.${sig}`, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: (c.env.APP_URL || '').startsWith('https://'),
    path: '/',
    maxAge: 60 * 60 * 24 * 14,
  });
}

export function clearSessionCookie(c: Context<{ Bindings: Env; Variables: AppVariables }>): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

export async function getSessionUser(
  c: Context<{ Bindings: Env; Variables: AppVariables }>
): Promise<SessionUser | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = await hmacSign(getSecret(c.env), body);
  if (sig !== expected) return null;

  try {
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as {
      uid: string;
      v?: number;
      exp: number;
    };
    if (!decoded.uid || decoded.exp < Math.floor(Date.now() / 1000)) return null;

    let user = await c.env.DB.prepare(
      `SELECT id, email, username, display_name, role, avatar_url, is_banned,
              COALESCE(session_version, 1) AS session_version, deleted_at
       FROM users WHERE id = ? LIMIT 1`
    )
      .bind(decoded.uid)
      .first<SessionUser & { is_banned: number; deleted_at?: string | null }>()
      .catch(() => null);
    if (!user) {
      user = await c.env.DB.prepare(
        'SELECT id, email, username, display_name, role, avatar_url, is_banned FROM users WHERE id = ? LIMIT 1'
      )
        .bind(decoded.uid)
        .first<SessionUser & { is_banned: number }>();
    }

    if (!user || user.is_banned || user.deleted_at) return null;
    const currentVersion = Math.max(1, Math.floor(Number(user.session_version) || 1));
    const cookieVersion = Math.max(1, Math.floor(Number(decoded.v) || 1));
    if (cookieVersion !== currentVersion) return null;

    // Live check against ADMIN_EMAILS & admin_whitelist so newly added Gmail admins take effect immediately
    const whitelistedRole = await resolveWhitelistedRole(c.env, user.email);
    if (whitelistedRole && user.role !== whitelistedRole && user.role !== 'super_admin') {
      await c.env.DB.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(whitelistedRole, user.id)
        .run();
      user.role = whitelistedRole;
    }

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      display_name: user.display_name,
      role: user.role,
      avatar_url: user.avatar_url,
      session_version: currentVersion,
    };
  } catch {
    return null;
  }
}

export async function upsertGoogleUser(
  env: Env,
  profile: { email: string; sub?: string; name?: string; picture?: string }
): Promise<SessionUser> {
  const email = normalizeEmail(profile.email);
  const sub = profile.sub?.trim() || null;
  const whitelistedRole = await resolveWhitelistedRole(env, email);
  const existing = await env.DB.prepare(
    `SELECT id, email, username, display_name, role, avatar_url, is_banned
     FROM users
     WHERE (google_sub IS NOT NULL AND google_sub = ?) OR email = ?
     ORDER BY CASE WHEN email = ? THEN 0 ELSE 1 END
     LIMIT 1`
  )
    .bind(sub || '', email, email)
    .first<SessionUser & { is_banned: number }>();

  if (existing) {
    if (existing.is_banned) {
      throw new Error('Tài khoản của bạn đã bị khóa trên hệ thống.');
    }
    const nextRole: UserRole =
      whitelistedRole === 'super_admin'
        ? 'super_admin'
        : whitelistedRole && !isAdminRole(existing.role)
          ? whitelistedRole
          : existing.role;
    await env.DB.prepare(
      `UPDATE users
       SET google_sub = COALESCE(google_sub, ?),
           avatar_url = COALESCE(avatar_url, ?),
           role = ?,
           is_verified = 1,
           updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(sub, profile.picture || null, nextRole, existing.id)
      .run();
    return {
      id: existing.id,
      email: existing.email,
      username: existing.username,
      display_name: existing.display_name,
      role: nextRole,
      avatar_url: existing.avatar_url || profile.picture || null,
    };
  }

  const id = `usr-${crypto.randomUUID().slice(0, 12)}`;
  const baseUsername = email
    .split('@')[0]
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 20);
  const username = `${baseUsername || 'reader'}_${crypto.randomUUID().slice(0, 4)}`;
  const rawDisplayName = (profile.name || baseUsername || 'Độc Giả').trim();
  const displayName = await ensureUniqueInitialCreatorName(env.DB, id, rawDisplayName);
  const role: UserRole = whitelistedRole || 'author';

  await env.DB.prepare(
    `INSERT INTO users (id, email, username, display_name, google_sub, avatar_url, role, is_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  )
    .bind(id, email, username, displayName, profile.sub || null, profile.picture || null, role)
    .run();

  // Automatically create default Pseud (AO3 pen name)
  await env.DB.prepare(
    'INSERT OR IGNORE INTO pseuds (id, user_id, name, is_default) VALUES (?, ?, ?, 1)'
  )
    .bind(`psd-${crypto.randomUUID().slice(0, 10)}`, id, displayName)
    .run();

  return {
    id,
    email,
    username,
    display_name: displayName,
    role,
    avatar_url: profile.picture || null,
  };
}
