/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { CategoryItem, PseudRow, SessionUser, StoryRow } from '../types';
import { isAdminRole } from '../lib/auth';
import {
  formatAudienceBadgeVi,
  formatAudiencePillStyle,
  formatStoryStatusVi,
  formatWorkCreatorLabelVi,
  formatWorkTypeBadgeVi,
  formatWorkTypePillClass,
  formatWorkTypeShortVi,
} from '../lib/vi-labels';
import { Layout } from './layout';
import type { GlossaryTerm } from '../lib/studio-service';

export const ConvertStudioPage: FC<{
  user: SessionUser;
  unreadNotifications?: number;
  stories: StoryRow[];
  categories: CategoryItem[];
  pseuds?: PseudRow[];
  minChapterWords?: number;
  glossaryTerms?: GlossaryTerm[];
  tagSuggestions?: Array<{ name: string; slug: string; usage_count: number }>;
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications = 0, stories, categories, pseuds = [], minChapterWords = 500, glossaryTerms = [], tagSuggestions = [], message, error }) => {
  const isAdmin = isAdminRole(user.role);

  return (
    <Layout title="Phòng Chuyển Ngữ" user={user} activePath="/convert-studio" unreadNotifications={unreadNotifications}>
      <div class="section-head">
        <h2>🔄 Phòng Chuyển Ngữ — Đăng &amp; Quản Lý Truyện Dịch / Convert</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <a href="/studio" class="btn btn-sm">✍ Phòng Sáng Tác</a>
          <span class="btn btn-primary btn-sm">🔄 Phòng Chuyển Ngữ</span>
          <a href="/analytics" class="btn btn-sm">📊 Thống Kê</a>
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

      <details class="card" style="margin-bottom:16px;padding:12px 16px;">
        <summary style="cursor:pointer;font-weight:700;font-size:0.93rem;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span>✒ Quản lý &amp; Đổi Tên Người Đăng của bạn ({pseuds.length})</span>
          <span class="muted" style="font-size:0.78rem;font-weight:500;">Không được trùng tên với tài khoản khác · Bấm để mở</span>
        </summary>
        <div style="margin-top:12px;display:grid;gap:10px;">
          <div class="grid grid-2" style="gap:8px;">
            {pseuds.map((p) => (
              <form
                action={`/api/pseuds/${p.id}/rename`}
                method="post"
                style="display:flex;gap:6px;align-items:center;"
              >
                <input type="hidden" name="redirect_to" value="/convert-studio" />
                <input
                  class="input"
                  name="name"
                  required
                  minlength={2}
                  maxlength={50}
                  value={p.name}
                  style="flex:1;height:36px;padding:5px 10px;font-size:0.85rem;"
                />
                <button type="submit" class="btn btn-sm" style="height:36px;white-space:nowrap;">
                  💾 Đổi tên
                </button>
              </form>
            ))}
          </div>
          <form action="/api/pseuds" method="post" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="hidden" name="redirect_to" value="/convert-studio" />
            <input
              class="input"
              name="name"
              required
              minlength={2}
              maxlength={50}
              placeholder="Tạo thêm tên Người đăng mới (duy nhất, không trùng TK khác)..."
              style="flex:1;min-width:220px;height:38px;"
            />
            <button type="submit" class="btn btn-primary btn-sm" style="height:38px;">
              + Tạo tên Người đăng
            </button>
          </form>
        </div>
      </details>

      <div class="grid grid-2">
        <section class="card">
          <h3 style="margin-top:0;">Đăng tác phẩm Chuyển Ngữ mới</h3>
          <form action="/api/stories" method="post" enctype="multipart/form-data" class="grid" style="gap:10px;">
            <div class="grid grid-2" style="gap:10px;">
              <div>
                <label class="muted">Hình thức chuyển ngữ *</label>
                <select
                  name="work_type"
                  id="cn-work-type"
                  onchange="syncChuyenNguRoleLabel(this.value)"
                >
                  <option value="translated">📖 Truyện Dịch</option>
                  <option value="convert">🔄 Truyện Convert</option>
                </select>
              </div>
              <div>
                <label class="muted" id="cn-creator-label">Người đăng *</label>
                <input
                  class="input"
                  id="cn-creator-input"
                  name="converter_name"
                  required
                  value={user.display_name}
                  placeholder="Tên Người đăng..."
                />
              </div>
            </div>
            <div>
              <label class="muted">Tên tác phẩm *</label>
              <input class="input" name="title" required placeholder="Nhập tên truyện Dịch hoặc Convert..." />
            </div>
            <div class="grid grid-2" style="gap:10px;">
              <div>
                <label class="muted">Tác giả gốc *</label>
                <input class="input" name="original_author" required placeholder="Tên tác giả nguyên tác..." />
              </div>
              <div>
                <label class="muted">Nguồn bản gốc (tùy chọn)</label>
                <input class="input" name="source_url" placeholder="Tên nguồn hoặc đường dẫn..." />
              </div>
            </div>
            <div>
              <label class="muted">Giới thiệu nội dung *</label>
              <textarea name="summary" rows={4} required placeholder="Tóm tắt nội dung tác phẩm..." />
            </div>
            <div class="grid grid-3" style="gap:10px;">
              <div>
                <label class="muted">Góc nhìn / Nhân vật chính</label>
                <select name="audience" id="cn-audience">
                  <option value="male">♂ Truyện Nam (Góc nhìn nam · Main nam)</option>
                  <option value="female">♀ Truyện Nữ (Góc nhìn nữ · Main nữ)</option>
                </select>
              </div>
              <div>
                <label class="muted">Danh mục thể loại</label>
                <select name="category_id">
                  {categories.map((c) => (
                    <option value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label class="muted">Độ tuổi</label>
                <select name="rating">
                  <option value="G">Phổ thông</option>
                  <option value="T">13+ — Thanh thiếu niên</option>
                  <option value="M">16+ — Trưởng thành</option>
                  <option value="E">18+ — Nhạy cảm</option>
                </select>
              </div>
            </div>
            <div>
              <label class="muted">Thể loại bổ sung (chọn nhiều)</label>
              <select name="category_ids" multiple size={Math.min(6, Math.max(3, categories.length))}>
                {categories.map((c) => <option value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div class="grid grid-2" style="gap:10px;">
              <div><label class="muted">Nhân vật chính</label><input class="input" name="main_characters" maxlength={500} /></div>
              <div><label class="muted">Lịch đăng</label><input class="input" type="datetime-local" name="scheduled_publish_at" /></div>
              <div><label class="muted">SEO title</label><input class="input" name="seo_title" maxlength={180} /></div>
              <div><label class="muted">SEO description</label><textarea name="seo_description" rows={2} maxlength={320} /></div>
            </div>
            <div>
              <label class="muted">Thẻ phân loại (phân cách bằng dấu phẩy)</label>
              <input class="input" name="tags" list="convert-tag-suggestions" placeholder="Tiên Hiệp, Light Novel, Isekai, Fantasy, LitRPG" />
              <datalist id="convert-tag-suggestions">{tagSuggestions.map((t) => <option value={t.name}>{`${t.usage_count} truyện`}</option>)}</datalist>
            </div>
            <div>
              <label class="muted">Ảnh bìa truyện</label>
              <input class="input" type="file" name="cover" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" />
            </div>
            <label class="muted"><input type="checkbox" name="is_draft" value="1" /> Lưu nháp, chưa công khai/SEO</label>
            <button type="submit" class="btn btn-primary">Tạo tác phẩm Chuyển Ngữ</button>
          </form>
        </section>

        <section class="card">
          <h3 style="margin-top:0;">Đăng chương Chuyển Ngữ mới</h3>
          {stories.length === 0 ? (
            <p class="muted">Hãy tạo tác phẩm Truyện Dịch hoặc Convert đầu tiên ở cột bên trái trước khi đăng chương.</p>
          ) : (
            <form action="/api/chapters" method="post" class="grid" style="gap:10px;">
              <div>
                <label class="muted">Chọn tác phẩm *</label>
                <select name="story_id" required>
                  {stories.map((s) => (
                    <option value={s.id}>
                      [{formatWorkTypeShortVi(s.work_type)}] {s.title} ({s.chapter_count} chương)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label class="muted">Tiêu đề chương *</label>
                <input class="input" name="title" required placeholder="VD: Chương 1: Khai thiên tích địa" />
              </div>
              <div>
                <label class="muted">Nội dung chương *</label>
                <textarea
                  name="content_md"
                  id="convert-ch-content"
                  rows={9}
                  required
                  placeholder="Nhập hoặc dán nội dung chương Dịch / Convert tại đây..."
                  oninput="updateConvertWordMeter(this.value)"
                />
                <div id="convert-word-meter" class="muted" style="font-size:0.78rem;margin-top:4px;">
                  {isAdmin
                    ? `0 từ · Ngưỡng tính lượt đọc hợp lệ: ≥ ${minChapterWords} từ/chương (chống cắt nhỏ chương)`
                    : '0 từ'}
                </div>
              </div>
              <div class="grid grid-2" style="gap:10px;">
                <div><label class="muted">Lời người đăng đầu chương</label><input class="input" name="author_note_top" placeholder="Lời nhắn đầu chương..." /></div>
                <div><label class="muted">Lời người đăng cuối chương</label><input class="input" name="author_note_bottom" placeholder="Lời nhắn cuối chương..." /></div>
                <div><label class="muted">Hẹn giờ xuất bản</label><input class="input" type="datetime-local" name="scheduled_publish_at" /></div>
              </div>
              <div class="grid grid-2" style="gap:10px;align-items:center;">
                <input class="input" type="password" name="chapter_password" placeholder="Khóa mật khẩu chương (để trống nếu công khai)" />
                <div style="display:flex;gap:12px;flex-wrap:wrap;">
                  <label class="muted" style="font-size:0.84rem;">
                    <input type="checkbox" name="is_vip" value="1" /> Chương thành viên
                  </label>
                  <label class="muted" style="font-size:0.84rem;">
                    <input type="checkbox" name="is_draft" value="1" /> 📝 Lưu bản nháp (ẩn)
                  </label>
                </div>
              </div>
              <button type="submit" class="btn btn-primary">Xuất bản chương mới</button>
            </form>
          )}
        </section>
        <script
          dangerouslySetInnerHTML={{
            __html: `
function syncChuyenNguRoleLabel(val) {
  var lbl = document.getElementById('cn-creator-label');
  var inp = document.getElementById('cn-creator-input');
  if (lbl) lbl.textContent = 'Người đăng *';
  if (inp) inp.placeholder = 'Tên Người đăng...';
}
function syncImportChuyenNguRole(val) {
  var inp = document.getElementById('cn-import-creator');
  if (inp) inp.placeholder = 'Tên Người đăng...';
}
function updateConvertWordMeter(txt) {
  var el = document.getElementById('convert-word-meter');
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
      </div>

      <section class="card" style="margin-top:18px;">
        <h3 style="margin-top:0;">📥 Import TXT / Markdown / HTML / DOCX / EPUB / ZIP — xem trước trước khi ghi</h3>
        <p class="muted" style="margin-top:0;font-size:0.85rem;">
          Hệ thống chỉ tạo bản xem trước, báo chương trùng/thiếu/lỗi và cho sửa mapping số/tiêu đề trước khi xác nhận.
          Giới hạn 8MB, tối đa 200 chương; ZIP/DOCX/EPUB được kiểm tra path traversal, zip bomb, XXE và macro.
        </p>
        <form action="/api/studio/import/preview" method="post" enctype="multipart/form-data" class="grid" style="gap:10px;">
          <div class="grid grid-3" style="gap:10px;">
            <div>
              <label class="muted">Truyện đích</label>
              <select name="target_story_id">
                <option value="">Tạo truyện mới từ thông tin bên dưới</option>
                {stories.map((s) => <option value={s.id}>{s.title} ({s.chapter_count} chương)</option>)}
              </select>
            </div>
            <div>
              <label class="muted">Hình thức truyện mới</label>
              <select name="work_type" onchange="syncImportChuyenNguRole(this.value)">
                <option value="translated">📖 Truyện Dịch</option>
                <option value="convert">🔄 Truyện Convert</option>
                <option value="original">✍ Sáng tác</option>
              </select>
            </div>
            <div>
              <label class="muted">Số chương bắt đầu nếu không đánh số</label>
              <input class="input" type="number" min={1} name="start_chapter_number" placeholder="Tự suy luận" />
            </div>
          </div>
          <div class="filter-bar-grid">
            <div><label class="muted">Tên tác phẩm mới</label><input class="input" name="title" placeholder="Bắt buộc nếu tạo truyện mới" /></div>
            <div><label class="muted">Người đăng</label><input class="input" id="cn-import-creator" name="converter_name" value={user.display_name} /></div>
            <div><label class="muted">Tác giả gốc</label><input class="input" name="original_author" /></div>
            <div><label class="muted">Nguồn gốc</label><input class="input" name="source_url" placeholder="https://..." /></div>
            <div>
              <label class="muted">Thể loại truyện mới (chọn nhiều)</label>
              <select name="category_ids" multiple size={Math.min(5, Math.max(3, categories.length))}>
                {categories.map((c) => <option value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <textarea name="summary" rows={3} placeholder="Tóm tắt truyện mới (nếu tạo mới)..." />
          <div class="grid grid-3" style="gap:10px;">
            <div><label class="muted">Nhân vật chính</label><input class="input" name="main_characters" maxlength={500} /></div>
            <div><label class="muted">Tags</label><input class="input" name="tags" list="convert-tag-suggestions" /></div>
            <div><label class="muted">Lịch đăng truyện mới</label><input class="input" type="datetime-local" name="scheduled_publish_at" /></div>
            <div><label class="muted">SEO title</label><input class="input" name="seo_title" maxlength={180} /></div>
            <div><label class="muted">SEO description</label><textarea name="seo_description" rows={2} maxlength={320} /></div>
            <div>
              <label class="muted">Khi trùng chương</label>
              <select name="duplicate_strategy">
                <option value="skip">Bỏ qua chương trùng</option>
                <option value="replace">Thay thế chương trùng</option>
              </select>
            </div>
          </div>
          <input class="input" type="file" name="import_file" accept=".txt,.md,.markdown,.html,.htm,.docx,.epub,.zip" />
          <textarea name="raw_content" rows={4} placeholder="Hoặc dán nhiều chương (# Chương 1 ... # Chương 2 ...) tại đây..." />
          <div style="display:flex;gap:14px;flex-wrap:wrap;">
            <label class="muted"><input type="checkbox" name="publish_story" value="1" checked /> Công khai truyện sau import</label>
            <label class="muted"><input type="checkbox" name="publish_chapters" value="1" checked /> Công khai chương sau import</label>
            <label class="muted"><input type="checkbox" name="apply_glossary" value="1" /> Áp dụng từ điển thuật ngữ</label>
          </div>
          <div>
            <button type="submit" class="btn btn-primary btn-sm">Tạo bản xem trước import</button>
          </div>
        </form>
      </section>

      <section class="card" style="margin-top:18px;">
        <h3 style="margin-top:0;">📖 Từ điển thuật ngữ Convert</h3>
        <p class="muted" style="font-size:.86rem;">Thuật ngữ riêng theo truyện được ưu tiên hơn thuật ngữ toàn cục khi import có bật áp dụng từ điển.</p>
        <form action="/api/studio/glossary" method="post" class="grid grid-4" style="gap:10px;align-items:end;">
          <input type="hidden" name="redirect_to" value="/convert-studio" />
          <div><label class="muted">Thuật ngữ gốc *</label><input class="input" name="source_term" required maxlength={200} /></div>
          <div><label class="muted">Thuật ngữ đích *</label><input class="input" name="target_term" required maxlength={200} /></div>
          <div>
            <label class="muted">Phạm vi</label>
            <select name="story_id">
              <option value="">Toàn cục</option>
              {stories.map((s) => <option value={s.id}>{s.title}</option>)}
            </select>
          </div>
          <div><label class="muted">Ghi chú</label><input class="input" name="note" maxlength={500} /></div>
          <button type="submit" class="btn btn-primary btn-sm">Lưu thuật ngữ</button>
        </form>
        {glossaryTerms.length === 0 ? (
          <p class="muted">Chưa có thuật ngữ nào.</p>
        ) : (
          <div style="display:grid;gap:8px;margin-top:12px;">
            {glossaryTerms.map((term) => (
              <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;border-bottom:1px solid var(--border);padding-bottom:8px;">
                <span><strong>{term.source_term}</strong> → {term.target_term} {term.story_id ? <span class="pill">{stories.find((story) => story.id === term.story_id)?.title || 'Theo truyện'}</span> : <span class="pill">Toàn cục</span>} {term.note && <span class="muted">· {term.note}</span>}</span>
                <form action={`/api/studio/glossary/${term.id}/delete`} method="post" style="margin:0;">
                  <input type="hidden" name="redirect_to" value="/convert-studio" />
                  <button type="submit" class="btn btn-sm">Xóa</button>
                </form>
              </div>
            ))}
          </div>
        )}
      </section>

      <div class="section-head">
        <h2>Quản lý tác phẩm Chuyển Ngữ bạn đang đăng ({stories.length})</h2>
      </div>
      {stories.length === 0 ? (
        <div class="card muted">Bạn chưa đăng tác phẩm Truyện Dịch hoặc Convert nào.</div>
      ) : (
        <div class="grid grid-2">
          {stories.map((s) => (
            <div class="card">
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                <span class={`pill ${formatWorkTypePillClass(s.work_type)}`}>
                  {formatWorkTypeBadgeVi(s.work_type)}
                </span>
                <span class="pill" style={formatAudiencePillStyle(s.audience)}>
                  {formatAudienceBadgeVi(s.audience)}
                </span>
                {!s.is_published && <span class="pill pill-warning">🔒 Tạm ẩn</span>}
                <span class="pill">{formatStoryStatusVi(s.status)}</span>
                <span class="pill">
                  {formatWorkCreatorLabelVi(s.work_type)}: {s.author_name || user.display_name}
                </span>
                {s.original_author && <span class="pill">Tác giả gốc: {s.original_author}</span>}
              </div>
              <h3 style="margin:0 0 6px;">
                <a href={`/story/${s.slug}`}>{s.title}</a>
              </h3>
              <div class="meta-row" style="margin-bottom:12px;">
                <span>📖 {s.chapter_count} chương</span>
                <span>👁 {s.views} lượt đọc</span>
                <span>❤ {s.kudos_count} yêu thích</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding-top:10px;border-top:1px solid var(--border);">
                <a href={`/studio/story/${s.id}`} class="btn btn-primary btn-sm">
                  ⚙ Sửa thông tin truyện
                </a>
                <a href={`/studio/story/${s.id}#chapters-manager`} class="btn btn-sm">
                  📑 Sửa / Xóa chương ({s.chapter_count})
                </a>
                <a href={`/story/${s.slug}`} class="btn btn-sm">
                  👁 Xem
                </a>
                {(s.author_id === user.id || isAdminRole(user.role)) && (
                  <form
                    action={`/api/stories/${s.id}/delete`}
                    method="post"
                    style="margin:0;margin-left:auto;"
                    onsubmit="return confirm('XÁC NHẬN XÓA VĨNH VIỄN tác phẩm này và toàn bộ các chương?')"
                  >
                    <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa truyện</button>
                  </form>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Layout>
  );
};
