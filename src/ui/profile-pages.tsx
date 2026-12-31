/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { CollectionRow, PseudRow, SeriesRow, SessionUser, StoryRow } from '../types';
import type { NominationLedgerItem, UserNominationStatus } from '../lib/nomination-service';
import type { PublicUploaderStats, UserSettings } from '../lib/dot5-service';
import { formatRoleVi } from '../lib/vi-labels';
import { Layout } from './layout';

export interface ProfileDetails {
  id: string;
  email: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  role: string;
  created_at: string;
}

export const ProfilePage: FC<{
  user: SessionUser;
  unreadNotifications: number;
  profile: ProfileDetails;
  stats: { stories: number; views: number; kudos: number; following: number; bookmarks: number };
  pseuds: PseudRow[];
  stories: StoryRow[];
  nominationStatus?: UserNominationStatus | null;
  nominationLedger?: NominationLedgerItem[];
  message?: string;
  error?: string;
}> = ({
  user,
  unreadNotifications,
  profile,
  stats,
  pseuds,
  stories,
  nominationStatus = null,
  nominationLedger = [],
  message,
  error,
}) => (
  <Layout title="Hồ Sơ Tài Khoản" user={user} activePath="/profile" unreadNotifications={unreadNotifications}>
    <section class="story-banner" style="margin-top:22px;">
      <div style="display:flex;gap:22px;align-items:center;flex-wrap:wrap;">
        {profile.avatar_url ? (
          <img
            src={profile.avatar_url}
            alt={profile.display_name}
            style="width:96px;height:96px;border-radius:50%;object-fit:cover;border:2px solid var(--accent);box-shadow:0 0 24px var(--glow);"
          />
        ) : (
          <div
            style="width:96px;height:96px;border-radius:50%;background:linear-gradient(135deg,var(--accent),var(--accent-2));color:var(--accent-text);display:flex;align-items:center;justify-content:center;font-size:2.2rem;font-weight:800;font-family:var(--font-display);box-shadow:0 0 24px var(--glow);"
          >
            {profile.display_name.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div style="flex:1;min-width:240px;">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
            <span class="pill pill-fandom">{formatRoleVi(profile.role)}</span>
            <span class="pill">@{profile.username}</span>
            <span class="muted" style="font-size:0.8rem;">Tham gia: {profile.created_at}</span>
          </div>
          <h1 style="margin:2px 0 6px;font-size:1.8rem;">{profile.display_name}</h1>
          <div class="muted" style="margin-bottom:8px;">{profile.email}</div>
          <p style="margin:0;white-space:pre-line;">{profile.bio || 'Chưa có giới thiệu bản thân.'}</p>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a href={`/u/${profile.username}`} class="btn btn-sm">👁 Xem trang công khai</a>
          <a href="/studio" class="btn btn-primary btn-sm">✍ Phòng Sáng Tác</a>
          <a href="/library" class="btn btn-sm">📚 Tủ Sách</a>
          <a href="/settings" class="btn btn-sm">⚙ Cài đặt</a>
          <a href="/requests" class="btn btn-sm">📚 Yêu cầu truyện</a>
          <a href="/feedback/tickets" class="btn btn-sm">🛠 Phiếu hỗ trợ của tôi</a>
        </div>
      </div>

      <div class="stat-strip" style="margin-top:20px;margin-bottom:0;">
        <div class="stat-tile"><strong>{stats.stories}</strong><span>Tác phẩm</span></div>
        <div class="stat-tile"><strong>{stats.views.toLocaleString()}</strong><span>Lượt đọc</span></div>
        <div class="stat-tile"><strong>{stats.kudos.toLocaleString()}</strong><span>Yêu thích</span></div>
        <div class="stat-tile">
          <strong style="color:var(--accent);">🎫 {(nominationStatus?.balance || 0).toLocaleString()}</strong>
          <span>Phiếu đề cử</span>
        </div>
        <div class="stat-tile"><strong>{stats.following}</strong><span>Đang theo dõi</span></div>
        <div class="stat-tile"><strong>{stats.bookmarks}</strong><span>Tủ sách</span></div>
      </div>
    </section>

    {nominationStatus && (
      <section
        class="card"
        id="nomination-wallet"
        style="margin-top:18px;border-color:var(--border-strong);background:radial-gradient(circle at 92% 15%, var(--glow), transparent 48%), var(--surface);"
      >
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
          <div>
            <h3 style="margin:0;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span>🎫 Ví Phiếu Đề Cử Miễn Phí</span>
              <span class="pill pill-fandom">Tích lũy qua các ngày</span>
            </h3>
            <p class="muted" style="margin:4px 0 0;font-size:0.84rem;">
              Nhận tối đa <strong>3 phiếu miễn phí/ngày</strong> (1 phiếu đăng nhập + tối đa 2 phiếu từ đọc hợp lệ mỗi 20 chương). Phiếu chưa dùng được giữ nguyên trong ví để đề cử bất kỳ truyện nào bạn yêu thích!
            </p>
          </div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <div style="padding:10px 16px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border-strong);text-align:center;">
              <strong style="display:block;font-size:1.4rem;color:var(--accent);line-height:1.1;">
                🎫 {nominationStatus.balance.toLocaleString()}
              </strong>
              <span class="muted" style="font-size:0.74rem;">Phiếu khả dụng</span>
            </div>
            <a href="/ranking?board=nominations" class="btn btn-primary btn-sm">
              🏆 Xem Top Đề Cử
            </a>
          </div>
        </div>

        <div class="grid grid-2" style="gap:12px;">
          <div style="padding:12px 14px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <div>
              <strong style="font-size:0.9rem;display:block;">1. Điểm danh đăng nhập hàng ngày</strong>
              <span class="muted" style="font-size:0.8rem;">
                Mỗi tài khoản đăng nhập nhận +1 phiếu/ngày ({nominationStatus.dayVn})
              </span>
            </div>
            <span
              class="pill"
              style={
                nominationStatus.loginTicketGranted
                  ? 'border-color:var(--success);color:var(--success);font-weight:700;'
                  : ''
              }
            >
              {nominationStatus.loginTicketGranted ? '✓ Đã nhận +1/1' : '0/1 phiếu'}
            </span>
          </div>

          <div style="padding:12px 14px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
              <strong style="font-size:0.9rem;">2. Đọc chương hợp lệ trong ngày (20 chương = +1 phiếu)</strong>
              <span
                class="pill"
                style={
                  nominationStatus.readTicketsToday >= nominationStatus.maxReadTicketsPerDay
                    ? 'border-color:var(--success);color:var(--success);font-weight:700;'
                    : 'border-color:var(--accent);color:var(--accent);font-weight:700;'
                }
              >
                +{nominationStatus.readTicketsToday}/{nominationStatus.maxReadTicketsPerDay} phiếu hôm nay
              </span>
            </div>
            <div style="height:8px;border-radius:999px;background:var(--surface);border:1px solid var(--border);overflow:hidden;margin-bottom:6px;">
              <div
                style={`height:100%;width:${Math.min(
                  100,
                  Math.round(
                    (nominationStatus.validChaptersToday /
                      (nominationStatus.chaptersPerTicket * nominationStatus.maxReadTicketsPerDay)) *
                      100
                  )
                )}%;background:linear-gradient(90deg,var(--accent),var(--accent-2));transition:width 0.25s ease;`}
              />
            </div>
            <div class="muted" style="font-size:0.79rem;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <span>
                Đã đọc hợp lệ hôm nay: <strong>{nominationStatus.validChaptersToday}</strong> /{' '}
                {nominationStatus.chaptersPerTicket * nominationStatus.maxReadTicketsPerDay} chương
              </span>
              <span>
                {nominationStatus.chaptersToNextTicket === null
                  ? '✓ Đã đạt tối đa 2/2 phiếu đọc hôm nay!'
                  : `Còn ${nominationStatus.chaptersToNextTicket} chương nữa nhận +1 phiếu`}
              </span>
            </div>
          </div>
        </div>

        <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:0.8rem;" class="muted">
          <span>
            Tổng phiếu đã nhận: <strong>{nominationStatus.totalEarned.toLocaleString()}</strong> · Đã dùng đề cử:{' '}
            <strong>{nominationStatus.totalSpent.toLocaleString()}</strong>
          </span>
          {nominationLedger.length > 0 && (
            <details style="width:100%;margin-top:4px;">
              <summary style="cursor:pointer;color:var(--accent);font-weight:600;">
                📜 Xem lịch sử nhận &amp; dùng Phiếu Đề Cử gần đây ({nominationLedger.length})
              </summary>
              <div style="margin-top:8px;display:grid;gap:6px;">
                {nominationLedger.map((item) => (
                  <div
                    style="padding:7px 10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;color:var(--text);"
                  >
                    <div style="min-width:0;flex:1;">
                      <strong
                        style={`margin-right:8px;color:${item.delta > 0 ? 'var(--success)' : 'var(--accent)'};`}
                      >
                        {item.delta > 0 ? `+${item.delta} phiếu` : `${item.delta} phiếu`}
                      </strong>
                      {item.story_slug && item.story_title ? (
                        <>
                          <span>Đề cử truyện </span>
                          <a href={`/story/${item.story_slug}`} style="color:var(--accent);font-weight:700;">
                            {item.story_title}
                          </a>
                        </>
                      ) : (
                        <span>{item.details}</span>
                      )}
                    </div>
                    <span class="muted" style="font-size:0.74rem;">
                      {item.created_at ? item.created_at.slice(0, 16).replace('T', ' ') : item.day_vn}
                    </span>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </section>
    )}

    {message && (
      <div class="card" style="margin-top:16px;border-color:var(--success);">✓ {message}</div>
    )}
    {error && (
      <div class="card" style="margin-top:16px;border-color:var(--danger);">⚠ {error}</div>
    )}

    <div class="grid grid-2" style="margin-top:20px;">
      <section class="card">
        <h3 style="margin-top:0;">👤 Chỉnh sửa Hồ Sơ Cá Nhân</h3>
        <form action="/api/profile" method="post" enctype="multipart/form-data" class="grid" style="gap:10px;">
          <div>
            <label class="muted">Tên hiển thị *</label>
            <input class="input" name="display_name" required value={profile.display_name} />
          </div>
          <div>
            <label class="muted">Định danh cá nhân (đường dẫn công khai /u/tên-bạn) *</label>
            <input class="input" name="username" required value={profile.username} pattern="[a-zA-Z0-9_]{3,28}" />
          </div>
          <div>
            <label class="muted">Giới thiệu bản thân</label>
            <textarea name="bio" rows={3} placeholder="Đôi lời giới thiệu về bạn hoặc gu đọc truyện...">{profile.bio}</textarea>
          </div>
          <div>
            <label class="muted">Ảnh đại diện hiện tại hoặc tải ảnh mới lên (&lt;350KB)</label>
            {profile.avatar_url && (
              <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
                <img src={profile.avatar_url} alt="Ảnh đại diện hiện tại" style="width:48px;height:48px;border-radius:50%;object-fit:cover;border:1px solid var(--border-strong);" />
                <span class="muted" style="font-size:0.82rem;">
                  Đang dùng ảnh hiện tại. Để trống ô URL bên dưới để giữ nguyên, hoặc tải ảnh mới để thay thế.
                </span>
              </div>
            )}
            <input type="hidden" name="avatar_keep" value={profile.avatar_url ? '1' : '0'} />
            <input
              class="input"
              name="avatar_url"
              value={
                profile.avatar_url &&
                profile.avatar_url.length <= 2048 &&
                !profile.avatar_url.startsWith('data:')
                  ? profile.avatar_url
                  : ''
              }
              placeholder="URL ảnh mới https://... (để trống để giữ ảnh hiện tại)"
              style="margin-bottom:6px;"
            />
            <input class="input" type="file" name="avatar_file" accept="image/*" />
          </div>
          <button type="submit" class="btn btn-primary">Lưu thay đổi hồ sơ</button>
        </form>
      </section>

      <section class="card">
        <h3 style="margin-top:0;">🔐 Đổi / Đặt Mật Khẩu Đăng Nhập</h3>
        <p class="muted" style="margin-top:0;font-size:0.85rem;">
          Bạn có thể đặt mật khẩu để đăng nhập bằng Email &amp; Mật khẩu song song với đăng nhập Google Gmail.
        </p>
        <form action="/api/profile/password" method="post" class="grid" style="gap:10px;margin-bottom:20px;">
          <input class="input" type="password" name="current_password" autocomplete="current-password" placeholder="Mật khẩu hiện tại (để trống nếu chưa đặt mật khẩu)" />
          <input class="input" type="password" name="new_password" required minlength={6} autocomplete="new-password" placeholder="Mật khẩu mới (tối thiểu 6 ký tự)" />
          <input class="input" type="password" name="confirm_password" required minlength={6} placeholder="Nhập lại mật khẩu mới" />
          <button type="submit" class="btn">Cập nhật mật khẩu</button>
        </form>

        <h3 style="margin-top:8px;">✒ Quản lý &amp; Đổi Tên Người Đăng ({pseuds.length})</h3>
        <p class="muted" style="margin:0 0 10px;font-size:0.82rem;">
          Mỗi tên Người đăng là duy nhất trên toàn hệ thống, không được trùng với tài khoản khác. Khi đổi tên, toàn bộ truyện đang gắn tên Người đăng đó sẽ tự động cập nhật theo.
        </p>

        <div style="display:grid;gap:8px;margin-bottom:12px;">
          {pseuds.map((p) => (
            <form
              action={`/api/pseuds/${p.id}/rename`}
              method="post"
              style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:6px 8px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);"
            >
              <input type="hidden" name="redirect_to" value="/profile" />
              <input
                class="input"
                name="name"
                required
                minlength={2}
                maxlength={50}
                value={p.name}
                style="flex:1;min-width:150px;height:36px;padding:5px 10px;font-size:0.86rem;"
              />
              {Boolean(p.is_default) && (
                <span class="pill pill-fandom" style="font-size:0.71rem;">Mặc định</span>
              )}
              <button type="submit" class="btn btn-sm" style="height:36px;">
                💾 Đổi tên
              </button>
            </form>
          ))}
        </div>

        <form action="/api/pseuds" method="post" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <input type="hidden" name="redirect_to" value="/profile" />
          <input
            class="input"
            name="name"
            required
            minlength={2}
            maxlength={50}
            placeholder="Nhập tên Người đăng mới (không trùng TK khác)..."
            style="flex:1;min-width:190px;height:38px;"
          />
          <button type="submit" class="btn btn-primary btn-sm" style="height:38px;">
            + Tạo tên Người đăng
          </button>
        </form>
      </section>
    </div>

    <div class="section-head">
      <h2>Tác phẩm của bạn ({stories.length})</h2>
      <a href="/analytics" class="btn btn-sm">📊 Xem Thống Kê Chi Tiết</a>
    </div>
    {stories.length === 0 ? (
      <div class="card muted">Bạn chưa đăng tác phẩm nào. Vào Phòng Sáng Tác để bắt đầu viết truyện!</div>
    ) : (
      <div class="grid grid-2">
        {stories.map((s) => (
          <div class="card">
            <h3 style="margin:0 0 6px;">
              <a href={`/story/${s.slug}`}>{s.title}</a>
            </h3>
            <div class="meta-row" style="margin-bottom:10px;">
              <span>📖 {s.chapter_count} chương</span>
              {s.views > 0 && <span>👁 {s.views.toLocaleString()} lượt đọc</span>}
              {(s.nominations_count || 0) > 0 && <span>🎫 {(s.nominations_count || 0).toLocaleString()} đề cử</span>}
              {s.kudos_count > 0 && <span>❤ {s.kudos_count.toLocaleString()} yêu thích</span>}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <a href={`/studio/story/${s.id}`} class="btn btn-primary btn-sm">
                ⚙ Quản lý &amp; Sửa truyện
              </a>
              <a href={`/studio/story/${s.id}#chapters-manager`} class="btn btn-sm">
                📑 Sửa chương
              </a>
              <a href={`/story/${s.slug}`} class="btn btn-sm">
                👁 Xem truyện
              </a>
              <form
                action={`/api/stories/${s.id}/delete`}
                method="post"
                style="margin:0;margin-left:auto;"
                onsubmit="return confirm('XÁC NHẬN XÓA VĨNH VIỄN tác phẩm này và toàn bộ chương?')"
              >
                <input type="hidden" name="redirect_to" value="/profile?msg=Đã xóa tác phẩm thành công." />
                <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa</button>
              </form>
            </div>
          </div>
        ))}
      </div>
    )}
  </Layout>
);

export const PublicProfilePage: FC<{
  user: SessionUser | null;
  unreadNotifications: number;
  profile: ProfileDetails;
  pseuds: PseudRow[];
  stories: StoryRow[];
  seriesList: SeriesRow[];
  collections: CollectionRow[];
  uploaderStats?: PublicUploaderStats;
  recentNominations?: Array<Record<string, any>>;
  isFollowingUploader?: boolean;
  profileSettings?: UserSettings;
}> = ({ user, unreadNotifications, profile, pseuds, stories, seriesList, collections, uploaderStats, recentNominations = [], isFollowingUploader = false, profileSettings }) => (
  <Layout
    title={`Người đăng: ${profile.display_name}`}
    user={user}
    unreadNotifications={unreadNotifications}
    description={profile.bio || `Truyện đã đăng bởi ${profile.display_name} trên OmniNovel.`}
    canonicalUrl={`https://thegioimoiomninovel.id.vn/u/${profile.username}`}
    ogImage={profile.avatar_url}
    noIndex={profileSettings ? !profileSettings.profile_public : false}
  >
    <section class="story-banner" style="margin-top:22px;">
      <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap;">
        {profile.avatar_url ? (
          <img
            src={profile.avatar_url}
            alt={profile.display_name}
            style="width:88px;height:88px;border-radius:50%;object-fit:cover;border:2px solid var(--accent);"
          />
        ) : (
          <div
            style="width:88px;height:88px;border-radius:50%;background:linear-gradient(135deg,var(--accent),var(--accent-2));color:var(--accent-text);display:flex;align-items:center;justify-content:center;font-size:2rem;font-weight:800;"
          >
            {profile.display_name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div style="flex:1;min-width:220px;">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="pill pill-fandom">{formatRoleVi(profile.role)}</span>
            <span class="pill">@{profile.username}</span>
          </div>
          <h1 style="margin:4px 0 6px;">{profile.display_name}</h1>
          <p class="muted" style="margin:0;">{profile.bio || 'Tác giả & Độc giả tại Thế Giới Mới.'}</p>
          {pseuds.length > 0 && (
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
              {pseuds.map((p) => (
                <span class="pill">✒ {p.name}</span>
              ))}
            </div>
          )}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          {user && user.id !== profile.id ? (
            <form action={`/api/uploaders/${profile.id}/follow`} method="post" style="margin:0;">
              <input type="hidden" name="redirect_to" value={`/u/${profile.username}`} />
              <button type="submit" class={`btn btn-sm ${isFollowingUploader ? '' : 'btn-primary'}`}>
                {isFollowingUploader ? '✓ Đang theo dõi người đăng' : '+ Theo dõi người đăng'}
              </button>
            </form>
          ) : !user ? (
            <a href="/auth" class="btn btn-primary btn-sm">Đăng nhập để theo dõi</a>
          ) : (
            <a href="/settings" class="btn btn-sm">⚙ Cài đặt riêng tư</a>
          )}
        </div>
      </div>
      {uploaderStats && (
        <div class="stat-strip" style="margin-top:20px;margin-bottom:0;">
          <div class="stat-tile"><strong>{uploaderStats.storyCount.toLocaleString()}</strong><span>Truyện đã đăng</span></div>
          <div class="stat-tile"><strong>{uploaderStats.chapterCount.toLocaleString()}</strong><span>Chương</span></div>
          <div class="stat-tile"><strong>{uploaderStats.wordCount.toLocaleString()}</strong><span>Từ</span></div>
          <div class="stat-tile"><strong>{uploaderStats.viewCount.toLocaleString()}</strong><span>Lượt đọc</span></div>
          <div class="stat-tile"><strong>{uploaderStats.nominationCount.toLocaleString()}</strong><span>Đề cử</span></div>
          <div class="stat-tile"><strong>{uploaderStats.followerCount.toLocaleString()}</strong><span>Người theo dõi</span></div>
        </div>
      )}
    </section>

    {recentNominations.length > 0 && (
      <section class="card" style="margin-top:18px;">
        <h3 style="margin-top:0;">🎫 Đề cử gần đây</h3>
        <div style="display:grid;gap:8px;">
          {recentNominations.map((n) => (
            <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;border-bottom:1px solid var(--border);padding-bottom:8px;">
              <a href={`/story/${n.story_slug}`}>{n.story_title}</a>
              <span class="muted">+{n.ticket_count} đề cử · {n.created_at}</span>
            </div>
          ))}
        </div>
      </section>
    )}

    <div class="section-head">
      <h2>Tác phẩm đã xuất bản ({stories.length})</h2>
    </div>
    <div class="grid grid-2">
      {stories.length === 0 ? (
        <div class="card muted">Chưa có tác phẩm công khai.</div>
      ) : (
        stories.map((s) => (
          <a href={`/story/${s.slug}`} class="card card-hover">
            <h3 style="margin:0 0 6px;">{s.title}</h3>
            <p class="muted" style="margin:0 0 8px;">{s.summary}</p>
            <div class="meta-row">
              <span>📖 {s.chapter_count} chương</span>
              {s.views > 0 && <span>👁 {s.views.toLocaleString()} lượt đọc</span>}
              {(s.nominations_count || 0) > 0 && <span>🎫 {(s.nominations_count || 0).toLocaleString()} đề cử</span>}
              {s.kudos_count > 0 && <span>❤ {s.kudos_count.toLocaleString()} yêu thích</span>}
            </div>
          </a>
        ))
      )}
    </div>

    {(seriesList.length > 0 || (profileSettings?.show_library !== 0 && collections.length > 0)) && (
      <div class="grid grid-2" style="margin-top:18px;">
        <section class="card">
          <h3 style="margin-top:0;">📚 Bộ truyện ({seriesList.length})</h3>
          {seriesList.map((se) => (
            <div style="padding:8px 0;border-bottom:1px solid var(--border);">
              <a href={`/series/${se.slug}`} style="font-weight:700;">{se.title}</a>
            </div>
          ))}
        </section>
        <section class="card">
          <h3 style="margin-top:0;">🗂 Bộ sưu tập công khai ({profileSettings?.show_library === 0 ? 0 : collections.length})</h3>
          {profileSettings?.show_library === 0 && <p class="muted">Người đăng đã ẩn tủ sách/bộ sưu tập.</p>}
          {(profileSettings?.show_library === 0 ? [] : collections).map((c) => (
            <div style="padding:8px 0;border-bottom:1px solid var(--border);">
              <a href={`/collections/${c.slug}`} style="font-weight:700;">{c.title}</a>
            </div>
          ))}
        </section>
      </div>
    )}
  </Layout>
);
