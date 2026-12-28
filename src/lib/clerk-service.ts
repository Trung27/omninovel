import type { Env, SessionUser, UserRole } from '../types';
import { isAdminRole, normalizeEmail, resolveWhitelistedRole } from './auth';
import { ensureUniqueInitialCreatorName } from './social-service';

export interface ClerkSettingsRow {
  id: number;
  publishable_key: string;
  secret_key: string;
  enabled: number;
  keep_legacy_form: number;
  updated_at: string;
}

export interface ResolvedClerkConfig {
  publishableKey: string;
  secretKey: string;
  frontendApi: string;
  keySource: 'db' | 'env' | 'none';
  maskedPublishableKey: string;
  maskedSecretKey: string;
  enabled: boolean;
  keepLegacyForm: boolean;
  isReady: boolean;
}

interface ClerkJwk extends JsonWebKey {
  kid?: string;
}

interface ClerkApiUser {
  id: string;
  username?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  image_url?: string | null;
  banned?: boolean;
  locked?: boolean;
  primary_email_address_id?: string | null;
  email_addresses?: {
    id: string;
    email_address: string;
    verification?: { status?: string } | null;
  }[];
}

interface ClerkApiSignUpExternalAccount {
  provider?: string | null;
  provider_user_id?: string | null;
  email_address?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  image_url?: string | null;
  username?: string | null;
  verification?: { status?: string } | null;
}

interface ClerkApiSignUp {
  id: string;
  status?: string;
  email_address?: string | null;
  username?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  created_user_id?: string | null;
  abandon_at?: number | null;
  external_account?: ClerkApiSignUpExternalAccount | null;
  external_account_verification?: { status?: string } | null;
  verifications?: {
    email_address?: { status?: string } | null;
    external_account?: { status?: string; email_address?: string | null } | null;
  } | null;
}

let _clerkTablesEnsured = false;
let _clerkConfigCache: { expiresAt: number; value: ResolvedClerkConfig } | null = null;
let _jwksCache: { cacheKey: string; fetchedAt: number; keys: ClerkJwk[] } | null = null;

export async function ensureClerkTables(db: D1Database): Promise<void> {
  if (_clerkTablesEnsured) return;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS clerk_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        publishable_key TEXT NOT NULL DEFAULT '',
        secret_key TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1,
        keep_legacy_form INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO clerk_settings (
        id, publishable_key, secret_key, enabled, keep_legacy_form
      ) VALUES (1, '', '', 1, 1)`
    ),
  ]);
  // Safely ensure clerk_id column exists even if migration hasn't run yet
  try {
    await db.prepare('SELECT clerk_id FROM users LIMIT 1').first();
  } catch {
    try {
      await db.prepare('ALTER TABLE users ADD COLUMN clerk_id TEXT').run();
    } catch {}
  }
  _clerkTablesEnsured = true;
}

function fromBase64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeBase64UrlString(str: string): string {
  return new TextDecoder().decode(fromBase64UrlToBytes(str));
}

/**
 * Decodes Clerk's `pk_test_...` / `pk_live_...` publishable key into its Frontend API domain
 * (e.g. `fitting-pegasus-12.clerk.accounts.dev`).
 */
export function decodeClerkPublishableKey(pkRaw: string): string | null {
  const pk = (pkRaw || '').trim();
  const match = pk.match(/^pk_(?:test|live)_([A-Za-z0-9+/=_-]+)$/);
  if (!match) return null;
  try {
    const decoded = decodeBase64UrlString(match[1]).trim();
    if (!decoded.endsWith('$')) return null;
    const host = decoded.slice(0, -1).trim();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 12) return `${key.slice(0, 5)}••••`;
  return `${key.slice(0, 10)}••••••${key.slice(-4)}`;
}

export async function getClerkConfig(env: Env): Promise<ResolvedClerkConfig> {
  if (_clerkConfigCache && Date.now() < _clerkConfigCache.expiresAt) {
    return _clerkConfigCache.value;
  }
  await ensureClerkTables(env.DB);
  const row = await env.DB.prepare('SELECT * FROM clerk_settings WHERE id = 1 LIMIT 1').first<ClerkSettingsRow>();

  const dbPk = (row?.publishable_key || '').trim();
  const dbSk = (row?.secret_key || '').trim();
  const envPk = (env.CLERK_PUBLISHABLE_KEY || '').trim();
  const envSk = (env.CLERK_SECRET_KEY || '').trim();

  const publishableKey = dbPk || envPk;
  const secretKey = dbSk || envSk;
  const keySource: ResolvedClerkConfig['keySource'] =
    dbPk || dbSk ? 'db' : envPk || envSk ? 'env' : 'none';

  const frontendApi = decodeClerkPublishableKey(publishableKey) || '';
  const enabled = row ? Boolean(row.enabled) : true;
  const keepLegacyForm = row ? Boolean(row.keep_legacy_form) : true;
  const isReady = Boolean(enabled && publishableKey && secretKey && frontendApi);

  const resolved: ResolvedClerkConfig = {
    publishableKey,
    secretKey,
    frontendApi,
    keySource,
    maskedPublishableKey: maskKey(publishableKey),
    maskedSecretKey: maskKey(secretKey),
    enabled,
    keepLegacyForm,
    isReady,
  };
  _clerkConfigCache = { expiresAt: Date.now() + 60_000, value: resolved };
  return resolved;
}

export async function updateClerkConfig(
  db: D1Database,
  input: {
    newPublishableKey?: string;
    newSecretKey?: string;
    clearDbKeys?: boolean;
    enabled: boolean;
    keepLegacyForm: boolean;
  }
): Promise<{ ok: boolean; error?: string }> {
  await ensureClerkTables(db);
  const current = await db
    .prepare('SELECT publishable_key, secret_key FROM clerk_settings WHERE id = 1 LIMIT 1')
    .first<{ publishable_key: string; secret_key: string }>();

  let nextPk = current?.publishable_key || '';
  let nextSk = current?.secret_key || '';

  if (input.clearDbKeys) {
    nextPk = '';
    nextSk = '';
  } else {
    if (input.newPublishableKey && input.newPublishableKey.trim().length > 0) {
      const candidatePk = input.newPublishableKey.trim();
      if (!decodeClerkPublishableKey(candidatePk)) {
        return {
          ok: false,
          error:
            'CLERK_PUBLISHABLE_KEY không hợp lệ. Mã chuẩn phải bắt đầu bằng pk_test_... hoặc pk_live_...',
        };
      }
      nextPk = candidatePk;
    }
    if (input.newSecretKey && input.newSecretKey.trim().length > 0) {
      const candidateSk = input.newSecretKey.trim();
      if (!/^sk_(?:test|live)_[A-Za-z0-9]+/.test(candidateSk)) {
        return {
          ok: false,
          error: 'CLERK_SECRET_KEY không hợp lệ. Mã chuẩn phải bắt đầu bằng sk_test_... hoặc sk_live_...',
        };
      }
      nextSk = candidateSk;
    }
  }

  await db
    .prepare(
      `UPDATE clerk_settings
       SET publishable_key = ?,
           secret_key = ?,
           enabled = ?,
           keep_legacy_form = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    )
    .bind(nextPk, nextSk, input.enabled ? 1 : 0, input.keepLegacyForm ? 1 : 0)
    .run();

  _jwksCache = null;
  _clerkConfigCache = null;
  return { ok: true };
}

async function fetchClerkJwks(secretKey: string, forceRefresh = false): Promise<ClerkJwk[]> {
  const cacheKey = secretKey.slice(-10);
  if (!forceRefresh && _jwksCache && _jwksCache.cacheKey === cacheKey && Date.now() - _jwksCache.fetchedAt < 3600_000) {
    return _jwksCache.keys;
  }

  const res = await fetch('https://api.clerk.com/v1/jwks', {
    headers: {
      Authorization: `Bearer ${secretKey}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Không thể tải JWKS từ Clerk (HTTP ${res.status}). Kiểm tra lại CLERK_SECRET_KEY.`);
  }
  const data = (await res.json()) as { keys?: ClerkJwk[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  if (keys.length === 0) {
    throw new Error('Clerk JWKS không trả về khóa công khai nào.');
  }
  _jwksCache = { cacheKey, fetchedAt: Date.now(), keys };
  return keys;
}

export async function verifyClerkSessionToken(
  token: string,
  secretKey: string
): Promise<{ clerkUserId: string }> {
  const parts = (token || '').trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Token phiên Clerk không đúng định dạng JWT.');
  }
  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string; kid?: string };
  let payload: { sub?: string; exp?: number; nbf?: number };
  try {
    header = JSON.parse(decodeBase64UrlString(headerB64));
    payload = JSON.parse(decodeBase64UrlString(payloadB64));
  } catch {
    throw new Error('Không thể giải mã nội dung JWT từ Clerk.');
  }

  if (header.alg !== 'RS256') {
    throw new Error('Thuật toán chữ ký JWT không hợp lệ.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.sub) {
    throw new Error('Token Clerk thiếu định danh người dùng (sub).');
  }
  if (typeof payload.exp === 'number' && payload.exp + 60 < nowSec) {
    throw new Error('Phiên đăng nhập Clerk đã hết hạn, vui lòng thử lại.');
  }
  if (typeof payload.nbf === 'number' && payload.nbf - 60 > nowSec) {
    throw new Error('Phiên đăng nhập Clerk chưa tới thời điểm hiệu lực.');
  }

  let keys = await fetchClerkJwks(secretKey, false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchClerkJwks(secretKey, true);
    jwk = keys.find((k) => k.kid === header.kid) || keys[0];
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signedBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const sigBytes = fromBase64UrlToBytes(sigB64);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    sigBytes as unknown as BufferSource,
    signedBytes
  );
  if (!valid) {
    throw new Error('Chữ ký số JWT của Clerk không khớp.');
  }

  return { clerkUserId: payload.sub };
}

export async function fetchClerkUserById(clerkUserId: string, secretKey: string): Promise<ClerkApiUser> {
  const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkUserId)}`, {
    headers: {
      Authorization: `Bearer ${secretKey}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Không thể đọc hồ sơ người dùng từ Clerk Backend API (HTTP ${res.status}).`);
  }
  return (await res.json()) as ClerkApiUser;
}

export async function exchangeClerkTokenForOmniUser(
  env: Env,
  token: string
): Promise<{ user: SessionUser; isNewUser: boolean }> {
  const cfg = await getClerkConfig(env);
  if (!cfg.isReady) {
    throw new Error('Dịch vụ xác thực Clerk chưa được bật hoặc thiếu API Key.');
  }

  const { clerkUserId } = await verifyClerkSessionToken(token, cfg.secretKey);
  const clerkProfile = await fetchClerkUserById(clerkUserId, cfg.secretKey);

  if (clerkProfile.banned || clerkProfile.locked) {
    throw new Error('Tài khoản này đang bị khóa trên hệ thống Clerk.');
  }

  const emails = Array.isArray(clerkProfile.email_addresses) ? clerkProfile.email_addresses : [];
  const primaryEmailObj =
    emails.find((e) => e.id === clerkProfile.primary_email_address_id) ||
    emails.find((e) => e.verification?.status === 'verified') ||
    emails[0];

  const fallbackEmail = `${clerkUserId.toLowerCase().replace(/[^a-z0-9_]/g, '')}@clerk.thegioimoiomninovel.id.vn`;
  const email = primaryEmailObj?.email_address
    ? normalizeEmail(primaryEmailObj.email_address)
    : fallbackEmail;
  const fullName = [clerkProfile.first_name, clerkProfile.last_name].filter(Boolean).join(' ').trim();
  const displayName = (
    fullName ||
    clerkProfile.username ||
    (primaryEmailObj?.email_address ? email.split('@')[0] : 'Độc Giả Mới') ||
    'Độc Giả'
  ).trim();
  const avatarUrl = clerkProfile.image_url || null;

  const whitelistedRole = primaryEmailObj?.email_address ? await resolveWhitelistedRole(env, email) : null;

  const existing = await env.DB.prepare(
    `SELECT id, email, username, display_name, role, avatar_url, is_banned
     FROM users
     WHERE clerk_id = ? OR email = ?
     ORDER BY CASE WHEN clerk_id = ? THEN 0 ELSE 1 END
     LIMIT 1`
  )
    .bind(clerkUserId, email, clerkUserId)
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

    const nextAvatar = existing.avatar_url || avatarUrl;
    await env.DB.prepare(
      `UPDATE users
       SET clerk_id = ?,
           avatar_url = COALESCE(avatar_url, ?),
           role = ?,
           is_verified = 1,
           updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(clerkUserId, avatarUrl, nextRole, existing.id)
      .run();

    return {
      user: {
        id: existing.id,
        email: existing.email,
        username: existing.username,
        display_name: existing.display_name,
        role: nextRole,
        avatar_url: nextAvatar,
      },
      isNewUser: false,
    };
  }

  // Brand-new account -> create in D1 + default Pseud
  const id = `usr-${crypto.randomUUID().slice(0, 12)}`;
  const rawBase = (clerkProfile.username || email.split('@')[0] || 'reader')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 20);
  const username = `${rawBase || 'reader'}_${crypto.randomUUID().slice(0, 4)}`;
  const role: UserRole = whitelistedRole || 'author';
  const uniqueDisplayName = await ensureUniqueInitialCreatorName(env.DB, id, displayName);

  await env.DB.prepare(
    `INSERT INTO users (id, email, username, display_name, clerk_id, avatar_url, role, is_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  )
    .bind(id, email, username, uniqueDisplayName, clerkUserId, avatarUrl, role)
    .run();

  await env.DB.prepare('INSERT OR IGNORE INTO pseuds (id, user_id, name, is_default) VALUES (?, ?, ?, 1)')
    .bind(`psd-${crypto.randomUUID().slice(0, 10)}`, id, uniqueDisplayName)
    .run();

  return {
    user: {
      id,
      email,
      username,
      display_name: uniqueDisplayName,
      role,
      avatar_url: avatarUrl,
    },
    isNewUser: true,
  };
}

/**
 * Completes OmniNovel login when Clerk OAuth / Email OTP has ALREADY verified the user's email
 * on Clerk's servers (`GET /v1/sign_ups/:id`), even if Clerk's client UI paused at
 * `missing_requirements` due to extra optional/SMS fields like `phone_number`.
 */
export async function exchangeClerkVerifiedSignUpForOmniUser(
  env: Env,
  signUpIdRaw: string
): Promise<{ user: SessionUser; isNewUser: boolean }> {
  const cfg = await getClerkConfig(env);
  if (!cfg.isReady) {
    throw new Error('Dịch vụ xác thực Clerk chưa được bật hoặc thiếu API Key.');
  }

  const signUpId = (signUpIdRaw || '').trim();
  if (!/^sua?_[A-Za-z0-9]+$/.test(signUpId)) {
    throw new Error('Mã đăng ký Clerk không hợp lệ.');
  }

  const res = await fetch(`https://api.clerk.com/v1/sign_ups/${encodeURIComponent(signUpId)}`, {
    headers: {
      Authorization: `Bearer ${cfg.secretKey}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Không tìm thấy phiên xác thực đăng ký từ Clerk (HTTP ${res.status}).`);
  }

  const signUp = (await res.json()) as ClerkApiSignUp;
  if (signUp.abandon_at) {
    const abandonMs = signUp.abandon_at < 1e12 ? signUp.abandon_at * 1000 : signUp.abandon_at;
    if (abandonMs < Date.now() - 60_000) {
      throw new Error('Phiên xác thực Clerk đã hết hạn, vui lòng đăng nhập lại.');
    }
  }

  const emailVerified = signUp.verifications?.email_address?.status === 'verified';
  const oauthVerified =
    signUp.verifications?.external_account?.status === 'verified' ||
    signUp.external_account_verification?.status === 'verified' ||
    signUp.external_account?.verification?.status === 'verified';

  if (!emailVerified && !oauthVerified && signUp.status !== 'complete') {
    throw new Error('Email hoặc tài khoản mạng xã hội chưa hoàn tất bước xác minh trên Clerk.');
  }

  // If Clerk already finalized a permanent user_..., hydrate profile from Users API when possible.
  let createdProfile: ClerkApiUser | null = null;
  if (signUp.created_user_id && /^user_[A-Za-z0-9]+$/.test(signUp.created_user_id)) {
    createdProfile = await fetchClerkUserById(signUp.created_user_id, cfg.secretKey).catch(() => null);
    if (createdProfile?.banned || createdProfile?.locked) {
      throw new Error('Tài khoản này đang bị khóa trên hệ thống Clerk.');
    }
  }

  const profileEmails = Array.isArray(createdProfile?.email_addresses) ? createdProfile.email_addresses : [];
  const profilePrimaryEmail =
    profileEmails.find((e) => e.id === createdProfile?.primary_email_address_id)?.email_address ||
    profileEmails.find((e) => e.verification?.status === 'verified')?.email_address ||
    profileEmails[0]?.email_address ||
    '';

  const rawEmail = (
    profilePrimaryEmail ||
    signUp.email_address ||
    signUp.external_account?.email_address ||
    signUp.verifications?.external_account?.email_address ||
    ''
  ).trim();

  if (!rawEmail && !oauthVerified) {
    throw new Error('Không nhận được địa chỉ email xác thực từ Clerk.');
  }

  const stableExternalKey =
    signUp.external_account?.provider && signUp.external_account?.provider_user_id
      ? `${signUp.external_account.provider}_${signUp.external_account.provider_user_id}`
      : '';
  const fallbackKey = (signUp.created_user_id || stableExternalKey || signUp.id || 'oauth')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
  const email = rawEmail ? normalizeEmail(rawEmail) : `${fallbackKey}@clerk.thegioimoiomninovel.id.vn`;

  const firstName = createdProfile?.first_name ?? signUp.first_name ?? signUp.external_account?.first_name;
  const lastName = createdProfile?.last_name ?? signUp.last_name ?? signUp.external_account?.last_name;
  const resolvedUsername = createdProfile?.username ?? signUp.username ?? signUp.external_account?.username;
  const avatarUrl = createdProfile?.image_url || signUp.external_account?.image_url || null;
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
  const displayName = (
    fullName ||
    resolvedUsername ||
    (rawEmail ? email.split('@')[0] : 'Đạo Hữu Mới') ||
    'Độc Giả'
  ).trim();
  const linkedClerkId = signUp.created_user_id || stableExternalKey || signUp.id;
  const whitelistedRole = rawEmail ? await resolveWhitelistedRole(env, email) : null;

  const existing = await env.DB.prepare(
    `SELECT id, email, username, display_name, role, avatar_url, is_banned
     FROM users
     WHERE email = ? OR (clerk_id IS NOT NULL AND clerk_id = ?)
     ORDER BY CASE WHEN email = ? THEN 0 ELSE 1 END
     LIMIT 1`
  )
    .bind(email, linkedClerkId || '', email)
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

    const nextAvatar = existing.avatar_url || avatarUrl;
    await env.DB.prepare(
      `UPDATE users
       SET clerk_id = CASE
             WHEN clerk_id LIKE 'user_%' THEN clerk_id
             WHEN EXISTS (SELECT 1 FROM users u2 WHERE u2.clerk_id = ? AND u2.id != users.id) THEN clerk_id
             ELSE COALESCE(?, clerk_id)
           END,
           avatar_url = COALESCE(avatar_url, ?),
           role = ?,
           is_verified = 1,
           updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(linkedClerkId || '', linkedClerkId, avatarUrl, nextRole, existing.id)
      .run();

    return {
      user: {
        id: existing.id,
        email: existing.email,
        username: existing.username,
        display_name: existing.display_name,
        role: nextRole,
        avatar_url: nextAvatar,
      },
      isNewUser: false,
    };
  }

  const id = `usr-${crypto.randomUUID().slice(0, 12)}`;
  const rawBase = (resolvedUsername || email.split('@')[0] || 'reader')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 20);
  const username = `${rawBase || 'reader'}_${crypto.randomUUID().slice(0, 4)}`;
  const role: UserRole = whitelistedRole || 'author';
  const uniqueDisplayName = await ensureUniqueInitialCreatorName(env.DB, id, displayName);

  await env.DB.prepare(
    `INSERT INTO users (id, email, username, display_name, clerk_id, avatar_url, role, is_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  )
    .bind(id, email, username, uniqueDisplayName, linkedClerkId, avatarUrl, role)
    .run();

  await env.DB.prepare('INSERT OR IGNORE INTO pseuds (id, user_id, name, is_default) VALUES (?, ?, ?, 1)')
    .bind(`psd-${crypto.randomUUID().slice(0, 10)}`, id, uniqueDisplayName)
    .run();

  return {
    user: {
      id,
      email,
      username,
      display_name: uniqueDisplayName,
      role,
      avatar_url: avatarUrl,
    },
    isNewUser: true,
  };
}

export async function testClerkConnection(
  env: Env
): Promise<{ ok: boolean; frontendApi?: string; totalUsers?: number; warning?: string; error?: string }> {
  const cfg = await getClerkConfig(env);
  if (!cfg.publishableKey || !cfg.secretKey) {
    return {
      ok: false,
      error: 'Vui lòng dán đủ cả CLERK_PUBLISHABLE_KEY (pk_...) và CLERK_SECRET_KEY (sk_...) rồi bấm Lưu cấu hình trước.',
    };
  }
  if (!cfg.frontendApi) {
    return {
      ok: false,
      error: 'CLERK_PUBLISHABLE_KEY không giải mã được tên miền Frontend API.',
    };
  }

  try {
    await fetchClerkJwks(cfg.secretKey, true);
    const [cntRes, envRes] = await Promise.all([
      fetch('https://api.clerk.com/v1/users/count', {
        headers: {
          Authorization: `Bearer ${cfg.secretKey}`,
          Accept: 'application/json',
        },
      }),
      fetch(`https://${cfg.frontendApi}/v1/environment`).catch(() => null),
    ]);
    if (!cntRes.ok) {
      return {
        ok: false,
        error: `Clerk Backend API từ chối CLERK_SECRET_KEY (HTTP ${cntRes.status}).`,
      };
    }
    const cntJson = (await cntRes.json().catch(() => ({}))) as { total_count?: number };
    let warnings: string[] = [];
    if (envRes && envRes.ok) {
      const envJson = (await envRes.json().catch(() => ({}))) as {
        user_settings?: {
          attributes?: {
            phone_number?: { enabled?: boolean; required?: boolean };
            password?: { enabled?: boolean; required?: boolean };
          };
        };
      };
      if (envJson?.user_settings?.attributes?.phone_number?.required) {
        warnings.push(
          'Trên Clerk Dashboard đang bật bắt buộc Số điện thoại (Phone number = Required), dễ làm kẹt bước gửi SMS khi đăng nhập Google.'
        );
      }
      if (envJson?.user_settings?.attributes?.password?.required) {
        warnings.push(
          'Trên Clerk Dashboard đang bật bắt buộc Mật khẩu khi đăng ký (Password = Required), làm tài khoản Google mới tạm dừng ở trạng thái missing_requirements trên Clerk (đã được OmniNovel tự động xử lý qua /api/auth/clerk/exchange, nhưng nên tắt Required trong Clerk -> User & authentication -> Password để đồng bộ tài khoản vĩnh viễn).'
        );
      }
    }
    const warning = warnings.join(' ');
    return {
      ok: true,
      frontendApi: cfg.frontendApi,
      totalUsers: typeof cntJson.total_count === 'number' ? cntJson.total_count : 0,
      warning: warning || undefined,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Lỗi kết nối tới Clerk API.',
    };
  }
}
