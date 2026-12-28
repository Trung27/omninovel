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

export const ConvertStudioPage: FC<{
  user: SessionUser;
  unreadNotifications?: number;
  stories: StoryRow[];
  categories: CategoryItem[];
  pseuds?: PseudRow[];
  minChapterWords?: number;
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications = 0, stories, categories, pseuds = [], minChapterWords = 500, message, error }) => {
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
              <label class="muted">Thẻ phân loại (phân cách bằng dấu phẩy)</label>
              <input class="input" name="tags" placeholder="Tiên Hiệp, Light Novel, Isekai, Fantasy, LitRPG, Slow Burn..." />
            </div>
            <div>
              <label class="muted">Ảnh bìa truyện</label>
              <input class="input" type="file" name="cover" accept="image/*" />
            </div>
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
              <div>
                <label class="muted">Ghi chú Người đăng (tùy chọn)</label>
                <input class="input" name="author_note_top" placeholder="Lời nhắn gửi độc giả đầu chương..." />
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
        <h3 style="margin-top:0;">📥 Nhập Nhanh Nhiều Chương Dịch / Convert (Tự Động Tách Chương)</h3>
        <p class="muted" style="margin-top:0;font-size:0.85rem;">
          Tải tệp văn bản hoặc dán nhiều chương liên tiếp — mỗi chương bắt đầu bằng dòng <strong># Tên chương</strong> để hệ thống tự động tách chương.
        </p>
        <form action="/api/stories/import" method="post" enctype="multipart/form-data" class="grid" style="gap:10px;">
          <div class="filter-bar-grid">
            <div>
              <label class="muted">Hình thức</label>
              <select name="work_type" onchange="syncImportChuyenNguRole(this.value)">
                <option value="translated">📖 Truyện Dịch</option>
                <option value="convert">🔄 Truyện Convert</option>
              </select>
            </div>
            <div>
              <label class="muted">Tên tác phẩm *</label>
              <input class="input" name="title" required placeholder="Tên truyện..." />
            </div>
            <div>
              <label class="muted">Người đăng</label>
              <input class="input" id="cn-import-creator" name="converter_name" value={user.display_name} placeholder="Tên Người đăng..." />
            </div>
            <div>
              <label class="muted">Tác giả gốc</label>
              <input class="input" name="original_author" placeholder="Tác giả nguyên tác..." />
            </div>
            <div>
              <label class="muted">Danh mục thể loại</label>
              <select name="category_id">
                {categories.map((c) => (
                  <option value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
          <input class="input" type="file" name="import_file" accept=".md,.txt,.html" />
          <textarea name="raw_content" rows={4} placeholder="Hoặc dán trực tiếp nhiều chương (# Chương 1 ... # Chương 2 ...) tại đây..." />
          <div>
            <button type="submit" class="btn btn-primary btn-sm">Nhập truyện &amp; tách chương tự động</button>
          </div>
        </form>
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
