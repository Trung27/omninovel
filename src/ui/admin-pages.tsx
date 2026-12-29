/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { CategoryItem, TagRow } from '../types';
import type { AdminEntity, ModerationItem, PageResult } from '../lib/admin-service';

export interface AdminOperationsData {
  dashboard: any;
  moderation: PageResult<ModerationItem>;
  moderationFilters: Record<string, string>;
  entity: AdminEntity;
  table: PageResult<Record<string, unknown>>;
  tableFilters: Record<string, string>;
  categories: CategoryItem[];
  tags: TagRow[];
  query: Record<string, string>;
}

const ENTITY_LABELS: Record<AdminEntity, string> = {
  stories: 'Truyện', chapters: 'Chương', users: 'Thành viên', categories: 'Thể loại',
  tags: 'Thẻ', collections: 'Bộ sưu tập', challenges: 'Thử thách', news: 'Tin tức', audit: 'Nhật ký',
};

const COLUMN_LABELS: Record<string, string> = {
  id: 'ID', slug: 'Slug', title: 'Tiêu đề', name: 'Tên', display_name: 'Tên hiển thị',
  username: 'Username', email: 'Email', role: 'Vai trò', is_banned: 'Khóa',
  work_type: 'Loại', original_author: 'Tác giả gốc', uploader_name: 'Người đăng',
  category_name: 'Thể loại', status: 'Trạng thái', is_published: 'Công khai',
  moderation_status: 'Kiểm duyệt', is_featured: 'Nổi bật', chapter_count: 'Chương',
  chapter_number: 'Chương', word_count: 'Từ', views: 'Lượt đọc', rating_avg: 'Điểm',
  has_cover: 'Bìa', updated_at: 'Cập nhật', created_at: 'Tạo lúc', story_title: 'Truyện',
  is_vip: 'VIP', has_password: 'Mật khẩu', story_count: 'Truyện', comment_count: 'Bình luận',
  audience_group: 'Góc nhìn', sort_order: 'Thứ tự', tag_type: 'Loại thẻ',
  canonical_name: 'Thẻ chuẩn', actual_usage_count: 'Đang dùng', owner_name: 'Chủ sở hữu',
  is_public: 'Công khai', item_count: 'Mục', creator_name: 'Người tạo', is_open: 'Đang mở',
  entry_count: 'Bài dự thi', author_name: 'Tác giả', actor_name: 'Người thao tác',
  actor_role: 'Vai trò', action: 'Hành động', target: 'Đối tượng', result: 'Kết quả', reason: 'Lý do',
};

const ENTITY_COLUMNS: Record<AdminEntity, string[]> = {
  stories: ['title', 'work_type', 'original_author', 'uploader_name', 'category_name', 'status', 'is_published', 'chapter_count', 'views', 'updated_at'],
  chapters: ['chapter_number', 'title', 'is_published', 'moderation_status', 'is_vip', 'has_password', 'word_count', 'views', 'updated_at'],
  users: ['display_name', 'username', 'email', 'role', 'is_banned', 'story_count', 'comment_count', 'created_at'],
  categories: ['name', 'slug', 'audience_group', 'sort_order', 'story_count'],
  tags: ['name', 'slug', 'tag_type', 'canonical_name', 'actual_usage_count'],
  collections: ['title', 'owner_name', 'is_public', 'is_featured', 'item_count', 'updated_at'],
  challenges: ['title', 'creator_name', 'is_open', 'entry_count', 'created_at'],
  news: ['title', 'author_name', 'is_published', 'created_at'],
  audit: ['created_at', 'actor_name', 'actor_role', 'action', 'target', 'result', 'reason'],
};

const BULK_ACTIONS: Partial<Record<AdminEntity, Array<[string, string]>>> = {
  stories: [['publish', 'Công khai'], ['hide', 'Ẩn'], ['feature', 'Đánh dấu nổi bật'], ['unfeature', 'Bỏ nổi bật'], ['status', 'Đổi trạng thái tiến độ'], ['recalculate', 'Tính lại thống kê']],
  chapters: [['publish', 'Công khai'], ['hide', 'Ẩn'], ['delete_soft', 'Xóa mềm'], ['restore', 'Khôi phục + công khai']],
  users: [['role', 'Đổi vai trò'], ['ban', 'Khóa tài khoản'], ['unban', 'Mở khóa']],
  collections: [['publish', 'Công khai'], ['hide', 'Ẩn'], ['feature', 'Nổi bật'], ['unfeature', 'Bỏ nổi bật']],
  challenges: [['open', 'Mở'], ['close', 'Đóng']],
  news: [['publish', 'Công khai'], ['hide', 'Ẩn']],
};

function hrefWith(query: Record<string, string>, patch: Record<string, string | number | undefined>, hash = 'tab-operations') {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...query, ...patch })) {
    if (v !== undefined && String(v) !== '') sp.set(k, String(v));
  }
  const qs = sp.toString();
  return `/admin${qs ? `?${qs}` : ''}#${hash}`;
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number') return value.toLocaleString('vi-VN');
  return String(value);
}

const Pagination: FC<{
  page: number; totalPages: number; total: number; query: Record<string, string>; param: string;
}> = ({ page, totalPages, total, query, param }) => (
  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px;">
    <span class="muted" style="font-size:0.8rem;">Trang {page}/{totalPages} · {total.toLocaleString()} mục</span>
    {page > 1 && <a class="btn btn-sm" href={hrefWith(query, { [param]: page - 1 })}>← Trước</a>}
    {page < totalPages && <a class="btn btn-sm" href={hrefWith(query, { [param]: page + 1 })}>Sau →</a>}
  </div>
);

export const AdminOperationsPanel: FC<{ data: AdminOperationsData }> = ({ data }) => {
  const { dashboard, moderation, moderationFilters, entity, table, tableFilters, categories, tags, query } = data;
  const bulkActions = BULK_ACTIONS[entity] || [];
  const columns = ENTITY_COLUMNS[entity];
  const exportParams = new URLSearchParams();
  for (const [k, v] of Object.entries(tableFilters)) if (v) exportParams.set(k, v);
  if (entity === 'chapters' && tableFilters.story_id) exportParams.set('story_id', tableFilters.story_id);

  return (
    <div id="admin-operations">
      <section class="card" style="margin-bottom:12px;">
        <div class="section-head" style="margin:0 0 10px;">
          <h3 style="margin:0;font-size:1rem;">📈 Dashboard vận hành theo khoảng ngày</h3>
          <span class="muted" style="font-size:0.8rem;">
            {dashboard.range.from} → {dashboard.range.to} · so với {dashboard.range.prevFrom} → {dashboard.range.prevTo}
          </span>
        </div>
        <form method="get" action="/admin#tab-operations" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          {Object.entries(query).filter(([k]) => !['from', 'to'].includes(k)).map(([k, v]) => (
            <input type="hidden" name={k} value={v} />
          ))}
          <input class="input" type="date" name="from" value={dashboard.range.from} aria-label="Từ ngày" />
          <input class="input" type="date" name="to" value={dashboard.range.to} aria-label="Đến ngày" />
          <button class="btn btn-primary btn-sm" type="submit">Xem bảng điều khiển</button>
        </form>
        <div class="admin-kpi-grid">
          {dashboard.metrics.map((m: any) => (
            <div class="admin-kpi-card">
              <span class="admin-kpi-label">{m.label}</span>
              <span class="admin-kpi-val">{Number(m.current).toLocaleString()}</span>
              <span class="muted" style="font-size:0.76rem;">
                {m.hasData
                  ? `${m.change >= 0 ? '+' : ''}${Number(m.change).toLocaleString()} (${m.changePercent}%) so kỳ trước`
                  : 'Chưa có dữ liệu trong hai kỳ'}
              </span>
            </div>
          ))}
        </div>
        <div class="grid grid-3" style="gap:10px;margin-top:12px;">
          <div>
            <strong>Hàng đợi chờ xử lý</strong>
            <div class="muted" style="font-size:0.84rem;line-height:1.7;">
              Báo cáo mở: {dashboard.queue.open_reports || 0}<br />
              Phiếu hỗ trợ mở: {dashboard.queue.open_feedback || 0}<br />
              Bình luận chờ duyệt: {dashboard.queue.pending_comments || 0}<br />
              Truyện/chương nháp: {dashboard.queue.draft_stories || 0}/{dashboard.queue.draft_chapters || 0}
            </div>
          </div>
          <div>
            <strong>Lỗi dữ liệu nổi bật</strong>
            <div class="muted" style="font-size:0.84rem;line-height:1.7;">
              Thiếu bìa: {dashboard.issues.missing_covers || 0}<br />
              Lệch số chương: {dashboard.issues.chapter_count_mismatch || 0}<br />
              Thiếu tác giả gốc: {dashboard.issues.missing_original_author || 0}<br />
              Thẻ đã gộp: {dashboard.issues.merged_tags || 0}
            </div>
          </div>
          <div>
            <strong>Tăng trưởng trong kỳ</strong>
            <div class="muted" style="font-size:0.84rem;line-height:1.7;">
              {dashboard.topStories.slice(0, 3).map((s: any) => (
                <div><a href={`/story/${s.slug}`}>{s.title}</a> · {Number(s.period_views).toLocaleString()} lượt đọc</div>
              ))}
              {dashboard.topChapters.slice(0, 3).map((s: any) => (
                <div><a href={`/story/${s.slug}`}>{s.title}</a> · +{s.new_chapters} chương</div>
              ))}
              {dashboard.topStories.length === 0 && dashboard.topChapters.length === 0 && 'Chưa có dữ liệu tăng trưởng.'}
            </div>
          </div>
        </div>
      </section>

      <section class="card" id="moderation-queue" style="margin-bottom:12px;">
        <div class="section-head" style="margin:0 0 10px;">
          <h3 style="margin:0;font-size:1rem;">🛡 Hàng đợi kiểm duyệt tập trung ({moderation.total.toLocaleString()})</h3>
          <span class="muted" style="font-size:0.8rem;">Báo cáo · DMCA · lỗi chương · góp ý · bình luận · nháp</span>
        </div>
        <form method="get" action="/admin#tab-operations" class="grid grid-4" style="gap:8px;margin-bottom:12px;">
          {Object.entries(query).filter(([k]) => !k.startsWith('mod_')).map(([k, v]) => (
            <input type="hidden" name={k} value={v} />
          ))}
          <input class="input" name="mod_q" value={moderationFilters.q || ''} placeholder="Tìm không dấu nội dung/người gửi/truyện..." />
          <select name="mod_type">
            {[['all', 'Mọi loại'], ['report', 'Báo cáo'], ['dmca', 'DMCA/bản quyền'], ['chapter_error', 'Báo lỗi chương'], ['feedback', 'Góp ý'], ['comment', 'Bình luận'], ['story', 'Truyện nháp/ẩn'], ['chapter', 'Chương nháp/ẩn']].map(([v, label]) => (
              <option value={v} selected={(moderationFilters.type || 'all') === v}>{label}</option>
            ))}
          </select>
          <select name="mod_status">
            {[['open', 'Đang mở/chờ duyệt'], ['all', 'Mọi trạng thái'], ['pending', 'Chờ duyệt/nháp'], ['hidden', 'Đang ẩn'], ['deleted', 'Đã xóa mềm'], ['resolved', 'Đã xử lý'], ['dismissed', 'Đã bỏ qua']].map(([v, label]) => (
              <option value={v} selected={(moderationFilters.status || 'open') === v}>{label}</option>
            ))}
          </select>
          <select name="mod_sort">
            {[['priority', 'Ưu tiên cao'], ['oldest', 'Cũ nhất'], ['newest', 'Mới nhất']].map(([v, label]) => (
              <option value={v} selected={(moderationFilters.sort || 'priority') === v}>{label}</option>
            ))}
          </select>
          <input class="input" name="mod_reporter" value={moderationFilters.reporter || ''} placeholder="Người gửi..." />
          <input class="input" name="mod_story" value={moderationFilters.story || ''} placeholder="Truyện..." />
          <input class="input" type="date" name="mod_from" value={moderationFilters.from || ''} aria-label="Từ ngày kiểm duyệt" />
          <input class="input" type="date" name="mod_to" value={moderationFilters.to || ''} aria-label="Đến ngày kiểm duyệt" />
          <button class="btn btn-primary btn-sm" type="submit">Lọc hàng đợi</button>
          <a class="btn btn-sm" href={hrefWith(query, {
            mod_q: undefined, mod_type: undefined, mod_status: undefined, mod_sort: undefined,
            mod_reporter: undefined, mod_story: undefined, mod_from: undefined, mod_to: undefined, mod_page: undefined,
          })}>Xóa lọc</a>
        </form>

        <form method="post" action="/api/admin/moderation/action">
          <input type="hidden" name="redirect_to" value={hrefWith(query, {})} />
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <select name="action" aria-label="Hành động kiểm duyệt">
              <option value="resolve">Đóng/đã xử lý</option>
              <option value="approve">Duyệt/công khai</option>
              <option value="restore">Khôi phục</option>
              <option value="hide">Ẩn nội dung</option>
              <option value="soft_delete">Xóa mềm</option>
              <option value="dismiss">Bỏ qua</option>
              <option value="reopen">Mở lại</option>
              <option value="note">Chỉ thêm ghi chú nội bộ</option>
            </select>
            <input class="input" name="note" placeholder="Ghi chú/phản hồi..." style="flex:1;min-width:180px;" />
            <input class="input" name="reason" placeholder="Lý do thao tác..." style="flex:1;min-width:160px;" />
            <label class="muted" style="display:inline-flex;gap:6px;align-items:center;font-size:0.82rem;">
              <input type="checkbox" name="confirm" value="1" /> Xác nhận hàng loạt/phá hủy
            </label>
            <button class="btn btn-primary btn-sm" type="submit">Áp dụng mục đã chọn</button>
          </div>
          {moderation.items.length === 0 ? (
            <p class="muted">Không có mục nào khớp bộ lọc.</p>
          ) : moderation.items.map((item) => (
            <article style="border:1px solid var(--border);border-radius:10px;padding:11px 12px;margin-bottom:8px;">
              <div style="display:flex;gap:10px;align-items:flex-start;">
                <input type="checkbox" name="keys" value={item.key} aria-label={`Chọn ${item.title}`} style="margin-top:4px;" />
                <div style="flex:1;min-width:0;">
                  <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <strong>{item.title}</strong>
                    <span class="pill">{item.type}</span>
                    <span class="pill">{item.status}</span>
                    <span class="pill">Ưu tiên {item.priority}</span>
                    {item.error_type && <span class="pill">{item.error_type}</span>}
                    {item.severity && <span class="pill">Mức {item.severity}</span>}
                    {Number(item.duplicate_count || 0) > 0 && <span class="pill pill-warning">+{item.duplicate_count} báo trùng</span>}
                    <span class="muted" style="font-size:0.78rem;">{item.created_at}</span>
                  </div>
                  <p style="white-space:pre-wrap;overflow-wrap:anywhere;margin:7px 0;font-size:0.88rem;">{item.body.slice(0, 1200)}</p>
                  <div class="muted" style="font-size:0.8rem;line-height:1.6;">
                    Người gửi: <strong>{item.reporter_name}</strong>
                    {item.story_slug && <> · Truyện: <a href={`/story/${item.story_slug}`}>{item.story_title || item.story_slug}</a></>}
                    {item.chapter_number && item.story_slug && <> · <a href={`/story/${item.story_slug}/chapter/${item.chapter_number}`}>Chương {item.chapter_number}</a></>}
                    {item.paragraph_index !== null && <> · Đoạn {item.paragraph_index + 1}</>}
                    {item.paragraph_excerpt && <><br />Trích đoạn: “{item.paragraph_excerpt}”</>}
                    {item.suggested_fix && <><br />Đề xuất sửa: {item.suggested_fix}</>}
                    {item.attachment_name && <><br /><a href={`/api/feedback/tickets/${item.id}/attachment`}>Xem ảnh đính kèm riêng tư: {item.attachment_name}</a></>}
                    {item.admin_note && <><br />Ghi chú hiện tại: {item.admin_note}</>}
                  </div>
                  {((item.notes?.length || 0) > 0 || (item.history?.length || 0) > 0) && (
                    <details style="margin-top:7px;">
                      <summary class="muted" style="cursor:pointer;font-size:0.82rem;">Ghi chú & lịch sử xử lý</summary>
                      <div class="muted" style="font-size:0.8rem;line-height:1.6;margin-top:6px;">
                        {(item.notes || []).map((n: any) => <div>📝 {n.created_at} · {n.author_name}: {n.note}</div>)}
                        {(item.history || []).map((h: any) => <div>🧾 {h.created_at} · {h.actor_name} · {h.action} · {h.result}{h.reason ? ` · ${h.reason}` : ''}</div>)}
                      </div>
                    </details>
                  )}
                </div>
              </div>
            </article>
          ))}
        </form>
        <Pagination page={moderation.page} totalPages={moderation.totalPages} total={moderation.total} query={query} param="mod_page" />
      </section>

      <section class="card" id="admin-data-table" style="margin-bottom:12px;">
        <div class="section-head" style="margin:0 0 10px;">
          <h3 style="margin:0;font-size:1rem;">🗂 Quản trị hàng loạt — {ENTITY_LABELS[entity]}</h3>
          <a class="btn btn-sm" href={`/api/admin/export/${entity}?${exportParams.toString()}`}>⬇ Xuất CSV trang lọc</a>
        </div>
        <nav style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;" aria-label="Bảng quản trị">
          {(Object.keys(ENTITY_LABELS) as AdminEntity[]).map((key) => (
            <a
              class={`btn btn-sm ${entity === key ? 'btn-primary' : ''}`}
              href={hrefWith(query, { adm_entity: key, adm_page: undefined })}
            >{ENTITY_LABELS[key]}</a>
          ))}
        </nav>
        <form method="get" action="/admin#tab-operations" class="grid grid-4" style="gap:8px;margin-bottom:12px;">
          {Object.entries(query).filter(([k]) => !k.startsWith('adm_')).map(([k, v]) => (
            <input type="hidden" name={k} value={v} />
          ))}
          <input type="hidden" name="adm_entity" value={entity} />
          <input class="input" name="adm_q" value={tableFilters.q || ''} placeholder="Tìm không dấu..." />
          {entity === 'chapters' && (
            <input class="input" name="adm_story_id" value={tableFilters.story_id || ''} placeholder="Mã truyện để xem chương..." required />
          )}
          {entity === 'stories' && (
            <>
              <select name="adm_status">
                {[['all', 'Mọi hiển thị/trạng thái'], ['published', 'Công khai'], ['hidden', 'Đang ẩn'], ['ongoing', 'Đang ra'], ['completed', 'Hoàn thành'], ['hiatus', 'Tạm ngưng'], ['oneshot', 'Truyện ngắn']].map(([v, label]) => (
                  <option value={v} selected={(tableFilters.status || 'all') === v}>{label}</option>
                ))}
              </select>
              <select name="adm_work_type">
                {[['all', 'Mọi loại'], ['original', 'Sáng tác'], ['translated', 'Dịch'], ['convert', 'Convert']].map(([v, label]) => (
                  <option value={v} selected={(tableFilters.work_type || 'all') === v}>{label}</option>
                ))}
              </select>
              <select name="adm_category_id">
                <option value="">Mọi thể loại</option>
                {categories.map((c) => <option value={c.id} selected={tableFilters.category_id === c.id}>{c.name}</option>)}
              </select>
            </>
          )}
          {entity === 'users' && (
            <>
              <select name="adm_role">
                {[['all', 'Mọi vai trò'], ['reader', 'Độc giả'], ['author', 'Tác giả'], ['moderator', 'Kiểm duyệt'], ['admin', 'Quản trị'], ['super_admin', 'Quản trị tối cao']].map(([v, label]) => (
                  <option value={v} selected={(tableFilters.role || 'all') === v}>{label}</option>
                ))}
              </select>
              <select name="adm_status">
                {[['all', 'Mọi trạng thái'], ['active', 'Đang hoạt động'], ['banned', 'Đã khóa']].map(([v, label]) => (
                  <option value={v} selected={(tableFilters.status || 'all') === v}>{label}</option>
                ))}
              </select>
            </>
          )}
          {!['stories', 'users', 'audit'].includes(entity) && (
            <select name="adm_status">
              <option value="all" selected={(tableFilters.status || 'all') === 'all'}>Mọi trạng thái</option>
              <option value="published" selected={tableFilters.status === 'published'}>Công khai</option>
              <option value="hidden" selected={tableFilters.status === 'hidden'}>Đang ẩn</option>
              <option value="public" selected={tableFilters.status === 'public'}>Công khai (bộ sưu tập)</option>
              <option value="private" selected={tableFilters.status === 'private'}>Riêng tư</option>
              <option value="featured" selected={tableFilters.status === 'featured'}>Nổi bật</option>
              <option value="open" selected={tableFilters.status === 'open'}>Đang mở</option>
              <option value="closed" selected={tableFilters.status === 'closed'}>Đã đóng</option>
              <option value="canonical" selected={tableFilters.status === 'canonical'}>Thẻ chuẩn</option>
              <option value="merged" selected={tableFilters.status === 'merged'}>Thẻ đã gộp</option>
              <option value="deleted" selected={tableFilters.status === 'deleted'}>Đã xóa mềm</option>
              <option value="vip" selected={tableFilters.status === 'vip'}>VIP</option>
              <option value="password" selected={tableFilters.status === 'password'}>Mật khẩu</option>
            </select>
          )}
          <select name="adm_sort">
            {[['newest', 'Mới nhất'], ['oldest', 'Cũ nhất'], ['title', 'Tên A–Z'], ['name', 'Tên A–Z'], ['views', 'Lượt đọc'], ['chapters', 'Số chương'], ['usage', 'Mức dùng'], ['chapter_asc', 'Chương tăng'], ['chapter_desc', 'Chương giảm']].map(([v, label]) => (
              <option value={v} selected={(tableFilters.sort || 'newest') === v}>{label}</option>
            ))}
          </select>
          <button class="btn btn-primary btn-sm" type="submit">Lọc bảng</button>
        </form>

        {entity === 'chapters' && tableFilters.story_id && (
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <a class="btn btn-sm" href={`/api/admin/chapters/integrity?story_id=${encodeURIComponent(tableFilters.story_id)}`} target="_blank" rel="noreferrer">Kiểm tra thiếu/trùng chương (JSON)</a>
            <a class="btn btn-sm" href={`/api/admin/chapters/integrity?story_id=${encodeURIComponent(tableFilters.story_id)}&format=csv`}>Xuất lỗi chương CSV</a>
            <a class="btn btn-sm" href={`/studio/story/${encodeURIComponent(tableFilters.story_id)}#chapters-manager`}>Mở quản lý truyện</a>
          </div>
        )}

        <form method="post" action={`/api/admin/bulk/${entity}`}>
          <input type="hidden" name="redirect_to" value={hrefWith(query, {})} />
          {bulkActions.length > 0 && (
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <select name="action" aria-label="Hành động hàng loạt">
                {bulkActions.map(([v, label]) => <option value={v}>{label}</option>)}
              </select>
              {entity === 'stories' && (
                <select name="value" aria-label="Trạng thái tiến độ">
                  <option value="ongoing">Đang ra</option><option value="completed">Hoàn thành</option>
                  <option value="hiatus">Tạm ngưng</option><option value="oneshot">Truyện ngắn</option>
                </select>
              )}
              {entity === 'users' && (
                <select name="value" aria-label="Vai trò mới">
                  <option value="reader">Độc giả</option><option value="author">Tác giả</option>
                  <option value="moderator">Kiểm duyệt</option><option value="admin">Quản trị</option>
                  <option value="super_admin">Quản trị tối cao</option>
                </select>
              )}
              <input class="input" name="reason" placeholder="Lý do thao tác..." style="flex:1;min-width:160px;" />
              <label class="muted" style="display:inline-flex;gap:6px;align-items:center;font-size:0.82rem;">
                <input type="checkbox" name="confirm" value="1" /> Xác nhận
              </label>
              <button class="btn btn-primary btn-sm" type="submit">Áp dụng đã chọn</button>
            </div>
          )}
          <div class="table-wrap admin-scroll-table" style="max-height:560px;overflow:auto;">
            <table class="table">
              <thead>
                <tr>
                  {bulkActions.length > 0 && <th aria-label="Chọn"></th>}
                  {columns.map((col) => <th>{COLUMN_LABELS[col] || col}</th>)}
                </tr>
              </thead>
              <tbody>
                {table.items.length === 0 && (
                  <tr><td colspan={columns.length + 1} class="muted">Không có dữ liệu khớp bộ lọc.</td></tr>
                )}
                {table.items.map((row) => (
                  <tr>
                    {bulkActions.length > 0 && (
                      <td><input type="checkbox" name="ids" value={String(row.id || '')} aria-label={`Chọn ${displayValue(row.title || row.name || row.display_name || row.id)}`} /></td>
                    )}
                    {columns.map((col) => (
                      <td style="overflow-wrap:anywhere;">
                        {col === 'title' && row.slug && entity === 'stories'
                          ? <a href={`/story/${row.slug}`}>{displayValue(row[col])}</a>
                          : displayValue(row[col])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </form>
        <Pagination page={table.page} totalPages={table.totalPages} total={table.total} query={query} param="adm_page" />
      </section>

      <section class="card" style="margin-bottom:12px;">
        <h3 style="margin:0 0 10px;font-size:1rem;">🏷 Thể loại / thẻ: tạo, sửa, xóa, gộp</h3>
        <div class="grid grid-2" style="gap:12px;">
          <form method="post" action="/api/admin/taxonomy/categories" class="grid" style="gap:8px;">
            <input type="hidden" name="redirect_to" value={hrefWith(query, { adm_entity: 'categories' })} />
            <strong>Thể loại</strong>
            <input class="input" name="id" placeholder="Mã khi sửa/xóa (để trống khi tạo)" />
            <input class="input" name="name" placeholder="Tên thể loại" />
            <input class="input" name="slug" placeholder="Đường dẫn (tự tạo nếu trống)" />
            <input class="input" name="description" placeholder="Mô tả" />
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <select name="audience_group"><option value="male">Truyện Nam</option><option value="female">Truyện Nữ</option></select>
              <input class="input" type="number" name="sort_order" value="0" aria-label="Thứ tự" style="width:100px;" />
              <select name="action"><option value="save">Tạo/lưu</option><option value="delete">Xóa nếu chưa dùng</option></select>
              <label class="muted" style="display:inline-flex;gap:5px;align-items:center;"><input type="checkbox" name="confirm" value="1" /> Xác nhận xóa</label>
              <button class="btn btn-primary btn-sm" type="submit">Lưu thể loại</button>
            </div>
          </form>
          <form method="post" action="/api/admin/taxonomy/tags" class="grid" style="gap:8px;">
            <input type="hidden" name="redirect_to" value={hrefWith(query, { adm_entity: 'tags' })} />
            <strong>Thẻ</strong>
            <input class="input" name="id" placeholder="Mã khi sửa/xóa (để trống khi tạo)" />
            <input class="input" name="name" placeholder="Tên thẻ" />
            <input class="input" name="slug" placeholder="Đường dẫn (tự tạo nếu trống)" />
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <select name="tag_type">
                <option value="freeform">Tự do</option><option value="genre">Thể loại</option>
                <option value="fandom">Fandom</option><option value="relationship">Quan hệ</option>
                <option value="character">Nhân vật</option><option value="warning">Cảnh báo</option>
              </select>
              <select name="action"><option value="save">Tạo/lưu</option><option value="delete">Xóa nếu chưa dùng</option></select>
              <label class="muted" style="display:inline-flex;gap:5px;align-items:center;"><input type="checkbox" name="confirm" value="1" /> Xác nhận xóa</label>
              <button class="btn btn-primary btn-sm" type="submit">Lưu thẻ</button>
            </div>
          </form>
        </div>
        <form method="post" action="/api/admin/tags/merge" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">
          <input type="hidden" name="redirect_to" value={hrefWith(query, { adm_entity: 'tags' })} />
          <select name="source_id" required aria-label="Thẻ nguồn">
            <option value="">Thẻ nguồn cần gộp</option>
            {tags.map((t) => <option value={t.id}>{t.name} ({t.slug})</option>)}
          </select>
          <select name="target_id" required aria-label="Thẻ đích">
            <option value="">Thẻ đích chuẩn</option>
            {tags.map((t) => <option value={t.id}>{t.name} ({t.slug})</option>)}
          </select>
          <button
            class="btn btn-sm"
            type="button"
            onclick="var f=this.form;var u='/api/admin/tags/merge-preview?source_id='+encodeURIComponent(f.source_id.value)+'&target_id='+encodeURIComponent(f.target_id.value);fetch(u).then(function(r){return r.json()}).then(function(d){alert(d.error||('Ảnh hưởng '+d.affectedStories+' truyện; sẽ chuyển '+d.willMove+'; đã có thẻ đích '+d.alreadyHasTarget+'.'))}).catch(function(){alert('Không xem trước được.')})"
          >Xem trước gộp</button>
          <label class="muted" style="display:inline-flex;gap:5px;align-items:center;"><input type="checkbox" name="confirm" value="1" /> Xác nhận gộp</label>
          <button class="btn btn-primary btn-sm" type="submit">Gộp thẻ</button>
        </form>
      </section>
    </div>
  );
};
