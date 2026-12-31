/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { SessionUser, StoryRow } from '../types';
import { isAdminRole } from '../lib/auth';
import { formatFeedbackErrorTypeVi, formatFeedbackSeverityVi } from '../lib/vi-labels';
import { Layout } from './layout';
import type {
  AdminChatThreadSummary,
  AdminSupportKey,
  FeedbackTicketRow,
  PrefilledChapterContext,
  SiteAnnouncementConfig,
  SupportAdminProfile,
} from '../lib/support-service';
import type { TrollBoxSettingsRow, TrollBoxSnapshot } from '../lib/trollbox-service';

const AdminAvatarBadge: FC<{
  admin: SupportAdminProfile;
  size?: number;
  showOnline?: boolean;
}> = ({ admin, size = 42, showOnline = true }) => (
  <span
    style={`position:relative;display:inline-flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:50%;flex-shrink:0;background:linear-gradient(135deg, ${admin.accentColor}, var(--surface-2));border:2px solid ${admin.accentColor};box-shadow:0 4px 14px rgba(0,0,0,0.35);overflow:visible;`}
  >
    {admin.avatarUrl ? (
      <img
        src={admin.avatarUrl}
        alt={admin.name}
        style="width:100%;height:100%;object-fit:cover;border-radius:50%;"
      />
    ) : (
      <span
        style="font-weight:800;font-size:0.86rem;color:#0b1318;letter-spacing:0.02em;user-select:none;"
      >
        {admin.initials}
      </span>
    )}
    {showOnline && (
      <span
        title="Đang nhận tin nhắn hỗ trợ"
        style="position:absolute;right:-1px;bottom:-1px;width:11px;height:11px;border-radius:50%;background:#10b981;border:2px solid var(--surface-solid);"
      />
    )}
  </span>
);

export const HomeAnnouncementBanner: FC<{
  announcement?: SiteAnnouncementConfig | null;
  isAdmin?: boolean;
}> = ({ announcement, isAdmin = false }) => {
  if (!announcement || !announcement.enabled || !announcement.content.trim()) {
    return null;
  }

  const styleMap: Record<
    SiteAnnouncementConfig['style'],
    { border: string; bg: string; badgeBg: string; badgeColor: string }
  > = {
    gold: {
      border: 'rgba(229, 184, 105, 0.55)',
      bg: 'linear-gradient(135deg, rgba(229, 184, 105, 0.16), rgba(45, 212, 191, 0.08))',
      badgeBg: 'rgba(229, 184, 105, 0.22)',
      badgeColor: 'var(--accent)',
    },
    jade: {
      border: 'rgba(45, 212, 191, 0.55)',
      bg: 'linear-gradient(135deg, rgba(45, 212, 191, 0.18), rgba(14, 165, 233, 0.08))',
      badgeBg: 'rgba(45, 212, 191, 0.22)',
      badgeColor: '#2dd4bf',
    },
    event: {
      border: 'rgba(244, 114, 182, 0.55)',
      bg: 'linear-gradient(135deg, rgba(244, 114, 182, 0.18), rgba(168, 85, 247, 0.1))',
      badgeBg: 'rgba(244, 114, 182, 0.22)',
      badgeColor: '#f472b6',
    },
    urgent: {
      border: 'rgba(251, 113, 133, 0.6)',
      bg: 'linear-gradient(135deg, rgba(244, 63, 94, 0.2), rgba(245, 158, 11, 0.1))',
      badgeBg: 'rgba(244, 63, 94, 0.24)',
      badgeColor: '#fb7185',
    },
  };

  const st = styleMap[announcement.style] || styleMap.gold;
  const sig = encodeURIComponent(
    `${announcement.badge}|${announcement.content.slice(0, 80)}|${announcement.updated_at}`
  ).slice(0, 90);

  return (
    <div
      id="omni-home-announcement"
      data-ann-sig={sig}
      style={`margin:14px 0 4px;padding:11px 16px;border-radius:14px;border:1px solid ${st.border};background:${st.bg};backdrop-filter:blur(12px);box-shadow:0 8px 24px rgba(0,0,0,0.24);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;`}
    >
      <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:220px;flex-wrap:wrap;">
        <span
          style={`display:inline-flex;align-items:center;gap:5px;padding:4px 11px;border-radius:999px;font-size:0.77rem;font-weight:800;background:${st.badgeBg};color:${st.badgeColor};border:1px solid ${st.border};white-space:nowrap;`}
        >
          {announcement.badge || '📢 Thông báo'}
        </span>
        <span style="font-size:0.9rem;font-weight:500;color:var(--text);line-height:1.45;">
          {announcement.content}
        </span>
      </div>

      <div style="display:inline-flex;align-items:center;gap:8px;flex-shrink:0;">
        {announcement.cta_label && announcement.cta_url && (
          <a
            href={announcement.cta_url}
            class="btn btn-primary btn-sm"
            style="padding:5px 12px;font-size:0.79rem;white-space:nowrap;"
          >
            {announcement.cta_label}
          </a>
        )}
        {isAdmin && (
          <a
            href="/admin#site-announcement"
            class="btn btn-sm"
            style="padding:5px 9px;font-size:0.76rem;"
            title="Chỉnh sửa thanh thông báo nổi này trong Quản trị"
          >
            ⚙ Sửa
          </a>
        )}
        <button
          type="button"
          onclick="dismissOmniAnnouncement()"
          title="Ẩn thông báo này"
          aria-label="Đóng thông báo"
          style="border:none;background:transparent;color:var(--muted);cursor:pointer;font-size:1.15rem;line-height:1;padding:2px 6px;"
        >
          ×
        </button>
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
(function(){
  var bar = document.getElementById('omni-home-announcement');
  if (!bar) return;
  var sig = bar.getAttribute('data-ann-sig') || '';
  try {
    if (sig && sessionStorage.getItem('omni_ann_hide') === sig) {
      bar.style.display = 'none';
    }
  } catch (e) {}
  window.dismissOmniAnnouncement = function() {
    bar.style.display = 'none';
    try { if (sig) sessionStorage.setItem('omni_ann_hide', sig); } catch (e) {}
  };
})();
`,
        }}
      />
    </div>
  );
};

export const HomeAdminAvatarChatWidget: FC<{
  admins: SupportAdminProfile[];
  user: SessionUser | null;
}> = ({ admins, user }) => {
  const trung = admins.find((a) => a.key === 'trung') || {
    key: 'trung' as const,
    name: 'Hoàng Ngọc Trung',
    initials: 'HT',
    roleTitle: 'Admin Kỹ thuật & Trang web',
    specialty: 'Hỗ trợ lỗi trang web & tính năng',
    accentColor: '#e5b869',
    avatarUrl: null,
  };
  const phuc = admins.find((a) => a.key === 'phuc') || {
    key: 'phuc' as const,
    name: 'Phạm Anh Phúc',
    initials: 'AP',
    roleTitle: 'Admin Nội dung & Chương truyện',
    specialty: 'Hỗ trợ báo lỗi chương 1 chạm',
    accentColor: '#2dd4bf',
    avatarUrl: null,
  };
  const viewerIsAdmin = Boolean(user && isAdminRole(user.role));
  const defaultAdminKey: AdminSupportKey =
    viewerIsAdmin && /phúc/i.test(user?.display_name || '') ? 'phuc' : 'trung';

  return (
    <>
      <style>{`
        .admin-chat-dock {
          position: fixed;
          right: 18px;
          bottom: 20px;
          z-index: 72;
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 10px;
        }
        .admin-avt-bar {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 7px 12px 7px 10px;
          border-radius: 999px;
          background: color-mix(in srgb, var(--surface-solid) 92%, transparent);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          border: 1px solid var(--border-strong);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.48);
        }
        .admin-avt-trigger {
          border: none;
          background: transparent;
          padding: 0;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          color: var(--text);
          font-family: var(--font-body);
          transition: transform 0.16s ease;
        }
        .admin-avt-trigger:hover { transform: translateY(-2px); }
        .admin-chat-window {
          width: min(375px, calc(100vw - 24px));
          height: min(500px, calc(100dvh - 140px));
          border-radius: 18px;
          background: var(--surface-solid);
          border: 1px solid var(--border-strong);
          box-shadow: 0 16px 44px rgba(0, 0, 0, 0.62);
          display: none;
          flex-direction: column;
          overflow: hidden;
        }
        .admin-chat-window.open { display: flex; }
        /* Tester 22:56: when the fixed chat pill would sit on top of the
           Đề Cử carousel arrows, park the dock on the left instead. */
        .admin-chat-dock.omni-chat-avoid-carousel {
          right: auto;
          left: max(10px, env(safe-area-inset-left, 10px));
          align-items: flex-start;
        }
        .admin-chat-msgs {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          background: color-mix(in srgb, var(--bg) 50%, var(--surface-solid));
        }
        .chat-bubble {
          max-width: 84%;
          padding: 8px 12px;
          border-radius: 13px;
          font-size: 0.85rem;
          line-height: 1.45;
          word-break: break-word;
        }
        .chat-bubble.mine {
          align-self: flex-end;
          background: linear-gradient(135deg, var(--accent), var(--accent-2));
          color: var(--accent-text);
          border-bottom-right-radius: 4px;
          font-weight: 500;
        }
        .chat-bubble.theirs {
          align-self: flex-start;
          background: var(--surface-2);
          border: 1px solid var(--border);
          color: var(--text);
          border-bottom-left-radius: 4px;
        }
        @media (max-width: 820px) {
          .admin-chat-dock {
            right: max(10px, env(safe-area-inset-right, 10px));
            bottom: calc(150px + env(safe-area-inset-bottom, 0px));
          }
          .admin-avt-bar { opacity: 0.94; }
          .admin-avt-label-txt { display: none; }
          /* Collapse to avatar-only pill so it stops covering content/nav. */
          .admin-avt-bar { padding: 5px 8px; gap: 6px; }
          .admin-avt-bar .admin-avt-trigger:last-child { display: none; }
          .admin-chat-window { height: min(500px, calc(100dvh - 190px)); }
        }
      `}</style>

      <div class="admin-chat-dock" id="admin-chat-dock">
        <div class="admin-chat-window" id="admin-chat-window" role="dialog" aria-label="Chat trực tiếp với Quản trị viên">
          <div style="padding:11px 13px;background:var(--surface-2);border-bottom:1px solid var(--border);display:grid;gap:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <div style="display:flex;gap:6px;flex:1;min-width:0;">
                <button
                  type="button"
                  id="chat-tab-trung"
                  class="btn btn-sm"
                  onclick="selectOmniChatAdmin('trung')"
                  style="flex:1;padding:5px 8px;font-size:0.76rem;justify-content:flex-start;gap:6px;"
                >
                  <AdminAvatarBadge admin={trung} size={24} showOnline={false} />
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Hoàng Ngọc Trung</span>
                </button>
                <button
                  type="button"
                  id="chat-tab-phuc"
                  class="btn btn-sm"
                  onclick="selectOmniChatAdmin('phuc')"
                  style="flex:1;padding:5px 8px;font-size:0.76rem;justify-content:flex-start;gap:6px;"
                >
                  <AdminAvatarBadge admin={phuc} size={24} showOnline={false} />
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Phạm Anh Phúc</span>
                </button>
              </div>
              <button
                type="button"
                onclick="closeOmniAdminChat()"
                style="border:none;background:transparent;color:var(--muted);cursor:pointer;font-size:1.2rem;line-height:1;padding:2px 4px;"
                aria-label="Đóng khung chat"
              >
                ×
              </button>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;font-size:0.75rem;">
              <div id="chat-admin-desc" class="muted" style="min-width:0;flex:1;">
                🌐 {trung.roleTitle}
              </div>
              <a
                id="chat-feedback-shortcut"
                href="/feedback?type=web"
                class="pill pill-fandom"
                style="font-size:0.71rem;padding:2px 8px;"
              >
                📝 Gửi phiếu góp ý →
              </a>
            </div>

            {viewerIsAdmin && (
              <div style="display:flex;gap:6px;align-items:center;">
                <select
                  id="chat-admin-thread-select"
                  class="input"
                  onchange="onAdminSwitchThread(this.value)"
                  style="height:32px;padding:4px 8px;font-size:0.77rem;"
                >
                  <option value="">📥 Chọn cuộc trò chuyện của độc giả...</option>
                </select>
              </div>
            )}
          </div>

          <div class="admin-chat-msgs" id="admin-chat-msgs">
            <div class="muted" style="font-size:0.82rem;text-align:center;margin:auto 0;">
              Đang tải hội thoại...
            </div>
          </div>

          <form
            id="admin-chat-form"
            onsubmit="sendOmniAdminChat(event)"
            style="padding:9px 10px;border-top:1px solid var(--border);background:var(--surface-solid);display:grid;gap:6px;"
          >
            {!user && (
              <input
                class="input"
                id="admin-chat-guest-name"
                placeholder="Tên hiển thị của bạn (tùy chọn)..."
                style="height:32px;padding:4px 10px;font-size:0.79rem;"
              />
            )}
            <div style="display:flex;gap:6px;align-items:center;">
              <input
                class="input"
                id="admin-chat-input"
                required
                placeholder="Nhập tin nhắn gửi Admin..."
                autocomplete="off"
                style="flex:1;height:38px;padding:6px 11px;font-size:0.85rem;"
              />
              <button type="submit" id="admin-chat-send-btn" class="btn btn-primary btn-sm" style="height:38px;padding:0 13px;">
                Gửi
              </button>
            </div>
          </form>
        </div>

        <div class="admin-avt-bar" aria-label="Chat nhanh với 2 Quản trị viên">
          <button
            type="button"
            class="admin-avt-trigger"
            onclick="openOmniAdminChat('trung')"
            title={`Chat với Admin ${trung.name} — Hỗ trợ lỗi trang web & góp ý`}
          >
            <AdminAvatarBadge admin={trung} size={38} />
          </button>

          <button
            type="button"
            class="admin-avt-trigger"
            onclick="openOmniAdminChat('phuc')"
            title={`Chat với Admin ${phuc.name} — Hỗ trợ báo lỗi & sửa chương truyện`}
          >
            <AdminAvatarBadge admin={phuc} size={38} />
          </button>

          <button
            type="button"
            class="admin-avt-trigger"
            onclick={`openOmniAdminChat('${defaultAdminKey}')`}
            style="padding-left:2px;"
          >
            <div style="text-align:left;line-height:1.2;">
              <strong style="display:block;font-size:0.8rem;color:var(--accent);">💬 Chat 2 Admin</strong>
              <span class="muted admin-avt-label-txt" style="font-size:0.69rem;">H.N.Trung · P.A.Phúc</span>
            </div>
          </button>
        </div>
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
(function initOmniAdminChat(){
  var ADMINS = {
    trung: {
      name: ${JSON.stringify(trung.name).replace(/</g, '\\u003c')},
      role: ${JSON.stringify('🌐 ' + trung.roleTitle).replace(/</g, '\\u003c')},
      feedbackHref: '/feedback?type=web',
      feedbackLabel: '🌐 Phiếu góp ý Web →',
      welcome: 'Xin chào! Mình là Hoàng Ngọc Trung (Admin trang web). Bạn gặp lỗi giao diện, tài khoản hay muốn góp ý tính năng mới cứ nhắn tại đây nhé!'
    },
    phuc: {
      name: ${JSON.stringify(phuc.name).replace(/</g, '\\u003c')},
      role: ${JSON.stringify('📖 ' + phuc.roleTitle).replace(/</g, '\\u003c')},
      feedbackHref: '/feedback?type=chapter',
      feedbackLabel: '📖 Báo lỗi Chương →',
      welcome: 'Xin chào! Mình là Phạm Anh Phúc (Admin nội dung chương). Bạn gặp chương lỗi chữ, thiếu đoạn hoặc nhầm chương hãy nhắn tên truyện + số chương tại đây nhé!'
    }
  };
  var IS_ADMIN_VIEWER = ${viewerIsAdmin ? 'true' : 'false'};
  var curAdmin = ${JSON.stringify(defaultAdminKey).replace(/</g, '\\u003c')};
  var curThreadKey = '';
  var chatOpen = false;
  var pollTimer = null;

  // Keep the floating chat pill off the featured footer bar (★ Đề cử
  // label, dots, arrows) and any Nạp xu button: lift the dock just above
  // the overlapping element instead of jumping left/right (tester 00:54:
  // left-park covered the Đề cử label and the side-swap read as a scroll
  // jump near Nạp xu). Measure against the pill's home rect so toggling
  // never feeds back into the next measurement.
  var avoidRaf = 0;
  function syncChatAvoidCarousel() {
    avoidRaf = 0;
    var dock = document.getElementById('admin-chat-dock');
    var bar = dock ? dock.querySelector('.admin-avt-bar') : null;
    if (!dock || !bar || chatOpen) return;
    var targets = document.querySelectorAll('#featured-carousel .featured-footer-bar, a.btn[href^="/xu"]');
    if (!targets.length) return;
    var baseBottom = window.innerWidth <= 820 ? 150 : 20;
    var rightGap = window.innerWidth <= 820 ? 10 : 18;
    var w = bar.offsetWidth, h = bar.offsetHeight;
    var home = {
      left: window.innerWidth - rightGap - w,
      right: window.innerWidth - rightGap,
      top: window.innerHeight - baseBottom - h,
      bottom: window.innerHeight - baseBottom
    };
    var needed = baseBottom;
    targets.forEach(function(t) {
      var c = t.getBoundingClientRect();
      var overlap = home.left < c.right + 8 && home.right > c.left - 8 && home.top < c.bottom + 8 && home.bottom > c.top - 8;
      if (overlap) needed = Math.max(needed, window.innerHeight - c.top + 8);
    });
    var cap = window.innerHeight - h - 8;
    if (needed > cap) {
      // Element too high to lift above: park left at home height.
      dock.style.bottom = '';
      dock.classList.add('omni-chat-avoid-carousel');
      return;
    }
    dock.classList.remove('omni-chat-avoid-carousel');
    var cur = parseFloat(dock.style.bottom) || baseBottom;
    if (Math.abs(cur - needed) > 4) dock.style.bottom = needed + 'px';
    if (needed === baseBottom) dock.style.bottom = '';
  }
  function queueChatAvoidCarousel() {
    if (!avoidRaf) avoidRaf = requestAnimationFrame(syncChatAvoidCarousel);
  }
  window.addEventListener('scroll', queueChatAvoidCarousel, { passive: true });
  window.addEventListener('resize', queueChatAvoidCarousel);
  queueChatAvoidCarousel();

  function escChat(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function syncTabsUI() {
    var tBtn = document.getElementById('chat-tab-trung');
    var pBtn = document.getElementById('chat-tab-phuc');
    if (tBtn) tBtn.classList.toggle('btn-primary', curAdmin === 'trung');
    if (pBtn) pBtn.classList.toggle('btn-primary', curAdmin === 'phuc');
    var desc = document.getElementById('chat-admin-desc');
    var fbLink = document.getElementById('chat-feedback-shortcut');
    var meta = ADMINS[curAdmin] || ADMINS.trung;
    if (desc) desc.textContent = meta.role;
    if (fbLink) {
      fbLink.setAttribute('href', meta.feedbackHref);
      fbLink.textContent = meta.feedbackLabel;
    }
  }

  function renderMessages(messages) {
    var box = document.getElementById('admin-chat-msgs');
    if (!box) return;
    var meta = ADMINS[curAdmin] || ADMINS.trung;
    var html = [];
    html.push(
      '<div class="chat-bubble theirs">' +
        '<strong style="display:block;font-size:0.75rem;color:var(--accent);margin-bottom:2px;">' + escChat(meta.name) + '</strong>' +
        escChat(meta.welcome) +
      '</div>'
    );
    for (var i = 0; i < messages.length; i++) {
      var m = messages[i];
      var isMine = IS_ADMIN_VIEWER ? (m.sender_role === 'admin') : (m.sender_role === 'visitor');
      var cls = isMine ? 'chat-bubble mine' : 'chat-bubble theirs';
      var timeStr = (m.created_at || '').slice(11, 16);
      html.push(
        '<div class="' + cls + '">' +
          (!isMine ? '<strong style="display:block;font-size:0.73rem;opacity:0.85;margin-bottom:2px;">' + escChat(m.sender_name) + '</strong>' : '') +
          '<div style="white-space:pre-line;">' + escChat(m.body) + '</div>' +
          '<div style="font-size:0.67rem;opacity:0.72;text-align:right;margin-top:2px;">' + escChat(timeStr) + '</div>' +
        '</div>'
      );
    }
    box.innerHTML = html.join('');
    box.scrollTop = box.scrollHeight;
  }

  async function loadChatData() {
    if (!chatOpen) return;
    try {
      var url = '/api/support/chat?admin=' + encodeURIComponent(curAdmin);
      if (IS_ADMIN_VIEWER && curThreadKey) {
        url += '&thread=' + encodeURIComponent(curThreadKey);
      }
      var res = await fetch(url);
      if (!res.ok) return;
      var data = await res.json();
      if (IS_ADMIN_VIEWER && Array.isArray(data.threads)) {
        var sel = document.getElementById('chat-admin-thread-select');
        if (sel) {
          if (!curThreadKey && data.activeThreadKey) {
            curThreadKey = data.activeThreadKey;
          }
          var opts = ['<option value="">📥 Hội thoại độc giả (' + data.threads.length + ')</option>'];
          data.threads.forEach(function(th) {
            var badge = th.unread_count > 0 ? ' (🔴 ' + th.unread_count + ' mới)' : '';
            var selected = th.thread_key === curThreadKey ? ' selected' : '';
            opts.push('<option value="' + escChat(th.thread_key) + '"' + selected + '>' + escChat(th.visitor_name) + badge + ' — ' + escChat((th.last_body || '').slice(0, 28)) + '</option>');
          });
          sel.innerHTML = opts.join('');
        }
      }
      renderMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch (e) {}
  }

  window.openOmniAdminChat = function(adminKey) {
    if (adminKey === 'trung' || adminKey === 'phuc') {
      if (curAdmin !== adminKey) {
        curAdmin = adminKey;
        curThreadKey = '';
      }
    }
    chatOpen = true;
    var dockEl = document.getElementById('admin-chat-dock');
    if (dockEl) { dockEl.style.bottom = ''; dockEl.classList.remove('omni-chat-avoid-carousel'); }
    var win = document.getElementById('admin-chat-window');
    if (win) win.classList.add('open');
    syncTabsUI();
    loadChatData();
    if (!pollTimer) {
      pollTimer = setInterval(loadChatData, 5000);
    }
    setTimeout(function(){
      var inp = document.getElementById('admin-chat-input');
      if (inp) inp.focus();
    }, 60);
  };

  window.closeOmniAdminChat = function() {
    chatOpen = false;
    var win = document.getElementById('admin-chat-window');
    if (win) win.classList.remove('open');
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  window.selectOmniChatAdmin = function(adminKey) {
    curAdmin = adminKey === 'phuc' ? 'phuc' : 'trung';
    curThreadKey = '';
    syncTabsUI();
    loadChatData();
  };

  window.onAdminSwitchThread = function(threadKey) {
    curThreadKey = threadKey || '';
    loadChatData();
  };

  window.sendOmniAdminChat = async function(e) {
    e.preventDefault();
    var inp = document.getElementById('admin-chat-input');
    var btn = document.getElementById('admin-chat-send-btn');
    var guestInp = document.getElementById('admin-chat-guest-name');
    if (!inp || !inp.value.trim()) return;
    if (IS_ADMIN_VIEWER && !curThreadKey) {
      alert('Chưa có hội thoại độc giả nào được chọn để trả lời.');
      return;
    }
    var bodyText = inp.value.trim();
    var guestName = guestInp ? guestInp.value.trim() : '';
    if (guestInp && guestName) {
      try { localStorage.setItem('omni_chat_guest_name', guestName); } catch (err) {}
    }
    inp.value = '';
    if (btn) btn.disabled = true;
    try {
      var res = await fetch('/api/support/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin: curAdmin,
          thread: IS_ADMIN_VIEWER ? curThreadKey : undefined,
          visitor_name: guestName || undefined,
          body: bodyText
        })
      });
      if (res.ok) {
        await loadChatData();
      } else {
        var errData = await res.json().catch(function(){ return {}; });
        alert(errData.error || 'Không thể gửi tin nhắn lúc này.');
      }
    } catch (err) {
      alert('Lỗi kết nối mạng khi gửi tin nhắn.');
    } finally {
      if (btn) btn.disabled = false;
      inp.focus();
    }
  };

  try {
    var savedGuest = localStorage.getItem('omni_chat_guest_name');
    var gEl = document.getElementById('admin-chat-guest-name');
    if (savedGuest && gEl) gEl.value = savedGuest;
    var params = new URLSearchParams(window.location.search);
    var openParam = params.get('open_chat');
    if (openParam === 'trung' || openParam === 'phuc') {
      window.openOmniAdminChat(openParam);
    }
  } catch (e) {}
})();
`,
        }}
      />
    </>
  );
};

export const FeedbackPage: FC<{
  user: SessionUser | null;
  admins: SupportAdminProfile[];
  activeTab: 'web' | 'chapter';
  prefilledChapter: PrefilledChapterContext | null;
  storiesList: Pick<StoryRow, 'id' | 'slug' | 'title' | 'chapter_count'>[];
  adminTickets: FeedbackTicketRow[];
  unreadNotifications?: number;
  message?: string;
  error?: string;
  paragraphContext?: { paragraphIndex: number | null; paragraphId: string | null; paragraphExcerpt: string };
}> = ({
  user,
  admins,
  activeTab,
  prefilledChapter,
  storiesList,
  adminTickets,
  unreadNotifications = 0,
  message,
  error,
  paragraphContext = { paragraphIndex: null, paragraphId: null, paragraphExcerpt: '' },
}) => {
  const isAdmin = Boolean(user && isAdminRole(user.role));
  const trung = admins.find((a) => a.key === 'trung')!;
  const phuc = admins.find((a) => a.key === 'phuc')!;

  return (
    <Layout title="Góp Ý & Báo Lỗi" user={user} activePath="/feedback" unreadNotifications={unreadNotifications}>
      <div class="section-head">
        <div>
          <h2 style="margin:0;">🛠 Trung Tâm Góp Ý &amp; Báo Lỗi</h2>
          <p class="muted" style="margin:4px 0 0;font-size:0.88rem;">
            Phân luồng xử lý trực tiếp tới đúng Quản trị viên phụ trách Kỹ thuật Web và Nội dung Chương truyện.
          </p>
        </div>
        <span style="display:flex;gap:8px;flex-wrap:wrap;">
          {user && <a href="/feedback/tickets" class="btn btn-sm">🛠 Phiếu hỗ trợ của tôi</a>}
          <a href="/" class="btn btn-sm">← Về Trang Chủ</a>
        </span>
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

      <div class="grid grid-2" style="margin-bottom:18px;">
        <button
          type="button"
          id="fb-card-web"
          class="card card-hover"
          onclick="switchFeedbackTab('web')"
          style={`text-align:left;cursor:pointer;display:flex;gap:14px;align-items:center;border-width:2px;border-color:${activeTab === 'web' ? 'var(--accent)' : 'var(--border)'};`}
        >
          <AdminAvatarBadge admin={trung} size={52} />
          <div style="min-width:0;flex:1;">
            <span class="pill pill-fandom" style="margin-bottom:4px;">🌐 Góp ý / Báo lỗi Trang Web</span>
            <h3 style="margin:2px 0;font-size:1.05rem;">Admin {trung.name}</h3>
            <div class="muted" style="font-size:0.8rem;">{trung.roleTitle}</div>
            <div class="muted" style="font-size:0.78rem;margin-top:3px;">{trung.specialty}</div>
          </div>
        </button>

        <button
          type="button"
          id="fb-card-chapter"
          class="card card-hover"
          onclick="switchFeedbackTab('chapter')"
          style={`text-align:left;cursor:pointer;display:flex;gap:14px;align-items:center;border-width:2px;border-color:${activeTab === 'chapter' ? '#2dd4bf' : 'var(--border)'};`}
        >
          <AdminAvatarBadge admin={phuc} size={52} />
          <div style="min-width:0;flex:1;">
            <span class="pill pill-genre" style="margin-bottom:4px;">📖 Góp ý / Báo lỗi Chương Truyện</span>
            <h3 style="margin:2px 0;font-size:1.05rem;">Admin {phuc.name}</h3>
            <div class="muted" style="font-size:0.8rem;">{phuc.roleTitle}</div>
            <div class="muted" style="font-size:0.78rem;margin-top:3px;">{phuc.specialty}</div>
          </div>
        </button>
      </div>

      {/* FORM 1: WEB FEEDBACK -> HOÀNG NGỌC TRUNG */}
      <section
        id="fb-pane-web"
        class="card"
        style={`display:${activeTab === 'web' ? 'block' : 'none'};margin-bottom:22px;`}
      >
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border);">
          <div>
            <h3 style="margin:0;">🌐 Góp ý / Báo lỗi Trang Web</h3>
            <div class="muted" style="font-size:0.83rem;margin-top:2px;">
              Người tiếp nhận: <strong style="color:var(--accent);">{trung.name}</strong> · {trung.roleTitle}
            </div>
          </div>
          <a href="/?open_chat=trung" class="btn btn-sm">💬 Chat trực tiếp với {trung.name}</a>
        </div>

        <form action="/api/feedback" method="post" enctype="multipart/form-data" class="grid" style="gap:12px;">
          <input type="hidden" name="ticket_type" value="web" />
          <div class="grid grid-2" style="gap:12px;">
            <div>
              <label class="muted">Hạng mục góp ý / lỗi web *</label>
              <select name="category" required>
                <option value="Lỗi giao diện / hiển thị">🖥 Lỗi giao diện / hiển thị</option>
                <option value="Lỗi đăng nhập / tài khoản">🔑 Lỗi đăng nhập / tài khoản</option>
                <option value="Lỗi trình đọc / giọng đọc TTS">🔊 Lỗi trình đọc / giọng đọc TTS</option>
                <option value="Lỗi tìm kiếm / bảng xếp hạng">🔍 Lỗi tìm kiếm / bảng xếp hạng</option>
                <option value="Tốc độ tải trang">⚡ Tốc độ tải trang</option>
                <option value="Đề xuất tính năng mới">✨ Đề xuất tính năng mới</option>
                <option value="Góp ý khác">💬 Góp ý khác</option>
              </select>
            </div>
            <div>
              <label class="muted">Đường dẫn trang gặp lỗi (tùy chọn)</label>
              <input
                class="input"
                name="page_url"
                placeholder="VD: https://thegioimoiomninovel.id.vn/browse"
              />
            </div>
          </div>

          {!user && (
            <div class="grid grid-2" style="gap:12px;">
              <div>
                <label class="muted">Tên của bạn</label>
                <input class="input" name="reporter_name" placeholder="Nhập tên hiển thị..." />
              </div>
              <div>
                <label class="muted">Email liên hệ nhận phản hồi (tùy chọn)</label>
                <input class="input" type="email" name="reporter_contact" placeholder="email@gmail.com" />
              </div>
            </div>
          )}

          <div class="grid grid-3" style="gap:12px;">
            <div><label class="muted">Mức độ</label><select name="severity"><option value="low">Thấp</option><option value="normal" selected>Bình thường</option><option value="high">Cao</option><option value="critical">Khẩn cấp</option></select></div>
            <div><label class="muted">Đề xuất cách sửa (tùy chọn)</label><input class="input" name="suggested_fix" maxlength={2000} placeholder="Cách sửa bạn đề xuất..." /></div>
            <div><label class="muted">Ảnh chụp riêng tư (tùy chọn, tối đa 3MB)</label><input class="input" type="file" name="attachment" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" /><div class="muted" style="font-size:.76rem;">Ảnh chỉ người báo, admin và biên tập truyện xem được.</div></div>
          </div>
          <div>
            <label class="muted">Nội dung chi tiết gửi Admin {trung.name} *</label>
            <textarea
              name="body"
              rows={5}
              required
              placeholder="Mô tả chi tiết lỗi bạn gặp phải hoặc ý tưởng nâng cấp trang web..."
            />
          </div>

          <div>
            <button type="submit" class="btn btn-primary">
              📨 Gửi Góp Ý Web tới Admin {trung.name}
            </button>
          </div>
        </form>
      </section>

      {/* FORM 2: CHAPTER ERROR REPORT -> PHẠM ANH PHÚC (1-TAP EDIT) */}
      <section
        id="fb-pane-chapter"
        class="card"
        style={`display:${activeTab === 'chapter' ? 'block' : 'none'};margin-bottom:22px;`}
      >
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border);">
          <div>
            <h3 style="margin:0;">📖 Góp ý / Báo lỗi Chương Truyện (Gắn mã chương sửa 1 chạm)</h3>
            <div class="muted" style="font-size:0.83rem;margin-top:2px;">
              Người tiếp nhận: <strong style="color:#2dd4bf;">{phuc.name}</strong> · {phuc.roleTitle}
            </div>
          </div>
          <a href="/?open_chat=phuc" class="btn btn-sm">💬 Chat trực tiếp với {phuc.name}</a>
        </div>

        <form action="/api/feedback" method="post" enctype="multipart/form-data" class="grid" style="gap:12px;">
          <input type="hidden" name="ticket_type" value="chapter" />

          {prefilledChapter ? (
            <div
              style="padding:12px 14px;border-radius:12px;border:1px solid rgba(45,212,191,0.55);background:rgba(45,212,191,0.1);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;"
            >
              <div>
                <div style="font-size:0.78rem;color:#2dd4bf;font-weight:700;margin-bottom:2px;">
                  📌 ĐÃ GẮN SẴN MÃ CHƯƠNG LỖI ĐỂ ADMIN SỬA 1 CHẠM
                </div>
                <div style="font-weight:700;font-size:0.98rem;">
                  {prefilledChapter.storyTitle} — Chương {prefilledChapter.chapterNumber}: {prefilledChapter.chapterTitle}
                </div>
                <div class="muted" style="font-size:0.8rem;margin-top:2px;">
                  Mã chương: <code>{prefilledChapter.chapterId}</code>
                </div>
                <input type="hidden" name="chapter_id" value={prefilledChapter.chapterId} />
                <input type="hidden" name="story_id" value={prefilledChapter.storyId} />
                <input type="hidden" name="story_slug" value={prefilledChapter.storySlug} />
                <input type="hidden" name="chapter_number" value={prefilledChapter.chapterNumber} />
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <a
                  href={`/story/${prefilledChapter.storySlug}/chapter/${prefilledChapter.chapterNumber}`}
                  class="btn btn-sm"
                >
                  👁 Xem lại chương
                </a>
                {isAdmin && (
                  <a
                    href={`/studio/chapter/${prefilledChapter.chapterId}`}
                    class="btn btn-primary btn-sm"
                  >
                    ⚡ Sửa chương ngay
                  </a>
                )}
                <a href="/feedback?type=chapter" class="btn btn-sm">
                  Đổi chương khác
                </a>
              </div>
            </div>
          ) : (
            <div class="grid grid-3" style="gap:10px;">
              <div>
                <label class="muted">Chọn bộ truyện *</label>
                <select name="story_id" required>
                  <option value="">-- Chọn truyện gặp lỗi --</option>
                  {storiesList.map((s) => (
                    <option value={s.id}>
                      {s.title} ({s.chapter_count} chương)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label class="muted">Số chương bị lỗi *</label>
                <input
                  class="input"
                  type="number"
                  min={1}
                  name="chapter_number"
                  required
                  placeholder="VD: 12 (tự tra mã chương)"
                />
              </div>
              <div>
                <label class="muted">Mã chương (nếu có sẵn)</label>
                <input
                  class="input"
                  name="chapter_id"
                  placeholder="Tự động gắn theo số chương..."
                />
              </div>
            </div>
          )}

          {(paragraphContext.paragraphIndex !== null || paragraphContext.paragraphExcerpt) && (
            <div class="card" style="padding:12px;">
              <strong>Đoạn được gắn: #{(paragraphContext.paragraphIndex ?? 0) + 1}</strong>
              {paragraphContext.paragraphExcerpt && <p class="muted" style="margin:6px 0 0;">“{paragraphContext.paragraphExcerpt}”</p>}
              <input type="hidden" name="paragraph_index" value={paragraphContext.paragraphIndex ?? ''} />
              <input type="hidden" name="paragraph_id" value={paragraphContext.paragraphId || ''} />
              <input type="hidden" name="paragraph_excerpt" value={paragraphContext.paragraphExcerpt} />
            </div>
          )}
          <div class="grid grid-3" style="gap:12px;">
            <div>
              <label class="muted">Loại lỗi *</label>
              <select name="error_type" required>
                <option value="typo">Chính tả / sai chữ</option>
                <option value="missing_text">Thiếu chữ / mất đoạn</option>
                <option value="wrong_chapter">Nhầm chương / sai nội dung</option>
                <option value="duplicate_chapter">Trùng chương / lặp đoạn</option>
                <option value="formatting">Định dạng / xuống dòng</option>
                <option value="translation">Dịch / xưng hô</option>
                <option value="broken_link">Liên kết hỏng</option>
                <option value="image">Ảnh lỗi</option>
                <option value="access">Quyền đọc / khóa chương</option>
                <option value="other">Khác</option>
              </select>
              <input type="hidden" name="category" value="Báo lỗi chương" />
            </div>
            <div><label class="muted">Mức độ</label><select name="severity"><option value="low">Thấp</option><option value="normal" selected>Bình thường</option><option value="high">Cao</option><option value="critical">Khẩn cấp</option></select></div>
            <div><label class="muted">Ảnh chụp riêng tư (tùy chọn)</label><input class="input" type="file" name="attachment" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" /></div>
          </div>
          <div class="grid grid-2" style="gap:12px;">
            <div><label class="muted">Đề xuất sửa (tùy chọn)</label><textarea name="suggested_fix" rows={2} maxlength={2000} placeholder="Đoạn đúng nên là..." /></div>
            {!user ? (
              <div>
                <label class="muted">Tên của bạn (tùy chọn)</label>
                <input class="input" name="reporter_name" placeholder="Độc giả..." />
              </div>
            ) : (
              <div>
                <label class="muted">Người báo lỗi</label>
                <input class="input" value={user.display_name} disabled />
              </div>
            )}
          </div>

          <div>
            <label class="muted">Mô tả đoạn lỗi để Admin {phuc.name} sửa nhanh *</label>
            <textarea
              name="body"
              rows={4}
              required
              placeholder="VD: Đoạn 3 bị lặp 2 lần hoặc sai tên nhân vật ở cuối chương..."
            />
          </div>

          <div>
            <button type="submit" class="btn btn-primary">
              🛠 Gửi Báo Lỗi Chương tới Admin {phuc.name}
            </button>
          </div>
        </form>
      </section>

      {/* ADMIN QUICK 1-TAP QUEUE RIGHT ON /feedback */}
      {isAdmin && (
        <section class="card" id="admin-feedback-queue">
          <div class="section-head" style="margin-top:0;">
            <h3 style="margin:0;">⚡ Hộp Thư Xử Lý Nhanh Cho Quản Trị Viên ({adminTickets.length})</h3>
            <a href="/admin#feedback-center" class="muted" style="font-size:0.83rem;">Mở trong /admin →</a>
          </div>
          <FeedbackTicketsTable tickets={adminTickets} redirectTo="/feedback" currentAdminEmail={user?.email || ''} />
        </section>
      )}

      <script
        dangerouslySetInnerHTML={{
          __html: `
window.switchFeedbackTab = function(tab) {
  var isCh = tab === 'chapter';
  var pWeb = document.getElementById('fb-pane-web');
  var pCh = document.getElementById('fb-pane-chapter');
  var cWeb = document.getElementById('fb-card-web');
  var cCh = document.getElementById('fb-card-chapter');
  if (pWeb) pWeb.style.display = isCh ? 'none' : 'block';
  if (pCh) pCh.style.display = isCh ? 'block' : 'none';
  if (cWeb) cWeb.style.borderColor = isCh ? 'var(--border)' : 'var(--accent)';
  if (cCh) cCh.style.borderColor = isCh ? '#2dd4bf' : 'var(--border)';
};
`,
        }}
      />
    </Layout>
  );
};

export const FeedbackTicketsTable: FC<{
  tickets: FeedbackTicketRow[];
  redirectTo: string;
  currentAdminEmail?: string;
}> = ({ tickets, redirectTo }) => {
  if (tickets.length === 0) {
    return <p class="muted" style="margin:0;">Chưa có phiếu góp ý hoặc báo lỗi nào.</p>;
  }

  return (
    <div style="display:grid;gap:10px;">
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm" data-fb-filter="all" onclick="filterOmniFeedbackRows('all')">
          Tất cả ({tickets.length})
        </button>
        <button type="button" class="btn btn-sm" data-fb-filter="web" onclick="filterOmniFeedbackRows('web')">
          🌐 Web — Hoàng Ngọc Trung ({tickets.filter((t) => t.ticket_type === 'web').length})
        </button>
        <button type="button" class="btn btn-sm" data-fb-filter="chapter" onclick="filterOmniFeedbackRows('chapter')">
          📖 Chương — Phạm Anh Phúc ({tickets.filter((t) => t.ticket_type === 'chapter').length})
        </button>
      </div>

      <div class="admin-scroll-table" style="max-height:480px;display:grid;gap:8px;">
        {tickets.map((t) => {
          const isOpen = t.status === 'open' || t.status === 'in_progress';
          const oneTapHref = t.chapter_id
            ? `/studio/chapter/${t.chapter_id}?feedback_id=${t.id}`
            : t.story_id
              ? `/studio/story/${t.story_id}#chapters-manager`
              : null;

          return (
            <div
              class="comment-item"
              data-fb-row-type={t.ticket_type}
              style={`padding:12px;border-left:3px solid ${t.ticket_type === 'chapter' ? '#2dd4bf' : 'var(--accent)'};opacity:${isOpen ? '1' : '0.72'};`}
            >
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                  <span class={`pill ${t.ticket_type === 'chapter' ? 'pill-genre' : 'pill-fandom'}`}>
                    {t.ticket_type === 'chapter' ? '📖 Báo lỗi Chương' : '🌐 Góp ý Web'}
                  </span>
                  <span class="pill">{t.category}</span>
                  <span class={`pill ${isOpen ? 'pill-warning' : 'pill-genre'}`}>
                    {t.status === 'in_progress' ? '🛠 Đang xử lý' : isOpen ? '⏳ Chờ xử lý' : t.status === 'resolved' ? '✓ Đã sửa' : 'Đã đóng'}
                  </span>
                  {t.error_type && <span class="pill">{formatFeedbackErrorTypeVi(t.error_type)}</span>}
                  {t.severity && <span class="pill">Mức: {formatFeedbackSeverityVi(t.severity)}</span>}
                  {Number(t.duplicate_count || 0) > 0 && <span class="pill pill-warning">+{t.duplicate_count} báo trùng</span>}
                  <span class="muted" style="font-size:0.77rem;">
                    Phụ trách: <strong>{t.assigned_admin_name}</strong>
                  </span>
                </div>
                <span class="muted" style="font-size:0.75rem;">
                  {t.created_at.slice(0, 16).replace('T', ' ')} · bởi <strong>{t.reporter_name}</strong>
                  {t.reporter_contact ? ` (${t.reporter_contact})` : ''}
                </span>
              </div>

              {t.ticket_type === 'chapter' && (
                <div style="font-size:0.82rem;margin-bottom:6px;padding:6px 10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  <div>
                    <strong>{t.story_title || 'Truyện'}</strong>
                    {t.chapter_number ? ` · Chương ${t.chapter_number}` : ''}
                    {t.chapter_title ? `: ${t.chapter_title}` : ''}
                    {t.chapter_id && (
                      <span class="muted" style="margin-left:8px;">
                        Mã chương: <code>{t.chapter_id}</code>
                      </span>
                    )}
                  </div>
                  {t.story_slug && t.chapter_number && (
                    <a
                      href={`/story/${t.story_slug}/chapter/${t.chapter_number}`}
                      class="muted"
                      style="font-size:0.78rem;text-decoration:underline;"
                    >
                      Xem chương →
                    </a>
                  )}
                </div>
              )}

              {t.page_url && (
                <div class="muted" style="font-size:0.78rem;margin-bottom:4px;">
                  Trang: {t.page_url}
                </div>
              )}

              {(t.paragraph_excerpt || t.suggested_fix || t.attachment_name) && (
                <div class="muted" style="font-size:.84rem;margin-bottom:8px;display:grid;gap:4px;">
                  {t.paragraph_excerpt && <div>Đoạn {(t.paragraph_index ?? 0) + 1}: “{t.paragraph_excerpt}”</div>}
                  {t.suggested_fix && <div>Đề xuất sửa: {t.suggested_fix}</div>}
                  {t.attachment_name && <div><a href={`/api/feedback/tickets/${t.id}/attachment`}>Xem ảnh đính kèm riêng tư: {t.attachment_name}</a></div>}
                </div>
              )}
              <p style="margin:0 0 10px;white-space:pre-line;font-size:0.88rem;">{t.body}</p>

              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                {t.ticket_type === 'chapter' && oneTapHref && (
                  <a href={oneTapHref} class="btn btn-primary btn-sm">
                    ⚡ Sửa chương 1 chạm
                  </a>
                )}
                {isOpen ? (
                  <>
                    {t.status !== 'in_progress' && (
                      <form action={`/api/admin/feedback/${t.id}/resolve`} method="post" style="margin:0;">
                        <input type="hidden" name="status" value="in_progress" />
                        <input type="hidden" name="redirect_to" value={redirectTo} />
                        <button type="submit" class="btn btn-sm">🛠 Đang xử lý</button>
                      </form>
                    )}
                    <form action={`/api/admin/feedback/${t.id}/resolve`} method="post" style="margin:0;">
                      <input type="hidden" name="status" value="resolved" />
                      <input type="hidden" name="redirect_to" value={redirectTo} />
                      <button type="submit" class="btn btn-sm">✓ Đánh dấu đã xử lý</button>
                    </form>
                    <form action={`/api/admin/feedback/${t.id}/resolve`} method="post" style="margin:0;">
                      <input type="hidden" name="status" value="dismissed" />
                      <input type="hidden" name="redirect_to" value={redirectTo} />
                      <button type="submit" class="btn btn-sm">Bỏ qua</button>
                    </form>
                  </>
                ) : (
                  <span class="muted" style="font-size:0.76rem;">
                    Xử lý bởi: {t.resolved_by || 'Admin'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
window.filterOmniFeedbackRows = function(type) {
  document.querySelectorAll('[data-fb-filter]').forEach(function(b) {
    b.classList.toggle('btn-primary', b.getAttribute('data-fb-filter') === type);
  });
  document.querySelectorAll('[data-fb-row-type]').forEach(function(row) {
    var rt = row.getAttribute('data-fb-row-type');
    row.style.display = (type === 'all' || rt === type) ? '' : 'none';
  });
};
`,
        }}
      />
    </div>
  );
};

export const AdminAnnouncementAndSupportPanel: FC<{
  announcement: SiteAnnouncementConfig;
  feedbackTickets: FeedbackTicketRow[];
  chatThreads: AdminChatThreadSummary[];
  trollBoxSettings: TrollBoxSettingsRow;
  trollBoxDoBound: boolean;
  currentAdminEmail: string;
}> = ({
  announcement,
  feedbackTickets,
  chatThreads,
  trollBoxSettings,
  trollBoxDoBound,
  currentAdminEmail,
}) => {
  const openTickets = feedbackTickets.filter((t) => t.status === 'open').length;
  const unreadChats = chatThreads.reduce((acc, t) => acc + (Number(t.unread_count) || 0), 0);

  return (
    <div style="display:grid;gap:12px;margin-bottom:12px;">
      {/* 1. HOMEPAGE FLOATING ANNOUNCEMENT BAR EDITOR */}
      <section class="card" id="site-announcement">
        <div class="section-head" style="margin:0 0 10px;">
          <h3 style="margin:0;font-size:1rem;">📢 Thanh Thông Báo Nổi Đầu Trang Chủ</h3>
          <span class={`pill ${announcement.enabled ? 'pill-genre' : 'pill-warning'}`}>
            {announcement.enabled ? '● Đang hiển thị trên Trang chủ' : '○ Đang tạm ẩn'}
          </span>
        </div>

        <form action="/api/admin/announcement" method="post" class="grid" style="gap:10px;">
          <div class="grid grid-4" style="gap:10px;">
            <div>
              <label class="muted" style="font-size:0.78rem;">Trạng thái</label>
              <select name="enabled">
                <option value="1" selected={announcement.enabled}>🟢 Bật hiển thị đầu Trang chủ</option>
                <option value="0" selected={!announcement.enabled}>⚪ Tạm ẩn thông báo</option>
              </select>
            </div>
            <div>
              <label class="muted" style="font-size:0.78rem;">Nhãn nổi bật</label>
              <input class="input" name="badge" value={announcement.badge} placeholder="📢 Thông báo" />
            </div>
            <div>
              <label class="muted" style="font-size:0.78rem;"> Tông màu</label>
              <select name="style">
                <option value="gold" selected={announcement.style === 'gold'}>✨ Vàng Tiên Hiệp</option>
                <option value="jade" selected={announcement.style === 'jade'}>💎 Ngọc Bích</option>
                <option value="event" selected={announcement.style === 'event'}>🎉 Sự Kiện Tím Hồng</option>
                <option value="urgent" selected={announcement.style === 'urgent'}>🔥 Khẩn Cấp Đỏ Cam</option>
              </select>
            </div>
            <div>
              <label class="muted" style="font-size:0.78rem;">Chữ trên nút bấm (tùy chọn)</label>
              <input class="input" name="cta_label" value={announcement.cta_label} placeholder="Góp ý / Báo lỗi →" />
            </div>
          </div>

          <div class="grid grid-3" style="gap:10px;">
            <div class="col-span-2">
              <label class="muted" style="font-size:0.78rem;">Nội dung thông báo *</label>
              <input
                class="input"
                name="content"
                required
                value={announcement.content}
                placeholder="Nhập nội dung thanh thông báo đầu trang chủ..."
              />
            </div>
            <div>
              <label class="muted" style="font-size:0.78rem;">Đường dẫn nút bấm (tùy chọn)</label>
              <input class="input" name="cta_url" value={announcement.cta_url} placeholder="/feedback" />
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary btn-sm">💾 Lưu thông báo Trang chủ</button>
            {announcement.updated_by && (
              <span class="muted" style="font-size:0.75rem;">
                Cập nhật gần nhất bởi {announcement.updated_by} ({announcement.updated_at})
              </span>
            )}
          </div>
        </form>
      </section>

      {/* 1B. COMMUNITY TROLL BOX SETTINGS (POLLING vs DURABLE OBJECTS) */}
      <section class="card" id="trollbox-admin">
        <div class="section-head" style="margin:0 0 10px;">
          <h3 style="margin:0;font-size:1rem;">🎭 Khu Tán Gẫu Cộng Đồng (Troll Box — Polling nhẹ &amp; Durable Objects)</h3>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <span class={`pill ${trollBoxSettings.enabled ? 'pill-genre' : 'pill-warning'}`}>
              {trollBoxSettings.enabled ? '● Đang bật trên Trang chủ' : '○ Tạm tắt'}
            </span>
            <span class={`pill ${trollBoxDoBound ? 'pill-fandom' : 'pill-warning'}`}>
              {trollBoxDoBound ? '⚡ Durable Object: Đã gắn' : '🪶 Durable Object: Chưa gắn (chạy Polling nhẹ)'}
            </span>
            <form
              action="/api/admin/trollbox/clear"
              method="post"
              style="margin:0;"
              onsubmit="return confirm('Xóa toàn bộ tin nhắn hiện tại trong Troll Box?')"
            >
              <button type="submit" class="btn btn-danger btn-sm">🧹 Dọn sạch Troll Box</button>
            </form>
          </div>
        </div>

        <form action="/api/admin/trollbox/settings" method="post" class="grid grid-4" style="gap:10px;align-items:end;">
          <div>
            <label class="muted" style="font-size:0.78rem;">Hiển thị trên Trang chủ</label>
            <select name="enabled">
              <option value="1" selected={trollBoxSettings.enabled}>🟢 Hiển thị Troll Box</option>
              <option value="0" selected={!trollBoxSettings.enabled}>⚪ Ẩn Troll Box</option>
            </select>
          </div>
          <div class="col-span-2">
            <label class="muted" style="font-size:0.78rem;">Cơ chế truyền tải tin nhắn</label>
            <select name="transport_mode">
              <option value="auto" selected={trollBoxSettings.transport_mode === 'auto'}>
                🔄 Tự động (Polling nhẹ → bật Durable Objects WebSocket khi đông người)
              </option>
              <option value="light_poll" selected={trollBoxSettings.transport_mode === 'light_poll'}>
                🪶 Luôn dùng Polling nhẹ (0 đọc D1 khi không có tin mới)
              </option>
              <option value="realtime_do" selected={trollBoxSettings.transport_mode === 'realtime_do'}>
                ⚡ Luôn dùng Durable Objects WebSocket (Thời gian thực tức thì)
              </option>
            </select>
          </div>
          <div>
            <label class="muted" style="font-size:0.78rem;">Ngưỡng tự bật DO (người online)</label>
            <input
              class="input"
              type="number"
              min={2}
              max={500}
              name="do_online_threshold"
              value={trollBoxSettings.do_online_threshold}
            />
          </div>
          <div style="grid-column:1 / -1;">
            <button type="submit" class="btn btn-primary btn-sm">💾 Lưu cấu hình Troll Box</button>
          </div>
        </form>
      </section>

      {/* 2. 2-ADMIN FEEDBACK & 1-TAP CHAPTER FIX QUEUE */}
      <section class="card" id="feedback-center">
        <div class="section-head" style="margin:0 0 10px;">
          <h3 style="margin:0;font-size:1rem;">
            🛠 Góp Ý Web (Hoàng Ngọc Trung) &amp; Báo Lỗi Chương 1 Chạm (Phạm Anh Phúc)
          </h3>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <span class={`pill ${openTickets > 0 ? 'pill-warning' : 'pill-genre'}`}>
              {openTickets} phiếu chờ xử lý
            </span>
            <a href="/feedback" class="btn btn-sm">↗ Mở trang /feedback</a>
          </div>
        </div>
        <FeedbackTicketsTable
          tickets={feedbackTickets}
          redirectTo="/admin#feedback-center"
          currentAdminEmail={currentAdminEmail}
        />
      </section>

      {/* 3. 2-ADMIN DIRECT AVATAR CHAT INBOX */}
      <section class="card" id="admin-chat-center">
        <div class="section-head" style="margin:0 0 10px;">
          <h3 style="margin:0;font-size:1rem;">💬 Tin Nhắn Chat Trực Tiếp Từ Trang Chủ ({chatThreads.length})</h3>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            {unreadChats > 0 && <span class="pill pill-warning">🔴 {unreadChats} tin chưa đọc</span>}
            <a href="/?open_chat=trung" class="btn btn-sm">💬 Mở hộp chat Hoàng Ngọc Trung</a>
            <a href="/?open_chat=phuc" class="btn btn-sm">💬 Mở hộp chat Phạm Anh Phúc</a>
          </div>
        </div>

        {chatThreads.length === 0 ? (
          <p class="muted" style="margin:0;">Chưa có tin nhắn chat nào từ độc giả.</p>
        ) : (
          <div class="admin-scroll-table" style="max-height:360px;display:grid;gap:8px;">
            {chatThreads.map((th) => {
              const targetAdminName = th.admin_key === 'phuc' ? 'Phạm Anh Phúc' : 'Hoàng Ngọc Trung';
              return (
                <div class="comment-item" style="padding:10px 12px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                      <strong>{th.visitor_name}</strong>
                      <span class={`pill ${th.admin_key === 'phuc' ? 'pill-genre' : 'pill-fandom'}`}>
                        gửi {targetAdminName}
                      </span>
                      {th.unread_count > 0 && (
                        <span class="pill pill-warning">🔴 {th.unread_count} tin mới</span>
                      )}
                    </div>
                    <span class="muted" style="font-size:0.75rem;">
                      {th.last_at.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  <p class="muted" style="margin:0 0 8px;font-size:0.84rem;white-space:pre-line;">
                    {th.last_sender_role === 'admin' ? '✓ Bạn đã trả lời: ' : 'Độc giả: '}
                    {th.last_body}
                  </p>
                  <form action="/api/admin/chat/reply" method="post" style="display:flex;gap:6px;flex-wrap:wrap;">
                    <input type="hidden" name="admin_key" value={th.admin_key} />
                    <input type="hidden" name="thread_key" value={th.thread_key} />
                    <input type="hidden" name="visitor_name" value={th.visitor_name} />
                    <input type="hidden" name="visitor_user_id" value={th.visitor_user_id || ''} />
                    <input
                      class="input"
                      name="body"
                      required
                      placeholder={`Trả lời nhanh cho ${th.visitor_name}...`}
                      style="flex:1;min-width:200px;height:34px;padding:5px 10px;font-size:0.83rem;"
                    />
                    <button type="submit" class="btn btn-primary btn-sm">Trả lời</button>
                  </form>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export const HomeCommunityTrollBox: FC<{
  snapshot?: TrollBoxSnapshot | null;
  user: SessionUser | null;
}> = ({ snapshot, user }) => {
  if (!snapshot || !snapshot.enabled) return null;
  const canModerate = Boolean(user && (isAdminRole(user.role) || user.role === 'moderator'));
  const currentUserId = user?.id || '';
  const initialMsgs = snapshot.messages || [];

  return (
    <section style="margin-bottom:18px;">
      <div class="section-head" style="margin-top:0;">
        <h2 style="display:inline-flex;align-items:center;gap:8px;">
          <span>🎭 Khu Tán Gẫu Cộng Đồng</span>
        </h2>
        <div style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <span class="pill pill-genre" id="tb-online-pill" style="font-size:0.73rem;">
            🟢 {snapshot.onlineCount} online
          </span>
          <span
            class="pill"
            id="tb-mode-pill"
            style="font-size:0.72rem;"
            title={
              snapshot.recommendWs
                ? 'Đang kết nối WebSocket qua Cloudflare Durable Objects'
                : `Đang dùng Polling nhẹ tiết kiệm tài nguyên (tự chuyển sang Durable Objects khi ≥ ${snapshot.doThreshold} người online)`
            }
          >
            {snapshot.recommendWs ? '⚡ Thời gian thực (DO)' : '🪶 Polling nhẹ'}
          </span>
        </div>
      </div>

      <div class="card" style="padding:12px 14px;display:grid;gap:10px;">
        <div
          id="trollbox-stream"
          style="height:275px;overflow-y:auto;display:flex;flex-direction:column;gap:7px;padding-right:4px;"
        >
          {initialMsgs.length === 0 ? (
            <div class="muted" id="trollbox-empty" style="font-size:0.85rem;margin:auto 0;text-align:center;">
              Chưa có lời tán gẫu nào — hãy mở lời đầu tiên cùng các đạo hữu!
            </div>
          ) : (
            initialMsgs.map((m) => {
              const isAdm = m.author_role === 'admin' || m.author_role === 'super_admin';
              const isMod = m.author_role === 'moderator';
              const canDel = canModerate || (currentUserId && currentUserId === m.user_id);
              const hhmm = (m.created_at || '').slice(11, 16);
              return (
                <div
                  class="tb-row"
                  id={`tb-msg-${m.id}`}
                  data-seq={m.seq}
                  style="font-size:0.86rem;line-height:1.45;padding:6px 9px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"
                >
                  <div style="min-width:0;flex:1;word-break:break-word;">
                    <span class="muted" style="font-size:0.71rem;margin-right:6px;">
                      {hhmm}
                    </span>
                    {isAdm && (
                      <span
                        class="pill pill-fandom"
                        style="padding:0 6px;font-size:0.67rem;margin-right:5px;vertical-align:middle;"
                      >
                        🛡 Admin
                      </span>
                    )}
                    {isMod && (
                      <span
                        class="pill pill-genre"
                        style="padding:0 6px;font-size:0.67rem;margin-right:5px;vertical-align:middle;"
                      >
                        ⚔ Mod
                      </span>
                    )}
                    <strong style={`margin-right:6px;color:${isAdm ? 'var(--accent)' : 'var(--text)'};`}>
                      {m.author_name}:
                    </strong>
                    <span>{m.body}</span>
                  </div>
                  {canDel && (
                    <button
                      type="button"
                      onclick={`deleteOmniTrollMsg('${m.id}')`}
                      title="Xóa tin nhắn này"
                      style="border:none;background:transparent;color:var(--muted);cursor:pointer;font-size:0.95rem;line-height:1;padding:0 3px;flex-shrink:0;"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {user ? (
          <form onsubmit="submitOmniTrollBox(event)" style="display:grid;gap:7px;margin:0;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
              <div style="display:inline-flex;gap:4px;align-items:center;">
                {['😂', '🔥', '😭', '👍', '🙏', '💀', '✨'].map((emo) => (
                  <button
                    type="button"
                    class="btn btn-sm"
                    onclick={`insertOmniTrollEmoji('${emo}')`}
                    style="padding:2px 7px;min-height:26px;font-size:0.82rem;"
                  >
                    {emo}
                  </button>
                ))}
              </div>
              <span class="muted" id="trollbox-char-cnt" style="font-size:0.72rem;">
                0/280
              </span>
            </div>
            <div style="display:flex;gap:7px;align-items:center;">
              <input
                class="input"
                id="trollbox-input"
                maxlength={280}
                required
                autocomplete="off"
                placeholder={`Tán gẫu nhanh với tư cách ${user.display_name}...`}
                oninput="var c=document.getElementById('trollbox-char-cnt');if(c)c.textContent=this.value.length+'/280';"
                style="flex:1;height:38px;padding:6px 11px;font-size:0.86rem;"
              />
              <button type="submit" id="trollbox-send-btn" class="btn btn-primary btn-sm" style="height:38px;padding:0 14px;">
                Gửi
              </button>
            </div>
          </form>
        ) : (
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:4px;border-top:1px dashed var(--border);">
            <span class="muted" style="font-size:0.81rem;">
              Đăng nhập để chém gió và bình luận nhanh cùng cộng đồng đạo hữu
            </span>
            <a href="/auth" class="btn btn-primary btn-sm">
              Đăng nhập →
            </a>
          </div>
        )}
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
(function initOmniTrollBox(){
  var stream = document.getElementById('trollbox-stream');
  if (!stream) return;
  var latestSeq = ${Number(snapshot.latestSeq) || 0};
  var recommendWs = ${snapshot.recommendWs ? 'true' : 'false'};
  var CAN_MOD = ${canModerate ? 'true' : 'false'};
  var CUR_UID = ${JSON.stringify(currentUserId).replace(/</g, '\\u003c')};
  var ws = null;
  var wsConnected = false;
  var wsPingTimer = null;
  var pollTimer = null;
  var quietTicks = 0;

  stream.scrollTop = stream.scrollHeight;

  function escTb(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function setModeBadge(isWs, onlineCnt) {
    var modePill = document.getElementById('tb-mode-pill');
    var onlPill = document.getElementById('tb-online-pill');
    if (modePill) {
      modePill.textContent = isWs ? '⚡ Thời gian thực (DO)' : '🪶 Polling nhẹ';
    }
    if (onlPill && typeof onlineCnt === 'number' && onlineCnt > 0) {
      onlPill.textContent = '🟢 ' + onlineCnt + ' online';
    }
  }

  function appendMessageDom(m) {
    if (!m || !m.id) return;
    if (document.getElementById('tb-msg-' + m.id)) return;
    var emptyEl = document.getElementById('trollbox-empty');
    if (emptyEl) emptyEl.remove();
    if (m.seq && m.seq > latestSeq) latestSeq = m.seq;

    var isAdm = m.author_role === 'admin' || m.author_role === 'super_admin';
    var isMod = m.author_role === 'moderator';
    var canDel = CAN_MOD || (CUR_UID && CUR_UID === m.user_id);
    var hhmm = String(m.created_at || '').slice(11, 16);

    var row = document.createElement('div');
    row.className = 'tb-row';
    row.id = 'tb-msg-' + m.id;
    row.setAttribute('data-seq', String(m.seq || 0));
    row.style.cssText = 'font-size:0.86rem;line-height:1.45;padding:6px 9px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:flex-start;gap:8px;';

    var roleBadge = isAdm
      ? '<span class="pill pill-fandom" style="padding:0 6px;font-size:0.67rem;margin-right:5px;vertical-align:middle;">🛡 Admin</span>'
      : isMod
        ? '<span class="pill pill-genre" style="padding:0 6px;font-size:0.67rem;margin-right:5px;vertical-align:middle;">⚔ Mod</span>'
        : '';
    var delBtn = canDel
      ? '<button type="button" onclick="deleteOmniTrollMsg(\\'' + escTb(m.id) + '\\')" title="Xóa tin nhắn này" style="border:none;background:transparent;color:var(--muted);cursor:pointer;font-size:0.95rem;line-height:1;padding:0 3px;flex-shrink:0;">×</button>'
      : '';

    row.innerHTML =
      '<div style="min-width:0;flex:1;word-break:break-word;">' +
        '<span class="muted" style="font-size:0.71rem;margin-right:6px;">' + escTb(hhmm) + '</span>' +
        roleBadge +
        '<strong style="margin-right:6px;color:' + (isAdm ? 'var(--accent)' : 'var(--text)') + ';">' + escTb(m.author_name) + ':</strong>' +
        '<span>' + escTb(m.body) + '</span>' +
      '</div>' +
      delBtn;

    var nearBottom = (stream.scrollHeight - stream.scrollTop - stream.clientHeight) < 90;
    stream.appendChild(row);
    while (stream.children.length > 50) {
      stream.removeChild(stream.firstChild);
    }
    if (nearBottom) {
      stream.scrollTop = stream.scrollHeight;
    }
  }

  function connectDurableObjectWs() {
    if (wsConnected || ws) return;
    try {
      var proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(proto + '//' + window.location.host + '/api/trollbox/ws');
      ws.onopen = function() {
        wsConnected = true;
        setModeBadge(true);
        if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
        wsPingTimer = setInterval(function() {
          if (ws && ws.readyState === 1) ws.send('ping');
        }, 30000);
      };
      ws.onmessage = function(ev) {
        try {
          var data = JSON.parse(ev.data);
          if (data.type === 'new_message' && data.message) {
            appendMessageDom(data.message);
          } else if (data.type === 'delete_message' && data.id) {
            var el = document.getElementById('tb-msg-' + data.id);
            if (el) el.remove();
          } else if (data.type === 'clear_all') {
            stream.innerHTML = '<div class="muted" id="trollbox-empty" style="font-size:0.85rem;margin:auto 0;text-align:center;">Khu tán gẫu vừa được làm mới.</div>';
          } else if ((data.type === 'presence' || data.type === 'pong') && typeof data.wsOnline === 'number') {
            setModeBadge(true, data.wsOnline);
          }
        } catch (err) {}
      };
      ws.onclose = function() {
        wsConnected = false;
        ws = null;
        if (wsPingTimer) { clearInterval(wsPingTimer); wsPingTimer = null; }
        setModeBadge(false);
        scheduleNextPoll(12000);
      };
      ws.onerror = function() {
        try { if (ws) ws.close(); } catch (e) {}
      };
    } catch (e) {
      wsConnected = false;
      ws = null;
      scheduleNextPoll(15000);
    }
  }

  async function runLightPoll() {
    if (wsConnected) return;
    if (document.visibilityState === 'hidden') {
      scheduleNextPoll(20000);
      return;
    }
    try {
      var res = await fetch('/api/trollbox?after_seq=' + latestSeq);
      if (res.ok) {
        var data = await res.json();
        setModeBadge(false, data.onlineCount);
        if (!data.unchanged && Array.isArray(data.messages) && data.messages.length > 0) {
          quietTicks = 0;
          data.messages.forEach(appendMessageDom);
        } else {
          quietTicks++;
        }
        if (data.recommendWs && !wsConnected) {
          connectDurableObjectWs();
          return;
        }
      }
    } catch (e) {}
    var nextMs = quietTicks >= 6 ? 25000 : 12000;
    scheduleNextPoll(nextMs);
  }

  function scheduleNextPoll(ms) {
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = setTimeout(runLightPoll, ms);
  }

  if (recommendWs) {
    connectDurableObjectWs();
  } else {
    scheduleNextPoll(12000);
  }

  document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'visible' && !wsConnected) {
      quietTicks = 0;
      scheduleNextPoll(1500);
    }
  });

  window.insertOmniTrollEmoji = function(emo) {
    var inp = document.getElementById('trollbox-input');
    if (!inp) return;
    if ((inp.value + emo).length <= 280) {
      inp.value += emo;
      var cnt = document.getElementById('trollbox-char-cnt');
      if (cnt) cnt.textContent = inp.value.length + '/280';
    }
    inp.focus();
  };

  window.submitOmniTrollBox = async function(e) {
    e.preventDefault();
    var inp = document.getElementById('trollbox-input');
    var btn = document.getElementById('trollbox-send-btn');
    if (!inp || !inp.value.trim()) return;
    var text = inp.value.trim();
    inp.value = '';
    var cnt = document.getElementById('trollbox-char-cnt');
    if (cnt) cnt.textContent = '0/280';
    if (btn) btn.disabled = true;
    try {
      var res = await fetch('/api/trollbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: text })
      });
      var data = await res.json().catch(function(){ return {}; });
      if (res.ok && data.message) {
        quietTicks = 0;
        appendMessageDom(data.message);
        stream.scrollTop = stream.scrollHeight;
      } else {
        inp.value = text;
        if (data.requireAuth) {
          window.location.href = '/auth';
        } else {
          alert(data.error || 'Không thể gửi tin nhắn lúc này.');
        }
      }
    } catch (err) {
      inp.value = text;
      alert('Lỗi kết nối mạng.');
    } finally {
      if (btn) btn.disabled = false;
      inp.focus();
    }
  };

  window.deleteOmniTrollMsg = async function(id) {
    try {
      var res = await fetch('/api/trollbox/' + encodeURIComponent(id), { method: 'DELETE' });
      if (res.ok) {
        var el = document.getElementById('tb-msg-' + id);
        if (el) el.remove();
      }
    } catch (e) {}
  };
})();
`,
        }}
      />
    </section>
  );
};
