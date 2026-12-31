/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { CategoryItem, ChapterRow, PseudRow, SessionUser, StoryRow, TagRow } from '../types';
import type { PaginatedChaptersResult } from '../lib/novel-service';
import type { FeedbackTicketRow } from '../lib/support-service';
import { isAdminRole } from '../lib/auth';
import { getStudioHrefByWorkType, getStudioLabelByWorkType } from '../lib/vi-labels';
import { Layout } from './layout';
import { CategoryChips } from './category-chips';
import { VnDateTimeInput } from './datetime-vn';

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
  chapterIntegrity?: any;
  categories: CategoryItem[];
  pseuds: PseudRow[];
  coauthors: { id: string; display_name: string; username?: string }[];
  canDeleteStory: boolean;
  categoryIds?: string[];
  tagSuggestions?: Array<{ name: string; slug: string; usage_count: number }>;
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
  chapterIntegrity,
  categories,
  pseuds,
  coauthors,
  canDeleteStory,
  categoryIds = [],
  tagSuggestions = [],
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
              <input class="input" id="manage-story-title" name="title" required value={story.title} oninput="scheduleManageDuplicateCheck()" /><div id="manage-duplicate-result" class="muted" style="font-size:.8rem;margin-top:4px;"></div>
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
                <option value="convert" selected={story.work_type === 'convert'}>🔄 Truyện Chuyển Ngữ</option>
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
                <option value="male" selected={story.audience !== 'female'}>♂ Truyện Nam</option>
                <option value="female" selected={story.audience === 'female'}>♀ Truyện Nữ</option>
              </select>
            </div>
            <div>
              <label class="muted">Thể loại chính</label>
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
                <option value="T" selected={story.rating === 'T'}>13+ Thiếu niên</option>
                <option value="M" selected={story.rating === 'M'}>16+ Trưởng thành</option>
                <option value="E" selected={story.rating === 'E'}>18+ Nhạy cảm</option>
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
            <label class="muted">Thể loại bổ sung (chọn nhiều)</label>
            <CategoryChips categories={categories} selectedIds={categoryIds} />
          </div>
          <div class="grid grid-3 studio-meta-grid" style="gap:10px;">
            <div><label class="muted">Nhân vật chính</label><input class="input" name="main_characters" maxlength={500} value={story.main_characters || ''} placeholder="VD: Nguyễn Văn A, Trần Thị B" /><div class="muted field-note">Nhiều nhân vật cách nhau bằng dấu phẩy.</div></div>
            <div><label class="muted">Lịch đăng truyện</label><VnDateTimeInput name="scheduled_publish_at" value={story.scheduled_publish_at} /><div class="muted field-note">Lịch tương lai sẽ giữ truyện ở trạng thái nháp đến hạn.</div></div>
            <div><label class="muted">Tiêu đề SEO</label><input class="input" name="seo_title" maxlength={180} value={story.seo_title || ''} /></div>
            <div><label class="muted">Mô tả SEO</label><textarea name="seo_description" rows={2} maxlength={320}>{story.seo_description || ''}</textarea></div>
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
              list="manage-tag-suggestions"
              placeholder="Huyền Huyễn, Hệ Thống, Slow Burn, LitRPG"
            />
            <datalist id="manage-tag-suggestions">{tagSuggestions.map((t) => <option value={t.name}>{`${t.usage_count} truyện`}</option>)}</datalist>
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
              <input class="input" type="file" name="cover" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onchange="previewManageCover(this)" /><input type="hidden" id="manage-cover-crop" name="cover_crop_json" value={story.cover_crop_json || ''} />
              {story.cover_url && (
                <label class="muted" style="font-size:0.82rem;display:inline-flex;align-items:center;gap:6px;margin-top:6px;">
                  <input type="checkbox" name="remove_cover" value="1" /> 🗑 Gỡ bỏ ảnh bìa hiện tại
                </label>
              )}
              <div class="grid grid-3" style="gap:8px;margin-top:10px;align-items:start;">
                <div><div class="muted" style="font-size:.78rem;">Thẻ truyện 2:3</div><div id="manage-cover-card-box" style="aspect-ratio:2/3;background:var(--surface);border:1px solid var(--border);border-radius:10px;overflow:hidden;"><img id="manage-cover-card" src={story.cover_url || ''} alt="Bìa thẻ truyện" style={`width:100%;height:100%;object-fit:cover;${story.cover_url ? '' : 'display:none;'}`} /></div></div>
                <div><div class="muted" style="font-size:.78rem;">Chi tiết</div><div id="manage-cover-detail-box" style="aspect-ratio:4/5;background:var(--surface);border:1px solid var(--border);border-radius:10px;overflow:hidden;"><img id="manage-cover-detail" src={story.cover_url || ''} alt="Bìa chi tiết" style={`width:100%;height:100%;object-fit:cover;${story.cover_url ? '' : 'display:none;'}`} /></div></div>
                <div class="card" style="padding:10px;"><strong>{story.title}</strong><p class="muted" style="font-size:.84rem;">{story.summary}</p></div>
              </div>
              <div class="grid grid-3" style="gap:8px;margin-top:8px;">
                <label class="muted" style="font-size:.8rem;">Cắt ngang <input id="manage-crop-x" type="range" min="0" max="100" value="50" oninput="updateManageCoverCrop()" /></label>
                <label class="muted" style="font-size:.8rem;">Cắt dọc <input id="manage-crop-y" type="range" min="0" max="100" value="50" oninput="updateManageCoverCrop()" /></label>
                <label class="muted" style="font-size:.8rem;">Phóng to <input id="manage-crop-zoom" type="range" min="1" max="2" step="0.05" value="1" oninput="updateManageCoverCrop()" /></label>
              </div>
              <div class="muted" style="font-size:.76rem;">Crop lưu metadata/CSS, chưa tạo biến thể ảnh server.</div>
            </div>
          </div>

          {coauthors.length > 0 && (
            <div class="muted" style="font-size:0.84rem;">
              🤝 Đồng tác giả hiện tại: <strong>{coauthors.map((c) => c.username ? `${c.display_name} (@${c.username})` : c.display_name).join(', ')}</strong>
            </div>
          )}

          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">💾 Lưu thay đổi thông tin truyện</button>
            <a href={`/story/${story.slug}`} class="btn">Xem trang truyện</a>
          </div>
        </form>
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
          <div class="grid grid-3" style="gap:10px;align-items:center;">
            <input class="input" name="author_note_top" placeholder="Lời tác giả đầu chương..." />
            <input class="input" name="author_note_bottom" placeholder="Lời tác giả cuối chương..." />
            <VnDateTimeInput name="scheduled_publish_at" ariaLabel="Hẹn giờ xuất bản" />
            <div><input class="input" type="password" name="chapter_password" autocomplete="new-password" placeholder="Mật khẩu chương (tùy chọn)" /><div class="muted field-note">Để trống nếu chương công khai.</div></div>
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

        {chapterIntegrity && (
          <div style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin:10px 0;">
            <strong>Kiểm tra mục lục:</strong>{' '}
            <span class="muted" style="font-size:0.84rem;">
              {chapterIntegrity.r2Only
                ? 'Truyện lưu chương trên R2, chưa có metadata để kiểm tra từng chương.'
                : `${chapterIntegrity.metadataRows}/${chapterIntegrity.storedChapterCount} chương metadata · thiếu ${chapterIntegrity.missingCount} · trùng ${chapterIntegrity.duplicates.length} số · lệch tiêu đề ${chapterIntegrity.titleMismatches.length} · nháp/ẩn/xóa mềm ${chapterIntegrity.unpublished.length}`}
            </span>{' '}
            <a href={`/api/studio/chapters/integrity?story_id=${story.id}`} target="_blank" rel="noreferrer">Xem dữ liệu kiểm tra</a>{' · '}
            <a href={`/api/studio/chapters/integrity?story_id=${story.id}&format=csv`}>Xuất lỗi CSV</a>
            {!chapterIntegrity.r2Only && chapterIntegrity.missingRanges.length > 0 && (
              <div class="muted" style="font-size:0.82rem;margin-top:5px;">
                Khoảng thiếu: {chapterIntegrity.missingRanges.slice(0, 12).map((r: any) => r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`).join(', ')}
              </div>
            )}
          </div>
        )}
        <form id="chapter-bulk-form" method="post" action="/api/studio/chapters/bulk" style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px;">
          <input type="hidden" name="story_id" value={story.id} />
          <input type="hidden" name="redirect_to" value={`/studio/story/${story.id}#chapters-manager`} />
          <select name="action" aria-label="Hành động chương hàng loạt">
            <option value="publish">Công khai đã chọn</option>
            <option value="hide">Ẩn đã chọn</option>
            <option value="delete_soft">Xóa mềm đã chọn</option>
            <option value="restore">Khôi phục + công khai</option>
          </select>
          <input class="input" name="reason" placeholder="Lý do thao tác..." style="flex:1;min-width:150px;" />
          <label class="muted" style="display:inline-flex;gap:5px;align-items:center;font-size:0.82rem;">
            <input type="checkbox" name="confirm" value="1" /> Xác nhận
          </label>
          <button class="btn btn-primary btn-sm" type="submit">Áp dụng chương đã chọn</button>
        </form>

        {totalChapters === 0 ? (
          <p class="muted" style="margin:4px 0 0;font-size:0.86rem;">
            Tác phẩm chưa có chương nào. Hãy đăng chương đầu tiên ở khung phía trên!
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
                      <input type="checkbox" name="ids" value={ch.id} form="chapter-bulk-form" aria-label={`Chọn chương ${ch.chapter_number}`} />
                      <span class="mgr-ch-num">C.{ch.chapter_number}</span>
                      <a
                        href={`/studio/chapter/${ch.id}`}
                        class="mgr-ch-title"
                        title={ch.title ? `Chương ${ch.chapter_number}: ${ch.title}` : `Chương ${ch.chapter_number}`}
                      >
                        {ch.title}
                      </a>
                      {!ch.is_published && <span class="mgr-ch-badge draft">🔒 Nháp</span>}
                      {(ch as any).deleted_at && <span class="mgr-ch-badge draft">Đã xóa mềm</span>}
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
const STORY_ID_FOR_DUPLICATE = ${JSON.stringify(story.id).replace(/</g, '\\u003c')};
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
let manageDuplicateTimer = null;
function scheduleManageDuplicateCheck() {
  clearTimeout(manageDuplicateTimer);
  manageDuplicateTimer = setTimeout(checkManageDuplicate, 450);
}
async function checkManageDuplicate() {
  const title = document.getElementById('manage-story-title')?.value.trim() || '';
  const box = document.getElementById('manage-duplicate-result');
  if (!box || title.length < 3) return;
  try {
    const res = await fetch('/api/studio/story-duplicate?title=' + encodeURIComponent(title) + '&exclude_story_id=' + encodeURIComponent(STORY_ID_FOR_DUPLICATE));
    const data = await res.json();
    const matches = [...(data.exactTitle || []), ...(data.similarTitle || [])];
    box.textContent = matches.length ? '⚠ Truyện tương tự: ' + matches.slice(0, 3).map((m) => m.title).join(' · ') : '✓ Chưa thấy tên trùng.';
  } catch (e) { box.textContent = ''; }
}
function previewManageCover(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  ['manage-cover-card','manage-cover-detail'].forEach((id) => {
    let img = document.getElementById(id);
    if (!img) {
      img = document.createElement('img');
      img.id = id;
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
      const slot = document.getElementById(id + '-box');
      if (slot) slot.appendChild(img);
    }
    img.style.display = 'block';
    img.src = url;
  });
  updateManageCoverCrop();
}
function updateManageCoverCrop() {
  const x = Number(document.getElementById('manage-crop-x')?.value || 50);
  const y = Number(document.getElementById('manage-crop-y')?.value || 50);
  const zoom = Number(document.getElementById('manage-crop-zoom')?.value || 1);
  ['manage-cover-card','manage-cover-detail'].forEach((id) => {
    const img = document.getElementById(id);
    if (img) { img.style.objectPosition = x + '% ' + y + '%'; img.style.transform = 'scale(' + zoom + ')'; }
  });
  const hidden = document.getElementById('manage-cover-crop');
  if (hidden) hidden.value = JSON.stringify({ x, y, zoom, ratio: '2:3' });
}
(function hydrateInitialManageCoverCrop() {
  try {
    const hidden = document.getElementById('manage-cover-crop');
    if (!hidden || !hidden.value) return;
    const parsed = JSON.parse(hidden.value);
    if (!parsed || typeof parsed !== 'object') return;
    const xEl = document.getElementById('manage-crop-x');
    const yEl = document.getElementById('manage-crop-y');
    const zEl = document.getElementById('manage-crop-zoom');
    if (xEl && Number.isFinite(Number(parsed.x))) xEl.value = String(parsed.x);
    if (yEl && Number.isFinite(Number(parsed.y))) yEl.value = String(parsed.y);
    if (zEl && Number.isFinite(Number(parsed.zoom))) zEl.value = String(parsed.zoom);
    updateManageCoverCrop();
  } catch (e) {}
})();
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
  autosaveDraft?: Record<string, unknown> | null;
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
  autosaveDraft = null,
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
          {(feedbackTicket.paragraph_excerpt || feedbackTicket.suggested_fix || feedbackTicket.attachment_name) && (
            <div class="muted" style="font-size:.86rem;margin-top:8px;display:grid;gap:4px;">
              {feedbackTicket.error_type && <span>Loại lỗi: {feedbackTicket.error_type} · Mức độ: {feedbackTicket.severity || 'normal'}</span>}
              {feedbackTicket.paragraph_excerpt && <span>Đoạn {(feedbackTicket.paragraph_index ?? 0) + 1}: “{feedbackTicket.paragraph_excerpt}”</span>}
              {feedbackTicket.suggested_fix && <span>Đề xuất sửa: {feedbackTicket.suggested_fix}</span>}
              {feedbackTicket.attachment_name && <a href={`/api/feedback/tickets/${feedbackTicket.id}/attachment`}>Xem ảnh đính kèm riêng tư</a>}
            </div>
          )}
          <div class="muted" style="font-size:0.78rem;margin-top:6px;">
            💡 Khi bạn bấm <strong>Lưu thay đổi chương</strong> bên dưới, hệ thống sẽ tự động đánh dấu phiếu báo lỗi này là <strong>Đã sửa</strong> và thông báo cảm ơn độc giả.
          </div>
        </div>
      )}

      <section class="card" style="margin-bottom:20px;">
        <div id="chapter-autosave-banner" class="card" style="display:none;margin-bottom:12px;border-color:var(--warn);">
          <strong>Có bản nháp tự động chưa lưu chính thức.</strong>
          <span id="chapter-autosave-time" class="muted"></span>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" onclick="restoreChapterAutosave()">Khôi phục nháp</button>
            <button type="button" class="btn btn-sm" onclick="discardChapterAutosave()">Bỏ nháp</button>
          </div>
        </div>
        <form id="edit-chapter-form" action={`/api/chapters/${chapter.id}/update`} method="post" class="grid" style="gap:12px;">
          <input type="hidden" name="draft_key" value={`chapter:${chapter.id}`} />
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
              <input class="input" id="edit-ch-title" name="title" required value={chapter.title} oninput="scheduleChapterAutosave()" />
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
              oninput="updateEditChWordMeter(this.value);scheduleChapterAutosave();renderChapterPreview();"
            >
              {chapter.content_md}
            </textarea>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center;">
              <label class="btn btn-sm" style="cursor:pointer;">🖼 Chèn ảnh R2<input id="chapter-image-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" style="display:none;" onchange="uploadChapterImage(this)" /></label>
              <button type="button" class="btn btn-sm" onclick="checkChapterDuplicate()">Kiểm tra trùng nội dung</button>
              <span id="chapter-autosave-status" class="muted" style="font-size:.82rem;">Autosave sẵn sàng</span>
              <span id="chapter-duplicate-result" class="muted" style="font-size:.82rem;"></span>
            </div>
            <details style="margin-top:10px;">
              <summary style="cursor:pointer;font-weight:700;">Xem trước như trình đọc</summary>
              <div id="chapter-preview" class="reader-paper" style="margin-top:10px;padding:18px;line-height:1.85;"></div>
            </details>
          </div>

          <div class="grid grid-3 studio-meta-grid" style="gap:10px;">
            <div>
              <label class="muted">Hẹn giờ xuất bản</label>
              <VnDateTimeInput name="scheduled_publish_at" value={chapter.scheduled_publish_at} />
              <div class="muted field-note">Lịch tương lai giữ chương ở bản nháp đến hạn.</div>
            </div>
            <div>
              <label class="muted">Lời tác giả đầu chương (tùy chọn)</label>
              <input
                class="input"
                id="edit-note-top" name="author_note_top" oninput="scheduleChapterAutosave()"
                value={chapter.author_note_top || ''}
                placeholder="Ghi chú hiển thị ở đầu chương..."
              />
            </div>
            <div>
              <label class="muted">Lời tác giả cuối chương (tùy chọn)</label>
              <input
                class="input"
                id="edit-note-bottom" name="author_note_bottom" oninput="scheduleChapterAutosave()"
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
                autocomplete="new-password"
                placeholder={chapter.password_hash ? 'Mật khẩu mới (tùy chọn)' : 'Mật khẩu khóa (tùy chọn)'}
              />
              <div class="muted field-note">
                {chapter.password_hash ? 'Để trống để giữ nguyên mật khẩu hiện tại.' : 'Để trống nếu chương công khai.'}
              </div>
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

      <section class="card" style="margin-bottom:20px;">
        <h3 style="margin-top:0;">Tách / gộp chương an toàn</h3>
        <p class="muted" style="font-size:.86rem;">Thao tác chỉ tạo chương nháp mới; chương gốc không bị xóa hoặc đánh số lại. Hãy kiểm tra nháp trước khi công khai.</p>
        <div class="grid grid-2" style="gap:14px;">
          <form action={`/api/studio/chapters/${chapter.id}/split`} method="post" class="grid" style="gap:8px;">
            <label class="muted">Đoạn chữ ngắn tại điểm muốn tách</label>
            <input class="input" name="marker" required placeholder="Nhập nguyên văn vài chữ đầu phần sau..." />
            <button type="submit" class="btn btn-sm">Tạo nháp từ phần sau điểm tách</button>
          </form>
          <form action="/api/studio/chapters/merge" method="post" class="grid" style="gap:8px;">
            <label class="muted">ID các chương cần gộp, phân cách bằng dấu phẩy</label>
            <input class="input" name="chapter_ids" required placeholder={`${chapter.id}, id-chuong-khac`} />
            <button type="submit" class="btn btn-sm">Tạo nháp gộp</button>
          </form>
        </div>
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
const CHAPTER_ID_FOR_AUTOSAVE = ${JSON.stringify(chapter.id).replace(/</g, '\\u003c')};
const STORY_ID_FOR_AUTOSAVE = ${JSON.stringify(story.id).replace(/</g, '\\u003c')};
const SERVER_AUTOSAVE_JSON = ${JSON.stringify(autosaveDraft).replace(/</g, '\\u003c')};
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
// --- Chapter editor tools: autosave / preview / image / duplicate check ---
// These handlers are referenced by the form controls above; they call the
// existing /api/studio/* endpoints.
var autosaveTimer = null;
function chapterField(id) { return document.getElementById(id); }
function setAutosaveStatus(text) {
  var el = chapterField('chapter-autosave-status');
  if (el) el.textContent = text;
}
window.scheduleChapterAutosave = function() {
  setAutosaveStatus('Đang chờ lưu nháp…');
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(function() {
    var payload = {
      draft_key: 'chapter:' + CHAPTER_ID_FOR_AUTOSAVE,
      story_id: STORY_ID_FOR_AUTOSAVE,
      chapter_id: CHAPTER_ID_FOR_AUTOSAVE,
      title: chapterField('edit-ch-title') ? chapterField('edit-ch-title').value : '',
      content_md: chapterField('edit-ch-textarea') ? chapterField('edit-ch-textarea').value : '',
      author_note_top: chapterField('edit-note-top') ? chapterField('edit-note-top').value : '',
      author_note_bottom: chapterField('edit-note-bottom') ? chapterField('edit-note-bottom').value : ''
    };
    fetch('/api/studio/autosave', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function(res) {
      setAutosaveStatus(res.ok ? 'Đã lưu nháp tự động lúc ' + new Date().toLocaleTimeString('vi-VN') : 'Không lưu được nháp tự động.');
    }).catch(function() { setAutosaveStatus('Không lưu được nháp tự động (mất mạng).'); });
  }, 1500);
};
window.restoreChapterAutosave = function() {
  var draft = SERVER_AUTOSAVE_JSON;
  if (!draft) return;
  if (chapterField('edit-ch-title') && draft.title) chapterField('edit-ch-title').value = draft.title;
  if (chapterField('edit-ch-textarea') && draft.content_md) {
    chapterField('edit-ch-textarea').value = draft.content_md;
    updateEditChWordMeter(draft.content_md);
  }
  if (chapterField('edit-note-top')) chapterField('edit-note-top').value = draft.author_note_top || '';
  if (chapterField('edit-note-bottom')) chapterField('edit-note-bottom').value = draft.author_note_bottom || '';
  var banner = chapterField('chapter-autosave-banner');
  if (banner) banner.style.display = 'none';
  setAutosaveStatus('Đã khôi phục bản nháp tự động.');
  window.renderChapterPreview();
};
window.discardChapterAutosave = function() {
  fetch('/api/studio/autosave/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft_key: 'chapter:' + CHAPTER_ID_FOR_AUTOSAVE })
  }).catch(function() {});
  var banner = chapterField('chapter-autosave-banner');
  if (banner) banner.style.display = 'none';
  setAutosaveStatus('Đã bỏ bản nháp tự động.');
};
window.renderChapterPreview = function() {
  var box = chapterField('chapter-preview');
  var ta = chapterField('edit-ch-textarea');
  if (!box || !ta) return;
  var esc = function(t) {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  };
  var html = esc(ta.value)
    .replace(/!\\[([^\\]]*)\\]\\((https:[^)\\s]+)\\)/g, '<img alt="$1" src="$2" style="max-width:100%;height:auto;" />')
    .replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>')
    .replace(/\\*([^*]+)\\*/g, '<em>$1</em>');
  box.innerHTML = html.split(/\\n\\s*\\n/).map(function(par) {
    return '<p>' + par.replace(/\\n/g, '<br />') + '</p>';
  }).join('');
};
window.uploadChapterImage = function(input) {
  var file = input && input.files && input.files[0];
  if (!file) return;
  var form = new FormData();
  form.append('image', file);
  form.append('story_id', STORY_ID_FOR_AUTOSAVE);
  setAutosaveStatus('Đang tải ảnh lên…');
  fetch('/api/studio/chapter-image', { method: 'POST', body: form })
    .then(function(res) { return res.json().then(function(data) { return { ok: res.ok, data: data }; }); })
    .then(function(out) {
      if (!out.ok) { setAutosaveStatus(out.data.error || 'Không tải được ảnh.'); return; }
      var ta = chapterField('edit-ch-textarea');
      if (ta) {
        var nl = String.fromCharCode(10); var insert = nl + nl + (out.data.markdown || ('![Ảnh minh họa](' + out.data.url + ')')) + nl + nl;
        var start = ta.selectionStart || ta.value.length;
        ta.value = ta.value.slice(0, start) + insert + ta.value.slice(start);
        updateEditChWordMeter(ta.value);
        window.scheduleChapterAutosave();
        window.renderChapterPreview();
      }
      setAutosaveStatus('Đã chèn ảnh vào chương.');
    })
    .catch(function() { setAutosaveStatus('Không tải được ảnh (mất mạng).'); })
    .finally(function() { input.value = ''; });
};
window.checkChapterDuplicate = function() {
  var out = chapterField('chapter-duplicate-result');
  if (out) out.textContent = 'Đang kiểm tra…';
  fetch('/api/studio/chapter-duplicate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      story_id: STORY_ID_FOR_AUTOSAVE,
      chapter_id: CHAPTER_ID_FOR_AUTOSAVE,
      title: chapterField('edit-ch-title') ? chapterField('edit-ch-title').value : '',
      content_md: chapterField('edit-ch-textarea') ? chapterField('edit-ch-textarea').value : ''
    })
  }).then(function(res) { return res.json(); }).then(function(data) {
    if (!out) return;
    var dup = (data.duplicates || []).length;
    var same = (data.sameTitle || []).length;
    out.textContent = dup || same
      ? 'Cảnh báo: ' + dup + ' chương trùng nội dung, ' + same + ' chương trùng tiêu đề.'
      : 'Không trùng nội dung hay tiêu đề với chương khác.';
  }).catch(function() { if (out) out.textContent = 'Không kiểm tra được (mất mạng).'; });
};
(function() {
  var draft = SERVER_AUTOSAVE_JSON;
  var ta = chapterField('edit-ch-textarea');
  if (draft && draft.content_md && ta && draft.content_md !== ta.value) {
    var banner = chapterField('chapter-autosave-banner');
    var time = chapterField('chapter-autosave-time');
    if (banner) banner.style.display = 'block';
    if (time && draft.updated_at) time.textContent = ' Lưu lúc ' + draft.updated_at + ' (UTC).';
  }
  window.renderChapterPreview();
})();
`,
        }}
      />
    </Layout>
  );
};
