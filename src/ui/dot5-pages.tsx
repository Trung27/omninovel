/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { SessionUser } from '../types';
import type { UserSettings } from '../lib/dot5-service';
import type { ImportReport } from '../lib/import-service';
import { formatFeedbackErrorTypeVi, formatFeedbackSeverityVi, formatImportStatusVi } from '../lib/vi-labels';
import { Layout } from './layout';

function Notice({ message, error }: { message?: string; error?: string }) {
  return (
    <>
      {message ? <div class="card" style="margin:16px 0;border-color:var(--success);color:var(--success);">{message}</div> : null}
      {error ? <div class="card" style="margin:16px 0;border-color:var(--danger);color:var(--danger);">{error}</div> : null}
    </>
  );
}

const settingLabels: Array<[keyof UserSettings, string, string]> = [
  ['notify_comments', 'Bình luận mới', 'Khi có người bình luận truyện/chương/đoạn của bạn.'],
  ['notify_replies', 'Trả lời bình luận', 'Khi có người trả lời bình luận của bạn.'],
  ['notify_likes', 'Lượt thích bình luận', 'Khi bình luận của bạn được thích.'],
  ['notify_chapters', 'Chương mới', 'Từ truyện và người đăng bạn theo dõi.'],
  ['notify_requests', 'Yêu cầu truyện', 'Khi yêu cầu bạn tạo/nhận/ủng hộ đổi trạng thái.'],
  ['notify_tickets', 'Phiếu báo lỗi', 'Khi phiếu báo lỗi của bạn đổi trạng thái.'],
  ['email_notifications', 'Email thông báo', 'Cho phép các email giao dịch/thông báo nếu hệ thống email đang bật.'],
  ['profile_public', 'Hồ sơ công khai', 'Cho phép người khác xem trang người đăng của bạn.'],
  ['show_library', 'Hiện tủ sách', 'Hiển thị liên kết tủ sách trên hồ sơ công khai.'],
  ['show_following', 'Hiện danh sách theo dõi', 'Hiển thị số lượng/liên kết theo dõi trên hồ sơ công khai.'],
];

export const SettingsPage: FC<{
  user: SessionUser;
  unreadNotifications: number;
  settings: UserSettings;
  deletionScheduledAt?: string | null;
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications, settings, deletionScheduledAt, message, error }) => (
  <Layout title="Cài đặt tài khoản" user={user} activePath="/settings" unreadNotifications={unreadNotifications}>
    <section style="max-width:920px;margin:24px auto;">
      <h1 style="margin-bottom:6px;">Cài đặt tài khoản</h1>
      <p class="muted">Thông báo, riêng tư, email, mật khẩu, phiên đăng nhập và dữ liệu của bạn.</p>
      <Notice message={message} error={error} />
      {deletionScheduledAt ? (
        <div class="card" style="border-color:var(--warn);margin-bottom:16px;">
          <strong>Tài khoản đang chờ xóa.</strong>
          <p class="muted">Dự kiến xử lý sau {deletionScheduledAt} UTC. Bạn vẫn có thể hủy trước hạn.</p>
          <form method="post" action="/api/settings/delete-account/cancel">
            <button class="btn btn-primary" type="submit">Hủy yêu cầu xóa tài khoản</button>
          </form>
        </div>
      ) : null}

      <form method="post" action="/api/settings" class="card" style="margin-bottom:16px;">
        <h2>Thông báo & riêng tư</h2>
        <div class="grid grid-2">
          {settingLabels.map(([key, label, description]) => (
            <label style="display:flex;gap:10px;align-items:flex-start;padding:12px;border:1px solid var(--border);border-radius:12px;">
              <input type="checkbox" name={key} value="1" checked={Boolean(settings[key])} style="margin-top:4px;" />
              <span><strong>{label}</strong><br /><span class="muted" style="font-size:.86rem;">{description}</span></span>
            </label>
          ))}
        </div>
        <button class="btn btn-primary" type="submit" style="margin-top:14px;">Lưu cài đặt</button>
      </form>

      <div class="grid grid-2" style="align-items:start;">
        <form method="post" action="/api/settings/email" class="card">
          <h2>Đổi email</h2>
          <p class="muted">Email hiện tại: <strong>{user.email}</strong>. Liên kết xác minh sẽ gửi tới email mới và có hiệu lực 30 phút.</p>
          <label>Email mới<input class="input" type="email" name="new_email" required /></label>
          <label>Mật khẩu hiện tại<input class="input" type="password" name="current_password" autocomplete="current-password" /></label>
          <button class="btn btn-primary" type="submit">Gửi email xác minh</button>
        </form>

        <form method="post" action="/api/settings/password" class="card">
          <h2>Đổi mật khẩu</h2>
          <p class="muted">Đổi mật khẩu sẽ thu hồi mọi phiên đăng nhập cũ.</p>
          <label>Mật khẩu hiện tại<input class="input" type="password" name="current_password" required autocomplete="current-password" /></label>
          <label>Mật khẩu mới<input class="input" type="password" name="new_password" required minlength={8} autocomplete="new-password" /></label>
          <label>Nhập lại mật khẩu mới<input class="input" type="password" name="confirm_password" required minlength={8} autocomplete="new-password" /></label>
          <button class="btn btn-primary" type="submit">Đổi mật khẩu</button>
        </form>
      </div>


      <section class="card" style="margin-top:16px;" id="personalization-settings">
        <h2>Cá nhân hóa & thông báo đẩy</h2>
        <p class="muted">Gợi ý trang chủ dùng lịch sử đọc, tủ sách và người đăng bạn theo dõi, kèm lý do rõ ràng. Bạn có thể tắt hẳn hoặc xóa tín hiệu đã dùng; lịch sử đọc gốc vẫn còn để đọc tiếp.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <button class="btn" type="button" onclick="setOmniPersonalization(true)">Bật gợi ý cá nhân hóa</button>
          <button class="btn" type="button" onclick="setOmniPersonalization(false)">Tắt gợi ý cá nhân hóa</button>
          <button class="btn" type="button" onclick="clearOmniPersonalization()">Xóa tín hiệu gợi ý</button>
        </div>
        <p class="muted" id="push-status">Đang kiểm tra cấu hình thông báo đẩy…</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-primary" type="button" id="push-subscribe-btn" onclick="subscribeOmniPush()">Đăng ký nhận thông báo đẩy</button>
          <button class="btn" type="button" onclick="unsubscribeOmniPush()">Hủy đăng ký đẩy</button>
        </div>
        <p class="muted" style="font-size:.86rem;">Push chỉ hoạt động khi máy chủ đã cấu hình đủ khóa VAPID. Nếu chưa cấu hình, hệ thống sẽ báo rõ và không giả lập gửi thông báo.</p>
        <script dangerouslySetInnerHTML={{ __html: `
window.setOmniPersonalization = async function(enabled) {
  var res = await fetch('/api/personalization/settings', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({enabled:enabled}) });
  alert(res.ok ? (enabled ? 'Đã bật gợi ý cá nhân hóa.' : 'Đã tắt gợi ý cá nhân hóa.') : 'Không thể lưu cài đặt.');
};
window.clearOmniPersonalization = async function() {
  if (!confirm('Xóa tín hiệu dùng cho gợi ý? Lịch sử đọc để đọc tiếp vẫn được giữ.')) return;
  try { localStorage.removeItem('omni_personalization_signals'); localStorage.removeItem('omni_personalization_hidden'); } catch(e) {}
  var res = await fetch('/api/personalization/settings', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({clearSignals:true}) });
  alert(res.ok ? 'Đã xóa tín hiệu gợi ý.' : 'Không thể xóa tín hiệu.');
};
function omniVapidKey(base64String) {
  var padding = '='.repeat((4 - base64String.length % 4) % 4);
  var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  var raw = atob(base64); var out = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
window.subscribeOmniPush = async function() {
  var status = document.getElementById('push-status');
  try {
    var cfg = await (await fetch('/api/push/status')).json();
    if (!cfg.configured || !cfg.publicKey) { status.textContent = cfg.note || 'Push chưa được cấu hình trên máy chủ.'; return; }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) { status.textContent = 'Trình duyệt này chưa hỗ trợ thông báo đẩy.'; return; }
    var permission = await Notification.requestPermission();
    if (permission !== 'granted') { status.textContent = 'Bạn chưa cấp quyền thông báo cho trình duyệt.'; return; }
    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey: omniVapidKey(cfg.publicKey) });
    var res = await fetch('/api/push/subscribe', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(sub.toJSON()) });
    status.textContent = res.ok ? 'Đã đăng ký nhận thông báo đẩy trên thiết bị này.' : 'Máy chủ từ chối đăng ký đẩy.';
  } catch(e) { status.textContent = 'Không thể đăng ký đẩy: ' + e.message; }
};
window.unsubscribeOmniPush = async function() {
  var status = document.getElementById('push-status');
  try {
    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    var endpoint = sub ? sub.endpoint : '';
    if (sub) await sub.unsubscribe();
    await fetch('/api/push/unsubscribe', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({endpoint:endpoint}) });
    status.textContent = 'Đã hủy đăng ký thông báo đẩy.';
  } catch(e) { status.textContent = 'Không thể hủy đăng ký đẩy.'; }
};
fetch('/api/push/status').then(function(r){ return r.json(); }).then(function(cfg){
  var el = document.getElementById('push-status');
  if (el) el.textContent = cfg.configured ? ('Push đã sẵn sàng. Thiết bị đã đăng ký: ' + cfg.subscriptions + '.') : cfg.note;
  var btn = document.getElementById('push-subscribe-btn');
  if (btn && !cfg.configured) btn.disabled = true;
}).catch(function(){});
` }} />
      </section>

      <section class="card" style="margin-top:16px;">
        <h2>Phiên đăng nhập & xác thực hai lớp</h2>
        <p class="muted">
          Bạn có thể thu hồi mọi cookie phiên cũ ngay lập tức. Hệ thống hiện có đăng nhập mật khẩu, Google và có thể có Clerk;
          2FA chưa được bật vì chưa thể ép xác thực hai lớp đồng nhất trên mọi đường đăng nhập mà không gây khóa tài khoản.
          Đây là giới hạn thật, không phải nút 2FA giả.
        </p>
        <form method="post" action="/api/settings/sessions/revoke">
          <button class="btn" type="submit">Đăng xuất khỏi mọi thiết bị khác</button>
        </form>
      </section>

      <section class="card" style="margin-top:16px;">
        <h2>Dữ liệu của bạn</h2>
        <p class="muted">Xuất hồ sơ, cài đặt, truyện, tủ sách, lịch sử đọc, bình luận, đánh giá, ticket và yêu cầu truyện dưới dạng JSON.</p>
        <a class="btn" href="/api/settings/export">Tải dữ liệu JSON</a>
      </section>

      {!deletionScheduledAt ? (
        <form method="post" action="/api/settings/delete-account" class="card" style="margin-top:16px;border-color:var(--danger);">
          <h2>Xóa tài khoản có thời gian chờ</h2>
          <p class="muted">
            Sau 30 ngày, thông tin đăng nhập/liên hệ sẽ bị ẩn danh và dữ liệu cá nhân như lịch sử đọc, tủ sách,
            thông báo, cài đặt sẽ bị xóa. Nội dung đã xuất bản có thể còn lại dưới tên ẩn danh để không phá vỡ truyện/bình luận của cộng đồng.
          </p>
          <label>Mật khẩu hiện tại<input class="input" type="password" name="current_password" autocomplete="current-password" /></label>
          <label>Nhập XOA để xác nhận<input class="input" name="confirm" required /></label>
          <button class="btn" type="submit" style="border-color:var(--danger);color:var(--danger);">Yêu cầu xóa sau 30 ngày</button>
        </form>
      ) : null}
    </section>
  </Layout>
);

const requestStatusLabels: Record<string, string> = {
  pending: 'Đang chờ',
  in_progress: 'Đang làm',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
  expired: 'Quá hạn',
};
const workTypeLabels: Record<string, string> = {
  convert: 'Convert',
  translated: 'Dịch',
  original: 'Sáng tác',
};

function RequestCard({ request }: { request: Record<string, unknown> }) {
  const title = String(request.vietnamese_title || request.original_title || 'Yêu cầu truyện');
  return (
    <article class="card">
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <span class="pill">{requestStatusLabels[String(request.status)] || String(request.status)}</span>
        <span class="pill">{workTypeLabels[String(request.work_type)] || String(request.work_type)}</span>
        <span class="pill">🎫 {Number(request.escrow_total || 0)} phiếu escrow</span>
      </div>
      <h3 style="margin:0 0 6px;"><a href={`/requests/${request.id}`}>{title}</a></h3>
      {request.original_title && request.vietnamese_title ? <p class="muted" style="margin:0;">Tên gốc: {String(request.original_title)}</p> : null}
      <p class="muted">
        {request.original_author ? `Tác giả gốc: ${String(request.original_author)} · ` : ''}
        Người yêu cầu: {String(request.requester_name || '')}
        {request.assignee_name ? ` · Người nhận: ${String(request.assignee_name)}` : ''}
      </p>
      <p style="white-space:pre-line;">{String(request.description || '').slice(0, 320)}</p>
      <p class="muted" style="font-size:.86rem;">Hạn xử lý: {String(request.deadline_at || '—')} UTC</p>
    </article>
  );
}

export const StoryRequestsPage: FC<{
  user: SessionUser | null;
  unreadNotifications: number;
  requests: Array<Record<string, unknown>>;
  total: number;
  page: number;
  totalPages: number;
  filters: { status?: string; workType?: string; query?: string };
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications, requests, total, page, totalPages, filters, message, error }) => (
  <Layout title="Yêu cầu truyện" user={user} activePath="/requests" unreadNotifications={unreadNotifications}>
    <section style="margin:24px 0;">
      <h1>Yêu cầu truyện</h1>
      <p class="muted">
        Ủng hộ bằng <strong>Phiếu Đề Cử nội bộ</strong> được giữ trong escrow. Đây không phải tiền thật,
        không có cổng thanh toán; phiếu được giải ngân cho người nhận khi hoàn thành hoặc hoàn lại khi hủy/quá hạn.
      </p>
      <Notice message={message} error={error} />
      <form method="get" action="/requests" class="card" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:16px;">
        <label style="flex:1;min-width:220px;">Tìm kiếm<input class="input" name="q" value={filters.query || ''} placeholder="Tên truyện, tác giả, người yêu cầu" /></label>
        <label>Trạng thái
          <select class="input" name="status">
            <option value="">Tất cả</option>
            {Object.entries(requestStatusLabels).map(([value, label]) => (
              <option value={value} selected={filters.status === value}>{label}</option>
            ))}
          </select>
        </label>
        <label>Loại
          <select class="input" name="work_type">
            <option value="">Tất cả</option>
            {Object.entries(workTypeLabels).map(([value, label]) => (
              <option value={value} selected={filters.workType === value}>{label}</option>
            ))}
          </select>
        </label>
        <button class="btn btn-primary" type="submit">Lọc</button>
      </form>

      {user ? (
        <details class="card" style="margin-bottom:16px;">
          <summary style="cursor:pointer;font-weight:700;">+ Tạo yêu cầu truyện mới</summary>
          <form method="post" action="/api/requests" style="margin-top:14px;">
            <div class="grid grid-2">
              <label>Tên gốc<input class="input" name="original_title" /></label>
              <label>Tên tiếng Việt<input class="input" name="vietnamese_title" /></label>
              <label>Tác giả gốc<input class="input" name="original_author" /></label>
              <label>Loại
                <select class="input" name="work_type">
                  <option value="convert">Chuyển ngữ</option>
                  <option value="translated">Dịch</option>
                  <option value="original">Sáng tác</option>
                </select>
              </label>
              <label>Liên kết nguồn (https)<input class="input" type="url" name="source_url" /></label>
              <label>Hạn xử lý (ngày)<input class="input" type="number" name="deadline_days" min={7} max={90} value={30} /></label>
            </div>
            <label>Mô tả<textarea class="input" name="description" rows={4} placeholder="Thể loại, số chương, lý do muốn đọc, yêu cầu chất lượng..."></textarea></label>
            <button class="btn btn-primary" type="submit">Tạo yêu cầu</button>
          </form>
        </details>
      ) : (
        <p><a href="/auth">Đăng nhập</a> để tạo hoặc nhận yêu cầu truyện.</p>
      )}

      <p class="muted">Có {total} yêu cầu phù hợp.</p>
      <div class="grid grid-2">
        {requests.map((request) => <RequestCard request={request} />)}
      </div>
      {totalPages > 1 ? (() => {
        const buildReqPageHref = (p: number) => {
          const sp = new URLSearchParams();
          if (filters.query) sp.set('q', filters.query);
          if (filters.status) sp.set('status', filters.status);
          if (filters.workType) sp.set('work_type', filters.workType);
          sp.set('page', String(p));
          return `/requests?${sp.toString()}`;
        };
        return (
          <nav style="display:flex;gap:8px;justify-content:center;margin-top:18px;flex-wrap:wrap;">
            {page > 1 ? <a class="btn" href={buildReqPageHref(page - 1)}>← Trước</a> : null}
            <span class="pill">Trang {page}/{totalPages}</span>
            {page < totalPages ? <a class="btn" href={buildReqPageHref(page + 1)}>Sau →</a> : null}
          </nav>
        );
      })() : null}
    </section>
  </Layout>
);

export const StoryRequestDetailPage: FC<{
  user: SessionUser | null;
  unreadNotifications: number;
  request: Record<string, unknown>;
  ownStories: Array<Record<string, unknown>>;
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications, request, ownStories, message, error }) => {
  const isRequester = user?.id === request.requester_id;
  const isAssignee = user?.id === request.assignee_id;
  const isAdmin = user && ['moderator', 'admin', 'super_admin'].includes(user.role);
  const open = ['pending', 'in_progress'].includes(String(request.status));
  return (
    <Layout title={String(request.vietnamese_title || request.original_title || 'Yêu cầu truyện')} user={user} activePath="/requests" unreadNotifications={unreadNotifications}>
      <section style="max-width:880px;margin:24px auto;">
        <a href="/requests">← Tất cả yêu cầu</a>
        <Notice message={message} error={error} />
        <RequestCard request={request} />
        {request.source_url ? <p>Nguồn: <a href={String(request.source_url)} rel="noopener noreferrer" target="_blank">{String(request.source_url)}</a></p> : null}
        {request.completed_story_slug ? (
          <p><a class="btn btn-primary" href={`/story/${request.completed_story_slug}`}>Đọc truyện đã hoàn thành: {String(request.completed_story_title || '')}</a></p>
        ) : null}
        <div class="card" style="margin-top:16px;">
          <h2>Escrow phiếu nội bộ</h2>
          <p class="muted">
            Hiện giữ <strong>{Number(request.escrow_total || 0)} Phiếu Đề Cử</strong>. Phiếu không quy đổi thành tiền.
            Khi hoàn thành, phiếu chuyển cho người nhận; khi hủy/quá hạn, hệ thống hoàn cho từng người ủng hộ.
          </p>
          {user && open ? (
            <form method="post" action={`/api/requests/${request.id}/donate`} style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;">
              <label>Số phiếu ủng hộ<input class="input" type="number" name="amount" min={1} max={500} value={1} /></label>
              <button class="btn btn-primary" type="submit">Ủng hộ vào escrow</button>
            </form>
          ) : !user ? <p><a href="/auth">Đăng nhập</a> để ủng hộ.</p> : null}
        </div>
        {user && open ? (
          <div class="card" style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;">
            {request.status === 'pending' && !isRequester ? (
              <form method="post" action={`/api/requests/${request.id}/claim`}>
                <button class="btn btn-primary" type="submit">Nhận yêu cầu này</button>
              </form>
            ) : null}
            {(isRequester || isAssignee || isAdmin) ? (
              <form method="post" action={`/api/requests/${request.id}/cancel`}>
                <button class="btn" type="submit">Hủy và hoàn phiếu</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {user && request.status === 'in_progress' && (isAssignee || isAdmin) ? (
          <form method="post" action={`/api/requests/${request.id}/complete`} class="card" style="margin-top:16px;">
            <h2>Hoàn thành yêu cầu</h2>
            <label>Truyện đã xuất bản
              <select class="input" name="completed_story_id">
                <option value="">Chưa gắn truyện</option>
                {ownStories.map((story) => <option value={String(story.id)}>{String(story.title)}</option>)}
              </select>
            </label>
            <label>Ghi chú<input class="input" name="note" /></label>
            <button class="btn btn-primary" type="submit">Đánh dấu hoàn thành & giải ngân phiếu</button>
          </form>
        ) : null}
      </section>
    </Layout>
  );
};

export const ImportPreviewPage: FC<{
  user: SessionUser;
  unreadNotifications: number;
  job: Record<string, unknown>;
  report: ImportReport;
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications, job, report, message, error }) => (
  <Layout title="Xem trước import" user={user} activePath="/convert-studio" unreadNotifications={unreadNotifications}>
    <section style="margin:24px 0;">
      <h1>Xem trước import</h1>
      <p class="muted">
        Nguồn: <strong>{String(job.source_name || '')}</strong> · {report.total} chương · {report.ready} sẵn sàng ·
        {' '}{report.duplicates} trùng · {report.errors} lỗi. Chưa có dữ liệu truyện/chương nào được ghi cho tới khi bạn xác nhận.
      </p>
      <Notice message={message} error={error} />
      {report.missingNumbers.length ? (
        <div class="card" style="border-color:var(--warn);margin-bottom:14px;">
          <strong>Thiếu số chương:</strong> {report.missingNumbers.join(', ')}
        </div>
      ) : null}
      {report.glossaryReplacements ? <p class="muted">Từ điển thuật ngữ đã thay {report.glossaryReplacements} lượt.</p> : null}
      <form method="post" action={`/api/studio/import/${job.id}/commit`}>
        <input type="hidden" name="mapping_json" id="import-mapping-json" value="[]" />
        <div class="table-wrap">
          <table class="table" style="width:100%;border-collapse:collapse;">
            <thead><tr><th>Chọn</th><th>Nguồn</th><th>Số chương</th><th>Tiêu đề</th><th>Từ</th><th>Trạng thái</th></tr></thead>
            <tbody>
              {report.rows.map((row) => (
                <tr data-import-index={row.index}>
                  <td><input type="checkbox" class="import-include" checked={row.status === 'ready'} disabled={row.status === 'error'} /></td>
                  <td>{row.sourceName}</td>
                  <td><input class="input import-number" type="number" min={1} value={row.chapterNumber || ''} style="width:90px;" /></td>
                  <td><input class="input import-title" value={row.title} style="min-width:220px;" /></td>
                  <td>{row.wordCount.toLocaleString()}</td>
                  <td><strong>{formatImportStatusVi(row.status)}</strong><br /><span class="muted">{row.message}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">
          <button class="btn btn-primary" type="submit" id="import-commit-button">Xác nhận import các chương đã chọn</button>
          <a class="btn" href="/convert-studio">Quay lại</a>
        </div>
      </form>
      <form method="post" action={`/api/studio/import/${job.id}/rollback`} style="margin-top:12px;">
        <button class="btn" type="submit">Hủy bản xem trước (không ghi dữ liệu)</button>
      </form>
      <script dangerouslySetInnerHTML={{ __html: `
        document.getElementById('import-commit-button')?.closest('form')?.addEventListener('submit', function() {
          var mapping = Array.from(document.querySelectorAll('[data-import-index]')).map(function(row) {
            return {
              index: Number(row.getAttribute('data-import-index')),
              include: row.querySelector('.import-include')?.checked !== false,
              chapterNumber: row.querySelector('.import-number')?.value ? Number(row.querySelector('.import-number').value) : null,
              title: row.querySelector('.import-title')?.value || ''
            };
          });
          document.getElementById('import-mapping-json').value = JSON.stringify(mapping);
        });
      ` }} />
    </section>
  </Layout>
);

const ticketStatusLabels: Record<string, string> = {
  open: 'Đang chờ',
  in_progress: 'Đang xử lý',
  resolved: 'Đã xử lý',
  dismissed: 'Đã đóng',
};

export const FeedbackTicketsPage: FC<{
  user: SessionUser;
  unreadNotifications: number;
  tickets: Array<Record<string, unknown>>;
}> = ({ user, unreadNotifications, tickets }) => (
  <Layout title="Phiếu báo lỗi của tôi" user={user} activePath="/feedback" unreadNotifications={unreadNotifications}>
    <section style="max-width:920px;margin:24px auto;">
      <h1>Phiếu báo lỗi của tôi</h1>
      <p class="muted">Theo dõi trạng thái xử lý. Thông tin liên hệ của bạn không hiển thị công khai.</p>
      <div style="display:grid;gap:12px;">
        {tickets.map((ticket) => (
          <article class="card">
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <span class="pill">{ticketStatusLabels[String(ticket.status)] || String(ticket.status)}</span>
              <span class="pill">{ticket.error_type ? formatFeedbackErrorTypeVi(String(ticket.error_type)) : String(ticket.category || 'Báo lỗi')}</span>
              <span class="pill">Mức độ: {formatFeedbackSeverityVi(String(ticket.severity || 'normal'))}</span>
            </div>
            <h3><a href={`/feedback/tickets/${ticket.id}`}>{String(ticket.story_title || ticket.category || 'Phiếu báo lỗi')}</a></h3>
            <p class="muted">
              {ticket.chapter_number ? `Chương ${String(ticket.chapter_number)} · ` : ''}
              {ticket.paragraph_index !== null && ticket.paragraph_index !== undefined ? `Đoạn ${Number(ticket.paragraph_index) + 1} · ` : ''}
              {String(ticket.created_at || '')}
            </p>
            <p>{String(ticket.body || '').slice(0, 280)}</p>
          </article>
        ))}
        {!tickets.length ? <div class="card">Bạn chưa gửi phiếu báo lỗi nào. <a href="/feedback">Gửi báo lỗi</a></div> : null}
      </div>
    </section>
  </Layout>
);

export const FeedbackTicketDetailPage: FC<{
  user: SessionUser;
  unreadNotifications: number;
  ticket: Record<string, unknown>;
  events: Array<Record<string, unknown>>;
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications, ticket, events, message, error }) => (
  <Layout title={`Phiếu ${ticket.id}`} user={user} activePath="/feedback" unreadNotifications={unreadNotifications}>
    <section style="max-width:880px;margin:24px auto;">
      <a href="/feedback/tickets">← Phiếu của tôi</a>
      <Notice message={message} error={error} />
      <article class="card" style="margin-top:14px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span class="pill">{ticketStatusLabels[String(ticket.status)] || String(ticket.status)}</span>
          <span class="pill">{ticket.error_type ? formatFeedbackErrorTypeVi(String(ticket.error_type)) : String(ticket.category || '')}</span>
          <span class="pill">Mức độ: {formatFeedbackSeverityVi(String(ticket.severity || 'normal'))}</span>
          {Number(ticket.duplicate_count || 0) ? <span class="pill">+{Number(ticket.duplicate_count)} người cũng báo</span> : null}
        </div>
        <h1>{String(ticket.story_title || ticket.category || 'Phiếu báo lỗi')}</h1>
        <p class="muted">
          Mã phiếu {String(ticket.id)}
          {ticket.chapter_number ? ` · Chương ${String(ticket.chapter_number)}` : ''}
          {ticket.paragraph_index !== null && ticket.paragraph_index !== undefined ? ` · Đoạn ${Number(ticket.paragraph_index) + 1}` : ''}
        </p>
        {ticket.paragraph_excerpt ? <blockquote>{String(ticket.paragraph_excerpt)}</blockquote> : null}
        <p style="white-space:pre-line;">{String(ticket.body || '')}</p>
        {ticket.suggested_fix ? <p><strong>Đề xuất sửa:</strong> {String(ticket.suggested_fix)}</p> : null}
        {ticket.attachment_name ? (
          <p><a href={`/api/feedback/tickets/${ticket.id}/attachment`}>Xem ảnh chụp lỗi riêng tư: {String(ticket.attachment_name)}</a></p>
        ) : null}
        {ticket.admin_note ? <p><strong>Phản hồi xử lý:</strong> {String(ticket.admin_note)}</p> : null}
        {ticket.story_slug && ticket.chapter_number ? (
          <p><a class="btn" href={`/story/${ticket.story_slug}/chapter/${ticket.chapter_number}`}>Mở chương liên quan</a></p>
        ) : null}
      </article>
      <section class="card" style="margin-top:16px;">
        <h2>Lịch sử trạng thái</h2>
        {events.map((event) => (
          <p>
            <strong>{String(event.created_at || '')}</strong> · {String(event.actor_name || 'Hệ thống')} ·
            {' '}{String(event.from_status || '—')} → {String(event.to_status || '—')}
            {event.note ? <><br /><span class="muted">{String(event.note)}</span></> : null}
          </p>
        ))}
        {!events.length ? <p class="muted">Chưa có cập nhật trạng thái.</p> : null}
      </section>
    </section>
  </Layout>
);
