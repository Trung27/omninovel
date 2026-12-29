/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type {
  CollectionRow,
  MuteRow,
  NotificationRow,
  SeriesRow,
  SessionUser,
  StoryRow,
} from '../types';
import { isAdminRole } from '../lib/auth';
import { formatCollectionTypeVi, formatMuteTargetVi, formatStoryCreatorLineVi } from '../lib/vi-labels';
import { Layout } from './layout';

export const LibraryPage: FC<{
  user: SessionUser;
  unreadNotifications: number;
  history: (StoryRow & { last_chapter_number: number; scroll_percent?: number; read_updated_at: string; new_chapters_count?: number; next_unread_chapter?: number | null })[];
  following: (StoryRow & { notify_updates?: number; followed_last_chapter_number?: number | null; followed_scroll_percent?: number | null; new_chapters_count?: number; next_unread_chapter?: number | null })[];
  bookmarks: (StoryRow & { bookmark_notes: string; bookmark_private: number; bookmark_rec: number; bookmark_last_chapter_number?: number | null; bookmark_scroll_percent?: number | null; new_chapters_count?: number; next_unread_chapter?: number | null })[];
  collections: CollectionRow[];
  mutes: MuteRow[];
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications, history, following, bookmarks, collections, mutes, message, error }) => (
  <Layout title="Tủ Sách Hợp Nhất" user={user} activePath="/library" unreadNotifications={unreadNotifications}>
    <div class="section-head">
      <h2>Tủ Sách Hợp Nhất (Lịch Sử Đọc · Theo Dõi · Đánh Dấu · Chặn/Ẩn)</h2>
      <a href="/collections" class="btn btn-sm">Quản lý Bộ Sưu Tập →</a>
    </div>

    {message && (
      <div class="card" style="margin-bottom:16px;border-color:var(--success);">
        ✓ {message}
      </div>
    )}
    {error && (
      <div class="card" style="margin-bottom:16px;border-color:var(--danger);color:var(--danger);">
        ⚠ {error}
      </div>
    )}

    <div class="grid grid-2">
      <section class="card">
        <h3 style="margin-top:0;">📖 Lịch sử đọc gần đây ({history.length})</h3>
        {history.length === 0 ? (
          <p class="muted">Bạn chưa đọc chương truyện nào.</p>
        ) : (
          <div class="grid" style="gap:10px;">
            {history.map((h) => (
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px;border-radius:8px;background:var(--surface-2);">
                <div style="min-width:0;flex:1;">
                  <a href={`/story/${h.slug}`} style="font-weight:700;">{h.title}</a>
                  <div class="muted" style="font-size:0.82rem;">
                    {formatStoryCreatorLineVi(h)} · Đã đọc đến Chương {h.last_chapter_number}
                    {h.scroll_percent ? ` · ${Math.round(h.scroll_percent)}% chương` : ''}
                    {h.chapter_count > 0
                      ? ` · ${Math.min(100, (((h.last_chapter_number - 1) + (h.scroll_percent || 0) / 100) / h.chapter_count) * 100).toFixed(1)}% truyện`
                      : ''}
                  </div>
                  {(h.new_chapters_count || 0) > 0 && (
                    <span class="pill pill-fandom">+{h.new_chapters_count} chương mới</span>
                  )}
                </div>
                <a
                  href={`/story/${h.slug}/chapter/${(h.scroll_percent || 0) >= 90 && h.next_unread_chapter ? h.next_unread_chapter : h.last_chapter_number}?resume=1`}
                  class="btn btn-primary btn-sm"
                >
                  Đọc tiếp
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

      <section class="card">
        <h3 style="margin-top:0;">🔔 Đang theo dõi ({following.length})</h3>
        {following.length === 0 ? (
          <p class="muted">Theo dõi truyện để nhận thông báo tự động khi có chương mới.</p>
        ) : (
          <div class="grid" style="gap:10px;">
            {following.map((s) => (
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px;border-radius:8px;background:var(--surface-2);">
                <div style="min-width:0;flex:1;">
                  <a href={`/story/${s.slug}`} style="font-weight:700;">{s.title}</a>
                  <div class="muted" style="font-size:0.82rem;">
                    {formatStoryCreatorLineVi(s)} · {s.chapter_count} chương
                    {s.followed_last_chapter_number ? ` · Đang đọc C.${s.followed_last_chapter_number}` : ''}
                    {s.followed_scroll_percent ? ` · ${Math.round(s.followed_scroll_percent)}%` : ''}
                  </div>
                  {(s.new_chapters_count || 0) > 0 && (
                    <span class="pill pill-fandom">+{s.new_chapters_count} chương mới</span>
                  )}
                </div>
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                  <form action={`/api/follows/${s.id}/toggle-notify`} method="post" style="margin:0;">
                    <button
                      type="submit"
                      class="btn btn-sm"
                      title="Bật hoặc tắt thông báo trong web và Email khi truyện ra chương mới"
                    >
                      {s.notify_updates === 0 ? '🔕 Tắt thông báo' : '🔔 Nhận thông báo'}
                    </button>
                  </form>
                  {s.followed_last_chapter_number ? (
                    <a
                      href={`/story/${s.slug}/chapter/${(s.followed_scroll_percent || 0) >= 90 && s.next_unread_chapter ? s.next_unread_chapter : s.followed_last_chapter_number}?resume=1`}
                      class="btn btn-primary btn-sm"
                    >
                      Đọc tiếp
                    </a>
                  ) : (
                    <a href={`/story/${s.slug}`} class="btn btn-sm">Xem</a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>

    <section class="card" style="margin-top:18px;">
      <h3 style="margin-top:0;">🔖 Đánh Dấu &amp; Ghi Chú Cá Nhân ({bookmarks.length})</h3>
      {bookmarks.length === 0 ? (
        <p class="muted">Chưa có truyện nào được lưu đánh dấu.</p>
      ) : (
        <div class="grid grid-2">
          {bookmarks.map((b) => (
            <div style="padding:12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <a href={`/story/${b.slug}`} style="font-weight:700;">{b.title}</a>
                <div style="display:flex;gap:4px;">
                  {b.bookmark_rec ? <span class="pill pill-genre">★ Đề cử</span> : null}
                  {b.bookmark_private ? <span class="pill">🔒 Riêng tư</span> : null}
                </div>
              </div>
              <div class="muted" style="font-size:0.82rem;margin-top:6px;">
                {formatStoryCreatorLineVi(b)} · {b.chapter_count} chương
                {b.bookmark_last_chapter_number ? ` · Đang đọc C.${b.bookmark_last_chapter_number}` : ''}
                {b.bookmark_scroll_percent ? ` · ${Math.round(b.bookmark_scroll_percent)}%` : ''}
                {(b.new_chapters_count || 0) > 0 && (
                  <span class="pill pill-fandom" style="margin-left:6px;">+{b.new_chapters_count} chương mới</span>
                )}
              </div>
              {b.bookmark_last_chapter_number && (
                <a
                  href={`/story/${b.slug}/chapter/${(b.bookmark_scroll_percent || 0) >= 90 && b.next_unread_chapter ? b.next_unread_chapter : b.bookmark_last_chapter_number}?resume=1`}
                  class="btn btn-primary btn-sm"
                  style="margin-top:8px;"
                >
                  Đọc tiếp
                </a>
              )}
              <form action={`/api/bookmarks/${b.id}/meta`} method="post" class="grid" style="gap:6px;margin-top:8px;">
                <input type="hidden" name="redirect_to" value="/library" />
                <input
                  class="input"
                  name="notes"
                  value={b.bookmark_notes || ''}
                  placeholder="Ghi chú riêng hoặc lời đề cử của bạn..."
                />
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  <label class="muted" style="font-size:0.82rem;">
                    <input type="checkbox" name="is_rec" value="1" checked={Boolean(b.bookmark_rec)} /> Đánh dấu Đề cử
                  </label>
                  <label class="muted" style="font-size:0.82rem;">
                    <input type="checkbox" name="is_private" value="1" checked={Boolean(b.bookmark_private)} /> Riêng tư
                  </label>
                  <button type="submit" class="btn btn-sm">Lưu ghi chú</button>
                </div>
              </form>
            </div>
          ))}
        </div>
      )}
    </section>

    <div class="grid grid-2" style="margin-top:18px;">
      <section class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <h3 style="margin:0;">📚 Bộ sưu tập của bạn ({collections.length})</h3>
          <a href="/collections" class="btn btn-primary btn-sm">+ Tạo mới</a>
        </div>
        {collections.length === 0 ? (
          <p class="muted">Bạn chưa tạo bộ sưu tập nào. Bấm "+ Tạo mới" để lập danh sách truyện yêu thích.</p>
        ) : (
          <div class="grid" style="gap:8px;">
            {collections.map((c) => (
              <div
                style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);"
              >
                <div style="min-width:0;flex:1;">
                  <a href={`/collections/${c.slug}`} style="font-weight:700;display:block;">{c.title}</a>
                  <span class="muted" style="font-size:0.78rem;">
                    {formatCollectionTypeVi(c.collection_type)} · {c.item_count || 0} truyện
                  </span>
                </div>
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                  <a href={`/collections/${c.slug}#add-story`} class="btn btn-primary btn-sm">+ Thêm truyện</a>
                  <a href={`/collections/${c.slug}?edit=1`} class="btn btn-sm">✏ Sửa</a>
                  <form
                    action={`/api/collections/${c.id}/delete`}
                    method="post"
                    style="margin:0;"
                    onsubmit="return confirm('Xác nhận xóa vĩnh viễn bộ sưu tập này?')"
                  >
                    <input type="hidden" name="redirect_to" value="/library" />
                    <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa</button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section class="card">
        <h3 style="margin-top:0;">🔇 Bộ lọc Ẩn / Chặn (Xuyên suốt toàn trang)</h3>
        <p class="muted" style="margin-top:0;font-size:0.84rem;">
          Ẩn thẻ, truyện hoặc tác giả khỏi trang chủ, kho truyện và bình luận.
        </p>
        <form action="/api/mutes" method="post" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <select name="target_type" style="width:140px;flex-shrink:0;">
            <option value="tag">Thẻ phân loại</option>
            <option value="story">Mã truyện</option>
            <option value="user">Mã tác giả</option>
          </select>
          <input class="input" name="target_value" required placeholder="Nhập tên thẻ hoặc mã..." style="flex:1;min-width:160px;" />
          <button type="submit" class="btn btn-primary btn-sm">Ẩn</button>
        </form>
        {mutes.length === 0 ? (
          <div class="muted">Danh sách ẩn đang trống.</div>
        ) : (
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            {mutes.map((m) => (
              <form action="/api/mutes/remove" method="post" style="margin:0;">
                <input type="hidden" name="id" value={m.id} />
                <button type="submit" class="pill" style="cursor:pointer;" title="Bấm để bỏ ẩn">
                  {formatMuteTargetVi(m.target_type)}: {m.target_value} ×
                </button>
              </form>
            ))}
          </div>
        )}
      </section>
    </div>
  </Layout>
);

const PRESET_TASTE_TAGS = [
  'Main lý trí',
  'Sát phạt quyết đoán',
  'Không hậu cung',
  'Hệ thống',
  'Trí đấu',
  'Nữ cường',
  'Điền văn chữa lành',
  'Vô hạn lưu',
  'Ngọt sủng',
  'Cổ phong quyền mưu',
];

export const CollectionsPage: FC<{
  user: SessionUser | null;
  unreadNotifications: number;
  collections: CollectionRow[];
  sort?: 'featured' | 'likes' | 'items' | 'recent';
  taste?: string;
  message?: string;
  error?: string;
}> = ({
  user,
  unreadNotifications,
  collections,
  sort = 'featured',
  taste = '',
  message,
  error,
}) => {
  const isAdmin = Boolean(user && isAdminRole(user.role));
  const buildColHref = (patch: { sort?: string; taste?: string }) => {
    const nextSort = patch.sort !== undefined ? patch.sort : sort;
    const nextTaste = patch.taste !== undefined ? patch.taste : taste;
    const sp = new URLSearchParams();
    if (nextSort && nextSort !== 'featured') sp.set('sort', nextSort);
    if (nextTaste) sp.set('taste', nextTaste);
    const qs = sp.toString();
    return qs ? `/collections?${qs}` : '/collections';
  };

  return (
  <Layout title="Tủ Truyện & Bộ Sưu Tập Theo Gu" user={user} activePath="/collections" unreadNotifications={unreadNotifications}>
    <div class="section-head">
      <div>
        <h2 style="margin:0;">🗂 Tủ Truyện Tuyển Chọn Theo "Gu" Độc Giả</h2>
        <p class="muted" style="margin:4px 0 0;font-size:0.86rem;">
          Khám phá các danh sách đọc được tuyển chọn theo đúng gu — Bộ sưu tập nhiều người hợp gu sẽ được vinh danh ngoài Trang chủ!
        </p>
      </div>
      <span class="pill pill-fandom">{collections.length} bộ sưu tập</span>
    </div>

    {message && (
      <div class="card" style="margin-bottom:16px;border-color:var(--success);">
        ✓ {message}
      </div>
    )}
    {error && (
      <div class="card" style="margin-bottom:16px;border-color:var(--danger);color:var(--danger);">
        ⚠ {error}
      </div>
    )}

    <section class="card" style="margin-bottom:16px;padding:13px 16px;display:grid;gap:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <strong style="font-size:0.83rem;color:var(--accent);margin-right:2px;">Sắp xếp:</strong>
          <a href={buildColHref({ sort: 'featured' })} class={`btn btn-sm ${sort === 'featured' ? 'btn-primary' : ''}`}>
            ★ Nổi bật &amp; Đề xuất
          </a>
          <a href={buildColHref({ sort: 'likes' })} class={`btn btn-sm ${sort === 'likes' ? 'btn-primary' : ''}`}>
            ❤ Nhiều người hợp gu
          </a>
          <a href={buildColHref({ sort: 'items' })} class={`btn btn-sm ${sort === 'items' ? 'btn-primary' : ''}`}>
            📚 Nhiều truyện nhất
          </a>
          <a href={buildColHref({ sort: 'recent' })} class={`btn btn-sm ${sort === 'recent' ? 'btn-primary' : ''}`}>
            🕒 Mới cập nhật
          </a>
        </div>

        <form action="/collections" method="get" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0;">
          {sort !== 'featured' && <input type="hidden" name="sort" value={sort} />}
          <input
            class="input"
            type="search"
            name="taste"
            value={taste}
            placeholder="🔍 Tìm theo gu (VD: Main lý trí, Nữ cường...)"
            style="width:235px;height:36px;"
          />
          <button type="submit" class="btn btn-sm" style="height:36px;">Lọc gu</button>
          {taste && (
            <a href={buildColHref({ taste: '' })} class="btn btn-sm" style="height:36px;">
              ✕ Bỏ lọc
            </a>
          )}
        </form>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding-top:8px;border-top:1px dashed var(--border);">
        <span class="muted" style="font-size:0.78rem;">🎯 Chọn nhanh theo "Gu":</span>
        <a
          href={buildColHref({ taste: '' })}
          class={`pill ${!taste ? 'pill-fandom' : ''}`}
        >
          Tất cả
        </a>
        {PRESET_TASTE_TAGS.map((tg) => (
          <a
            href={buildColHref({ taste: taste.toLowerCase() === tg.toLowerCase() ? '' : tg })}
            class={`pill ${taste.toLowerCase() === tg.toLowerCase() ? 'pill-fandom' : 'pill-genre'}`}
          >
            #{tg}
          </a>
        ))}
      </div>
    </section>

    {user && (
      <details class="card" style="margin-bottom:20px;padding:14px 16px;">
        <summary style="cursor:pointer;font-weight:700;font-size:0.96rem;color:var(--accent);">
          ✨ + Tạo Tủ Truyện / Bộ Sưu Tập Theo Gu Mới
        </summary>
        <form action="/api/collections" method="post" class="grid" style="gap:10px;margin-top:12px;">
          <div class="grid grid-3" style="gap:10px;">
            <div>
              <label class="muted">Tên bộ sưu tập *</label>
              <input class="input" name="title" required placeholder="VD: Tuyển Tập Main Lý Trí Không Hậu Cung" />
            </div>
            <div>
              <label class="muted">Phân loại</label>
              <select name="collection_type">
                <option value="booklist">Danh sách đọc theo gu</option>
                <option value="recommendation">Đề cử tâm đắc</option>
                <option value="anthology">Tuyển tập</option>
                <option value="challenge">Thử thách</option>
              </select>
            </div>
            <div>
              <label class="muted">Nhãn "Gu" đặc trưng (tối đa 6 nhãn, phẩy)</label>
              <input
                class="input"
                id="create-col-tastes"
                name="taste_tags"
                placeholder="VD: Main lý trí, Trí đấu, Không hậu cung"
              />
            </div>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
            <span class="muted" style="font-size:0.75rem;">Gợi ý gắn nhanh:</span>
            {PRESET_TASTE_TAGS.slice(0, 7).map((tg) => (
              <button
                type="button"
                class="pill"
                style="cursor:pointer;"
                onclick={`var i=document.getElementById('create-col-tastes');if(i){var cur=i.value.trim();if(cur.toLowerCase().indexOf('${tg.toLowerCase()}')===-1){i.value=cur?(cur+', ${tg}'):'${tg}';}}`}
              >
                + {tg}
              </button>
            ))}
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
            <input class="input" name="description" placeholder="Mô tả gu đọc, tiêu chí chọn truyện của bộ sưu tập..." style="flex:1;min-width:240px;" />
            <button type="submit" class="btn btn-primary">+ Tạo bộ sưu tập</button>
          </div>
        </form>
      </details>
    )}

    <div class="grid grid-2">
      {collections.length === 0 ? (
        <div class="card muted">
          {taste
            ? `Chưa có bộ sưu tập nào gắn với gu "${taste}". Bạn hãy tạo tủ truyện đầu tiên cho gu này nhé!`
            : 'Chưa có bộ sưu tập công khai nào. Hãy là người đầu tiên tạo!'}
        </div>
      ) : (
        collections.map((col) => {
          const canManage = Boolean(user && (user.id === col.owner_id || isAdmin));
          const previews = col.preview_stories || [];
          const tastes = col.derived_tastes || [];
          return (
            <article
              class="card card-hover"
              style={`display:flex;flex-direction:column;justify-content:space-between;gap:12px;${
                col.is_featured ? 'border-color:var(--border-strong);' : ''
              }`}
            >
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                    {Boolean(col.is_featured) && (
                      <span class="pill pill-fandom">★ Nổi bật Trang chủ</span>
                    )}
                    <span class="pill">{formatCollectionTypeVi(col.collection_type)}</span>
                    {!col.is_public && <span class="pill pill-warning">🔒 Riêng tư</span>}
                  </div>
                  <span class="muted" style="font-size:0.82rem;">📚 {col.item_count || 0} truyện</span>
                </div>

                <h3 style="margin:0 0 6px;font-size:1.12rem;">
                  <a href={`/collections/${col.slug}`}>{col.title}</a>
                </h3>
                <p class="muted" style="margin:0 0 8px;font-size:0.86rem;">
                  {col.description || 'Tuyển tập truyện chọn lọc theo gu độc giả.'}
                </p>

                {tastes.length > 0 && (
                  <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:10px;">
                    {tastes.map((tg) => (
                      <a
                        href={buildColHref({ taste: tg })}
                        class="pill pill-genre"
                        style="font-size:0.72rem;padding:2px 8px;"
                      >
                        #{tg}
                      </a>
                    ))}
                  </div>
                )}

                {previews.length > 0 && (
                  <div
                    style="display:grid;gap:6px;padding:9px 10px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);margin-bottom:8px;"
                  >
                    {previews.map((ps) => (
                      <a
                        href={`/story/${ps.slug}`}
                        style="display:flex;gap:8px;align-items:center;min-width:0;font-size:0.83rem;"
                      >
                        <div class="story-cover-wrap" style="width:28px;height:40px;flex-shrink:0;border-radius:4px;">
                          {ps.cover_url ? (
                            <img src={ps.cover_url} alt={ps.title} class="story-cover" loading="lazy" />
                          ) : (
                            <div class="story-cover" style="font-size:0.62rem;padding:2px;">
                              {ps.title.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                        </div>
                        <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;">
                          {ps.title}
                        </span>
                        <span class="muted" style="font-size:0.74rem;flex-shrink:0;">
                          {ps.category_name || ps.author_name}
                        </span>
                      </a>
                    ))}
                  </div>
                )}

                <div class="muted" style="font-size:0.8rem;">
                  Người tuyển chọn: <strong>{col.owner_name}</strong>
                </div>
              </div>

              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border);">
                <a href={`/collections/${col.slug}`} class="btn btn-primary btn-sm">
                  {canManage ? '📚 Mở & Thêm truyện' : '👁 Xem tủ truyện'}
                </a>
                <button
                  type="button"
                  id={`btn-col-like-${col.id}`}
                  class={`btn btn-sm ${col.viewer_liked ? 'btn-primary' : ''}`}
                  onclick={`toggleCollectionLikeClient('${col.id}')`}
                >
                  ❤ Hợp gu (<span id={`cnt-col-like-${col.id}`}>{col.likes_count || 0}</span>)
                </button>
                {isAdmin && Boolean(col.is_public) && (
                  <form action={`/api/admin/collections/${col.id}/toggle-featured`} method="post" style="margin:0;">
                    <input type="hidden" name="redirect_to" value="/collections" />
                    <button type="submit" class="btn btn-sm" title="Ghim hoặc bỏ ghim Bộ sưu tập này ngoài Trang chủ">
                      {col.is_featured ? '★ Bỏ ghim TC' : '☆ Ghim Trang chủ'}
                    </button>
                  </form>
                )}
                {canManage && (
                  <a href={`/collections/${col.slug}?edit=1`} class="btn btn-sm">✏ Sửa</a>
                )}
                {canManage && (
                  <form
                    action={`/api/collections/${col.id}/delete`}
                    method="post"
                    style="margin:0;margin-left:auto;"
                    onsubmit="return confirm('Xác nhận xóa vĩnh viễn bộ sưu tập này?')"
                  >
                    <input type="hidden" name="redirect_to" value="/collections" />
                    <button type="submit" class="btn btn-danger btn-sm">🗑</button>
                  </form>
                )}
              </div>
            </article>
          );
        })
      )}
    </div>

    <script
      dangerouslySetInnerHTML={{
        __html: `
window.toggleCollectionLikeClient = async function(colId) {
  try {
    var res = await fetch('/api/collections/' + encodeURIComponent(colId) + '/like', { method: 'POST' });
    var data = await res.json().catch(function(){ return {}; });
    if (!res.ok) {
      if (data.requireAuth) {
        if (confirm('Đăng nhập để đánh dấu Bộ sưu tập hợp gu của bạn?')) window.location.href = '/auth';
        return;
      }
      alert(data.error || 'Không thể thực hiện.');
      return;
    }
    var btn = document.getElementById('btn-col-like-' + colId);
    var cnt = document.getElementById('cnt-col-like-' + colId);
    if (cnt) cnt.textContent = String(data.count || 0);
    if (btn) btn.classList.toggle('btn-primary', Boolean(data.active));
  } catch (e) {}
};
`,
      }}
    />
  </Layout>
  );
};

export const CollectionDetailPage: FC<{
  user: SessionUser | null;
  unreadNotifications: number;
  collection: CollectionRow;
  items: (StoryRow & { curator_note: string })[];
  canManage?: boolean;
  availableStories?: { id: string; slug: string; title: string; author_name: string }[];
  message?: string;
  error?: string;
}> = ({
  user,
  unreadNotifications,
  collection,
  items,
  canManage = false,
  availableStories = [],
  message,
  error,
}) => (
  <Layout title={collection.title} user={user} activePath="/collections" unreadNotifications={unreadNotifications}>
    {message && (
      <div class="card" style="margin-top:18px;border-color:var(--success);">
        ✓ {message}
      </div>
    )}
    {error && (
      <div class="card" style="margin-top:18px;border-color:var(--danger);color:var(--danger);">
        ⚠ {error}
      </div>
    )}

    <section class="card" style="margin-top:18px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
        <div style="flex:1;min-width:220px;">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
            <a href="/collections" class="muted" style="font-size:0.84rem;">← Tất cả Bộ sưu tập</a>
            {Boolean(collection.is_featured) && (
              <span class="pill pill-fandom">★ Đang nổi bật ngoài Trang chủ</span>
            )}
            <span class="pill">{formatCollectionTypeVi(collection.collection_type)}</span>
            {!collection.is_public && <span class="pill pill-warning">🔒 Riêng tư</span>}
          </div>
          <h1 style="margin:0 0 6px;overflow-wrap:anywhere;">{collection.title}</h1>
          {collection.description && <p class="muted" style="margin:0 0 8px;">{collection.description}</p>}
          {collection.taste_tags && (
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              {collection.taste_tags
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean)
                .map((tg) => (
                  <a href={`/collections?taste=${encodeURIComponent(tg)}`} class="pill pill-genre">
                    #{tg}
                  </a>
                ))}
            </div>
          )}
          <div class="muted">
            Người tuyển chọn: <strong>{collection.owner_name}</strong> · 📚 {items.length} tác phẩm · ❤{' '}
            <strong id="detail-col-like-cnt">{collection.likes_count || 0}</strong> người hợp gu
          </div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button
            type="button"
            id="detail-col-like-btn"
            class={`btn btn-sm ${collection.viewer_liked ? 'btn-primary' : ''}`}
            onclick={`(async function(){var r=await fetch('/api/collections/${collection.id}/like',{method:'POST'});var d=await r.json().catch(function(){return{};});if(!r.ok){if(d.requireAuth)window.location.href='/auth';else alert(d.error||'Lỗi');return;}document.getElementById('detail-col-like-cnt').textContent=String(d.count||0);document.getElementById('detail-col-like-btn').classList.toggle('btn-primary',Boolean(d.active));})()`}
          >
            ❤ Hợp gu ({collection.likes_count || 0})
          </button>
          {user && isAdminRole(user.role) && Boolean(collection.is_public) && (
            <form action={`/api/admin/collections/${collection.id}/toggle-featured`} method="post" style="margin:0;">
              <input type="hidden" name="redirect_to" value={`/collections/${collection.slug}`} />
              <button type="submit" class="btn btn-sm">
                {collection.is_featured ? '★ Bỏ ghim Trang chủ' : '☆ Ghim nổi bật Trang chủ'}
              </button>
            </form>
          )}
          {canManage && (
            <>
              <button
                type="button"
                class="btn btn-sm"
                onclick="const b=document.getElementById('edit-collection-box');if(b){b.style.display=b.style.display==='none'?'block':'none';}"
              >
                ✏ Sửa thông tin
              </button>
              <form
                action={`/api/collections/${collection.id}/delete`}
                method="post"
                style="margin:0;"
                onsubmit="return confirm('Xác nhận xóa vĩnh viễn bộ sưu tập này?')"
              >
                <input type="hidden" name="redirect_to" value="/collections" />
                <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa bộ sưu tập</button>
              </form>
            </>
          )}
        </div>
      </div>

      {canManage && (
        <div
          id="edit-collection-box"
          style="display:none;margin-top:14px;padding-top:14px;border-top:1px solid var(--border);"
        >
          <h3 style="margin:0 0 10px;">✏ Chỉnh sửa thông tin bộ sưu tập</h3>
          <form action={`/api/collections/${collection.id}/update`} method="post" class="grid" style="gap:10px;">
            <div class="grid grid-3" style="gap:10px;">
              <div>
                <label class="muted">Tên bộ sưu tập *</label>
                <input class="input" name="title" required maxlength={150} value={collection.title} />
              </div>
              <div>
                <label class="muted">Loại</label>
                <select name="collection_type">
                  <option value="booklist" selected={collection.collection_type === 'booklist'}>Danh sách đọc</option>
                  <option value="recommendation" selected={collection.collection_type === 'recommendation'}>Đề cử</option>
                  <option value="anthology" selected={collection.collection_type === 'anthology'}>Tuyển tập</option>
                  <option value="challenge" selected={collection.collection_type === 'challenge'}>Thử thách</option>
                </select>
              </div>
              <div>
                <label class="muted">Chế độ hiển thị</label>
                <select name="is_public">
                  <option value="1" selected={Boolean(collection.is_public)}>🌐 Công khai</option>
                  <option value="0" selected={!collection.is_public}>🔒 Riêng tư (chỉ mình tôi)</option>
                </select>
              </div>
            </div>
            <div>
              <label class="muted">Nhãn "Gu" đặc trưng (phân cách bằng dấu phẩy, tối đa 6 nhãn)</label>
              <input
                class="input"
                name="taste_tags"
                value={collection.taste_tags || ''}
                placeholder="VD: Main lý trí, Không hậu cung, Trí đấu..."
              />
            </div>
            <div>
              <label class="muted">Mô tả</label>
              <textarea name="description" rows={3} maxlength={1000} placeholder="Chủ đề, tiêu chí tuyển chọn của bộ sưu tập...">{collection.description || ''}</textarea>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="submit" class="btn btn-primary btn-sm">💾 Lưu thay đổi</button>
              <button
                type="button"
                class="btn btn-sm"
                onclick="document.getElementById('edit-collection-box').style.display='none'"
              >
                Hủy
              </button>
            </div>
          </form>
          <script
            dangerouslySetInnerHTML={{
              __html: `(function(){try{if(new URLSearchParams(location.search).get('edit')==='1'){var b=document.getElementById('edit-collection-box');if(b){b.style.display='block';b.scrollIntoView({behavior:'smooth',block:'center'});}}}catch(e){}})();`,
            }}
          />
        </div>
      )}
    </section>

    {canManage && (
      <section class="card" id="add-story" style="margin-top:16px;">
        <h3 style="margin-top:0;">➕ Thêm Truyện Vào Bộ Sưu Tập Này</h3>
        {availableStories.length === 0 ? (
          <p class="muted" style="margin:0;">
            Tất cả các truyện hiện có trên hệ thống đều đã nằm trong bộ sưu tập này, hoặc chưa có truyện công khai nào.{' '}
            <a href="/browse" style="text-decoration:underline;">Khám phá Kho Truyện →</a>
          </p>
        ) : (
          <form action={`/api/collections/${collection.id}/items`} method="post" class="grid" style="gap:10px;">
            <input type="hidden" name="collection_id" value={collection.id} />
            <input type="hidden" name="redirect_to" value={`/collections/${collection.slug}`} />
            <div class="grid grid-2" style="gap:10px;">
              <div>
                <label class="muted">Tìm nhanh truyện trong danh sách</label>
                <input
                  class="input"
                  type="search"
                  id="col-story-filter"
                  placeholder="Gõ tên truyện hoặc tên tác giả để lọc..."
                  oninput="filterCollectionStories(this.value)"
                />
              </div>
              <div>
                <label class="muted">Chọn truyện cần thêm *</label>
                <select name="story_id" id="col-story-select" required>
                  {availableStories.map((st) => (
                    <option value={st.id}>
                      {st.title} — {st.author_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
              <input
                class="input"
                name="curator_note"
                placeholder="Lời bình / lý do đề cử truyện này (tùy chọn)..."
                style="flex:1;min-width:220px;"
              />
              <button type="submit" class="btn btn-primary">+ Thêm truyện vào bộ sưu tập</button>
            </div>
          </form>
        )}
        <script
          dangerouslySetInnerHTML={{
            __html: `
function foldViText(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .replace(/đ/g, 'd');
}
function filterCollectionStories(q) {
  var sel = document.getElementById('col-story-select');
  if (!sel) return;
  if (!window._allColStoryOpts) {
    window._allColStoryOpts = Array.from(sel.options).map(function(o) {
      var text = o.textContent || '';
      return { value: o.value, text: text, folded: foldViText(text) };
    });
  }
  var kw = foldViText(String(q || '').trim());
  var filtered = !kw
    ? window._allColStoryOpts
    : window._allColStoryOpts.filter(function(o) { return o.folded.indexOf(kw) !== -1; });
  sel.innerHTML = '';
  if (filtered.length === 0) {
    var emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = '-- Không tìm thấy truyện khớp từ khóa --';
    sel.appendChild(emptyOpt);
    return;
  }
  filtered.forEach(function(o) {
    var opt = document.createElement('option');
    opt.value = o.value;
    opt.textContent = o.text;
    sel.appendChild(opt);
  });
}
`,
          }}
        />
      </section>
    )}

    <div class="grid grid-2" style="margin-top:16px;">
      {items.length === 0 ? (
        <div class="card muted">
          {canManage
            ? 'Bộ sưu tập chưa có truyện nào. Hãy chọn truyện ở khung "➕ Thêm Truyện Vào Bộ Sưu Tập Này" bên trên để thêm ngay!'
            : 'Bộ sưu tập chưa có truyện nào.'}
        </div>
      ) : (
        items.map((s) => (
          <article class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
            <div>
              <h3 style="margin:0 0 6px;">
                <a href={`/story/${s.slug}`}>{s.title}</a>
              </h3>
              <div class="muted" style="margin-bottom:8px;">
                ✍ {formatStoryCreatorLineVi(s)} · 📖 {s.chapter_count} chương{s.kudos_count > 0 ? ` · ❤ ${s.kudos_count.toLocaleString()}` : ''}
              </div>
              {s.curator_note && (
                <div class="reader-note" style="margin:8px 0 0;">
                  <strong>Lời bình người tuyển chọn:</strong> {s.curator_note}
                </div>
              )}
            </div>

            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--border);">
              <a href={`/story/${s.slug}`} class="btn btn-primary btn-sm">Đọc truyện</a>
              {canManage && (
                <form
                  action={`/api/collections/${collection.id}/items/remove`}
                  method="post"
                  style="margin:0;margin-left:auto;"
                  onsubmit="return confirm('Gỡ truyện này khỏi bộ sưu tập?')"
                >
                  <input type="hidden" name="story_id" value={s.id} />
                  <input type="hidden" name="redirect_to" value={`/collections/${collection.slug}`} />
                  <button type="submit" class="btn btn-danger btn-sm">✕ Gỡ khỏi bộ sưu tập</button>
                </form>
              )}
            </div>
          </article>
        ))
      )}
    </div>
  </Layout>
);

export const SeriesDetailPage: FC<{
  user: SessionUser | null;
  unreadNotifications: number;
  series: SeriesRow;
  stories: (StoryRow & { position: number })[];
}> = ({ user, unreadNotifications, series, stories }) => (
  <Layout title={`Bộ truyện: ${series.title}`} user={user} unreadNotifications={unreadNotifications}>
    <section class="card" style="margin-top:20px;">
      <div class="pill pill-fandom" style="margin-bottom:8px;">Bộ Truyện Liên Hoàn</div>
      <h1 style="margin:0 0 6px;">{series.title}</h1>
      <p class="muted" style="margin:0 0 8px;">{series.description || 'Chuỗi tác phẩm cùng vũ trụ.'}</p>
      <div class="muted">Tác giả: <strong>{series.author_name}</strong> · {stories.length} phần</div>
    </section>

    <div class="grid" style="margin-top:16px;">
      {stories.map((s) => (
        <article class="card" style="display:flex;justify-content:space-between;align-items:center;gap:16px;">
          <div>
            <div class="pill" style="margin-bottom:6px;">Phần {s.position}</div>
            <h3 style="margin:0 0 4px;">
              <a href={`/story/${s.slug}`}>{s.title}</a>
            </h3>
            <p class="muted" style="margin:0;">{s.summary}</p>
          </div>
          <a href={`/story/${s.slug}`} class="btn btn-primary btn-sm">Đọc phần {s.position}</a>
        </article>
      ))}
    </div>
  </Layout>
);

export const NotificationsPage: FC<{
  user: SessionUser;
  unreadNotifications: number;
  notifications: NotificationRow[];
  activeFilter?: string;
  activeType?: string;
}> = ({ user, unreadNotifications, notifications, activeFilter = 'all', activeType = 'all' }) => (
  <Layout title="Thông Báo" user={user} activePath="/notifications" unreadNotifications={unreadNotifications}>
    <div class="section-head">
      <h2>Trung Tâm Thông Báo ({unreadNotifications} chưa đọc)</h2>
      {unreadNotifications > 0 && (
        <form action="/api/notifications/read-all" method="post" style="margin:0;">
          <button type="submit" class="btn btn-sm">Đánh dấu tất cả đã đọc</button>
        </form>
      )}
    </div>

    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;" aria-label="Lọc thông báo">
      <a href="/notifications" class={`btn btn-sm ${activeFilter !== 'unread' && activeType === 'all' ? 'btn-primary' : ''}`}>Tất cả</a>
      <a href="/notifications?filter=unread" class={`btn btn-sm ${activeFilter === 'unread' ? 'btn-primary' : ''}`}>Chưa đọc ({unreadNotifications})</a>
      <a href="/notifications?type=new_chapter" class={`btn btn-sm ${activeType === 'new_chapter' ? 'btn-primary' : ''}`}>Chương mới</a>
      <a href="/notifications?type=new_comment" class={`btn btn-sm ${activeType === 'new_comment' ? 'btn-primary' : ''}`}>Bình luận</a>
      <a href="/notifications?type=paragraph_comment" class={`btn btn-sm ${activeType === 'paragraph_comment' ? 'btn-primary' : ''}`}>Bình luận đoạn</a>
    </div>

    <div class="card">
      {notifications.length === 0 ? (
        <p class="muted">Chưa có thông báo nào khớp bộ lọc.</p>
      ) : (
        <div class="grid" style="gap:10px;">
          {notifications.map((n) => (
            <div
              style={`display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px;border-radius:10px;border:1px solid var(--border);background:${
                n.is_read ? 'transparent' : 'var(--surface-2)'
              };`}
            >
              <div>
                <div style="font-weight:700;">
                  {!n.is_read && <span style="color:var(--accent);margin-right:6px;">●</span>}
                  {n.link_url ? <a href={n.link_url}>{n.title}</a> : n.title}
                  {(n.group_count || 1) > 1 && (
                    <span class="pill pill-fandom" style="margin-left:7px;">{n.group_count} chương mới</span>
                  )}
                </div>
                {n.body && <div class="muted" style="font-size:0.86rem;">{n.body}</div>}
                <div class="muted" style="font-size:0.76rem;margin-top:4px;">{n.created_at}</div>
              </div>
              {!n.is_read && (
                <form action={`/api/notifications/${n.id}/read`} method="post" style="margin:0;">
                  <button type="submit" class="btn btn-sm">Đã đọc</button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  </Layout>
);
