/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { CategoryItem, ChapterRow, PseudRow, SessionUser, StoryRow, TagRow } from '../types';
import type { PaginatedChaptersResult } from '../lib/novel-service';
import type { FeedbackTicketRow } from '../lib/support-service';
import { isAdminRole } from '../lib/auth';
import { getStudioHrefByWorkType, getStudioLabelByWorkType } from '../lib/vi-labels';
import { Layout } from './layout';

function buildWindowedPages(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 9) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const set = new Set<number>([1, totalPages]);
  for (let p = Math.max(1, currentPage - 2); p <= Math.min(totalPages, currentPage + 2); p++) {
    set.add(p);
  }
  const sorted = Array.from(set).sort((a, b) => a - b);
  const out: (number | 'ellipsis')[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('ellipsis');
    out.push(sorted[i]);
  }
  return out;
}

export const ManageStoryPage: FC<{
  user: SessionUser;
  unreadNotifications?: number;
  story: StoryRow;
  tags: TagRow[];
  chapters: ChapterRow[];
  chapterPagination?: PaginatedChaptersResult;
  categories: CategoryItem[];
  pseuds: PseudRow[];
  coauthors: { id: string; display_name: string; email: string }[];
  canDeleteStory: boolean;
  minChapterWords?: number;
  message?: string;
  error?: string;
}> = ({
  user,
  unreadNotifications = 0,
  story,
  tags,
  chapters,
  chapterPagination,
  categories,
  pseuds,
  coauthors,
  canDeleteStory,
  minChapterWords = 500,
  message,
  error,
}) => {
  const isAdmin = isAdminRole(user.role);
  const tagsString = tags.map((t) => t.name).join(', ');
  const backStudioHref = getStudioHrefByWorkType(story.work_type);
  const backStudioLabel = `← Quay lại ${getStudioLabelByWorkType(story.work_type)}`;

  const totalChapters = chapterPagination ? chapterPagination.totalChapters : chapters.length;
  const filteredCount = chapterPagination ? chapterPagination.filteredCount : chapters.length;
  const curPage = chapterPagination ? chapterPagination.page : 1;
  const pageSize = chapterPagination ? chapterPagination.pageSize : 100;
  const totalPages = chapterPagination ? chapterPagination.totalPages : 1;
  const curSort = chapterPagination ? chapterPagination.sort : 'asc';
  const curQ = chapterPagination ? chapterPagination.q : '';

  const buildPageUrl = (p: number, overrides?: { sort?: 'asc' | 'desc'; q?: string; msg?: string }) => {
    const sp = new URLSearchParams();
    const s = overrides?.sort ?? curSort;
    const qVal = overrides?.q ?? curQ;
    if (p > 1) sp.set('page', String(p));
    if (s === 'desc') sp.set('sort', 'desc');
    if (qVal) sp.set('q', qVal);
    if (overrides?.msg) sp.set('msg', overrides.msg);
    const qs = sp.toString();
    return `/studio/story/${story.id}${qs ? `?${qs}` : ''}#chapters-manager`;
  };
  const pageTokens = buildWindowedPages(curPage, totalPages);

  return (
    <Layout
      title={`Quản lý: ${story.title}`}
      user={user}
      activePath={backStudioHref}
      unreadNotifications={unreadNotifications}
    >
      <div class="section-head" style="flex-wrap:wrap;">
        <div>
          <a href={backStudioHref} class="muted" style="font-size:0.84rem;display:block;margin-bottom:4px;">
            {backStudioLabel}
          </a>
          <h2 style="margin:0;">⚙ Quản Lý Tác Phẩm: {story.title}</h2>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <a href={`/story/${story.slug}`} class="btn btn-sm">👁 Xem trang truyện</a>
          <a href="#chapters-manager" class="btn btn-sm">📑 Danh sách chương ({totalChapters.toLocaleString()})</a>
          <a href="#new-chapter" class="btn btn-primary btn-sm">+ Đăng chương mới</a>
        </div>
      </div>

      {!story.is_published && (
        <div class="card" style="margin-bottom:16px;border-color:var(--warn);">
          🔒 Tác phẩm này đang ở chế độ <strong>Tạm ẩn (Bản nháp)</strong> — chỉ bạn, đồng tác giả và Quản trị viên mới nhìn thấy.
        </div>
      )}

      {message && (
        <div class="card" style="margin-bottom:16px;border-color:var(--success);">
          ✓ {message}
        </div>
      )}
      {error && (
        <div class="card" style="margin-bottom:16px;border-color:var(--danger);">
          ⚠ {error}
        </div>
      )}

      <section class="card" style="margin-bottom:20px;">
        <h3 style="margin-top:0;">📝 Chỉnh Sửa Thông Tin Tác Phẩm</h3>
        <form
          action={`/api/stories/${story.id}/update`}
          method="post"
          enctype="multipart/form-data"
          class="grid"
          style="gap:12px;"
        >
          <div
            class="grid"
            style="gap:12px;grid-template-columns:repeat(auto-fit, minmax(min(100%, 220px), 1fr));align-items:start;"
          >
            <div style="grid-column:span 2 / auto;">
              <label class="muted" style="display:block;margin-bottom:4px;">Tên tác phẩm *</label>
              <input class="input" name="title" required value={story.title} />
              <label class="muted" style="font-size:0.78rem;display:inline-flex;align-items:center;gap:6px;margin-top:5px;">
                <input type="checkbox" name="update_slug" value="1" /> Cập nhật lại đường dẫn theo tên mới (mặc định giữ đường dẫn cũ)
              </label>
            </div>
            <div>
              <label class="muted" style="display:block;margin-bottom:4px;">Loại tác phẩm</label>
              <select
                name="work_type"
                id="edit-work-type"
                onchange="var box=document.getElementById('convert-fields-box');var lbl=document.getElementById('creator-alias-label');if(box){box.style.display=(this.value==='convert'||this.value==='translated'?'grid':'none');}if(lbl){lbl.textContent='Tên Người đăng mới (tùy chọn)';}"
              >
                <option value="original" selected={!story.work_type || story.work_type === 'original'}>✍ Truyện Sáng Tác</option>
                <option value="translated" selected={story.work_type === 'translated'}>📖 Truyện Dịch</option>
                <option value="convert" selected={story.work_type === 'convert'}>🔄 Truyện Convert</option>
              </select>
            </div>
            <div>
              <label class="muted" style="display:block;margin-bottom:4px;">Hiển thị</label>
              <select name="is_published">
                <option value="1" selected={Boolean(story.is_published)}>🌐 Công khai cho độc giả</option>
                <option value="0" selected={!story.is_published}>🔒 Tạm ẩn (Bản nháp)</option>
              </select>
            </div>
          </div>

          <div class="filter-bar-grid">
            <div>
              <label class="muted">Góc nhìn / Nhân vật chính</label>
              <select name="audience" id="edit-audience">
                <option value="male" selected={story.audience !== 'female'}>♂ Truyện Nam (Góc nhìn nam · Main nam)</option>
                <option value="female" selected={story.audience === 'female'}>♀ Truyện Nữ (Góc nhìn nữ · Main nữ)</option>
              </select>
            </div>
            <div>
              <label class="muted">Danh mục thể loại</label>
              <select name="category_id">
                <option value="">-- Chưa chọn --</option>
                {categories.map((c) => (
                  <option value={c.id} selected={story.category_id === c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label class="muted">Trạng thái tiến độ</label>
              <select name="status">
                <option value="ongoing" selected={story.status === 'ongoing'}>Đang ra</option>
                <option value="completed" selected={story.status === 'completed'}>Hoàn thành</option>
                <option value="hiatus" selected={story.status === 'hiatus'}>Tạm ngưng</option>
                <option value="oneshot" selected={story.status === 'oneshot'}>Truyện ngắn</option>
              </select>
            </div>
            <div>
              <label class="muted">Độ tuổi</label>
              <select name="rating">
                <option value="G" selected={story.rating === 'G'}>Phổ thông</option>
                <option value="T" selected={story.rating === 'T'}>13+ — Thanh thiếu niên</option>
                <option value="M" selected={story.rating === 'M'}>16+ — Trưởng thành</option>
                <option value="E" selected={story.rating === 'E'}>18+ — Nhạy cảm</option>
              </select>
            </div>
            <div>
              <label class="muted">Người đăng hiển thị</label>
              <select name="pseud_id">
                {pseuds.map((p) => (
                  <option value={p.id} selected={story.pseud_id === p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            id="convert-fields-box"
            class="grid grid-3"
            style={`gap:10px;display:${story.work_type === 'convert' || story.work_type === 'translated' ? 'grid' : 'none'};`}
          >
            <div>
              <label class="muted" id="creator-alias-label">
                Tên Người đăng mới (tùy chọn)
              </label>
              <input
                class="input"
                name="converter_name"
                placeholder="Để trống nếu dùng Người đăng bên trên..."
              />
            </div>
            <div>
              <label class="muted">Tác giả bản gốc</label>
              <input
                class="input"
                name="original_author"
                value={story.original_author || ''}
                placeholder="Tên tác giả gốc..."
              />
            </div>
            <div>
              <label class="muted">Nguồn bản gốc</label>
              <input
                class="input"
                name="source_url"
                value={story.source_url || ''}
                placeholder="Tên nguồn hoặc đường dẫn..."
              />
            </div>
          </div>

          <div>
            <label class="muted">Tóm tắt / Giới thiệu nội dung *</label>
            <textarea name="summary" rows={5} required placeholder="Giới thiệu nội dung tác phẩm...">{story.summary}</textarea>
          </div>

          <div>
            <label class="muted">Thẻ phân loại (phân cách bằng dấu phẩy)</label>
            <input
              class="input"
              name="tags"
              value={tagsString}
              placeholder="Huyền Huyễn, Hệ Thống, Slow Burn, LitRPG, Nhân Vật Chính Thông Minh"
            />
          </div>

          <div
            style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding:12px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);"
          >
            <div class="story-cover-wrap" style="width:78px;height:112px;">
              {story.cover_url ? (
                <img src={story.cover_url} alt={story.title} class="story-cover" />
              ) : (
                <div class="story-cover" style="font-size:1.3rem;">
                  <span>{story.title.slice(0, 2).toUpperCase()}</span>
                </div>
              )}
            </div>
            <div style="flex:1;min-width:220px;">
              <label class="muted" style="display:block;margin-bottom:4px;">
                Thay ảnh bìa mới (JPG, PNG, WebP, AVIF)
              </label>
              <input class="input" type="file" name="cover" accept="image/*" />
              {story.cover_url && (
                <label class="muted" style="font-size:0.82rem;display:inline-flex;align-items:center;gap:6px;margin-top:6px;">
                  <input type="checkbox" name="remove_cover" value="1" /> 🗑 Gỡ bỏ ảnh bìa hiện tại
                </label>
              )}
            </div>
          </div>

          {coauthors.length > 0 && (
            <div class="muted" style="font-size:0.84rem;">
              🤝 Đồng tác giả hiện tại: <strong>{coauthors.map((c) => `${c.display_name} (${c.email})`).join(', ')}</strong>
            </div>
          )}

          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">💾 Lưu thay đổi thông tin truyện</button>
            <a href={`/story/${story.slug}`} class="btn">Xem trang truyện</a>
          </div>
        </form>
      </section>

      <section class="card" id="chapters-manager" style="margin-bottom:20px;padding:14px 16px;">
        <div class="section-head" style="margin:0 0 10px;flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h3 style="margin:0;font-size:1.04rem;">📑 Danh Sách Chương ({totalChapters.toLocaleString()})</h3>
            <span class="muted" style="font-size:0.8rem;">
              {story.word_count.toLocaleString()} từ · {story.views.toLocaleString()} lượt đọc
            </span>
          </div>
          <a href="#new-chapter" class="btn btn-primary btn-sm" style="padding:4px 10px;min-height:30px;font-size:0.8rem;">
            + Đăng chương mới
          </a>
        </div>

        {totalChapters > 0 && (
          <form action={`/studio/story/${story.id}#chapters-manager`} method="get" class="mgr-ch-toolbar">
            <input
              class="input"
              type="search"
              name="q"
              value={curQ}
              placeholder="🔍 Tìm số chương hoặc tiêu đề..."
              style="flex:1;min-width:170px;"
            />
            <select name="sort" class="input" style="width:auto;" onchange="this.form.submit()">
              <option value="asc" selected={curSort === 'asc'}>↑ C.1 → Mới nhất</option>
              <option value="desc" selected={curSort === 'desc'}>↓ Mới nhất → C.1</option>
            </select>
            {totalPages > 1 && !curQ && (
              <select
                class="input"
                style="width:auto;"
                onchange="if(this.value)window.location.href=this.value"
              >
                {Array.from({ length: totalPages }, (_, i) => {
                  const p = i + 1;
                  const sNum =
                    curSort === 'asc'
                      ? i * pageSize + 1
                      : Math.max(1, totalChapters - i * pageSize);
                  const eNum =
                    curSort === 'asc'
                      ? Math.min((i + 1) * pageSize, totalChapters)
                      : Math.max(1, totalChapters - (i + 1) * pageSize + 1);
                  return (
                    <option value={buildPageUrl(p)} selected={p === curPage}>
                      Trang {p}/{totalPages} ({sNum}–{eNum})
                    </option>
                  );
                })}
              </select>
            )}
            <button type="submit" class="btn btn-primary btn-sm" style="min-height:32px;padding:4px 10px;">
              Tìm
            </button>
            {curQ && (
              <a href={buildPageUrl(1, { q: '' })} class="btn btn-sm" style="min-height:32px;padding:4px 9px;">
                ✕
              </a>
            )}
          </form>
        )}

        {curQ && (
          <p class="muted" style="margin:0 0 8px;font-size:0.8rem;">
            Tìm thấy <strong>{filteredCount.toLocaleString()}</strong> chương khớp <strong>"{curQ}"</strong>.
          </p>
        )}

        {totalChapters === 0 ? (
          <p class="muted" style="margin:4px 0 0;font-size:0.86rem;">
            Tác phẩm chưa có chương nào. Hãy đăng chương đầu tiên ở khung bên dưới!
          </p>
        ) : chapters.length === 0 ? (
          <p class="muted" style="margin:4px 0 0;font-size:0.86rem;">
            Không tìm thấy chương nào phù hợp với bộ lọc hiện tại.
          </p>
        ) : (
          <>
            <div class="mgr-ch-list">
              {chapters.map((ch) => {
                const isShort = isAdmin && minChapterWords > 0 && ch.word_count < minChapterWords;
                const shortDate = String(ch.published_at || '').slice(0, 10);
                return (
                  <div class={`mgr-ch-row ${!ch.is_published ? 'is-draft' : ''}`}>
                    <div class="mgr-ch-main">
                      <span class="mgr-ch-num">C.{ch.chapter_number}</span>
                      <a
                        href={`/studio/chapter/${ch.id}`}
                        class="mgr-ch-title"
                        title={`Chương ${ch.chapter_number}: ${ch.title}`}
                      >
                        {ch.title}
                      </a>
                      {!ch.is_published && <span class="mgr-ch-badge draft">🔒 Nháp</span>}
                      {ch.is_vip ? <span class="mgr-ch-badge">⭐ VIP</span> : null}
                      {ch.password_hash ? <span class="mgr-ch-badge">🔑</span> : null}
                    </div>

                    <div class="mgr-ch-meta">
                      <span style={isShort ? 'color:var(--warn);font-weight:600;' : ''} title="Số từ">
                        {ch.word_count.toLocaleString()}t{isShort ? ' ⚠' : ''}
                      </span>
                      <span title="Lượt đọc">👁 {ch.views}</span>
                      {shortDate && <span class="mgr-ch-date">{shortDate}</span>}
                    </div>

                    <div class="mgr-ch-actions">
                      <a
                        href={`/story/${story.slug}/chapter/${ch.chapter_number}`}
                        class="mgr-act-btn"
                        title="Đọc chương này"
                      >
                        👁
                      </a>
                      <a href={`/studio/chapter/${ch.id}`} class="mgr-act-btn primary" title="Chỉnh sửa chương">
                        ✏ Sửa
                      </a>
                      <form action={`/api/chapters/${ch.id}/toggle-publish`} method="post" style="margin:0;">
                        <input
                          type="hidden"
                          name="redirect_to"
                          value={buildPageUrl(curPage, {
                            msg: ch.is_published
                              ? `Đã ẩn Chương ${ch.chapter_number} về bản nháp.`
                              : `Đã công khai Chương ${ch.chapter_number}.`,
                          })}
                        />
                        <button type="submit" class="mgr-act-btn" title={ch.is_published ? 'Ẩn về bản nháp' : 'Công khai chương'}>
                          {ch.is_published ? 'Ẩn' : 'Hiện'}
                        </button>
                      </form>
                      <form
                        action={`/api/chapters/${ch.id}/delete`}
                        method="post"
                        style="margin:0;"
                        onsubmit={`return confirm('Xác nhận xóa vĩnh viễn Chương ${ch.chapter_number}? Thao tác này không thể hoàn tác.')`}
                      >
                        <input
                          type="hidden"
                          name="redirect_to"
                          value={buildPageUrl(curPage, {
                            msg: `Đã xóa Chương ${ch.chapter_number}.`,
                          })}
                        />
                        <button type="submit" class="mgr-act-btn danger" title="Xóa chương">
                          🗑
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;padding-top:8px;border-top:1px solid var(--border);">
                <span class="muted" style="font-size:0.78rem;">
                  Trang <strong>{curPage}</strong>/{totalPages} · {filteredCount.toLocaleString()} chương
                </span>
                <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">
                  {curPage > 1 && (
                    <a href={buildPageUrl(curPage - 1)} class="mgr-act-btn">←</a>
                  )}
                  {pageTokens.map((tok) =>
                    tok === 'ellipsis' ? (
                      <span class="muted" style="padding:0 3px;font-size:0.8rem;">…</span>
                    ) : (
                      <a
                        href={buildPageUrl(tok)}
                        class={`mgr-act-btn ${tok === curPage ? 'primary' : ''}`}
                      >
                        {tok}
                      </a>
                    )
                  )}
                  {curPage < totalPages && (
                    <a href={buildPageUrl(curPage + 1)} class="mgr-act-btn">→</a>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section class="card" id="new-chapter" style="margin-bottom:20px;">
        <h3 style="margin-top:0;">+ Đăng Thêm Chương Mới Cho "{story.title}"</h3>
        <form action="/api/chapters" method="post" class="grid" style="gap:10px;">
          <input type="hidden" name="story_id" value={story.id} />
          <div>
            <label class="muted">Tiêu đề chương mới *</label>
            <input class="input" name="title" required placeholder="VD: Chương tiếp theo..." />
          </div>
          <div>
            <label class="muted">Nội dung chương *</label>
            <textarea
              name="content_md"
              rows={9}
              required
              placeholder="Nhập hoặc dán nội dung chương mới tại đây..."
              oninput="updateManageNewChWords(this.value)"
            />
            <div id="manage-new-ch-words" class="muted" style="font-size:0.78rem;margin-top:4px;">
              {isAdmin
                ? `0 từ · Ngưỡng tính lượt đọc hợp lệ: ≥ ${minChapterWords} từ/chương`
                : '0 từ'}
            </div>
          </div>
          <div class="grid grid-2" style="gap:10px;align-items:center;">
            <input class="input" name="author_note_top" placeholder="Lời tác giả đầu chương (tùy chọn)..." />
            <input class="input" type="password" name="chapter_password" placeholder="Mật khẩu khóa chương (để trống nếu công khai)" />
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div style="display:flex;gap:14px;flex-wrap:wrap;">
              <label class="muted" style="font-size:0.86rem;">
                <input type="checkbox" name="is_vip" value="1" /> ⭐ Chương Thành Viên (yêu cầu đăng nhập)
              </label>
              <label class="muted" style="font-size:0.86rem;">
                <input type="checkbox" name="is_draft" value="1" /> 📝 Lưu làm bản nháp (chưa công khai)
              </label>
            </div>
            <button type="submit" class="btn btn-primary">Xuất bản chương mới</button>
          </div>
        </form>
      </section>

      {canDeleteStory && (
        <section
          class="card"
          style="border-color:var(--danger);background:color-mix(in srgb, var(--danger) 6%, var(--surface));"
        >
          <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;">
            <div>
              <h3 style="margin:0 0 4px;color:var(--danger);">🗑 Xóa Vĩnh Viễn Tác Phẩm Đã Đăng</h3>
              <p class="muted" style="margin:0;font-size:0.85rem;">
                Xóa toàn bộ tác phẩm <strong>{story.title}</strong> cùng tất cả {totalChapters.toLocaleString()} chương, ảnh bìa, bình luận và đánh giá liên quan. Không thể khôi phục sau khi xóa.
              </p>
            </div>
            <form
              action={`/api/stories/${story.id}/delete`}
              method="post"
              style="margin:0;"
              onsubmit="return confirm('CẢNH BÁO: Bạn chắc chắn muốn XÓA VĨNH VIỄN toàn bộ tác phẩm này và tất cả các chương đã đăng?')"
            >
              <button type="submit" class="btn btn-danger">🗑 Xóa vĩnh viễn tác phẩm này</button>
            </form>
          </div>
        </section>
      )}

      <script
        dangerouslySetInnerHTML={{
          __html: `
function updateManageNewChWords(txt) {
  var el = document.getElementById('manage-new-ch-words');
  if (!el) return;
  var clean = String(txt || '').trim();
  var words = clean ? clean.split(/\\s+/).length : 0;
  var isAdmin = ${isAdmin ? 'true' : 'false'};
  if (!isAdmin) {
    el.style.color = '';
    el.textContent = words + ' từ';
    return;
  }
  var minW = ${Number(minChapterWords) || 500};
  if (minW > 0 && words < minW) {
    el.style.color = 'var(--warn)';
    el.textContent = words + ' từ · Chưa đạt ngưỡng ' + minW + ' từ/chương (chỉ ghi nhận thời gian đọc, chưa +1 lượt đọc)';
  } else {
    el.style.color = 'var(--success)';
    el.textContent = words + ' từ · Đạt chuẩn tính lượt đọc hợp lệ (≥ ' + minW + ' từ)';
  }
}
`,
        }}
      />
    </Layout>
  );
};

export const EditChapterPage: FC<{
  user: SessionUser;
  unreadNotifications?: number;
  story: StoryRow;
  chapter: ChapterRow;
  prevChapterId: string | null;
  nextChapterId: string | null;
  minChapterWords?: number;
  feedbackTicket?: FeedbackTicketRow | null;
  message?: string;
  error?: string;
}> = ({
  user,
  unreadNotifications = 0,
  story,
  chapter,
  prevChapterId,
  nextChapterId,
  minChapterWords = 500,
  feedbackTicket = null,
  message,
  error,
}) => {
  const isAdmin = isAdminRole(user.role);
  return (
    <Layout
      title={`Sửa Chương ${chapter.chapter_number} — ${story.title}`}
      user={user}
      activePath={getStudioHrefByWorkType(story.work_type)}
      unreadNotifications={unreadNotifications}
    >
      <div class="section-head" style="flex-wrap:wrap;">
        <div>
          <a
            href={`/studio/story/${story.id}#chapters-manager`}
            class="muted"
            style="font-size:0.84rem;display:block;margin-bottom:4px;"
          >
            ← Quay lại Quản lý tác phẩm: {story.title}
          </a>
          <h2 style="margin:0;">
            ✏ Chỉnh Sửa Chương {chapter.chapter_number}: {chapter.title}
          </h2>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          {prevChapterId && (
            <a href={`/studio/chapter/${prevChapterId}`} class="btn btn-sm">← Chương trước</a>
          )}
          {nextChapterId && (
            <a href={`/studio/chapter/${nextChapterId}`} class="btn btn-sm">Chương sau →</a>
          )}
          <a href={`/story/${story.slug}/chapter/${chapter.chapter_number}`} class="btn btn-sm">
            👁 Mở trình đọc
          </a>
        </div>
      </div>

      {message && (
        <div class="card" style="margin-bottom:16px;border-color:var(--success);">
          ✓ {message}
        </div>
      )}
      {error && (
        <div class="card" style="margin-bottom:16px;border-color:var(--danger);">
          ⚠ {error}
        </div>
      )}

      {feedbackTicket && (
        <div
          class="card"
          style="margin-bottom:16px;border-color:#2dd4bf;background:rgba(45,212,191,0.1);"
        >
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <strong style="color:#2dd4bf;">
              ⚡ Chế độ Sửa Chương 1 Chạm — Phiếu báo lỗi #{feedbackTicket.id}
            </strong>
            <span class="pill pill-genre">{feedbackTicket.category}</span>
          </div>
          <div class="muted" style="font-size:0.82rem;margin-bottom:4px;">
            Người báo: <strong>{feedbackTicket.reporter_name}</strong> · Trạng thái:{' '}
            <strong>{feedbackTicket.status === 'resolved' ? '✓ Đã xử lý' : '⏳ Chờ sửa'}</strong>
          </div>
          <div style="white-space:pre-line;font-size:0.9rem;padding:8px 10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);">
            “{feedbackTicket.body}”
          </div>
          <div class="muted" style="font-size:0.78rem;margin-top:6px;">
            💡 Khi bạn bấm <strong>Lưu thay đổi chương</strong> bên dưới, hệ thống sẽ tự động đánh dấu phiếu báo lỗi này là <strong>Đã sửa</strong> và thông báo cảm ơn độc giả.
          </div>
        </div>
      )}

      <section class="card" style="margin-bottom:20px;">
        <form action={`/api/chapters/${chapter.id}/update`} method="post" class="grid" style="gap:12px;">
          {feedbackTicket && <input type="hidden" name="feedback_id" value={feedbackTicket.id} />}
          <div class="grid grid-4" style="gap:10px;">
            <div>
              <label class="muted">Số thứ tự chương *</label>
              <input
                class="input"
                type="number"
                name="chapter_number"
                min={1}
                required
                value={chapter.chapter_number}
              />
            </div>
            <div class="col-span-2">
              <label class="muted">Tiêu đề chương *</label>
              <input class="input" name="title" required value={chapter.title} />
            </div>
            <div>
              <label class="muted">Trạng thái chương</label>
              <select name="is_published">
                <option value="1" selected={Boolean(chapter.is_published)}>🌐 Công khai</option>
                <option value="0" selected={!chapter.is_published}>🔒 Bản nháp (Ẩn)</option>
              </select>
            </div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;flex-wrap:wrap;gap:6px;">
              <label class="muted">Nội dung chương *</label>
              <span id="edit-ch-word-meter" class="pill" style="font-size:0.76rem;">
                {chapter.word_count.toLocaleString()} từ · 👁 {chapter.views} lượt đọc
              </span>
            </div>
            <textarea
              name="content_md"
              id="edit-ch-textarea"
              rows={18}
              required
              style="line-height:1.75;font-size:0.96rem;"
              oninput="updateEditChWordMeter(this.value)"
            >
              {chapter.content_md}
            </textarea>
          </div>

          <div class="grid grid-2" style="gap:10px;">
            <div>
              <label class="muted">Lời tác giả đầu chương (tùy chọn)</label>
              <input
                class="input"
                name="author_note_top"
                value={chapter.author_note_top || ''}
                placeholder="Ghi chú hiển thị ở đầu chương..."
              />
            </div>
            <div>
              <label class="muted">Lời tác giả cuối chương (tùy chọn)</label>
              <input
                class="input"
                name="author_note_bottom"
                value={chapter.author_note_bottom || ''}
                placeholder="Ghi chú hiển thị ở cuối chương..."
              />
            </div>
          </div>

          <div
            class="grid grid-2"
            style="gap:12px;align-items:center;padding:12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);"
          >
            <div>
              <label class="muted" style="display:block;margin-bottom:4px;">
                🔑 Mật khẩu khóa chương {chapter.password_hash ? '(Hiện đang CÓ mật khẩu khóa)' : '(Hiện không khóa)'}
              </label>
              <input
                class="input"
                type="password"
                name="chapter_password"
                placeholder={
                  chapter.password_hash
                    ? 'Nhập mật khẩu mới nếu muốn đổi (để trống để giữ nguyên)...'
                    : 'Nhập mật khẩu nếu muốn khóa chương này...'
                }
              />
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              <label class="muted" style="font-size:0.86rem;">
                <input type="checkbox" name="is_vip" value="1" checked={Boolean(chapter.is_vip)} /> ⭐ Chương Thành Viên (yêu cầu độc giả đăng nhập)
              </label>
              {chapter.password_hash && (
                <label class="muted" style="font-size:0.86rem;color:var(--warn);">
                  <input type="checkbox" name="clear_password" value="1" /> 🔓 Gỡ bỏ mật khẩu khóa chương hiện tại
                </label>
              )}
            </div>
          </div>

          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
            <button type="submit" name="after_action" value="stay" class="btn btn-primary">
              💾 Lưu thay đổi chương
            </button>
            <button type="submit" name="after_action" value="manage_story" class="btn">
              💾 Lưu &amp; Về trang Quản lý truyện
            </button>
            <button type="submit" name="after_action" value="read" class="btn">
              💾 Lưu &amp; Mở đọc chương
            </button>
          </div>
        </form>
      </section>

      <section
        class="card"
        style="border-color:var(--danger);background:color-mix(in srgb, var(--danger) 5%, var(--surface));"
      >
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <strong style="color:var(--danger);">🗑 Xóa Chương {chapter.chapter_number}</strong>
            <div class="muted" style="font-size:0.84rem;">
              Xóa vĩnh viễn chương này khỏi tác phẩm và tự động cập nhật lại tổng số chương / số từ.
            </div>
          </div>
          <form
            action={`/api/chapters/${chapter.id}/delete`}
            method="post"
            style="margin:0;"
            onsubmit="return confirm('Xác nhận xóa vĩnh viễn chương này?')"
          >
            <input
              type="hidden"
              name="redirect_to"
              value={`/studio/story/${story.id}?msg=` + encodeURIComponent(`Đã xóa Chương ${chapter.chapter_number}.`)}
            />
            <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa chương này</button>
          </form>
        </div>
      </section>

      <script
        dangerouslySetInnerHTML={{
          __html: `
function updateEditChWordMeter(txt) {
  var el = document.getElementById('edit-ch-word-meter');
  if (!el) return;
  var clean = String(txt || '').trim();
  var words = clean ? clean.split(/\\s+/).length : 0;
  var isAdmin = ${isAdmin ? 'true' : 'false'};
  if (!isAdmin) {
    el.style.color = '';
    el.textContent = words + ' từ · 👁 ' + ${Number(chapter.views) || 0} + ' lượt đọc';
    return;
  }
  var minW = ${Number(minChapterWords) || 500};
  if (minW > 0 && words < minW) {
    el.style.color = 'var(--warn)';
    el.textContent = words + ' từ (< ' + minW + ' từ: chưa đủ ngưỡng +1 view)';
  } else {
    el.style.color = 'var(--success)';
    el.textContent = words + ' từ (Đạt chuẩn ≥ ' + minW + ' từ)';
  }
}
(function(){
  var ta = document.getElementById('edit-ch-textarea');
  if (ta) updateEditChWordMeter(ta.value);
})();
`,
        }}
      />
    </Layout>
  );
};
