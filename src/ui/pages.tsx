/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type {
  CategoryItem,
  ChapterRow,
  CollectionRow,
  CommentRow,
  PseudRow,
  ReviewRow,
  SeriesRow,
  SessionUser,
  StoryRow,
  TagRow,
} from '../types';
import type {
  ActiveChallengeSpotlight,
  AuditLogRow,
  ChallengeEntryRow,
  ChallengeRow,
  ReportRow,
  WordFilterRow,
} from '../lib/advanced-service';
import type { AntiCheatLogRow, ViewSettings } from '../lib/view-service';
import type { EmailLogRow, ResolvedEmailConfig } from '../lib/email-service';
import type { ErrorLogRow, ResolvedSentryConfig } from '../lib/sentry-service';
import type { ResolvedClerkConfig } from '../lib/clerk-service';
import type { AnalyticsLogRow, ResolvedPostHogConfig } from '../lib/posthog-service';
import type { ResolvedUpstashConfig, UpstashLiveMetrics } from '../lib/upstash-service';
import type { PineconeLiveStats, ResolvedPineconeConfig } from '../lib/pinecone-service';
import { vipBadgeLabel } from '../lib/coin-service';
import { isExclusiveOriginal, type VipPaymentConfig } from '../lib/monetization-service';
import type { PayosAdminData, PayosStatus } from '../lib/payos-service';
import type { CoinAdminData } from '../lib/coin-service';
import type { PayoutAdminData } from '../lib/payout-service';
import { AdminPayoutSection } from './payout-pages';
import type { ShardingOverview } from '../lib/shard-service';
import type { R2BucketOverview } from '../lib/r2';
import type { CommentPage, RecentCommentItem, ReviewEligibility } from '../lib/social-service';
import type { TtsPreferences } from '../lib/reader-service';
import type { RankedStoryItem, RankingBoardType, RankingPeriodType } from '../lib/novel-service';
import type {
  AdminChatThreadSummary,
  FeedbackTicketRow,
  SiteAnnouncementConfig,
  SupportAdminProfile,
} from '../lib/support-service';
import {
  AdminAnnouncementAndSupportPanel,
  HomeAdminAvatarChatWidget,
  HomeAnnouncementBanner,
  HomeCommunityTrollBox,
} from './support-pages';
import type { TrollBoxSettingsRow, TrollBoxSnapshot } from '../lib/trollbox-service';
import type {
  StoryNominationEventItem,
  UserNominationStatus,
} from '../lib/nomination-service';
import { isAdminRole } from '../lib/auth';
import {
  formatAudienceBadgeVi,
  formatAudiencePillStyle,
  formatBrowseSortVi,
  formatCollectionTypeVi,
  formatLogSourceVi,
  formatLogStatusVi,
  formatRatingShortVi,
  formatReportStatusVi,
  formatReportTargetVi,
  formatRoleVi,
  formatStoryCreatorLineVi,
  formatStoryStatusVi,
  formatTagTypeVi,
  formatWorkCreatorLabelVi,
  formatWorkTypeBadgeVi,
  formatWorkTypePillClass,
  formatWorkTypeShortVi,
} from '../lib/vi-labels';
import { BrandMark, Layout } from './layout';
import { CategoryChips } from './category-chips';
import { VnDateTimeInput } from './datetime-vn';
import { AdminOperationsPanel, type AdminOperationsData } from './admin-pages';
import { maskEmail } from '../lib/admin-service';
import { isPlaceholderChapterContent, renderChapterMarkdown } from '../lib/markdown';
import {
  breadcrumbJsonLd,
  chapterJsonLd,
  coverImageAttrs,
  itemListJsonLd,
  storyJsonLd,
  type RecommendationItem,
} from '../lib/dot6-service';


function formatRelativeTimeVi(value: string | null | undefined): string {
  if (!value) return '';
  const time = Date.parse(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(time)) return '';
  const diffSeconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSeconds < 3600) return diffSeconds < 60 ? 'Vừa cập nhật' : `${Math.floor(diffSeconds / 60)} phút trước`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)} giờ trước`;
  if (diffSeconds < 86400 * 30) return `${Math.floor(diffSeconds / 86400)} ngày trước`;
  if (diffSeconds < 86400 * 365) return `${Math.floor(diffSeconds / (86400 * 30))} tháng trước`;
  return `${Math.floor(diffSeconds / (86400 * 365))} năm trước`;
}


const COMMENT_ACTIONS_SCRIPT = `
window.toggleOmniCommentLike = async function(commentId, btn) {
  try {
    var res = await fetch('/api/comments/' + encodeURIComponent(commentId) + '/like', { method: 'POST' });
    var data = await res.json().catch(function(){ return {}; });
    if (!res.ok) { alert(data.error || 'Không thể thích bình luận.'); return; }
    if (btn) {
      btn.classList.toggle('btn-primary', Boolean(data.liked));
      btn.textContent = (data.liked ? '♥ Đã thích' : '♡ Thích') + ' (' + Number(data.likesCount || 0) + ')';
    }
  } catch(e) { alert('Lỗi kết nối.'); }
};
window.reportOmniComment = async function(commentId) {
  var reason = prompt('Lý do báo cáo bình luận này:');
  if (!reason) return;
  var res = await fetch('/api/comments/' + encodeURIComponent(commentId) + '/report', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: reason })
  });
  var data = await res.json().catch(function(){ return {}; });
  alert(res.ok ? 'Đã gửi báo cáo tới kiểm duyệt.' : (data.error || 'Không thể báo cáo.'));
};
window.editOmniComment = async function(commentId, btn) {
  var card = btn && btn.closest('.comment-item');
  var bodyEl = card && card.querySelector('[data-comment-body]');
  var current = bodyEl ? bodyEl.textContent : '';
  var next = prompt('Sửa bình luận (trong 30 phút đầu):', current);
  if (next === null) return;
  var spoiler = confirm('Đánh dấu bình luận này là spoiler?');
  var res = await fetch('/api/comments/' + encodeURIComponent(commentId) + '/update', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: next, is_spoiler: spoiler })
  });
  var data = await res.json().catch(function(){ return {}; });
  if (!res.ok) { alert(data.error || 'Không thể sửa bình luận.'); return; }
  window.location.reload();
};
window.deleteOmniComment = async function(commentId) {
  if (!confirm('Xóa mềm bình luận này?')) return;
  var res = await fetch('/api/comments/' + encodeURIComponent(commentId) + '/update', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ delete: true })
  });
  var data = await res.json().catch(function(){ return {}; });
  if (!res.ok) { alert(data.error || 'Không thể xóa bình luận.'); return; }
  window.location.reload();
};
window.revealOmniSpoiler = function(btn) {
  var wrap = btn && btn.parentElement;
  var body = wrap && wrap.querySelector('[data-spoiler-body]');
  if (body) body.style.filter = 'none';
  if (btn) btn.remove();
};
`;

const CommentBody: FC<{ comment: CommentRow }> = ({ comment }) => (
  comment.is_spoiler ? (
    <div>
      <button type="button" class="btn btn-sm" onclick="revealOmniSpoiler(this)">⚠ Spoiler — bấm để hiện</button>
      <p data-comment-body data-spoiler-body style="margin:6px 0;white-space:pre-line;filter:blur(6px);user-select:none;">{comment.body}</p>
    </div>
  ) : (
    <p data-comment-body style="margin:6px 0;white-space:pre-line;">{comment.body}</p>
  )
);

const CommentActions: FC<{ comment: CommentRow; user: SessionUser | null }> = ({ comment, user }) => {
  const createdMs = Date.parse(String(comment.created_at).replace(' ', 'T') + 'Z');
  const canEdit = Boolean(user && user.id === comment.user_id && Date.now() - createdMs <= 30 * 60 * 1000);
  return (
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
      {user ? (
        <button type="button" class={`btn btn-sm ${comment.viewer_liked ? 'btn-primary' : ''}`} onclick={`toggleOmniCommentLike('${comment.id}', this)`}>
          {comment.viewer_liked ? '♥ Đã thích' : '♡ Thích'} ({comment.likes_count || 0})
        </button>
      ) : <span class="pill">♡ {comment.likes_count || 0}</span>}
      {comment.edited_at ? <span class="pill">Đã sửa</span> : null}
      {canEdit ? (
        <>
          <button type="button" class="btn btn-sm" onclick={`editOmniComment('${comment.id}', this)`}>Sửa</button>
          <button type="button" class="btn btn-sm" onclick={`deleteOmniComment('${comment.id}')`}>Xóa</button>
        </>
      ) : null}
      {user && user.id !== comment.user_id ? (
        <button type="button" class="btn btn-sm" onclick={`reportOmniComment('${comment.id}')`}>Báo cáo</button>
      ) : null}
    </div>
  );
};

function storyCoverHue(story: StoryRow): number {
  const seed = story.category_slug || story.category_name || story.slug || story.title;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return hash % 360;
}

export const StoryCard: FC<{ story: StoryRow; aiMatched?: boolean; priority?: boolean; eagerCover?: boolean; highlightCategorySlug?: string }> = ({ story, aiMatched = false, priority = false, eagerCover = false, highlightCategorySlug = '' }) => {
  const secondaryCategories = String(story.secondary_categories || '')
    .split('|')
    .map((pair) => {
      const sep = pair.indexOf(':');
      return sep > 0 ? { slug: pair.slice(0, sep), name: pair.slice(sep + 1) } : null;
    })
    .filter((c): c is { slug: string; name: string } => Boolean(c && c.name && c.slug !== story.category_slug))
    // The category being filtered on must always be badged (it is why the
    // story is in the list); slicing the first 3 in storage order hid it
    // behind unrelated secondary categories.
    .sort((a, b) => Number(b.slug === highlightCategorySlug) - Number(a.slug === highlightCategorySlug))
    // Cap at 2: with the badge row no longer clipped, 3 secondary badges
    // stretched narrow desktop cards to 7+ badge rows.
    .slice(0, 2);
  const updatedLabel = formatRelativeTimeVi(story.last_chapter_at || story.updated_at);
  const ratingAvg = story.rating_avg ? Number(story.rating_avg) : 0;
  return (
    <article class="card card-hover story-card">
      <a href={`/story/${story.slug}`} class="story-cover-wrap" aria-label={`Đọc ${story.title}`}>
        {story.cover_url ? (
          <img {...coverImageAttrs(story.cover_url, priority, eagerCover)!} alt={`Bìa truyện ${story.title}`} class="story-cover" />
        ) : (
          <div class="story-cover story-cover-placeholder" style={`--cover-hue:${storyCoverHue(story)};`}>
            <span class="story-cover-placeholder-title">{story.title}</span>
            <span class="story-cover-sub">{story.category_name || 'TIỂU THUYẾT'}</span>
          </div>
        )}
      </a>
      <div class="story-card-body">
        <div class="story-card-badges">
          <span class={`pill ${formatWorkTypePillClass(story.work_type)}`}>
            {formatWorkTypeBadgeVi(story.work_type)}
          </span>
          {isExclusiveOriginal(story) && (
            <span
              class="pill"
              style="border:0;color:#071014;font-weight:800;background:linear-gradient(135deg,#22d3ee,#818cf8 55%,#c084fc);"
              title="Truyện sáng tác gốc độc quyền tại Thế Giới Mới"
            >
              ★ Độc quyền
            </span>
          )}
          <span class="pill" style={formatAudiencePillStyle(story.audience)}>
            {formatAudienceBadgeVi(story.audience)}
          </span>
          {aiMatched && (
            <span class="pill" style="border-color:var(--accent);color:var(--accent);">
              ✨ Cùng chủ đề
            </span>
          )}
          <span class={`pill pill-rating-${story.rating}`}>{formatRatingShortVi(story.rating)}</span>
          {story.category_name && (
            <a href={`/browse?category=${story.category_slug}`} class="pill">
              {story.category_name}
            </a>
          )}
          {secondaryCategories.map((c) => (
            <a
              href={`/browse?category=${c.slug}`}
              class="pill"
              style={c.slug === highlightCategorySlug ? 'border-style:dashed;border-color:var(--accent);color:var(--accent);font-weight:700;' : 'opacity:0.75;border-style:dashed;'}
              title={`Thể loại phụ: ${c.name}`}
            >
              Phụ · {c.name}
            </a>
          ))}
          <span class="pill">{formatStoryStatusVi(story.status)}</span>
        </div>
        <h3 class="story-card-title">
          <a href={`/story/${story.slug}`}>{story.title}</a>
        </h3>
        <p class="muted story-card-summary">{story.summary || 'Chưa có tóm tắt.'}</p>
        <div class="meta-row">
          <span>✍ {formatStoryCreatorLineVi(story)}</span>
          {story.chapter_count > 0 && <span>📖 {story.chapter_count.toLocaleString()} chương</span>}
          {updatedLabel && <span>🕒 {updatedLabel}</span>}
          {story.views > 0 && <span>👁 {story.views.toLocaleString()} lượt đọc</span>}
          {ratingAvg > 0 && (story.review_count || 0) > 0 && (
            <span>★ {ratingAvg.toFixed(1)} ({story.review_count} đánh giá)</span>
          )}
          {(story.nominations_count || 0) > 0 && (
            <span>🎫 {(story.nominations_count || 0).toLocaleString()} đề cử</span>
          )}
          {story.kudos_count > 0 && <span>❤ {story.kudos_count.toLocaleString()}</span>}
          {story.bookmarks_count > 0 && <span>🔖 {story.bookmarks_count.toLocaleString()}</span>}
        </div>
      </div>
    </article>
  );
};

/** Standard HTML 404 shell (E9): chapter/story misses used to return a
    33-byte plain-text body with no navigation and no robots directive. */
export const NotFoundPage: FC<{
  user: SessionUser | null;
  message?: string;
}> = ({ user, message }) => (
  <Layout title="Không Tìm Thấy Trang" user={user} activePath="" noIndex>
    <section class="card" style="max-width:640px;margin:48px auto;padding:32px 24px;text-align:center;">
      <div style="font-size:2.6rem;line-height:1;" aria-hidden="true">🧭</div>
      <h1 style="margin:14px 0 8px;font-size:1.7rem;">Không tìm thấy trang</h1>
      <p class="muted" style="margin:0 0 20px;line-height:1.7;">
        {message || 'Trang bạn tìm có thể đã bị xóa, đổi địa chỉ hoặc tạm ẩn.'}
      </p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;">
        <a href="/" class="btn btn-primary">Về trang chủ</a>
        <a href="/browse" class="btn">Kho truyện</a>
        <a href="/truyen-goc" class="btn">Truyện gốc</a>
      </div>
    </section>
  </Layout>
);

export const HomePage: FC<{
  user: SessionUser | null;
  featured: StoryRow[];
  latest: StoryRow[];
  newestStories?: StoryRow[];
  hotStories?: RankedStoryItem[];
  hotPeriod?: 'hour' | 'day' | 'week' | 'month';
  topNominatedPreview?: RankedStoryItem[];
  topRatedPreview?: RankedStoryItem[];
  topBookmarkedPreview?: RankedStoryItem[];
  completedStories?: StoryRow[];
  originalStories?: StoryRow[];
  recentComments?: RecentCommentItem[];
  announcement?: SiteAnnouncementConfig | null;
  supportAdmins?: SupportAdminProfile[];
  trollBox?: TrollBoxSnapshot | null;
  topRanked: RankedStoryItem[];
  categories: CategoryItem[];
  tags: TagRow[];
  featuredCollections?: CollectionRow[];
  challengeSpotlight?: ActiveChallengeSpotlight | null;
  unreadNotifications: number;
  recommendations?: RecommendationItem[];
  personalizationEnabled?: boolean;
  abVariant?: 'A' | 'B';
  degraded?: boolean;
}> = ({
  user,
  featured,
  latest,
  newestStories = [],
  hotStories = [],
  hotPeriod = 'day',
  topNominatedPreview = [],
  topRatedPreview = [],
  topBookmarkedPreview = [],
  completedStories = [],
  originalStories = [],
  recentComments = [],
  announcement = null,
  supportAdmins = [],
  trollBox = null,
  topRanked,
  categories,
  tags,
  featuredCollections = [],
  challengeSpotlight = null,
  unreadNotifications,
  recommendations = [],
  personalizationEnabled = true,
  abVariant = 'A',
  degraded = false,
}) => {
  const homeTasteChips: string[] = [];
  const seenHomeTastes = new Set<string>();
  for (const col of featuredCollections) {
    for (const tg of col.derived_tastes || []) {
      const k = tg.toLowerCase();
      if (!seenHomeTastes.has(k) && homeTasteChips.length < 10) {
        seenHomeTastes.add(k);
        homeTasteChips.push(tg);
      }
    }
  }
  const homeHot = hotStories.length > 0 ? hotStories : topRanked;
  const personalizedSection = personalizationEnabled ? (
    <section style="margin-top:24px;" aria-labelledby="home-personalized-title" data-ab-variant={abVariant}>
      <div class="section-head" style="margin-top:0;">
        <div>
          <h2 id="home-personalized-title" style="margin:0;">✨ Dành riêng cho bạn</h2>
          <p class="muted" style="margin:3px 0 0;font-size:0.84rem;">Gợi ý kèm lý do, trộn truyện hot/mới/hoàn thành để tránh vòng lặp một gu. Bạn có thể ẩn truyện hoặc tắt cá nhân hóa trong Cài đặt.</p>
        </div>
        <a href="/settings" class="muted">Quản lý gợi ý →</a>
      </div>
      <div id="home-personalized-list" class="grid grid-2 reco-grid">
        {recommendations.length ? recommendations.map((item) => (
          <div class="reco-item" data-recommendation-id={item.story.id}>
            <StoryCard story={item.story} />
            <div class="reco-actions">
              <span class="pill reco-reason" title={item.reason}>{item.reason}</span>
              <button type="button" class="btn btn-sm" onclick={`hideOmniRecommendation('${item.story.id}', this)`}>Không quan tâm</button>
            </div>
          </div>
        )) : <div class="card muted">Đang tải gợi ý theo lịch sử đọc trên thiết bị này…</div>}
      </div>
      <script dangerouslySetInnerHTML={{ __html: `
window.hideOmniRecommendation = async function(storyId, btn) {
  var card = btn && btn.closest('[data-recommendation-id]');
  if (card) card.remove();
  try {
    var hidden = JSON.parse(localStorage.getItem('omni_personalization_hidden') || '[]');
    if (!hidden.includes(storyId)) hidden.push(storyId);
    localStorage.setItem('omni_personalization_hidden', JSON.stringify(hidden.slice(-200)));
  } catch(e) {}
  fetch('/api/personalization/hide', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({storyId:storyId}) }).catch(function(){});
};
(function(){
  var anonId = '';
  try {
    anonId = localStorage.getItem('omni_anon_id') || '';
    if (!anonId) { anonId = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('omni_anon_id', anonId); }
  } catch(e) {}
  fetch('/api/ab/event', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({experiment:'home_blocks_v1',event:'home_view',anonId:anonId}) }).catch(function(){});
  var list = document.getElementById('home-personalized-list');
  if (!list || list.querySelector('[data-recommendation-id]')) return;
  var ids = [], hidden = [];
  try {
    ids = JSON.parse(localStorage.getItem('omni_personalization_signals') || '[]');
    hidden = JSON.parse(localStorage.getItem('omni_personalization_hidden') || '[]');
  } catch(e) {}
  fetch('/api/recommendations?limit=8&ids=' + encodeURIComponent(ids.join(',')) + '&hidden=' + encodeURIComponent(hidden.join(',')))
    .then(function(r){ return r.json(); })
    .then(function(data){
      if (!data.items || !data.items.length) { list.innerHTML = '<div class="card muted">Chưa đủ tín hiệu cá nhân hóa. Hãy đọc hoặc lưu một truyện để nhận gợi ý sát gu hơn.</div>'; return; }
      list.innerHTML = data.items.map(function(item){
        var s = item.story;
        var esc = function(v){ return String(v || '').replace(/[&<>"']/g, function(ch){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]; }); };
        var slug = encodeURIComponent(s.slug || '');
        // Guest cards are built client-side from /api/recommendations; they must
        // carry the same 2:3 cover frame as the server-rendered StoryCard
        // (member view), with the same placeholder when a story has no cover.
        var seed = String(s.category_slug || s.category_name || s.slug || s.title || '');
        var hash = 0;
        for (var i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
        var cover = s.cover_url
          ? '<img src="' + esc(s.cover_url) + '" alt="Bìa truyện ' + esc(s.title) + '" class="story-cover" width="360" height="540" loading="lazy" decoding="async" sizes="(max-width: 640px) 38vw, 220px">'
          : '<div class="story-cover story-cover-placeholder" style="--cover-hue:' + (hash % 360) + ';"><span class="story-cover-placeholder-title">' + esc(s.title) + '</span><span class="story-cover-sub">' + esc(s.category_name || 'TIỂU THUYẾT') + '</span></div>';
        var statusLabel = { ongoing:'Đang ra', completed:'Hoàn thành', hiatus:'Tạm ngưng', oneshot:'Truyện ngắn' }[s.status] || '';
        var badges = '';
        if (s.category_name) badges += '<a href="/browse?category=' + encodeURIComponent(s.category_slug || '') + '" class="pill">' + esc(s.category_name) + '</a>';
        if (statusLabel) badges += '<span class="pill">' + statusLabel + '</span>';
        var uploader = String(s.author_name || '').trim() || 'Ẩn danh';
        var originalAuthor = String(s.original_author || '').trim();
        var creator = (s.work_type === 'convert' || s.work_type === 'translated')
          ? (originalAuthor ? 'Tác giả gốc: ' + originalAuthor + ' · Người đăng: ' + uploader : 'Người đăng: ' + uploader)
          : 'Tác giả: ' + (originalAuthor || uploader);
        var meta = '<span>✍ ' + esc(creator) + '</span>';
        if (s.chapter_count) meta += '<span>📖 ' + Number(s.chapter_count).toLocaleString('vi-VN') + ' chương</span>';
        if (s.views) meta += '<span>👁 ' + Number(s.views).toLocaleString('vi-VN') + ' lượt đọc</span>';
        if (s.rating_avg && s.review_count) meta += '<span>★ ' + Number(s.rating_avg).toFixed(1) + ' (' + s.review_count + ' đánh giá)</span>';
        return '<div class="reco-item" data-recommendation-id="' + esc(s.id) + '"><article class="card card-hover story-card"><a href="/story/' + slug + '" class="story-cover-wrap" aria-label="Đọc ' + esc(s.title) + '">' + cover + '</a><div class="story-card-body">' + (badges ? '<div class="story-card-badges">' + badges + '</div>' : '') + '<h3 class="story-card-title"><a href="/story/' + slug + '">' + esc(s.title) + '</a></h3><p class="muted story-card-summary">' + esc(s.summary || 'Chưa có tóm tắt.') + '</p><div class="meta-row">' + meta + '</div></div></article><div class="reco-actions"><span class="pill reco-reason" title="' + esc(item.reason) + '">' + esc(item.reason) + '</span><button type="button" class="btn btn-sm" onclick="hideOmniRecommendation(\\'' + esc(s.id) + '\\', this)">Không quan tâm</button></div></div>';
      }).join('');
    }).catch(function(){ list.innerHTML = '<div class="card muted">Chưa tải được gợi ý lúc này.</div>'; });
})();
` }} />
    </section>
  ) : null;
  return (
  <Layout
    title="Đọc Truyện Online — Tiên Hiệp, Huyền Huyễn, Truyện Gốc"
    user={user}
    activePath="/"
    unreadNotifications={unreadNotifications}
    description="Thế Giới Mới — nơi bước vào thế giới mộng tưởng của bạn. Đọc truyện hot, chương mới cập nhật, truyện hoàn thành và gợi ý theo gu."
    canonicalUrl="https://thegioimoiomninovel.id.vn/"
    ogImage="https://thegioimoiomninovel.id.vn/icons/icon-512.png"
    ogImageAlt="Logo Thế Giới Mới — đọc truyện online"
    ogImageWidth={512}
    ogImageHeight={512}
    preloadImage={featured[0]?.cover_url || null}
    jsonLd={[itemListJsonLd(undefined, 'Truyện đề cử', featured, '/'), breadcrumbJsonLd(undefined, [{ name: 'Trang chủ', path: '/' }])]}
  >
    {degraded ? (
      <>
        <div data-home-degraded="1" hidden></div>
        <script dangerouslySetInnerHTML={{ __html: `
(function(){
  // Degraded home render (a block failed server-side): refresh once with a
  // cache-busting URL so the reader never has to reload by hand. Guarded
  // to at most one auto-refresh per minute to avoid any reload loop.
  try {
    var KEY = 'omni_home_degraded_refresh_at';
    var last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 60000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
    setTimeout(function(){
      window.location.replace('/?__home_refresh=' + Date.now());
    }, 1200);
  } catch (e) {}
})();
` }} />
      </>
    ) : null}
    <HomeAnnouncementBanner
      announcement={announcement}
      isAdmin={Boolean(user && isAdminRole(user.role))}
    />
    <section class="hero">
      <svg class="hero-ornament" viewBox="0 0 240 240" fill="none" aria-hidden="true">
        <circle cx="120" cy="120" r="108" stroke="currentColor" stroke-width="1.2" stroke-dasharray="6 6" opacity="0.7" />
        <circle cx="120" cy="120" r="88" stroke="currentColor" stroke-width="1.5" opacity="0.85" />
        <path d="M56 132 A64 64 0 0 1 184 132" stroke="var(--accent-2)" stroke-width="2.4" stroke-linecap="round" opacity="0.9" />
        <path
          d="M120 42 L129 73 L160 82 L129 91 L120 122 L111 91 L80 82 L111 73 Z"
          fill="currentColor"
          fill-opacity="0.22"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linejoin="round"
        />
        <path
          d="M44 138 C72 125, 98 131, 120 152 C142 131, 168 125, 196 138 L196 194 C168 181, 142 186, 120 204 C98 186, 72 181, 44 194 Z"
          fill="currentColor"
          fill-opacity="0.08"
          stroke="currentColor"
          stroke-width="2"
          stroke-linejoin="round"
        />
        <path d="M120 152 V204" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>

      <div style="position:relative;z-index:2;max-width:860px;">
        <div style="display:flex;align-items:center;gap:16px;margin:4px 0 8px;flex-wrap:wrap;">
          <BrandMark size={58} idPrefix="hero" className="hero-brand-mark" />
          <div style="flex:1;min-width:240px;">
            <h1 class="hero-title" style="margin:0;">
              <span style="font-family:'Charm','Noto Serif',cursive;font-size:1.24em;font-weight:700;display:inline-block;padding:2px 5px 3px 2px;line-height:1.3;">Thế Giới Mới</span>
            </h1>
            <p class="muted" style="margin:2px 0 0;font-size:0.98rem;">Thế Giới Mới — nơi bước vào thế giới mộng tưởng của bạn.</p>
          </div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">
          <a href="/browse?sort=updated" class="btn btn-primary">Đọc chương mới</a>
          <a href="/ranking" class="btn">🏆 Bảng Xếp Hạng</a>
          <a href={user ? '/library' : '/auth'} class="btn">{user ? '🔖 Tủ sách & đọc tiếp' : 'Đăng nhập'}</a>
        </div>
      </div>
    </section>

    {featured.length > 0 && (
      <section style="margin-top:22px;">
        <div class="section-head" style="margin-top:0;">
          <h2>⭐ Truyện Đề Cử</h2>
          <a href="/browse?sort=recommended" class="muted">Xem tất cả →</a>
        </div>
        <div class="featured-carousel-wrap" id="featured-carousel" style="margin-top:0;">
          <div class="featured-track" id="featured-track">
            {featured.slice(0, 10).map((s, idx) => {
              const ratingVal = s.rating_avg ? Number(s.rating_avg) : 0;
              const filled = Math.round(ratingVal);
              const starsText = '★'.repeat(filled) + '☆'.repeat(5 - filled);
              return (
                <div class="featured-spotlight">
                  {s.cover_url ? (
                    <div
                      class="featured-bg-blur"
                      style={`background-image:url('${s.cover_url.replace(/'/g, "\\'")}')`}
                    />
                  ) : (
                    <div class="featured-bg-fallback" />
                  )}

                  <a href={`/story/${s.slug}`} class="featured-cover-box">
                    <span class="featured-star-ribbon">★</span>
                    <span class="featured-type-badge">
                      {formatWorkTypeShortVi(s.work_type)}
                    </span>
                    <span class="featured-rank-badge">{idx + 1}</span>
                    {s.cover_url ? (
                      <img {...coverImageAttrs(s.cover_url, idx === 0)!} alt={`Bìa truyện ${s.title}`} class="story-cover" />
                    ) : (
                      <div class="story-cover" style="font-size:2rem;">
                        <span>{s.title.slice(0, 2).toUpperCase()}</span>
                        <span class="story-cover-sub">{s.category_name || 'ĐỀ CỬ'}</span>
                      </div>
                    )}
                  </a>

                  <div class="featured-info">
                    {s.category_name && <span class="featured-cat-pill">{s.category_name}</span>}
                    <h2 class="featured-title">
                      <a href={`/story/${s.slug}`}>{s.title}</a>
                    </h2>
                    <div class="featured-author">{formatStoryCreatorLineVi(s)}</div>
                    <div class="featured-rec">
                      {formatWorkTypeBadgeVi(s.work_type)} · {formatStoryStatusVi(s.status)}
                      {s.chapter_count > 0 ? ` · ${s.chapter_count.toLocaleString()} chương` : ''}
                      {s.views > 0 ? ` · ${s.views.toLocaleString()} lượt đọc` : ''}
                      {formatRelativeTimeVi(s.last_chapter_at || s.updated_at) ? ` · ${formatRelativeTimeVi(s.last_chapter_at || s.updated_at)}` : ''}
                    </div>
                    {ratingVal > 0 && (s.review_count || 0) > 0 && (
                      <div class="featured-stars">
                        {starsText}{' '}
                        <span style="color:#e2e8f0;letter-spacing:0;font-size:0.88rem;">
                          {ratingVal.toFixed(1)} ({s.review_count} đánh giá)
                        </span>
                      </div>
                    )}
                    <a href={`/story/${s.slug}`} class="featured-cta">
                      Đọc truyện
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          <div class="featured-footer-bar">
            <span class="featured-footer-label" style="font-size:0.76rem;font-weight:700;color:var(--accent);white-space:nowrap;">★ Đề cử</span>
            <div class="carousel-dots" id="featured-dots">
              {featured.slice(0, 10).map((_, i) => (
                <button
                  type="button"
                  class={`carousel-dot ${i === 0 ? 'active' : ''}`}
                  onclick={`jumpFeaturedCarousel(${i})`}
                  aria-label={`Tác phẩm đề cử ${i + 1}`}
                />
              ))}
            </div>
            {featured.length > 1 && (
              <div class="carousel-controls">
                <button type="button" class="carousel-arrow" onclick="moveFeaturedCarousel(-1)" aria-label="Tác phẩm trước">‹</button>
                <button type="button" class="carousel-arrow" onclick="moveFeaturedCarousel(1)" aria-label="Tác phẩm tiếp theo">›</button>
              </div>
            )}
          </div>
        </div>
      </section>
    )}

    <section style="margin-top:24px;" aria-labelledby="home-original-title">
      <div class="section-head" style="margin-top:0;">
        <div>
          <h2 id="home-original-title" style="margin:0;">★ Truyện Gốc Thế Giới Mới</h2>
          <p class="muted" style="margin:3px 0 0;font-size:0.84rem;">Sáng tác gốc &amp; độc quyền của nhà — đọc sớm, ủng hộ trực tiếp tác giả qua VIP.</p>
        </div>
        <span style="display:inline-flex;gap:8px;flex-wrap:wrap;">
          <a href="/vip?utm_source=web&utm_medium=home&utm_campaign=vip-doc-som" class="btn btn-sm">👑 VIP / Ủng hộ</a>
          <a href="/truyen-goc" class="muted">Tất cả truyện gốc →</a>
        </span>
      </div>
      {originalStories.length > 0 ? (
        <div class="grid grid-2">
          {originalStories.slice(0, 4).map((story) => (
            <StoryCard story={story} />
          ))}
        </div>
      ) : (
        <div class="card" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;justify-content:space-between;">
          <p class="muted" style="margin:0;max-width:640px;line-height:1.7;">
            Khu truyện gốc độc quyền đang được bồi đắp. Bạn là tác giả? Đăng truyện gốc tại Phòng Sáng Tác
            để trở thành những tác phẩm đầu tiên của Thế Giới Mới.
          </p>
          <span style="display:inline-flex;gap:8px;flex-wrap:wrap;">
            <a href="/studio" class="btn btn-primary btn-sm">✍ Đăng truyện gốc</a>
            <a href="/truyen-goc" class="btn btn-sm">★ Xem khu truyện gốc</a>
          </span>
        </div>
      )}
      <div
        class="card"
        style="margin-top:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:space-between;border-color:var(--accent);"
      >
        <p style="margin:0;line-height:1.65;max-width:680px;">
          <strong>Chương mới truyện gốc: VIP đọc ngay, độc giả thường chờ 3 ngày.</strong>{' '}
          <span class="muted">VIP từ 29.000đ/tháng, giảm 20% giá mở khóa xu và ủng hộ trực tiếp tác giả gốc.</span>
        </p>
        <span style="display:inline-flex;gap:8px;flex-wrap:wrap;">
          <a href="/vip?utm_source=web&utm_medium=home&utm_campaign=vip-doc-som" class="btn btn-primary btn-sm">
            👑 Đăng ký VIP đọc sớm
          </a>
          <a href="/xu?utm_source=web&utm_medium=home&utm_campaign=nap-xu-mo-chuong" class="btn btn-sm">
            🪙 Nạp xu mở chương
          </a>
        </span>
      </div>
    </section>
    {personalizedSection}
    <section style="margin-top:24px;" aria-labelledby="home-hot-title">
      <div class="section-head" style="margin-top:0;">
        <div>
          <h2 id="home-hot-title" style="margin:0;">🔥 Truyện Hot</h2>
          <p class="muted" style="margin:3px 0 0;font-size:0.84rem;">Xếp theo lượt đọc hợp lệ trong kỳ, không lấp bảng bằng truyện chưa có lượt đọc.</p>
        </div>
        <a href={`/ranking?period=${hotPeriod}`} class="muted" id="home-hot-view-all">Xem tất cả →</a>
      </div>
      <div class="card" style="padding:14px 16px;">
        <div class="bxh-controls">
          <div class="bxh-pill-group" role="tablist" aria-label="Kỳ truyện hot">
            <button type="button" class={`bxh-tab ${hotPeriod === 'hour' ? 'active' : ''}`} data-hot-period="hour" onclick="loadHot('hour')">1 giờ</button>
            <button type="button" class={`bxh-tab ${hotPeriod === 'day' ? 'active' : ''}`} data-hot-period="day" onclick="loadHot('day')">24 giờ</button>
            <button type="button" class={`bxh-tab ${hotPeriod === 'week' ? 'active' : ''}`} data-hot-period="week" onclick="loadHot('week')">7 ngày</button>
            <button type="button" class={`bxh-tab ${hotPeriod === 'month' ? 'active' : ''}`} data-hot-period="month" onclick="loadHot('month')">30 ngày</button>
          </div>
          <span class="muted" style="font-size:0.8rem;">Đổi kỳ không tải lại trang</span>
        </div>
        <div id="home-hot-list">
          {homeHot.length === 0 ? (
            <div class="muted" style="padding:12px 0;">Chưa có lượt đọc hợp lệ trong kỳ này. Thử kỳ dài hơn hoặc khám phá truyện mới cập nhật bên dưới.</div>
          ) : (
            homeHot.map((s, idx) => (
              <div class="rank-item">
                <strong class={`rank-num ${idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : ''}`}>{idx + 1}</strong>
                <a href={`/story/${s.slug}`} class="story-cover-wrap" style="width:46px;" aria-label={`Đọc ${s.title}`}>
                  {s.cover_url ? (
                    <img src={s.cover_url} alt={`Bìa truyện ${s.title}`} class="story-cover" width="360" height="540" loading="lazy" />
                  ) : (
                    <div class="story-cover story-cover-placeholder" style={`--cover-hue:${storyCoverHue(s)};padding:6px 4px;`}>
                      <span class="story-cover-placeholder-title" style="font-size:0.68rem;">{s.title}</span>
                    </div>
                  )}
                </a>
                <div style="flex:1;min-width:0;">
                  <a href={`/story/${s.slug}`} style="font-weight:700;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">{s.title}</a>
                  <div class="muted" style="font-size:0.8rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    {formatWorkTypeBadgeVi(s.work_type)} · {formatStoryCreatorLineVi(s)}
                    {s.chapter_count > 0 ? ` · ${s.chapter_count.toLocaleString()} chương` : ''}
                    {(s.period_views || 0) > 0 ? ` · ${(s.period_views || 0).toLocaleString()} lượt đọc trong kỳ` : s.views > 0 ? ` · ${s.views.toLocaleString()} lượt đọc` : ''}
                  </div>
                </div>
                <span class="pill">{formatStoryStatusVi(s.status)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>

    <section style="margin-top:24px;">
      <div class="section-head" style="margin-top:0;">
        <h2>🆕 Mới Cập Nhật</h2>
        <a href="/browse?sort=updated" class="muted">Xem tất cả →</a>
      </div>
      {latest.length === 0 ? (
        <div class="card muted">Chưa có truyện mới cập nhật.</div>
      ) : (
        <div class="grid grid-2 story-grid">
          {latest.map((s) => <StoryCard story={s} />)}
        </div>
      )}
    </section>

    <section style="margin-top:24px;">
      <div class="section-head" style="margin-top:0;">
        <h2>🌱 Mới Đăng / Mới Lên Kệ</h2>
        <a href="/browse?sort=newest" class="muted">Xem tất cả →</a>
      </div>
      {newestStories.length === 0 ? (
        <div class="card muted">Chưa có truyện mới đăng.</div>
      ) : (
        <div class="grid grid-2 story-grid">
          {newestStories.map((s) => <StoryCard story={s} />)}
        </div>
      )}
    </section>

    <section style="margin-top:24px;">
      <div class="section-head" style="margin-top:0;">
        <h2>✅ Truyện Hoàn Thành</h2>
        <a href="/browse?status=completed&sort=updated" class="muted">Xem tất cả →</a>
      </div>
      {completedStories.length === 0 ? (
        <div class="card muted">Chưa có tác phẩm nào được đánh dấu Hoàn thành.</div>
      ) : (
        <div class="grid grid-2 story-grid">
          {completedStories.map((s) => <StoryCard story={s} />)}
        </div>
      )}
    </section>

    <section style="margin-top:24px;">
      <div class="section-head" style="margin-top:0;">
        <h2>🏆 Bảng Xếp Hạng</h2>
        <a href="/ranking" class="muted">Xem đầy đủ BXH →</a>
      </div>
      <div class="grid grid-3">
        {[
          { title: '🎫 Top Đề Cử Tuần', href: '/ranking?board=nominations&period=week', items: topNominatedPreview, metric: (s: RankedStoryItem) => (s.period_nominations || s.nominations_count || 0) > 0 ? `🎫 ${(s.period_nominations || s.nominations_count || 0).toLocaleString()} phiếu` : '' },
          { title: '⭐ Top Đánh Giá', href: '/ranking?board=rating', items: topRatedPreview, metric: (s: RankedStoryItem) => s.rating_avg > 0 && (s.review_count || 0) > 0 ? `★ ${Number(s.rating_avg).toFixed(1)} (${s.review_count} đánh giá)` : '' },
          { title: '🔖 Top Tủ Sách', href: '/ranking?board=bookmarks', items: topBookmarkedPreview, metric: (s: RankedStoryItem) => s.bookmarks_count > 0 ? `🔖 ${s.bookmarks_count.toLocaleString()} lưu tủ` : '' },
        ].map((board) => (
          <div class="card" style="padding:14px 16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <strong>{board.title}</strong>
              <a href={board.href} class="muted" style="font-size:0.8rem;">Xem tất cả →</a>
            </div>
            {board.items.length === 0 ? (
              <p class="muted" style="margin:0;font-size:0.86rem;">Chưa có dữ liệu thật cho bảng này.</p>
            ) : (
              board.items.map((s, idx) => (
                <div class="rank-item">
                  <strong class={`rank-num ${idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : ''}`}>{idx + 1}</strong>
                  <div style="flex:1;min-width:0;">
                    <a href={`/story/${s.slug}`} style="font-weight:700;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">{s.title}</a>
                    <div class="muted" style="font-size:0.78rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                      {formatStoryCreatorLineVi(s)}{board.metric(s) ? ` · ${board.metric(s)}` : ''}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        ))}
      </div>
    </section>

    <section style="margin-top:24px;">
      <div class="section-head" style="margin-top:0;">
        <h2>Thể loại phổ biến</h2>
        <a href="/browse" class="muted">Xem tất cả →</a>
      </div>
      <div class="card" style="padding:14px 16px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;padding-bottom:10px;border-bottom:1px dashed var(--border);">
          <a href="/browse?audience=male" class="btn btn-sm" style="border-color:#38bdf8;color:#38bdf8;">♂ Truyện Nam →</a>
          <a href="/browse?audience=female" class="btn btn-sm" style="border-color:#f472b6;color:#f472b6;">♀ Truyện Nữ →</a>
          <span class="muted" style="font-size:0.8rem;">{categories.length} thể loại</span>
        </div>
        <div style="display:flex;gap:7px;flex-wrap:wrap;">
          {categories.map((cat) => (
            <a href={`/browse?category=${cat.slug}`} class="btn btn-sm">{cat.name}</a>
          ))}
        </div>
        {tags.length > 0 && (
          <>
            <div class="dropdown-sep" style="margin:14px 0 10px;" />
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <strong style="font-size:0.88rem;">Thẻ phổ biến:</strong>
              {tags.map((t) => (
                <a href={`/browse?tag=${t.slug}`} class={`pill pill-${t.tag_type}`}>
                  #{t.name}{t.usage_count > 0 ? ` (${t.usage_count})` : ''}
                </a>
              ))}
              <a href="/browse#browse-tags-box" class="muted" style="font-size:0.82rem;">Tất cả thẻ →</a>
            </div>
          </>
        )}
      </div>
    </section>

    {/* EXCLUSIVE ADVANTAGE 1: FEATURED CURATED COLLECTIONS ("ĐỌC THEO GU") */}
    <section style="margin-top:22px;">
      <div class="section-head" style="margin-top:0;">
        <div>
          <h2 style="margin:0;">🗂 Bộ Sưu Tập Nổi Bật — Đọc Theo "Gu" Riêng</h2>
          <p class="muted" style="margin:3px 0 0;font-size:0.84rem;">
            Tủ truyện được tuyển chọn kỹ bởi Ban biên tập &amp; cộng đồng độc giả sành truyện — chọn đúng gu, đọc không sợ sụp hố!
          </p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <a href={user ? '/collections' : '/auth'} class="btn btn-sm" style="border-color:var(--accent);color:var(--accent);">
            + Tạo Tủ Truyện theo gu
          </a>
          <a href="/collections" class="muted" style="font-size:0.85rem;">Khám phá tất cả →</a>
        </div>
      </div>

      {homeTasteChips.length > 0 && (
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
          <span class="muted" style="font-size:0.79rem;margin-right:2px;">🎯 Lọc nhanh theo Gu:</span>
          <button
            type="button"
            class="pill pill-fandom js-home-taste-btn"
            data-taste=""
            style="cursor:pointer;"
            onclick="filterHomeTasteCollections('', this)"
          >
            Tất cả ({featuredCollections.length})
          </button>
          {homeTasteChips.map((tg) => (
            <button
              type="button"
              class="pill pill-genre js-home-taste-btn"
              data-taste={tg.toLowerCase()}
              style="cursor:pointer;"
              onclick={`filterHomeTasteCollections('${tg.toLowerCase().replace(/'/g, "\\'")}', this)`}
            >
              #{tg}
            </button>
          ))}
        </div>
      )}

      {featuredCollections.length === 0 ? (
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <strong style="display:block;color:var(--accent);margin-bottom:2px;">
              ✨ Hãy mở màn Tủ Truyện Theo Gu đầu tiên trên Thế Giới Mới!
            </strong>
            <span class="muted" style="font-size:0.84rem;">
              Tạo danh sách truyện hợp gu của bạn (VD: Main lý trí, Không hậu cung, Nữ cường...) để độc giả cùng gu theo dõi và xuất hiện ngay tại Trang chủ.
            </span>
          </div>
          <a href={user ? '/collections' : '/auth'} class="btn btn-primary btn-sm">
            + Lập Bộ Sưu Tập ngay
          </a>
        </div>
      ) : (
        <div class="grid grid-3" id="home-featured-collections">
          {featuredCollections.map((col) => {
            const previews = col.preview_stories || [];
            const tastes = col.derived_tastes || [];
            const tasteAttr = tastes.map((t) => t.toLowerCase()).join('|');
            return (
              <article
                class="card card-hover js-home-col-card"
                data-tastes={tasteAttr}
                style={`display:flex;flex-direction:column;justify-content:space-between;gap:10px;padding:15px 16px;${
                  col.is_featured
                    ? 'border-color:var(--border-strong);background:radial-gradient(circle at 90% 10%, var(--glow), transparent 55%), var(--surface);'
                    : ''
                }`}
              >
                <div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
                    <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                      {Boolean(col.is_featured) ? (
                        <span class="pill pill-fandom">★ Tuyển chọn</span>
                      ) : (
                        <span class="pill">{formatCollectionTypeVi(col.collection_type)}</span>
                      )}
                      <span class="pill" style="font-size:0.72rem;">📚 {col.item_count || 0} truyện</span>
                    </div>
                    <span class="pill" style="border-color:#f472b6;color:#f472b6;font-size:0.72rem;">
                      ❤ {col.likes_count || 0} hợp gu
                    </span>
                  </div>

                  <h3 style="margin:0 0 5px;font-size:1.05rem;line-height:1.3;">
                    <a href={`/collections/${col.slug}`}>{col.title}</a>
                  </h3>
                  <p
                    class="muted"
                    style="margin:0 0 8px;font-size:0.82rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;"
                  >
                    {col.description || 'Tuyển tập truyện đặc sắc dành cho độc giả cùng gu.'}
                  </p>

                  {tastes.length > 0 && (
                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:10px;">
                      {tastes.slice(0, 4).map((tg) => (
                        <a
                          href={`/collections?taste=${encodeURIComponent(tg)}`}
                          class="pill pill-genre"
                          style="font-size:0.7rem;padding:1px 7px;"
                        >
                          #{tg}
                        </a>
                      ))}
                    </div>
                  )}

                  {previews.length > 0 && (
                    <div
                      style="display:grid;gap:5px;padding:8px 9px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);"
                    >
                      {previews.map((ps) => (
                        <a
                          href={`/story/${ps.slug}`}
                          style="display:flex;gap:8px;align-items:center;min-width:0;font-size:0.8rem;"
                        >
                          <div class="story-cover-wrap" style="width:26px;height:36px;flex-shrink:0;border-radius:4px;">
                            {ps.cover_url ? (
                              <img src={ps.cover_url} alt={`Bìa truyện ${ps.title}`} class="story-cover" width="360" height="540" loading="lazy" />
                            ) : (
                              <div class="story-cover" style="font-size:0.58rem;padding:2px;">
                                {ps.title.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </div>
                          <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;">
                            {ps.title}
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:8px;border-top:1px dashed var(--border);font-size:0.78rem;">
                  <span class="muted">
                    Gu của: <strong style="color:var(--text);">{col.owner_name}</strong>
                  </span>
                  <a href={`/collections/${col.slug}`} style="color:var(--accent);font-weight:700;">
                    Mở tủ truyện →
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>

    {/* EXCLUSIVE ADVANTAGE 2: ACTIVE WRITING CHALLENGE & LIVE VOTING LEADERBOARD */}
    {challengeSpotlight && (
      <section
        class="card"
        style="margin-top:20px;border-color:var(--border-strong);background:radial-gradient(circle at 10% 15%, var(--glow), transparent 50%), radial-gradient(circle at 90% 85%, var(--glow-2), transparent 52%), var(--surface);"
      >
        <div class="grid grid-2" style="gap:18px;align-items:center;">
          <div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
              <span class="pill pill-fandom">
                {challengeSpotlight.challenge.is_open ? '🏆 Thử Thách Đang Diễn Ra' : '🏁 Thử Thách Sáng Tác'}
              </span>
              <span class="pill pill-genre">
                🎫 {(challengeSpotlight.challenge.total_votes || 0).toLocaleString()} phiếu bầu
              </span>
              <span class="pill">
                📚 {challengeSpotlight.challenge.entry_count || 0} bài dự thi
              </span>
            </div>
            <h2 style="margin:0 0 8px;font-size:1.32rem;">
              <a href={`/challenges#challenge-${challengeSpotlight.challenge.id}`}>
                {challengeSpotlight.challenge.title}
              </a>
            </h2>
            <p
              class="muted"
              style="margin:0 0 12px;font-size:0.88rem;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;"
            >
              {challengeSpotlight.challenge.prompt}
            </p>
            <div class="muted" style="font-size:0.8rem;margin-bottom:12px;">
              Hạn chót: <strong>{challengeSpotlight.challenge.deadline || 'Không giới hạn'}</strong> · Bầu bằng{' '}
              <strong>Phiếu Đề Cử</strong> (1 phiếu = +1 BXH Thử Thách &amp; +1 Top Đề Cử)
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <a href={`/challenges#challenge-${challengeSpotlight.challenge.id}`} class="btn btn-primary btn-sm">
                🗳 Xem BXH &amp; Bầu phiếu
              </a>
              <a href={user ? `/challenges#challenge-${challengeSpotlight.challenge.id}` : '/auth'} class="btn btn-sm">
                ✍ Gửi truyện tranh tài
              </a>
            </div>
          </div>

          <div
            style="padding:12px 14px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);"
          >
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <strong style="font-size:0.88rem;color:var(--accent);">👑 Top Dẫn Đầu BXH Thử Thách</strong>
              <a
                href={`/challenges#challenge-${challengeSpotlight.challenge.id}`}
                class="muted"
                style="font-size:0.76rem;"
              >
                Toàn bộ BXH →
              </a>
            </div>
            {challengeSpotlight.topEntries.length === 0 ? (
              <p class="muted" style="margin:0;font-size:0.84rem;">
                Đang chờ tác phẩm mở màn đầu tiên — nộp bài ngay để chiếm vị trí 🥇 Quán Quân!
              </p>
            ) : (
              <div style="display:grid;gap:6px;">
                {challengeSpotlight.topEntries.slice(0, 4).map((ent, idx) => (
                  <div
                    style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;border-radius:9px;background:var(--surface);border:1px solid var(--border);"
                  >
                    <div style="display:flex;gap:8px;align-items:center;min-width:0;flex:1;">
                      <strong style="font-size:0.85rem;flex-shrink:0;">
                        {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                      </strong>
                      <div style="min-width:0;flex:1;">
                        <a
                          href={`/story/${ent.story_slug}`}
                          style="font-weight:700;font-size:0.86rem;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"
                        >
                          {ent.story_title}
                        </a>
                        <span class="muted" style="font-size:0.74rem;">✍ {ent.author_name}</span>
                      </div>
                    </div>
                    <span class="pill pill-fandom" style="flex-shrink:0;">
                      🎫 {(ent.votes_count || 0).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    )}

    <div class="grid" style="margin-top:20px;">
      <section>
        <HomeCommunityTrollBox snapshot={trollBox} user={user} />

        <div class="section-head" style={trollBox && trollBox.enabled ? 'margin-top:8px;' : 'margin-top:0;'}>
          <h2>💬 Bình Luận Mới Nhất</h2>
          <a href="/browse?sort=updated" class="muted">Thảo luận gần đây</a>
        </div>
        <div class="card" style="display:grid;gap:12px;">
          {recentComments.length === 0 ? (
            <div class="muted">Chưa có bình luận công khai nào gần đây.</div>
          ) : (
            recentComments.map((cmt) => {
              const targetHref = cmt.chapter_number
                ? `/story/${cmt.story_slug}/chapter/${cmt.chapter_number}#comments`
                : `/story/${cmt.story_slug}`;
              const timeLabel = cmt.created_at ? cmt.created_at.slice(0, 16).replace('T', ' ') : '';
              return (
                <div style="padding-bottom:10px;border-bottom:1px dashed var(--border);display:grid;gap:5px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <div style="display:inline-flex;align-items:center;gap:7px;min-width:0;">
                      <span
                        style="width:24px;height:24px;border-radius:50%;background:var(--surface-2);border:1px solid var(--border-strong);display:inline-flex;align-items:center;justify-content:center;font-size:0.74rem;font-weight:800;color:var(--accent);flex-shrink:0;"
                      >
                        {(cmt.author_name || 'Đ').slice(0, 1).toUpperCase()}
                      </span>
                      <strong style="font-size:0.86rem;">{cmt.author_name}</strong>
                    </div>
                    <span class="muted" style="font-size:0.74rem;">{timeLabel}</span>
                  </div>

                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:0.8rem;">
                    <span class="muted">tại</span>
                    <a href={`/story/${cmt.story_slug}`} style="font-weight:700;color:var(--accent);">
                      {cmt.story_title}
                    </a>
                    {cmt.chapter_number ? (
                      <a href={targetHref} class="pill" style="padding:1px 7px;font-size:0.71rem;">
                        Chương {cmt.chapter_number}
                      </a>
                    ) : null}
                    {typeof cmt.paragraph_index === 'number' ? (
                      <span class="pill pill-genre" style="padding:1px 7px;font-size:0.71rem;">
                        Đoạn #{cmt.paragraph_index + 1}
                      </span>
                    ) : null}
                    {cmt.is_spoiler ? <span class="pill" style="padding:1px 7px;font-size:0.71rem;">Spoiler</span> : null}
                  </div>

                  <a
                    href={targetHref}
                    style="font-size:0.88rem;color:var(--text);line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;"
                  >
                    {cmt.is_spoiler ? "“Bình luận có spoiler — bấm để xem trong ngữ cảnh.”" : `“${cmt.body}”`}
                  </a>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>

    <HomeAdminAvatarChatWidget admins={supportAdmins} user={user} />

    <script
      dangerouslySetInnerHTML={{
        __html: `
(function initHomeInteractive(){
  // 1) Seamless infinite featured carousel (max 10 works).
  // Physical layout: [clone of last][real 1..N][clone of first]. Moving past
  // either end slides forward/backward into the matching clone, then the
  // scroll position is reset without animation to the identical real slide,
  // so wrapping 10 -> 1 never rewinds through the slides in between.
  var track = document.getElementById('featured-track');
  var carouselWrap = document.getElementById('featured-carousel');
  var dots = document.querySelectorAll('#featured-dots .carousel-dot');
  var totalSlides = track ? track.children.length : 0;
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var pos = 1; // physical index; real slides live at 1..totalSlides
  var timer = null;
  var animating = false;
  var pendingAction = null;
  var settleTimer = null;
  var userScrollTimer = null;
  var pauseFlags = { hover: false, focus: false, touch: false };

  function realIndex(physical) {
    return ((physical - 1) % totalSlides + totalSlides) % totalSlides;
  }
  function updateDots(idx) {
    dots.forEach(function(d, i) {
      d.classList.toggle('active', i === idx);
      if (i === idx) d.setAttribute('aria-current', 'true');
      else d.removeAttribute('aria-current');
    });
  }
  function publishState() {
    if (!track) return;
    track.dataset.featuredPosition = String(pos);
    track.dataset.featuredIndex = String(realIndex(pos));
    track.dataset.featuredTotal = String(totalSlides);
    updateDots(realIndex(pos));
  }
  function slideLeft(physical) {
    var slide = track.children[physical];
    var first = track.children[0];
    return slide && first ? slide.offsetLeft - first.offsetLeft : 0;
  }
  function instantTo(physical) {
    pos = physical;
    track.style.scrollBehavior = 'auto';
    track.scrollLeft = slideLeft(physical);
    void track.offsetHeight;
    track.style.scrollBehavior = '';
    publishState();
  }
  function normalizeClone() {
    if (pos === 0) instantTo(totalSlides);
    else if (pos === totalSlides + 1) instantTo(1);
  }
  function finishTransition() {
    if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
    normalizeClone();
    animating = false;
    publishState();
    if (pendingAction) {
      var action = pendingAction;
      pendingAction = null;
      action();
    }
  }
  function scheduleSettleCheck() {
    if (settleTimer) clearTimeout(settleTimer);
    var startedAt = Date.now();
    settleTimer = setTimeout(function checkSettled() {
      if (Math.abs(track.scrollLeft - slideLeft(pos)) <= 2) {
        finishTransition();
      } else if (Date.now() - startedAt > 2000) {
        // User interrupted the smooth scroll; adopt the nearest slide.
        pos = Math.max(0, Math.min(totalSlides + 1, Math.round(track.scrollLeft / (track.clientWidth || 1))));
        finishTransition();
      } else {
        settleTimer = setTimeout(checkSettled, 120);
      }
    }, reducedMotion ? 30 : 520);
  }
  function animateTo(physical) {
    if (userScrollTimer) { clearTimeout(userScrollTimer); userScrollTimer = null; }
    pos = physical;
    publishState();
    if (reducedMotion) {
      instantTo(physical);
      finishTransition();
      return;
    }
    animating = true;
    track.scrollTo({ left: slideLeft(physical), behavior: 'smooth' });
    scheduleSettleCheck();
  }
  function prepareClone(slide) {
    var clone = slide.cloneNode(true);
    clone.dataset.featuredClone = 'true';
    clone.setAttribute('aria-hidden', 'true');
    clone.querySelectorAll('[id]').forEach(function(el) { el.removeAttribute('id'); });
    clone.querySelectorAll('a, button').forEach(function(el) { el.setAttribute('tabindex', '-1'); });
    return clone;
  }
  window.moveFeaturedCarousel = function(delta) {
    if (!track || totalSlides <= 1) return;
    if (animating) {
      pendingAction = function() { window.moveFeaturedCarousel(delta); };
      return;
    }
    normalizeClone();
    animateTo(pos + delta);
  };
  window.jumpFeaturedCarousel = function(idx) {
    if (!track || totalSlides <= 1) return;
    var target = ((idx % totalSlides) + totalSlides) % totalSlides;
    if (animating) {
      pendingAction = function() { window.jumpFeaturedCarousel(target); };
      return;
    }
    normalizeClone();
    var current = realIndex(pos);
    if (target === current) return;
    // Adjacent wrap jumps go through the clone so they keep sliding the
    // same direction instead of rewinding across every slide.
    if (current === totalSlides - 1 && target === 0) animateTo(totalSlides + 1);
    else if (current === 0 && target === totalSlides - 1) animateTo(0);
    else animateTo(target + 1);
  };
  function isPaused() {
    return reducedMotion || document.hidden || pauseFlags.hover || pauseFlags.focus || pauseFlags.touch;
  }
  function startAuto() {
    if (!track || totalSlides <= 1 || isPaused()) return;
    stopAuto();
    timer = setInterval(function(){ window.moveFeaturedCarousel(1); }, 3500);
  }
  function stopAuto() { if (timer) { clearInterval(timer); timer = null; } }
  function refreshAuto() { if (isPaused()) stopAuto(); else startAuto(); }

  if (track && totalSlides > 1) {
    var realSlides = Array.prototype.slice.call(track.children);
    track.insertBefore(prepareClone(realSlides[totalSlides - 1]), realSlides[0]);
    track.appendChild(prepareClone(realSlides[0]));
    instantTo(1);
    window.__featuredCarouselState = function() {
      return {
        position: pos,
        index: realIndex(pos),
        total: totalSlides,
        scrollLeft: track.scrollLeft,
        slideWidth: track.clientWidth,
        animating: animating
      };
    };
    // Note: no scrollend listener — a late scrollend from the previous
    // transition can fire mid-animation and would clear the animating flag
    // early, making the scroll handler mistake programmatic scrolling for
    // a user swipe. Settle is detected by reaching the target position.
    track.addEventListener('scroll', function() {
      var width = track.clientWidth || 1;
      var nearest = Math.max(0, Math.min(totalSlides + 1, Math.round(track.scrollLeft / width)));
      updateDots(realIndex(nearest));
      if (animating) return;
      // Native swipe/drag: once scrolling settles on a clone, silently
      // rebase to the identical real slide at the other end.
      if (userScrollTimer) clearTimeout(userScrollTimer);
      userScrollTimer = setTimeout(function() {
        if (animating) return;
        pos = Math.max(0, Math.min(totalSlides + 1, Math.round(track.scrollLeft / (track.clientWidth || 1))));
        normalizeClone();
        publishState();
      }, 160);
    }, { passive: true });
    var resizeTimer = null;
    window.addEventListener('resize', function() {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function() {
        normalizeClone();
        instantTo(pos);
      }, 120);
    });
    startAuto();
    var pauseTarget = carouselWrap || track;
    pauseTarget.addEventListener('mouseenter', function() { pauseFlags.hover = true; refreshAuto(); });
    pauseTarget.addEventListener('mouseleave', function() { pauseFlags.hover = false; refreshAuto(); });
    pauseTarget.addEventListener('focusin', function() { pauseFlags.focus = true; refreshAuto(); });
    pauseTarget.addEventListener('focusout', function(event) {
      if (!pauseTarget.contains(event.relatedTarget)) { pauseFlags.focus = false; refreshAuto(); }
    });
    track.addEventListener('touchstart', function() { pauseFlags.touch = true; refreshAuto(); }, { passive: true });
    track.addEventListener('touchend', function() { pauseFlags.touch = false; refreshAuto(); }, { passive: true });
    track.addEventListener('touchcancel', function() { pauseFlags.touch = false; refreshAuto(); }, { passive: true });
    document.addEventListener('visibilitychange', refreshAuto);
  }

  // 2) Homepage Taste Collections Instant Filter
  window.filterHomeTasteCollections = function(taste, btn) {
    document.querySelectorAll('.js-home-taste-btn').forEach(function(b) {
      var active = (b.getAttribute('data-taste') || '') === (taste || '');
      b.classList.toggle('pill-fandom', active);
      b.classList.toggle('pill-genre', !active);
    });
    document.querySelectorAll('.js-home-col-card').forEach(function(card) {
      if (!taste) {
        card.style.display = 'flex';
        return;
      }
      var hay = (card.getAttribute('data-tastes') || '').split('|');
      card.style.display = hay.indexOf(taste) !== -1 ? 'flex' : 'none';
    });
  };

  // 3) Hot stories period tabs (1h / 24h / 7d / 30d), no full reload.
  var hotController = null;
  function escHot(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  window.loadHot = async function(period) {
    var list = document.getElementById('home-hot-list');
    if (!list) return;
    document.querySelectorAll('[data-hot-period]').forEach(function(b) {
      b.classList.toggle('active', b.getAttribute('data-hot-period') === period);
    });
    var viewAll = document.getElementById('home-hot-view-all');
    if (viewAll) viewAll.href = '/ranking?period=' + encodeURIComponent(period);
    try {
      var url = new URL(window.location.href);
      if (period === 'day') url.searchParams.delete('hot'); else url.searchParams.set('hot', period);
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (e) {}
    if (hotController) hotController.abort();
    hotController = ('AbortController' in window) ? new AbortController() : null;
    list.innerHTML = '<div class="muted" style="padding:12px 0;">Đang tải truyện hot...</div>';
    try {
      var res = await fetch('/api/rankings?board=views&period=' + encodeURIComponent(period) + '&limit=10', hotController ? { signal: hotController.signal } : undefined);
      if (!res.ok) throw new Error('hot');
      var data = await res.json();
      var stories = data.stories || [];
      if (stories.length === 0) {
        list.innerHTML = '<div class="muted" style="padding:12px 0;">Chưa có lượt đọc hợp lệ trong kỳ này. Thử kỳ dài hơn hoặc khám phá truyện mới cập nhật bên dưới.</div>';
        return;
      }
      var statusMap = { completed: 'Hoàn thành', hiatus: 'Tạm ngưng', oneshot: 'Truyện ngắn', ongoing: 'Đang ra' };
      list.innerHTML = stories.map(function(s, idx) {
        var rankCls = idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : '';
        var typeLbl = s.work_type === 'convert' ? 'Convert' : s.work_type === 'translated' ? 'Truyện dịch' : 'Sáng tác';
        var creatorText = (s.work_type === 'convert' || s.work_type === 'translated')
          ? ((s.original_author ? 'Tác giả gốc: ' + s.original_author + ' · ' : '') + 'Người đăng: ' + (s.author_name || 'Ẩn danh'))
          : ('Tác giả: ' + (s.original_author || s.author_name || 'Ẩn danh'));
        var meta = typeLbl + ' · ' + creatorText;
        if (s.chapter_count > 0) meta += ' · ' + Number(s.chapter_count).toLocaleString() + ' chương';
        if (s.period_views > 0) meta += ' · ' + Number(s.period_views).toLocaleString() + ' lượt đọc trong kỳ';
        else if (s.views > 0) meta += ' · ' + Number(s.views).toLocaleString() + ' lượt đọc';
        var cover = s.cover_url
          ? '<img src="' + escHot(s.cover_url) + '" alt="Bìa truyện ' + escHot(s.title) + '" class="story-cover" width="360" height="540" loading="lazy">'
          : '<div class="story-cover story-cover-placeholder" style="padding:6px 4px;"><span class="story-cover-placeholder-title" style="font-size:0.68rem;">' + escHot(s.title) + '</span></div>';
        return '<div class="rank-item">' +
          '<strong class="rank-num ' + rankCls + '">' + (idx + 1) + '</strong>' +
          '<a href="/story/' + escHot(s.slug) + '" class="story-cover-wrap" style="width:46px;">' + cover + '</a>' +
          '<div style="flex:1;min-width:0;">' +
            '<a href="/story/' + escHot(s.slug) + '" style="font-weight:700;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHot(s.title) + '</a>' +
            '<div class="muted" style="font-size:0.8rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHot(meta) + '</div>' +
          '</div>' +
          '<span class="pill">' + escHot(statusMap[s.status] || 'Đang ra') + '</span>' +
        '</div>';
      }).join('');
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      list.innerHTML = '<div class="muted" style="padding:12px 0;">Không thể tải truyện hot lúc này. <a href="/ranking?period=' + encodeURIComponent(period) + '" style="color:var(--accent);font-weight:700;">Mở bảng xếp hạng →</a></div>';
    }
  };
})();
`,
      }}
    />
  </Layout>
  );
};

export const BrowsePage: FC<{
  user: SessionUser | null;
  stories: StoryRow[];
  categories: CategoryItem[];
  tags?: TagRow[];
  filters: {
    q?: string;
    category?: string;
    tag?: string;
    rating?: string;
    status?: string;
    minChapters?: number | null;
    maxChapters?: number | null;
    workType?: string;
    audience?: string;
    sort?: string;
  };
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  aiSearchActive?: boolean;
  semanticStories?: StoryRow[];
}> = ({ user, stories, categories, tags = [], filters, pagination, aiSearchActive = false, semanticStories = [] }) => {
  const curPage = pagination?.page || 1;
  const totalPages = pagination?.totalPages || 1;
  const totalStoriesCount = pagination ? pagination.total : stories.length;

  const buildBrowseHref = (patch: {
    workType?: 'original' | 'translated' | 'convert';
    audience?: 'male' | 'female';
    status?: 'ongoing' | 'completed' | 'hiatus' | '';
    minChapters?: number | null;
    maxChapters?: number | null;
    category?: string;
    tag?: string;
    page?: number;
  }) => {
    const params = new URLSearchParams();
    if (filters.q) params.set('keyword', filters.q);
    const nextTag =
      patch.tag !== undefined
        ? filters.tag === patch.tag
          ? ''
          : patch.tag
        : filters.tag || '';
    if (nextTag) params.set('tag', nextTag);
    if (filters.rating) params.set('rating', filters.rating);
    if (filters.sort && filters.sort !== 'updated') params.set('sort', filters.sort);

    const nextStatus =
      patch.status !== undefined
        ? filters.status === patch.status
          ? ''
          : patch.status
        : filters.status || '';
    if (nextStatus) params.set('status', nextStatus);

    const nextMinCh =
      patch.minChapters !== undefined ? patch.minChapters : filters.minChapters ?? null;
    const nextMaxCh =
      patch.maxChapters !== undefined ? patch.maxChapters : filters.maxChapters ?? null;
    if (typeof nextMinCh === 'number' && Number.isFinite(nextMinCh) && nextMinCh >= 0) {
      params.set('min_chapters', String(Math.floor(nextMinCh)));
    }
    if (typeof nextMaxCh === 'number' && Number.isFinite(nextMaxCh) && nextMaxCh >= 0) {
      params.set('max_chapters', String(Math.floor(nextMaxCh)));
    }

    const nextWt =
      patch.workType !== undefined
        ? filters.workType === patch.workType
          ? ''
          : patch.workType
        : filters.workType && filters.workType !== 'all'
          ? filters.workType
          : '';
    if (nextWt) params.set('work_type', nextWt);

    const nextAud =
      patch.audience !== undefined
        ? filters.audience === patch.audience
          ? ''
          : patch.audience
        : filters.audience && filters.audience !== 'all'
          ? filters.audience
          : '';
    if (nextAud) params.set('audience', nextAud);

    const nextCat =
      patch.category !== undefined
        ? filters.category === patch.category
          ? ''
          : patch.category
        : filters.category || '';
    if (nextCat) params.set('category', nextCat);

    if (patch.page && patch.page > 1) params.set('page', String(patch.page));

    const qs = params.toString();
    return qs ? `/browse?${qs}` : '/browse';
  };

  const browsePageTokens: (number | 'ellipsis')[] = (() => {
    if (totalPages <= 9) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const s = new Set<number>([1, totalPages]);
    for (let p = Math.max(1, curPage - 2); p <= Math.min(totalPages, curPage + 2); p++) s.add(p);
    const arr = Array.from(s).sort((a, b) => a - b);
    const out: (number | 'ellipsis')[] = [];
    for (let i = 0; i < arr.length; i++) {
      if (i > 0 && arr[i] - arr[i - 1] > 1) out.push('ellipsis');
      out.push(arr[i]);
    }
    return out;
  })();

  const buildBrowseHrefClear = (clear: string[]) => {
    const params = new URLSearchParams();
    const keep = (key: string, value: string | number | null | undefined) => {
      if (clear.includes(key) || value === undefined || value === null || value === '' || value === 'all') return;
      params.set(key, String(value));
    };
    keep('keyword', filters.q);
    keep('category', filters.category);
    keep('tag', filters.tag);
    keep('rating', filters.rating);
    keep('status', filters.status);
    keep('work_type', filters.workType);
    keep('audience', filters.audience);
    if (filters.sort && filters.sort !== 'updated' && filters.sort !== 'relevance') keep('sort', filters.sort);
    keep('min_chapters', filters.minChapters);
    keep('max_chapters', filters.maxChapters);
    const qs = params.toString();
    return qs ? `/browse?${qs}` : '/browse';
  };
  const categoryName = categories.find((c) => c.slug === filters.category)?.name || filters.category;
  const tagName = tags.find((t) => t.slug === filters.tag)?.name || filters.tag;
  const activeFilterChips: Array<{ label: string; href: string }> = [];
  if (filters.q) activeFilterChips.push({ label: `Từ khóa: “${filters.q}”`, href: buildBrowseHrefClear(['keyword']) });
  if (filters.category) activeFilterChips.push({ label: `Thể loại: ${categoryName}`, href: buildBrowseHrefClear(['category']) });
  if (filters.tag) activeFilterChips.push({ label: `Thẻ: #${tagName}`, href: buildBrowseHrefClear(['tag']) });
  if (filters.audience === 'male' || filters.audience === 'female') {
    activeFilterChips.push({ label: filters.audience === 'male' ? 'Truyện Nam' : 'Truyện Nữ', href: buildBrowseHrefClear(['audience']) });
  }
  if (filters.workType && filters.workType !== 'all') {
    activeFilterChips.push({
      label: filters.workType === 'convert' ? 'Convert' : filters.workType === 'translated' ? 'Truyện dịch' : 'Sáng tác',
      href: buildBrowseHrefClear(['work_type']),
    });
  }
  if (filters.status) {
    activeFilterChips.push({ label: `Trạng thái: ${formatStoryStatusVi(filters.status as StoryRow['status'])}`, href: buildBrowseHrefClear(['status']) });
  }
  if (filters.rating) activeFilterChips.push({ label: `Độ tuổi: ${formatRatingShortVi(filters.rating as StoryRow['rating'])}`, href: buildBrowseHrefClear(['rating']) });
  if (filters.minChapters != null || filters.maxChapters != null) {
    activeFilterChips.push({
      label: `Số chương: ${filters.minChapters ?? 0} – ${filters.maxChapters ?? '∞'}`,
      href: buildBrowseHrefClear(['min_chapters', 'max_chapters']),
    });
  }
  if (filters.sort && filters.sort !== 'updated' && filters.sort !== 'relevance') {
    activeFilterChips.push({ label: `Sắp xếp: ${formatBrowseSortVi(filters.sort)}`, href: buildBrowseHrefClear(['sort']) });
  }
  const hasActiveBrowseFilters = activeFilterChips.length > 0;

  return (
  <Layout title="Kho Truyện & Tìm Kiếm" user={user} activePath="/browse" description="Kho truyện với bộ lọc thể loại, trạng thái, độ tuổi và tìm kiếm không dấu." canonicalUrl="https://thegioimoiomninovel.id.vn/browse" noIndex={Boolean(filters.q || filters.tag || curPage > 1)} jsonLd={breadcrumbJsonLd(undefined, [{ name: 'Trang chủ', path: '/' }, { name: 'Kho truyện', path: '/browse' }])}>
    <div class="section-head">
      <h2>Kho Truyện &amp; Tìm Kiếm Nâng Cao</h2>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <span class="muted">
          {totalStoriesCount.toLocaleString()} tác phẩm
          {totalPages > 1 ? ` · Trang ${curPage}/${totalPages}` : ''}
        </span>
      </div>
    </div>

    {activeFilterChips.length > 0 && (
      <div class="active-filter-chips" aria-label="Bộ lọc đang áp dụng">
        <strong style="font-size:0.86rem;">Đang lọc ({totalStoriesCount.toLocaleString()} kết quả):</strong>
        {activeFilterChips.map((chip) => (
          <a href={chip.href} class="active-filter-chip" title="Xóa bộ lọc này">{chip.label} <span aria-hidden="true">×</span></a>
        ))}
        <a href="/browse" class="active-filter-chip" style="border-color:var(--danger);color:var(--danger);">Xóa tất cả</a>
      </div>
    )}

    <button
      type="button"
      class="btn browse-filter-toggle"
      onclick="document.getElementById('browse-filter-form').classList.toggle('open')"
      aria-label="Mở hoặc đóng bộ lọc kho truyện"
    >
      ⚙ Bộ lọc & sắp xếp{hasActiveBrowseFilters ? ` (${activeFilterChips.length} đang áp dụng)` : ''}
    </button>

    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
      <a
        href={buildBrowseHref({ audience: 'male' })}
        class={`btn btn-sm ${filters.audience === 'male' ? 'btn-primary' : ''}`}
        title="Góc nhìn nam, nhân vật chính là nam"
      >
        ♂ Truyện Nam
      </a>
      <a
        href={buildBrowseHref({ audience: 'female' })}
        class={`btn btn-sm ${filters.audience === 'female' ? 'btn-primary' : ''}`}
        title="Góc nhìn nữ, nhân vật chính là nữ"
      >
        ♀ Truyện Nữ
      </a>
      <span style="width:1px;height:20px;background:var(--border-strong);margin:0 2px;" aria-hidden="true" />
      <a
        href={buildBrowseHref({ workType: 'original' })}
        class={`btn btn-sm ${filters.workType === 'original' ? 'btn-primary' : ''}`}
      >
        ✍ Truyện Sáng tác
      </a>
      <a
        href={buildBrowseHref({ workType: 'translated' })}
        class={`btn btn-sm ${filters.workType === 'translated' ? 'btn-primary' : ''}`}
      >
        📖 Truyện Dịch
      </a>
      <a
        href={buildBrowseHref({ workType: 'convert' })}
        class={`btn btn-sm ${filters.workType === 'convert' ? 'btn-primary' : ''}`}
      >
        🔄 Truyện Chuyển Ngữ
      </a>
      <span style="width:1px;height:20px;background:var(--border-strong);margin:0 2px;" aria-hidden="true" />
      <a
        href={buildBrowseHref({ status: 'ongoing' })}
        class={`btn btn-sm ${filters.status === 'ongoing' ? 'btn-primary' : ''}`}
      >
        ⏳ Đang ra
      </a>
      <a
        href={buildBrowseHref({ status: 'completed' })}
        class={`btn btn-sm ${filters.status === 'completed' ? 'btn-primary' : ''}`}
      >
        ✅ Hoàn thành
      </a>
      <a
        href={buildBrowseHref({ status: 'hiatus' })}
        class={`btn btn-sm ${filters.status === 'hiatus' ? 'btn-primary' : ''}`}
      >
        ⏸ Tạm ngưng
      </a>
    </div>

    <form id="browse-filter-form" method="get" action="/browse" class={`card browse-filter-grid browse-filter-form ${hasActiveBrowseFilters ? 'open' : ''}`} style="margin-bottom:20px;">
      {filters.audience && filters.audience !== 'all' && (
        <input type="hidden" name="audience" value={filters.audience} />
      )}
      {filters.tag && <input type="hidden" name="tag" value={filters.tag} />}
      <div>
        <label class="muted">Từ khóa tìm kiếm</label>
        <input
          class="input"
          name="keyword"
          value={filters.q || ''}
          placeholder="Tên truyện / tác giả…"
          enterkeyhint="search"
          onkeydown="if(event.key==='Enter'){event.preventDefault();var f=document.getElementById('browse-filter-form');if(f){if(f.requestSubmit)f.requestSubmit();else f.submit();}}"
        />
      </div>
      <div>
        <label class="muted">Danh mục thể loại</label>
        <input
          class="input"
          type="search"
          placeholder="Tìm thể loại…"
          aria-label="Tìm trong danh sách thể loại"
          style="margin-bottom:6px;height:38px;"
          oninput="var norm=function(x){return String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase();};var q=norm(this.value.trim());var sel=this.nextElementSibling;if(!sel)return;if(!sel._allCatOpts){sel._allCatOpts=Array.from(sel.options).map(function(o){return{v:o.value,t:o.textContent||'',f:norm(o.textContent||'')};});}var cur=sel.value;sel.innerHTML='';sel._allCatOpts.forEach(function(o){if(!q||!o.v||o.v===cur||o.f.indexOf(q)!==-1){var opt=document.createElement('option');opt.value=o.v;opt.textContent=o.t;if(o.v===cur)opt.selected=true;sel.appendChild(opt);}});"
        />
        <select name="category">
          <option value="">Tất cả danh mục</option>
          {categories.map((c) => (
            <option value={c.slug} selected={filters.category === c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label class="muted">Trạng thái</label>
        <select name="status">
          <option value="" selected={!filters.status}>Tất cả trạng thái</option>
          <option value="ongoing" selected={filters.status === 'ongoing'}>⏳ Đang ra</option>
          <option value="completed" selected={filters.status === 'completed'}>✅ Hoàn thành</option>
          <option value="hiatus" selected={filters.status === 'hiatus'}>⏸ Tạm ngưng</option>
          <option value="oneshot" selected={filters.status === 'oneshot'}>📄 Truyện ngắn</option>
        </select>
      </div>
      <div>
        <label class="muted">Số chương (từ – đến)</label>
        <div class="ch-range-pair">
          <input
            class="input"
            type="number"
            min={0}
            name="min_chapters"
            value={typeof filters.minChapters === 'number' ? String(filters.minChapters) : ''}
            placeholder="Từ 50"
          />
          <input
            class="input"
            type="number"
            min={0}
            name="max_chapters"
            value={typeof filters.maxChapters === 'number' ? String(filters.maxChapters) : ''}
            placeholder="Đến 500"
          />
        </div>
      </div>
      <div>
        <label class="muted">Loại tác phẩm</label>
        <select name="work_type">
          <option value="all" selected={!filters.workType || filters.workType === 'all'}>Tất cả loại tác phẩm</option>
          <option value="original" selected={filters.workType === 'original'}>✍ Truyện Sáng tác</option>
          <option value="translated" selected={filters.workType === 'translated'}>📖 Truyện Dịch</option>
          <option value="convert" selected={filters.workType === 'convert'}>🔄 Truyện Chuyển Ngữ</option>
        </select>
      </div>
      <div>
        <label class="muted">Độ tuổi</label>
        <select name="rating">
          <option value="">Tất cả</option>
          <option value="G" selected={filters.rating === 'G'}>Phổ thông (mọi tuổi)</option>
          <option value="T" selected={filters.rating === 'T'}>13+ Thiếu niên</option>
          <option value="M" selected={filters.rating === 'M'}>16+ Trưởng thành</option>
          <option value="E" selected={filters.rating === 'E'}>18+ Nhạy cảm</option>
        </select>
      </div>
      <div>
        <label class="muted">Sắp xếp</label>
        <select name="sort">
          {filters.q && (
            <option value="relevance" selected={filters.sort === 'relevance'}>
              Liên quan nhất
            </option>
          )}
          <option value="updated" selected={filters.sort === 'updated'}>Mới cập nhật</option>
          <option value="recommended" selected={filters.sort === 'recommended'}>
            '✨ Đề xuất chất lượng'
          </option>
          <option value="views" selected={filters.sort === 'views'}>Lượt đọc cao nhất</option>
          <option value="nominations" selected={filters.sort === 'nominations'}>🎫 Phiếu đề cử nhiều nhất</option>
          <option value="rating" selected={filters.sort === 'rating'}>⭐ Đánh giá cao nhất</option>
          <option value="bookmarks" selected={filters.sort === 'bookmarks'}>🔖 Lưu tủ sách nhiều nhất</option>
          <option value="kudos" selected={filters.sort === 'kudos'}>❤ Yêu thích nhiều nhất</option>
          <option value="chapters" selected={filters.sort === 'chapters'}>📖 Nhiều chương nhất</option>
          <option value="newest" selected={filters.sort === 'newest'}>Mới đăng</option>
        </select>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <button type="submit" class="btn btn-primary" style="flex:1;">Áp dụng bộ lọc</button>
        <a href="/browse" class="btn">Xóa lọc</a>
      </div>
      <div style="grid-column:1 / -1;display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding-top:4px;border-top:1px dashed var(--border);">
        <span class="muted" style="font-size:0.78rem;margin-right:2px;">📖 Mốc số chương nhanh:</span>
        <a
          href={buildBrowseHref({ minChapters: null, maxChapters: 100 })}
          class={`pill ${filters.minChapters == null && filters.maxChapters === 100 ? 'pill-fandom' : ''}`}
        >
          ≤ 100 chương
        </a>
        <a
          href={buildBrowseHref({ minChapters: 100, maxChapters: 500 })}
          class={`pill ${filters.minChapters === 100 && filters.maxChapters === 500 ? 'pill-fandom' : ''}`}
        >
          100 – 500 chương
        </a>
        <a
          href={buildBrowseHref({ minChapters: 500, maxChapters: 1000 })}
          class={`pill ${filters.minChapters === 500 && filters.maxChapters === 1000 ? 'pill-fandom' : ''}`}
        >
          500 – 1000 chương
        </a>
        <a
          href={buildBrowseHref({ minChapters: 1000, maxChapters: null })}
          class={`pill ${filters.minChapters === 1000 && filters.maxChapters == null ? 'pill-fandom' : ''}`}
        >
          ≥ 1000 chương
        </a>
        {(filters.minChapters != null || filters.maxChapters != null) && (
          <a
            href={buildBrowseHref({ minChapters: null, maxChapters: null })}
            class="pill pill-warning"
            title="Xóa lọc số chương"
          >
            ✕ Bỏ lọc số chương
          </a>
        )}
        {filters.tag && (
          <a href={buildBrowseHrefClear(['tag'])} class="pill pill-genre" title="Bỏ lọc theo thẻ này">
            🏷 Đang lọc thẻ: #{tagName} ×
          </a>
        )}
      </div>
    </form>

    {tags.length > 0 && (
      <details
        id="browse-tags-box"
        class="card"
        open={Boolean(filters.tag)}
        style="margin-bottom:20px;padding:12px 16px;"
      >
        <summary style="cursor:pointer;font-weight:700;font-size:0.94rem;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;list-style:none;">
          <span>🏷 Bộ lọc {tags.length} Thẻ (Tags)</span>
          <span class="muted" style="font-size:0.8rem;font-weight:500;">Bấm để mở/thu gọn</span>
        </summary>
        <div style="margin-top:12px;">
          <input
            type="search"
            id="browse-tag-filter"
            class="input"
            placeholder="🔍 Tìm thẻ: Hệ Thống, Trọng Sinh…"
            oninput="var norm=function(x){return String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase();};var q=norm(this.value.trim());document.querySelectorAll('#browse-tags-list a').forEach(function(a){a.style.display=(!q||norm(a.getAttribute('data-t')||'').indexOf(q)!==-1)?'':'none';});"
            style="margin-bottom:10px;max-width:420px;height:38px;"
          />
          <div id="browse-tags-list" style="display:flex;gap:7px;flex-wrap:wrap;">
            {tags.map((t) => (
              <a
                href={buildBrowseHref({ tag: t.slug, page: 1 })}
                data-t={`${t.name.toLowerCase()} ${t.slug}`}
                class={`pill ${filters.tag === t.slug ? 'pill-fandom' : `pill-${t.tag_type}`}`}
                style={filters.tag === t.slug ? 'font-weight:700;box-shadow:0 0 0 1px var(--accent);' : ''}
              >
                #{t.name}{t.usage_count > 0 ? ` (${t.usage_count})` : ''}
              </a>
            ))}
          </div>
        </div>
      </details>
    )}

    {filters.category && (
      <p class="muted" style="margin:0 0 14px;font-size:0.88rem;">
        Kết quả gồm truyện có <strong>{categoryName}</strong> là thể loại chính hoặc thể loại phụ
        (badge “Phụ · {categoryName}” trên thẻ truyện).
      </p>
    )}

    {stories.length === 0 ? (
      <div class="card">
        <strong>
          {filters.q
            ? `Không tìm thấy truyện nào khớp “${filters.q}”.`
            : 'Không tìm thấy truyện phù hợp.'}
        </strong>
        <p class="muted" style="margin:6px 0 12px;">Thử bỏ bớt bộ lọc, tìm bằng tên ngắn hơn hoặc gõ không dấu.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a href="/browse" class="btn btn-primary btn-sm">Xóa tất cả bộ lọc</a>
          <a href="/browse?sort=updated" class="btn btn-sm">Xem truyện mới cập nhật</a>
        </div>
      </div>
    ) : (
      <>
        <div class="grid grid-2 story-grid">
          {stories.map((s, i) => (
            <StoryCard story={s} highlightCategorySlug={filters.category || ''} priority={i < 4} eagerCover />
          ))}
        </div>
        {totalPages > 1 && (
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:18px;padding:12px 14px;border-radius:12px;background:var(--surface);border:1px solid var(--border);">
            <span class="muted" style="font-size:0.84rem;">
              Trang <strong>{curPage}</strong> / <strong>{totalPages}</strong> ({totalStoriesCount.toLocaleString()} tác phẩm)
            </span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              {curPage > 1 && (
                <a href={buildBrowseHref({ page: curPage - 1 })} class="btn btn-sm">
                  ← Trước
                </a>
              )}
              {browsePageTokens.map((tok) =>
                tok === 'ellipsis' ? (
                  <span class="muted" style="padding:0 4px;">…</span>
                ) : (
                  <a
                    href={buildBrowseHref({ page: tok })}
                    class={`btn btn-sm ${tok === curPage ? 'btn-primary' : ''}`}
                  >
                    {tok}
                  </a>
                )
              )}
              {curPage < totalPages && (
                <a href={buildBrowseHref({ page: curPage + 1 })} class="btn btn-sm">
                  Sau →
                </a>
              )}
            </div>
          </div>
        )}
      </>
    )}

    {semanticStories.length > 0 && (
      <section aria-label="Gợi ý cùng chủ đề" style="margin-top:28px;">
        <h3 style="margin:0 0 6px;">✨ Gợi ý cùng chủ đề</h3>
        <p class="muted" style="margin:0 0 14px;font-size:0.88rem;">
          Các truyện dưới đây chỉ là gợi ý gần nghĩa, không tính vào{' '}
          {totalStoriesCount.toLocaleString()} kết quả tìm kiếm ở trên.
        </p>
        <div class="grid grid-2 story-grid">
          {semanticStories.map((s) => (
            <StoryCard story={s} aiMatched eagerCover />
          ))}
        </div>
      </section>
    )}
  </Layout>
  );
};

export const RankingPage: FC<{
  user: SessionUser | null;
  board: RankingBoardType;
  period: RankingPeriodType;
  workType: 'all' | 'original' | 'translated' | 'convert';
  audience: 'all' | 'male' | 'female';
  category?: string;
  status?: string;
  categories?: CategoryItem[];
  stories: RankedStoryItem[];
  topNominatedPreview?: RankedStoryItem[];
  topRatedPreview: RankedStoryItem[];
  topBookmarkedPreview: RankedStoryItem[];
  nominationStatus?: UserNominationStatus | null;
  unreadNotifications?: number;
}> = ({
  user,
  board,
  period,
  workType,
  audience,
  category = '',
  status = '',
  categories = [],
  stories,
  topNominatedPreview = [],
  topRatedPreview,
  topBookmarkedPreview,
  nominationStatus = null,
  unreadNotifications = 0,
}) => {
  const buildRankHref = (patch: {
    board?: RankingBoardType;
    period?: RankingPeriodType;
    workType?: 'all' | 'original' | 'translated' | 'convert';
    audience?: 'all' | 'male' | 'female';
    category?: string;
    status?: string;
  }) => {
    const nextBoard = patch.board || board;
    const nextPeriod = patch.period || period;
    const nextType = patch.workType || workType;
    const nextAud = patch.audience || audience;
    const nextCategory = patch.category !== undefined ? patch.category : category;
    const nextStatus = patch.status !== undefined ? patch.status : status;
    const params = new URLSearchParams();
    if (nextBoard !== 'views') params.set('board', nextBoard);
    if ((nextBoard === 'views' || nextBoard === 'nominations') && nextPeriod !== 'day') {
      params.set('period', nextPeriod);
    }
    if (nextAud !== 'all') params.set('audience', nextAud);
    if (nextType !== 'all') params.set('work_type', nextType);
    if (nextCategory) params.set('category', nextCategory);
    if (nextStatus) params.set('status', nextStatus);
    const qs = params.toString();
    return qs ? `/ranking?${qs}` : '/ranking';
  };

  const boardTitles: Record<RankingBoardType, { title: string; subtitle: string }> = {
    views: {
      title: '🔥 Bảng Xếp Hạng Thịnh Hành & Lượt Đọc',
      subtitle: 'Xếp hạng theo lượt đọc hợp lệ, thời lượng đọc thực tế và mức độ quan tâm của độc giả.',
    },
    nominations: {
      title: '🎫 Bảng Xếp Hạng Phiếu Đề Cử',
      subtitle: 'Xếp hạng những bộ truyện được độc giả bình chọn bằng Phiếu Đề Cử miễn phí nhiều nhất.',
    },
    rating: {
      title: '⭐ Top Đánh Giá Cao Nhất',
      subtitle: 'Những tác phẩm nhận điểm đánh giá sao và nhận xét tích cực nhất từ cộng đồng.',
    },
    bookmarks: {
      title: '🔖 Top Tủ Sách (Lưu Nhiều Nhất)',
      subtitle: 'Những bộ truyện được độc giả cất giữ vào Tủ sách và theo dõi chương mới nhiều nhất.',
    },
    kudos: {
      title: '❤ Top Yêu Thích',
      subtitle: 'Những tác phẩm nhận được nhiều lượt thả tim yêu thích nhất.',
    },
  };

  const curBoardMeta = boardTitles[board] || boardTitles.views;

  return (
    <Layout title="Bảng Xếp Hạng" user={user} activePath="/ranking" unreadNotifications={unreadNotifications} description="Bảng xếp hạng truyện theo lượt đọc, đề cử, đánh giá và tủ sách." canonicalUrl="https://thegioimoiomninovel.id.vn/ranking" jsonLd={breadcrumbJsonLd(undefined, [{ name: 'Trang chủ', path: '/' }, { name: 'Bảng xếp hạng', path: '/ranking' }])}>
      <div class="section-head">
        <div>
          <h2 style="margin:0;">🏆 Bảng Xếp Hạng Thế Giới Mới</h2>
          <p class="muted" style="margin:4px 0 0;font-size:0.88rem;">{curBoardMeta.subtitle}</p>
        </div>
        <a href="/browse" class="btn btn-sm">📚 Tìm trong Kho Truyện →</a>
      </div>

      <div
        class="card"
        style="padding:13px 16px;margin-bottom:14px;border-color:var(--border-strong);background:radial-gradient(circle at 92% 20%, var(--glow), transparent 52%), var(--surface);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;"
      >
        <div style="flex:1;min-width:240px;">
          <strong style="display:block;font-size:0.95rem;color:var(--accent);margin-bottom:2px;">
            🎫 Cơ chế nhận Phiếu Đề Cử miễn phí mỗi ngày (Tích lũy cộng dồn)
          </strong>
          <span class="muted" style="font-size:0.82rem;">
            Đăng nhập nhận <strong>+1 phiếu/ngày</strong> · Đọc hợp lệ mỗi <strong>20 chương</strong> nhận{' '}
            <strong>+1 phiếu</strong> (tối đa <strong>+2 phiếu/ngày</strong> từ việc đọc). Dùng phiếu để đề cử truyện bất kỳ!
          </span>
        </div>

        {user && nominationStatus ? (
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="pill pill-fandom" style="font-size:0.82rem;padding:5px 11px;">
              🎫 Ví của bạn: <strong>{nominationStatus.balance}</strong> phiếu
            </span>
            <span
              class="pill"
              style={
                nominationStatus.loginTicketGranted
                  ? 'border-color:var(--success);color:var(--success);'
                  : ''
              }
            >
              {nominationStatus.loginTicketGranted ? '✓ Đăng nhập: +1/1' : 'Đăng nhập: 0/1'}
            </span>
            <span class="pill" style="border-color:var(--accent-2);color:var(--accent-2);">
              📖 Đọc hôm nay: {nominationStatus.validChaptersToday}/
              {nominationStatus.chaptersPerTicket * nominationStatus.maxReadTicketsPerDay} chương (+
              {nominationStatus.readTicketsToday}/{nominationStatus.maxReadTicketsPerDay} phiếu)
            </span>
            <a href="/profile#nomination-wallet" class="btn btn-sm">
              Lịch sử phiếu →
            </a>
          </div>
        ) : (
          <a href="/auth" class="btn btn-primary btn-sm">
            Đăng nhập nhận +1 Phiếu Đề Cử ngay
          </a>
        )}
      </div>

      <div class="card" style="padding:14px 16px;margin-bottom:18px;display:grid;gap:12px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <a
            href={buildRankHref({ board: 'views' })}
            class={`btn btn-sm ${board === 'views' ? 'btn-primary' : ''}`}
          >
            🔥 Top Đọc Nhiều
          </a>
          <a
            href={buildRankHref({ board: 'nominations' })}
            class={`btn btn-sm ${board === 'nominations' ? 'btn-primary' : ''}`}
          >
            🎫 Top Đề Cử
          </a>
          <a
            href={buildRankHref({ board: 'rating' })}
            class={`btn btn-sm ${board === 'rating' ? 'btn-primary' : ''}`}
          >
            ⭐ Top Đánh Giá
          </a>
          <a
            href={buildRankHref({ board: 'bookmarks' })}
            class={`btn btn-sm ${board === 'bookmarks' ? 'btn-primary' : ''}`}
          >
            🔖 Top Tủ Sách
          </a>
          <a
            href={buildRankHref({ board: 'kudos' })}
            class={`btn btn-sm ${board === 'kudos' ? 'btn-primary' : ''}`}
          >
            ❤ Top Yêu Thích
          </a>
        </div>

        <div class="bxh-controls" style="margin-bottom:0;">
          {(board === 'views' || board === 'nominations') && (
            <div class="bxh-pill-group" role="tablist" aria-label="Thời gian xếp hạng">
              <a href={buildRankHref({ period: 'hour' })} class={`bxh-tab ${period === 'hour' ? 'active' : ''}`}>🕐 1 giờ</a>
              <a href={buildRankHref({ period: 'day' })} class={`bxh-tab ${period === 'day' ? 'active' : ''}`}>📅 24 giờ</a>
              <a href={buildRankHref({ period: 'week' })} class={`bxh-tab ${period === 'week' ? 'active' : ''}`}>📆 Theo Tuần</a>
              <a href={buildRankHref({ period: 'month' })} class={`bxh-tab ${period === 'month' ? 'active' : ''}`}>🗓 Theo Tháng</a>
              <a href={buildRankHref({ period: 'all' })} class={`bxh-tab ${period === 'all' ? 'active' : ''}`}>♾ Toàn thời gian</a>
            </div>
          )}

          <div class="bxh-pill-group" role="tablist" aria-label="Phân nhánh độc giả">
            <a href={buildRankHref({ audience: 'all' })} class={`bxh-tab ${audience === 'all' ? 'active' : ''}`}>Tất cả</a>
            <a href={buildRankHref({ audience: 'male' })} class={`bxh-tab ${audience === 'male' ? 'active' : ''}`}>♂ Truyện Nam</a>
            <a href={buildRankHref({ audience: 'female' })} class={`bxh-tab ${audience === 'female' ? 'active' : ''}`}>♀ Truyện Nữ</a>
          </div>

          <div class="bxh-pill-group" role="tablist" aria-label="Loại tác phẩm">
            <a href={buildRankHref({ workType: 'all' })} class={`bxh-tab ${workType === 'all' ? 'active' : ''}`}>Tất cả loại</a>
            <a href={buildRankHref({ workType: 'original' })} class={`bxh-tab ${workType === 'original' ? 'active' : ''}`}>✍ Sáng tác</a>
            <a href={buildRankHref({ workType: 'translated' })} class={`bxh-tab ${workType === 'translated' ? 'active' : ''}`}>📖 Truyện Dịch</a>
            <a href={buildRankHref({ workType: 'convert' })} class={`bxh-tab ${workType === 'convert' ? 'active' : ''}`}>🔄 Convert</a>
          </div>
        </div>
      </div>

      <form method="get" action="/ranking" class="card" style="padding:12px 16px;margin-bottom:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:end;">
        {board !== 'views' && <input type="hidden" name="board" value={board} />}
        {(board === 'views' || board === 'nominations') && period !== 'day' && <input type="hidden" name="period" value={period} />}
        {audience !== 'all' && <input type="hidden" name="audience" value={audience} />}
        {workType !== 'all' && <input type="hidden" name="work_type" value={workType} />}
        <div style="flex:1;min-width:190px;">
          <label class="muted">Thể loại</label>
          <select name="category">
            <option value="">Tất cả thể loại</option>
            {categories.map((cat) => (
              <option value={cat.slug} selected={category === cat.slug}>{cat.name}</option>
            ))}
          </select>
        </div>
        <div style="flex:1;min-width:170px;">
          <label class="muted">Trạng thái</label>
          <select name="status">
            <option value="" selected={!status}>Tất cả trạng thái</option>
            <option value="ongoing" selected={status === 'ongoing'}>Đang ra</option>
            <option value="completed" selected={status === 'completed'}>Hoàn thành</option>
            <option value="hiatus" selected={status === 'hiatus'}>Tạm ngưng</option>
            <option value="oneshot" selected={status === 'oneshot'}>Truyện ngắn</option>
          </select>
        </div>
        <button type="submit" class="btn btn-primary" style="min-height:44px;">Áp dụng</button>
        {(category || status) && <a href={buildRankHref({ category: '', status: '' })} class="btn" style="min-height:44px;">Xóa lọc</a>}
        <p class="muted" style="flex-basis:100%;margin:0;font-size:0.8rem;">
          Cách tính: bảng theo kỳ chỉ gồm truyện có lượt đọc/phiếu thật trong kỳ; bảng đánh giá dùng điểm Bayesian để truyện ít review không dễ đứng đầu; truyện metric 0 không được lấp vào bảng.
        </p>
      </form>

      <section style="margin-bottom:24px;">
        <div class="section-head" style="margin-top:0;">
          <h3>{curBoardMeta.title} (Top {stories.length})</h3>
        </div>

        {stories.length === 0 ? (
          <div class="card muted">Chưa có tác phẩm nào phù hợp với bộ lọc xếp hạng hiện tại.</div>
        ) : (
          <div class="grid">
            {stories.map((s, idx) => {
              const rankCls = idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : '';
              const ratingScore = s.rating_avg ? Number(s.rating_avg) : 0;
              return (
                <article class="card card-hover" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:14px 16px;">
                  <strong
                    class={`rank-num ${rankCls}`}
                    style="width:34px;height:34px;font-size:1rem;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;"
                  >
                    {idx + 1}
                  </strong>

                  <a href={`/story/${s.slug}`} class="story-cover-wrap" style="width:68px;height:96px;">
                    {s.cover_url ? (
                      <img src={s.cover_url} alt={`Bìa truyện ${s.title}`} class="story-cover" width="360" height="540" loading="lazy" />
                    ) : (
                      <div class="story-cover" style="font-size:1.15rem;">
                        <span>{s.title.slice(0, 2).toUpperCase()}</span>
                      </div>
                    )}
                  </a>

                  <div style="flex:1;min-width:220px;">
                    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
                      <span class={`pill ${formatWorkTypePillClass(s.work_type)}`}>
                        {formatWorkTypeBadgeVi(s.work_type)}
                      </span>
                      <span class="pill" style={formatAudiencePillStyle(s.audience)}>
                        {formatAudienceBadgeVi(s.audience)}
                      </span>
                      {s.category_name && (
                        <a href={`/browse?category=${s.category_slug}`} class="pill">
                          {s.category_name}
                        </a>
                      )}
                      <span class="pill">{formatStoryStatusVi(s.status)}</span>
                    </div>

                    <h3 style="margin:2px 0 4px;font-size:1.06rem;">
                      <a href={`/story/${s.slug}`}>{s.title}</a>
                    </h3>

                    <p
                      class="muted"
                      style="margin:0 0 6px;font-size:0.84rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;"
                    >
                      {s.summary || 'Chưa có tóm tắt.'}
                    </p>

                    <div class="meta-row" style="font-size:0.79rem;">
                      <span>✍ {formatStoryCreatorLineVi(s)}</span>
                      {s.chapter_count > 0 && <span>📖 {s.chapter_count.toLocaleString()} chương</span>}
                      {s.views > 0 && <span>👁 {s.views.toLocaleString()} đọc</span>}
                      {(s.nominations_count || 0) > 0 && (
                        <span>🎫 {(s.nominations_count || 0).toLocaleString()} đề cử</span>
                      )}
                      {s.bookmarks_count > 0 && <span>🔖 {s.bookmarks_count.toLocaleString()} tủ sách</span>}
                      {s.kudos_count > 0 && <span>❤ {s.kudos_count.toLocaleString()} thích</span>}
                      {ratingScore > 0 && (s.review_count || 0) > 0 && (
                        <span>★ {ratingScore.toFixed(1)} ({s.review_count} đánh giá)</span>
                      )}
                    </div>
                  </div>

                  <div
                    style="padding:10px 14px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border-strong);text-align:center;min-width:136px;"
                  >
                    {board === 'nominations' ? (
                      <>
                        <strong style="display:block;font-size:1.22rem;color:var(--accent);">
                          🎫{' '}
                          {period !== 'all'
                            ? (s.period_nominations || 0).toLocaleString()
                            : (s.nominations_count || 0).toLocaleString()}
                        </strong>
                        <span class="muted" style="font-size:0.74rem;">
                          {period !== 'all'
                            ? `phiếu trong kỳ · tổng ${(s.nominations_count || 0).toLocaleString()}`
                            : 'tổng phiếu đề cử'}
                        </span>
                      </>
                    ) : board === 'rating' ? (
                      <>
                        <strong style="display:block;font-size:1.22rem;color:#fbbf24;">
                          ★ {ratingScore > 0 ? ratingScore.toFixed(1) : '—'}
                        </strong>
                        <span class="muted" style="font-size:0.74rem;">
                          {s.review_count || 0} đánh giá · {s.kudos_count} thích
                        </span>
                      </>
                    ) : board === 'bookmarks' ? (
                      <>
                        <strong style="display:block;font-size:1.22rem;color:var(--accent);">
                          🔖 {s.bookmarks_count.toLocaleString()}
                        </strong>
                        <span class="muted" style="font-size:0.74rem;">
                          lưu tủ sách · {s.follows_count} theo dõi
                        </span>
                      </>
                    ) : board === 'kudos' ? (
                      <>
                        <strong style="display:block;font-size:1.22rem;color:#f472b6;">
                          ❤ {s.kudos_count.toLocaleString()}
                        </strong>
                        <span class="muted" style="font-size:0.74rem;">lượt yêu thích</span>
                      </>
                    ) : (
                      <>
                        <strong style="display:block;font-size:1.22rem;color:var(--accent);">
                          👁 {s.views.toLocaleString()}
                        </strong>
                        <span class="muted" style="font-size:0.74rem;">
                          {period !== 'all' && typeof s.period_views === 'number' && s.period_views > 0
                            ? `+${s.period_views.toLocaleString()} trong kỳ`
                            : `${s.chapter_count} chương`}
                        </span>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div class="grid grid-3">
        <section class="card">
          <div class="section-head" style="margin-top:0;">
            <h3 style="margin:0;font-size:1.02rem;">🎫 Top Đề Cử Tuần</h3>
            <a href={buildRankHref({ board: 'nominations', period: 'week' })} class="muted" style="font-size:0.82rem;">
              Xem Top 20 →
            </a>
          </div>
          {topNominatedPreview.length === 0 ? (
            <p class="muted" style="margin:0;">Chưa có dữ liệu đề cử.</p>
          ) : (
            topNominatedPreview.map((s, idx) => (
              <div class="rank-item">
                <strong class={`rank-num ${idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : ''}`}>
                  {idx + 1}
                </strong>
                <div style="flex:1;min-width:0;">
                  <a href={`/story/${s.slug}`} style="font-weight:700;display:block;">
                    {s.title}
                  </a>
                  <div class="muted" style="font-size:0.78rem;">
                    {formatStoryCreatorLineVi(s)} · tổng {(s.nominations_count || 0).toLocaleString()} đề cử
                  </div>
                </div>
                <span class="pill pill-fandom">
                  🎫 {(s.period_nominations ?? s.nominations_count ?? 0).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </section>

        <section class="card">
          <div class="section-head" style="margin-top:0;">
            <h3 style="margin:0;font-size:1.02rem;">⭐ Top Đánh Giá Cao</h3>
            <a href={buildRankHref({ board: 'rating' })} class="muted" style="font-size:0.82rem;">
              Xem Top 20 →
            </a>
          </div>
          {topRatedPreview.length === 0 ? (
            <p class="muted" style="margin:0;">Chưa có dữ liệu đánh giá.</p>
          ) : (
            topRatedPreview.map((s, idx) => (
              <div class="rank-item">
                <strong class={`rank-num ${idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : ''}`}>
                  {idx + 1}
                </strong>
                <div style="flex:1;min-width:0;">
                  <a href={`/story/${s.slug}`} style="font-weight:700;display:block;">
                    {s.title}
                  </a>
                  <div class="muted" style="font-size:0.78rem;">
                    {formatStoryCreatorLineVi(s)} · {s.review_count || 0} nhận xét{s.views > 0 ? ` · ${s.views.toLocaleString()} lượt đọc` : ''}
                  </div>
                </div>
                <span class="pill pill-warning">
                  ★ {s.rating_avg ? Number(s.rating_avg).toFixed(1) : '—'}
                </span>
              </div>
            ))
          )}
        </section>

        <section class="card">
          <div class="section-head" style="margin-top:0;">
            <h3 style="margin:0;font-size:1.02rem;">🔖 Top Tủ Sách</h3>
            <a href={buildRankHref({ board: 'bookmarks' })} class="muted" style="font-size:0.82rem;">
              Xem Top 20 →
            </a>
          </div>
          {topBookmarkedPreview.length === 0 ? (
            <p class="muted" style="margin:0;">Chưa có dữ liệu lưu tủ sách.</p>
          ) : (
            topBookmarkedPreview.map((s, idx) => (
              <div class="rank-item">
                <strong class={`rank-num ${idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : ''}`}>
                  {idx + 1}
                </strong>
                <div style="flex:1;min-width:0;">
                  <a href={`/story/${s.slug}`} style="font-weight:700;display:block;">
                    {s.title}
                  </a>
                  <div class="muted" style="font-size:0.78rem;">
                    {formatStoryCreatorLineVi(s)}{s.follows_count > 0 ? ` · ${s.follows_count} theo dõi` : ''} · {s.chapter_count} chương
                  </div>
                </div>
                <span class="pill pill-fandom">🔖 {s.bookmarks_count}</span>
              </div>
            ))
          )}
        </section>
      </div>
    </Layout>
  );
};

export const StoryDetailPage: FC<{
  user: SessionUser | null;
  unreadNotifications?: number;
  story: StoryRow;
  tags: TagRow[];
  chapters: ChapterRow[];
  chapterPagination?: import('../lib/novel-service').PaginatedChaptersResult;
  readChapterIds: Set<string>;
  lastReadChapterNum: number | null;
  lastReadScrollPercent?: number;
  lastReadParagraphIndex?: number | null;
  activeTab?: 'intro' | 'toc' | 'reviews' | 'comments';
  storyComments?: CommentRow[];
  storyCommentPage?: CommentPage;
  reviewEligibility?: ReviewEligibility | null;
  storyCategories?: Array<{ id: string; slug: string; name: string }>;
  relatedStories?: { story: StoryRow; reason: string }[];
  isFollowing: boolean;
  isBookmarked: boolean;
  hasKudos: boolean;
  reviews: ReviewRow[];
  seriesList: (SeriesRow & { position: number })[];
  coauthors: { id: string; display_name: string; username?: string }[];
  userCollections: CollectionRow[];
  storyCollectionIds?: Set<string>;
  similarStories?: StoryRow[];
  recentNominations?: StoryNominationEventItem[];
  nominationStatus?: UserNominationStatus | null;
  canManageChapters?: boolean;
  canDeleteStory?: boolean;
  message?: string;
  error?: string;
}> = ({
  user,
  unreadNotifications = 0,
  story,
  tags,
  chapters,
  chapterPagination,
  readChapterIds,
  lastReadChapterNum,
  lastReadScrollPercent = 0,
  lastReadParagraphIndex = null,
  activeTab = 'intro',
  storyComments = [],
  storyCommentPage,
  reviewEligibility = null,
  storyCategories = [],
  relatedStories = [],
  isFollowing,
  isBookmarked,
  hasKudos,
  reviews,
  seriesList,
  coauthors,
  userCollections,
  storyCollectionIds = new Set<string>(),
  similarStories = [],
  recentNominations = [],
  nominationStatus = null,
  canManageChapters = false,
  canDeleteStory = false,
  message,
  error,
}) => {
  const totalChapters = chapterPagination ? chapterPagination.totalChapters : chapters.length;
  const coinGate = chapterPagination?.coinGate || null;
  const chapterGateBadge = (ch: ChapterRow): string | null => {
    if (!coinGate?.isExclusiveOriginal || !ch.is_published) return null;
    if (ch.chapter_number <= 10) return null; // free sample 1-10
    const lockFrom = Math.floor(Number(coinGate.coinLockFromChapter) || 0);
    if (lockFrom > 0 && ch.chapter_number >= lockFrom) return '🪙 Khóa xu';
    const days = Math.floor(Number(coinGate.earlyAccessDays) || 0);
    const fromMs = coinGate.earlyAccessFrom ? Date.parse(String(coinGate.earlyAccessFrom).replace(' ', 'T') + (String(coinGate.earlyAccessFrom).endsWith('Z') ? '' : 'Z')) : NaN;
    const pubMs = ch.published_at ? Date.parse(String(ch.published_at).replace(' ', 'T') + (String(ch.published_at).endsWith('Z') ? '' : 'Z')) : NaN;
    if (days > 0 && Number.isFinite(pubMs) && (!Number.isFinite(fromMs) || pubMs > fromMs) && Date.now() < pubMs + days * 86400000) {
      return '👑 Đọc sớm VIP';
    }
    return null;
  };
  const filteredChaptersCount = chapterPagination ? chapterPagination.filteredCount : chapters.length;
  const tocPage = chapterPagination ? chapterPagination.page : 1;
  const tocPageSize = chapterPagination ? chapterPagination.pageSize : 100;
  const tocTotalPages = chapterPagination ? chapterPagination.totalPages : 1;
  const tocSort = chapterPagination ? chapterPagination.sort : 'asc';
  const tocQ = chapterPagination ? chapterPagination.q : '';
  const firstChapterNum = chapterPagination
    ? chapterPagination.firstChapterNum
    : chapters[0]?.chapter_number || 1;
  const tocAccess = chapterPagination ? chapterPagination.access : 'all';
  const latestChapters = chapterPagination ? chapterPagination.latestChapters : chapters.slice(-5).reverse();
  const lastChapterNum = chapterPagination ? chapterPagination.lastChapterNum : totalChapters;
  const overallProgressPercent =
    lastReadChapterNum && totalChapters > 0
      ? Math.max(0, Math.min(100, (((lastReadChapterNum - 1) + Math.max(0, Math.min(100, lastReadScrollPercent)) / 100) / totalChapters) * 100))
      : 0;
  const reviewDistribution = [5, 4, 3, 2, 1].map((score) => ({
    score,
    count: reviews.filter((r) => Number(r.rating_score) === score).length,
  }));
  const reviewAverage = reviews.length
    ? reviews.reduce((sum, r) => sum + Number(r.rating_score || 0), 0) / reviews.length
    : 0;
  const reviewBayesian = reviews.length ? (reviewAverage * reviews.length + 3.5 * 5) / (reviews.length + 5) : 0;
  const topStoryComments = storyComments.filter((c) => !c.parent_id);
  const storyCommentReplies = new Map<string, CommentRow[]>();
  for (const c of storyComments) {
    if (c.parent_id) {
      const arr = storyCommentReplies.get(c.parent_id) || [];
      arr.push(c);
      storyCommentReplies.set(c.parent_id, arr);
    }
  }

  const buildTocUrl = (
    p: number,
    overrides?: { sort?: 'asc' | 'desc'; q?: string; access?: string; focus?: number }
  ) => {
    const sp = new URLSearchParams();
    sp.set('tab', 'toc');
    const s = overrides?.sort ?? tocSort;
    const qVal = overrides?.q ?? tocQ;
    const accessVal = overrides?.access ?? tocAccess;
    if (p > 1) sp.set('page', String(p));
    if (s === 'desc') sp.set('sort', 'desc');
    if (qVal) sp.set('q', qVal);
    if (accessVal && accessVal !== 'all') sp.set('access', accessVal);
    if (overrides?.focus) sp.set('focus', String(overrides.focus));
    return `/story/${story.slug}?${sp.toString()}#story-toc`;
  };

  const tocWindowPages: (number | 'ellipsis')[] = (() => {
    if (tocTotalPages <= 9) return Array.from({ length: tocTotalPages }, (_, i) => i + 1);
    const s = new Set<number>([1, tocTotalPages]);
    for (let p = Math.max(1, tocPage - 2); p <= Math.min(tocTotalPages, tocPage + 2); p++) s.add(p);
    const arr = Array.from(s).sort((a, b) => a - b);
    const out: (number | 'ellipsis')[] = [];
    for (let i = 0; i < arr.length; i++) {
      if (i > 0 && arr[i] - arr[i - 1] > 1) out.push('ellipsis');
      out.push(arr[i]);
    }
    return out;
  })();

  const ownReview = user ? reviews.find((review) => review.user_id === user.id) : undefined;
  return (
  <Layout
    title={story.seo_title || story.title}
    user={user}
    unreadNotifications={unreadNotifications}
    description={story.seo_description || story.summary}
    canonicalUrl={`https://thegioimoiomninovel.id.vn/story/${story.slug}`}
    ogImage={story.cover_url}
    ogType="book"
    preloadImage={story.cover_url}
    noIndex={Boolean(!story.is_published || (story.moderation_status && story.moderation_status !== 'visible'))}
    jsonLd={[
      storyJsonLd(undefined, story, tags),
      breadcrumbJsonLd(undefined, [
        { name: 'Trang chủ', path: '/' },
        ...(story.category_name && story.category_slug ? [{ name: story.category_name, path: `/browse?category=${story.category_slug}` }] : []),
        { name: story.title, path: `/story/${story.slug}` },
      ]),
    ]}
  >
    <nav aria-label="Đường dẫn" class="muted" style="margin:14px 0 10px;font-size:0.86rem;">
      <a href="/">Trang chủ</a>{' / '}
      {story.category_name && story.category_slug ? <><a href={`/browse?category=${story.category_slug}`}>{story.category_name}</a>{' / '}</> : null}
      <span aria-current="page">{story.title}</span>
    </nav>
    {message && (
      <div class="card" style="margin-top:16px;border-color:var(--success);">
        ✓ {message}
      </div>
    )}
    {error && (
      <div class="card" style="margin-top:16px;border-color:var(--danger);color:var(--danger);">
        {error}
      </div>
    )}
    <section class="story-banner">
      <div style="display:flex;gap:26px;flex-wrap:wrap;align-items:flex-start;">
        <div class="story-cover-wrap detail-cover-wrap" style="width:185px;height:265px;">
          {story.cover_url ? (
            <img {...coverImageAttrs(story.cover_url, true)!} alt={`Bìa truyện ${story.title}`} class="story-cover" />
          ) : (
            <div
              class="story-cover story-cover-placeholder"
              style={`background:linear-gradient(145deg,hsl(${storyCoverHue(story)} 58% 34%),hsl(${(storyCoverHue(story) + 48) % 360} 62% 18%));`}
              role="img"
              aria-label={`Bìa truyện ${story.title}`}
            >
              <span class="story-cover-placeholder-title">{story.title}</span>
              <span class="story-cover-sub">{story.category_name || 'THẾ GIỚI MỚI'}</span>
            </div>
          )}
        </div>

        <div style="flex:1;min-width:260px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <span class={`pill ${formatWorkTypePillClass(story.work_type)}`}>
              {formatWorkTypeBadgeVi(story.work_type)}
            </span>
            <span class="pill" style={formatAudiencePillStyle(story.audience)}>
              {formatAudienceBadgeVi(story.audience)}
            </span>
            <span class={`pill pill-rating-${story.rating}`}>Độ tuổi: {formatRatingShortVi(story.rating)}</span>
            <span class="pill">Trạng thái: {formatStoryStatusVi(story.status)}</span>
            {storyCategories.length ? storyCategories.map((category) => <a href={`/browse?category=${category.slug}`} class="pill pill-fandom">{category.name}</a>) : story.category_name && (story.category_slug ? <a href={`/browse?category=${story.category_slug}`} class="pill pill-fandom">{story.category_name}</a> : <span class="pill pill-fandom">{story.category_name}</span>)}
          </div>
          <h1 style="margin:0 0 6px;font-size:clamp(1.5rem,2.6vw,2.1rem);">{story.title}</h1>
          <div class="muted" style="margin-bottom:10px;">
            {story.original_author && (
              <>
                Tác giả gốc: <strong style="color:var(--text);">{story.original_author}</strong>
                {' · '}
              </>
            )}
            {story.work_type === 'original' && !story.original_author ? 'Tác giả: ' : 'Người đăng: '}
            {story.author_username ? (
              <a href={`/u/${story.author_username}`} style="font-weight:700;color:var(--accent);">
                {story.author_name}
              </a>
            ) : (
              <strong style="color:var(--text);">{story.author_name}</strong>
            )}
            {coauthors.length > 0 && ` · Đồng tác giả: ${coauthors.map((c) => c.display_name).join(', ')}`}
          </div>
          <div class="stat-strip">
            <div class="stat-tile"><strong>{story.chapter_count.toLocaleString()}</strong><span>Chương</span></div>
            {story.word_count > 0 && (
              <div class="stat-tile"><strong>{story.word_count.toLocaleString()}</strong><span>Số từ</span></div>
            )}
            {story.views > 0 && (
              <div class="stat-tile"><strong>{story.views.toLocaleString()}</strong><span>Lượt đọc</span></div>
            )}
            {(story.nominations_count || 0) > 0 && (
              <div class="stat-tile">
                <strong id="stat-nominations-val">{(story.nominations_count || 0).toLocaleString()}</strong>
                <span>Phiếu đề cử</span>
              </div>
            )}
            {story.kudos_count > 0 && (
              <div class="stat-tile"><strong>{story.kudos_count.toLocaleString()}</strong><span>Yêu thích</span></div>
            )}
            {story.follows_count > 0 && (
              <div class="stat-tile"><strong>{story.follows_count.toLocaleString()}</strong><span>Theo dõi</span></div>
            )}
            {story.bookmarks_count > 0 && (
              <div class="stat-tile"><strong>{story.bookmarks_count.toLocaleString()}</strong><span>Tủ sách</span></div>
            )}
            {reviews.length > 0 && (
              <div class="stat-tile">
                <strong>★ {reviewAverage.toFixed(1)}</strong>
                <span>Đánh giá ({reviews.length})</span>
              </div>
            )}
            {(story.last_chapter_at || story.updated_at) && (
              <div class="stat-tile">
                <strong style="font-size:0.92rem;">{formatRelativeTimeVi(story.last_chapter_at || story.updated_at)}</strong>
                <span>Cập nhật</span>
              </div>
            )}
          </div>
          {seriesList.length > 0 && (
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
              {seriesList.map((se) => (
                <a href={`/series/${se.slug}`} class="pill pill-fandom">
                  📚 Bộ truyện: {se.title} (Phần {se.position})
                </a>
              ))}
            </div>
          )}
          <p class="detail-summary" style="margin:0 0 14px;white-space:pre-line;">{story.summary}</p>

          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px;">
            {tags
              .filter((t) => {
                const catSlugs = new Set([
                  ...(storyCategories || []).map((c) => c.slug),
                  ...(story.category_slug ? [story.category_slug] : []),
                ]);
                const catNames = new Set([
                  ...(storyCategories || []).map((c) => c.name),
                  ...(story.category_name ? [story.category_name] : []),
                ]);
                return !catSlugs.has(t.slug) && !catNames.has(t.name);
              })
              .map((t) => (
              <a href={`/browse?tag=${t.slug}`} class={`pill pill-${t.tag_type}`}>
                {formatTagTypeVi(t.tag_type)}: {t.name}
              </a>
            ))}
          </div>

          {story.work_type === 'original' && Number(story.is_exclusive_original) === 1 && (
            <div
              class="card"
              style="margin-bottom:16px;padding:14px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:space-between;border-color:var(--accent);"
              aria-label="Truyện gốc độc quyền: đọc chương 1 và VIP đọc sớm"
            >
              <p style="margin:0;line-height:1.65;max-width:620px;">
                <strong>★ Truyện gốc độc quyền của Thế Giới Mới.</strong>{' '}
                <span class="muted">
                  Đọc miễn phí 10 chương đầu; từ chương 11, chương mới VIP đọc ngay khi đăng, độc giả thường chờ 3 ngày
                  hoặc mở khóa bằng xu để đọc vĩnh viễn.
                </span>
              </p>
              <span style="display:inline-flex;gap:8px;flex-wrap:wrap;">
                <a
                  href={`/vip?utm_source=web&utm_medium=story&utm_campaign=vip-doc-som-${story.slug}`}
                  class="btn btn-sm"
                >
                  👑 VIP đọc sớm từ 29.000đ
                </a>
                <a
                  href={`/xu?utm_source=web&utm_medium=story&utm_campaign=nap-xu-${story.slug}`}
                  class="btn btn-sm"
                >
                  🪙 Nạp xu mở chương
                </a>
              </span>
            </div>
          )}

          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
            {totalChapters > 0 && (
              <>
                <a
                  href={`/story/${story.slug}/chapter/${lastReadChapterNum || firstChapterNum}${lastReadChapterNum ? '?resume=1' : ''}`}
                  class="btn btn-primary"
                >
                  {lastReadChapterNum
                    ? `Đọc tiếp Chương ${lastReadChapterNum}${overallProgressPercent > 0 ? ` · ${overallProgressPercent.toFixed(1)}%` : ''}`
                    : `Đọc từ Chương ${firstChapterNum}`}
                </a>
                <a
                  href={`/story/${story.slug}/chapter/${lastReadChapterNum || firstChapterNum}?autoplay_tts=1`}
                  class="btn"
                  style="border-color:var(--accent);color:var(--accent);"
                  title={
                    lastReadChapterNum
                      ? `Mở Chương ${lastReadChapterNum} và tự động phát giọng đọc`
                      : 'Mở Chương 1 và tự động phát giọng đọc'
                  }
                >
                  🔊 {lastReadChapterNum ? `Nghe ngay (C.${lastReadChapterNum})` : 'Nghe ngay'}
                </a>
              </>
            )}
            <button type="button" class="btn" onclick="shareStoryDetail()">
              ↗ Chia sẻ
            </button>
            <button
              type="button"
              id="btn-open-nominate"
              class="btn"
              style="border-color:var(--accent);color:var(--accent);font-weight:700;"
              onclick="const box=document.getElementById('story-nominate-box');if(box){box.style.display=box.style.display==='none'?'block':'none';}"
            >
              🎫 Đề cử (<span id="btn-nominate-cnt">{story.nominations_count || 0}</span>)
            </button>
            <button
              type="button"
              id="btn-kudos"
              class="btn"
              onclick={`toggleAction('/api/stories/${story.id}/kudos', 'btn-kudos', '❤ Yêu thích')`}
            >
              {hasKudos ? '❤ Đã thích' : '❤ Yêu thích'} ({story.kudos_count})
            </button>
            {user ? (
              <>
                <button
                  type="button"
                  id="btn-follow"
                  class="btn"
                  onclick={`toggleAction('/api/stories/${story.id}/follow', 'btn-follow', '🔔 Theo dõi')`}
                >
                  {isFollowing ? '🔔 Đang theo dõi' : '🔔 Theo dõi'} ({story.follows_count})
                </button>
                <button
                  type="button"
                  id="btn-bookmark"
                  class="btn"
                  onclick={`toggleAction('/api/stories/${story.id}/bookmark', 'btn-bookmark', '🔖 Tủ sách')`}
                >
                  {isBookmarked ? '🔖 Đã lưu Tủ sách' : '🔖 Lưu Tủ sách'} ({story.bookmarks_count})
                </button>
                <button
                  type="button"
                  class="btn"
                  onclick="const box=document.getElementById('story-collection-box');if(box){box.style.display=box.style.display==='none'?'block':'none';}"
                >
                  📚 {storyCollectionIds.size > 0 ? `Bộ sưu tập (${storyCollectionIds.size})` : '+ Bộ sưu tập'}
                </button>
              </>
            ) : (
              <a href="/auth" class="btn">Đăng nhập để Theo dõi & Lưu Tủ sách</a>
            )}
            {totalChapters > 0 && user && isAdminRole(user.role) && (
              <form action={`/api/stories/${story.slug}/export/epub`} method="get" style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;" title="Chỉ xuất chương bạn có quyền đọc; tối đa 200 chương mỗi lần">
                <label class="muted" style="font-size:0.82rem;">EPUB từ <input name="from" type="number" min="1" max={Math.max(1,totalChapters)} defaultValue="1" class="input" style="width:72px;min-height:34px;padding:5px 8px;" /></label>
                <label class="muted" style="font-size:0.82rem;">đến <input name="to" type="number" min="1" max={Math.max(1,totalChapters)} defaultValue={Math.min(totalChapters, 200)} class="input" style="width:72px;min-height:34px;padding:5px 8px;" /></label>
                <button type="submit" class="btn btn-sm">⬇ Tải EPUB</button>
              </form>
            )}
            {user && isAdminRole(user.role) && (
              <a href={`/api/stories/${story.slug}/export/html`} class="btn btn-sm" title="Tải bản HTML (Chỉ Quản trị viên)">
                ⬇ Tải HTML
              </a>
            )}
            {totalChapters > 0 && user && isAdminRole(user.role) && (
              <button
                type="button"
                id="btn-offline-pack"
                class="btn btn-sm"
                onclick={`downloadOfflineStoryPack('${story.slug}')`}
                title={
                  user && isAdminRole(user.role)
                    ? 'Tải tối đa 50 chương vào máy để đọc khi tắt mạng và tự cộng bù lượt đọc khi có mạng lại'
                    : 'Tải tối đa 50 chương vào máy để đọc khi không có mạng'
                }
              >
                📴 Tải đọc ngoại tuyến (50 chương)
              </button>
            )}
          </div>

          <div
            id="story-nominate-box"
            style="display:none;margin-top:14px;padding:14px 16px;border-radius:12px;border:1px solid var(--border-strong);background:radial-gradient(circle at 90% 10%, var(--glow), transparent 55%), var(--surface-2);"
          >
            <div
              id="nominations"
              style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;"
            >
              <strong style="font-size:0.95rem;color:var(--accent);">
                🎫 Bỏ Phiếu Đề Cử cho "{story.title}"
              </strong>
              <a href="/ranking?board=nominations" class="muted" style="font-size:0.8rem;text-decoration:underline;">
                🏆 Xem Top Đề Cử →
              </a>
            </div>

            {user && nominationStatus ? (
              <div style="display:grid;gap:10px;">
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:0.82rem;">
                  <span class="pill pill-fandom">
                    🎫 Phiếu khả dụng: <strong id="nom-user-balance">{nominationStatus.balance}</strong>
                  </span>
                  <span
                    class="pill"
                    style={
                      nominationStatus.loginTicketGranted
                        ? 'border-color:var(--success);color:var(--success);'
                        : ''
                    }
                  >
                    {nominationStatus.loginTicketGranted ? '✓ Đăng nhập hôm nay: +1/1' : 'Đăng nhập: 0/1'}
                  </span>
                  <span class="pill" style="border-color:var(--accent-2);color:var(--accent-2);">
                    📖 Đọc hợp lệ hôm nay: {nominationStatus.validChaptersToday}/
                    {nominationStatus.chaptersPerTicket * nominationStatus.maxReadTicketsPerDay} chương (+
                    {nominationStatus.readTicketsToday}/{nominationStatus.maxReadTicketsPerDay} phiếu)
                  </span>
                </div>

                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  <span class="muted" style="font-size:0.82rem;">Chọn nhanh số phiếu:</span>
                  {[1, 2, 3, 5].map((cnt) => (
                    <button
                      type="button"
                      class="btn btn-sm"
                      onclick={`var inp=document.getElementById('nom-ticket-input');if(inp)inp.value='${cnt}';`}
                    >
                      {cnt} phiếu
                    </button>
                  ))}
                  <button
                    type="button"
                    class="btn btn-sm"
                    onclick="var bal=Number((document.getElementById('nom-user-balance')||{}).textContent)||0;var inp=document.getElementById('nom-ticket-input');if(inp)inp.value=String(Math.max(1,bal));"
                  >
                    Tất cả
                  </button>
                </div>

                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <input
                    id="nom-ticket-input"
                    class="input"
                    type="number"
                    min={1}
                    max={500}
                    value="1"
                    style="width:105px;"
                    aria-label="Số lượng phiếu đề cử"
                  />
                  <input
                    id="nom-note-input"
                    class="input"
                    type="text"
                    maxlength={200}
                    placeholder="Lời nhắn cổ vũ tác giả (tùy chọn)..."
                    style="flex:1;min-width:210px;"
                  />
                  <button
                    type="button"
                    id="btn-submit-nominate"
                    class="btn btn-primary"
                    onclick={`submitStoryNomination('${story.id}')`}
                  >
                    🎫 Gửi Phiếu Đề Cử
                  </button>
                </div>
                <div id="nom-feedback-msg" style="font-size:0.83rem;display:none;" />
              </div>
            ) : (
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <span class="muted" style="font-size:0.85rem;">
                  Đăng nhập để nhận <strong>+1 Phiếu Đề Cử miễn phí/ngày</strong> và thêm tối đa{' '}
                  <strong>+2 phiếu/ngày</strong> khi đọc hợp lệ mỗi 20 chương!
                </span>
                <a href="/auth" class="btn btn-primary btn-sm">Đăng nhập để Đề cử</a>
              </div>
            )}

            <div style="margin-top:12px;padding-top:10px;border-top:1px dashed var(--border);">
              <div class="muted" style="font-size:0.79rem;margin-bottom:6px;">
                Độc giả đề cử gần đây:
              </div>
              <div id="story-recent-nominations" style="display:grid;gap:6px;">
                {recentNominations.length === 0 ? (
                  <div class="muted" style="font-size:0.82rem;">
                    Hãy là đạo hữu đầu tiên gửi Phiếu Đề Cử cho tác phẩm này!
                  </div>
                ) : (
                  recentNominations.map((ev) => (
                    <div
                      style="padding:6px 10px;border-radius:8px;background:var(--surface);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.82rem;"
                    >
                      <div style="min-width:0;flex:1;">
                        <strong>{ev.user_name}</strong>{' '}
                        <span class="pill pill-fandom" style="padding:1px 7px;font-size:0.72rem;">
                          +{ev.ticket_count} phiếu
                        </span>
                        {ev.note ? <span class="muted"> — “{ev.note}”</span> : null}
                      </div>
                      <span class="muted" style="font-size:0.73rem;">
                        {ev.created_at ? ev.created_at.slice(0, 16).replace('T', ' ') : ev.day_vn}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {user && (
            <div
              id="story-collection-box"
              style={`display:${storyCollectionIds.size > 0 ? 'block' : 'none'};margin-top:14px;padding:12px 14px;border-radius:12px;border:1px solid var(--border-strong);background:var(--surface-2);`}
            >
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                <strong style="font-size:0.88rem;color:var(--accent);">📚 Quản lý truyện trong Bộ Sưu Tập của bạn</strong>
                <a href="/collections" class="muted" style="font-size:0.8rem;text-decoration:underline;">Xem tất cả bộ sưu tập →</a>
              </div>

              {storyCollectionIds.size > 0 && (
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
                  <span class="muted" style="font-size:0.8rem;">Đã có trong:</span>
                  {userCollections
                    .filter((col) => storyCollectionIds.has(col.id))
                    .map((col) => (
                      <span class="pill pill-genre" style="gap:6px;">
                        <a href={`/collections/${col.slug}`}>✓ {col.title}</a>
                        <form action={`/api/collections/${col.id}/items/remove`} method="post" style="margin:0;display:inline;">
                          <input type="hidden" name="story_id" value={story.id} />
                          <input type="hidden" name="redirect_to" value={`/story/${story.slug}`} />
                          <button
                            type="submit"
                            title="Gỡ khỏi bộ sưu tập này"
                            style="border:none;background:transparent;color:inherit;cursor:pointer;padding:0 2px;font-weight:800;"
                          >
                            ×
                          </button>
                        </form>
                      </span>
                    ))}
                </div>
              )}

              {userCollections.length > 0 && (
                <form
                  action="/api/collections/items"
                  method="post"
                  style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px;"
                >
                  <input type="hidden" name="story_id" value={story.id} />
                  <input type="hidden" name="redirect_to" value={`/story/${story.slug}`} />
                  <select name="collection_id" style="width:auto;min-width:180px;flex:1;">
                    {userCollections.map((col) => (
                      <option value={col.id}>
                        {col.title} {storyCollectionIds.has(col.id) ? '(Đã có — cập nhật lời bình)' : ''}
                      </option>
                    ))}
                  </select>
                  <input
                    class="input"
                    name="curator_note"
                    placeholder="Lời bình đề cử (tùy chọn)..."
                    style="flex:1.2;min-width:180px;"
                  />
                  <button type="submit" class="btn btn-primary btn-sm">+ Thêm vào bộ sưu tập</button>
                </form>
              )}

              <form
                action="/api/collections/quick-create-add"
                method="post"
                style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-top:8px;border-top:1px dashed var(--border);"
              >
                <input type="hidden" name="story_id" value={story.id} />
                <input type="hidden" name="redirect_to" value={`/story/${story.slug}`} />
                <input
                  class="input"
                  name="title"
                  required
                  placeholder="Hoặc nhập tên Bộ sưu tập mới để tạo & lưu truyện này luôn..."
                  style="flex:1;min-width:210px;"
                />
                <button type="submit" class="btn btn-sm">+ Tạo mới &amp; Lưu truyện</button>
              </form>
            </div>
          )}

          {canManageChapters && (
            <div style="margin-top:14px;padding:10px 12px;border-radius:10px;border:1px solid var(--border-strong);background:var(--surface-2);display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <strong style="font-size:0.82rem;color:var(--accent);">✍ Quản lý của Tác giả:</strong>
              {!story.is_published && (
                <span class="pill pill-warning">🔒 Tác phẩm đang tạm ẩn</span>
              )}
              <a href={`/studio/story/${story.id}`} class="btn btn-primary btn-sm">
                ⚙ Chỉnh sửa thông tin truyện
              </a>
              <a href={`/studio/story/${story.id}#chapters-manager`} class="btn btn-sm">
                📑 Quản lý / Sửa chương
              </a>
              <a href={`/studio/story/${story.id}#new-chapter`} class="btn btn-sm">
                + Đăng chương mới
              </a>
              {canDeleteStory && (
                <form
                  action={`/api/stories/${story.id}/delete`}
                  method="post"
                  style="margin:0;"
                  onsubmit="return confirm('XÁC NHẬN XÓA VĨNH VIỄN tác phẩm này và toàn bộ các chương đã đăng?')"
                >
                  <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa tác phẩm</button>
                </form>
              )}
            </div>
          )}

          {user && isAdminRole(user.role) && (
            <div style="margin-top:14px;padding:10px 12px;border-radius:10px;border:1px dashed var(--danger);background:rgba(244,63,94,0.08);display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <strong style="font-size:0.82rem;color:var(--danger);">🛡 Quyền Quản trị:</strong>
              <form action={`/api/admin/stories/${story.id}/toggle-featured`} method="post" style="margin:0;">
                <input type="hidden" name="redirect_to" value={`/story/${story.slug}`} />
                <button type="submit" class="btn btn-sm">
                  {story.is_featured ? '★ Bỏ đề cử' : '☆ Ghim đề cử'}
                </button>
              </form>
              {story.cover_url && (
                <form
                  action={`/api/admin/stories/${story.id}/remove-cover`}
                  method="post"
                  style="margin:0;"
                  onsubmit="return confirm('Xác nhận xóa ảnh bìa của truyện này?')"
                >
                  <input type="hidden" name="redirect_to" value={`/story/${story.slug}`} />
                  <button type="submit" class="btn btn-sm">🖼 Xóa ảnh bìa</button>
                </form>
              )}
              <form
                action={`/api/admin/stories/${story.id}/delete`}
                method="post"
                style="margin:0;"
                onsubmit="return confirm('XÁC NHẬN XÓA VĨNH VIỄN truyện này và toàn bộ chương, bình luận?')"
              >
                <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa truyện này</button>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>

    <nav class="story-tabs" role="tablist" aria-label="Nội dung trang truyện">
      {([
        ['intro', 'Giới thiệu'],
        ['toc', `Mục lục (${totalChapters.toLocaleString()})`],
        ['reviews', `Đánh giá (${reviews.length})`],
        ['comments', `Bình luận (${storyCommentPage?.total ?? storyComments.length})`],
      ] as const).map(([key, label]) => (
        <a
          id={`story-tab-${key}`}
          href={`/story/${story.slug}?tab=${key}${key === 'toc' ? '#story-toc' : key === 'reviews' ? '#reviews' : key === 'comments' ? '#story-comments' : ''}`}
          class={`story-tab ${activeTab === key ? 'active' : ''}`}
          role="tab"
          aria-selected={activeTab === key}
          data-story-tab={key}
          onclick={`return switchStoryTab(event, '${key}')`}
        >
          {label}
        </a>
      ))}
    </nav>

    <section
      class="card story-tab-panel"
      id="story-intro"
      data-tab-panel="intro"
      role="tabpanel"
      aria-labelledby="story-tab-intro"
      hidden={activeTab !== 'intro'}
      style="margin-top:18px;"
    >
      <h2 style="margin-top:0;">Giới thiệu</h2>
      <p style="white-space:pre-line;line-height:1.85;">{story.summary || 'Chưa có giới thiệu.'}</p>
      <div class="story-info-grid">
        <div><span class="muted">Loại truyện</span><strong>{formatWorkTypeBadgeVi(story.work_type)}</strong></div>
        <div><span class="muted">Trạng thái</span><strong>{formatStoryStatusVi(story.status)}</strong></div>
        <div><span class="muted">Thể loại</span><strong>{storyCategories.length ? storyCategories.map((category) => category.name).join(', ') : story.category_name || 'Chưa phân loại'}</strong></div>
        {story.main_characters && <div><span class="muted">Nhân vật chính</span><strong>{story.main_characters}</strong></div>}
        <div><span class="muted">Cập nhật</span><strong>{formatRelativeTimeVi(story.last_chapter_at || story.updated_at) || 'Chưa rõ'}</strong></div>
        {story.original_author && <div><span class="muted">Tác giả gốc</span><strong>{story.original_author}</strong></div>}
        <div>
          <span class="muted">Người đăng</span>
          {story.author_username ? (
            <a href={`/u/${story.author_username}`} style="font-weight:700;color:var(--accent);">{story.author_name}</a>
          ) : (
            <strong>{story.author_name}</strong>
          )}
        </div>
      </div>

      {latestChapters.length > 0 && (
        <div style="margin-top:18px;">
          <div class="section-head" style="margin-top:0;">
            <h3 style="margin:0;">Chương mới nhất</h3>
            <a href={`/story/${story.slug}?tab=toc&sort=desc#story-toc`} class="muted" style="font-size:0.82rem;text-decoration:underline;">
              Xem mục lục →
            </a>
          </div>
          <div class="grid" style="gap:7px;">
            {latestChapters.map((ch) => (
              <a href={`/story/${story.slug}/chapter/${ch.chapter_number}`} class="latest-chapter-row">
                <span><strong>C.{ch.chapter_number}</strong> {ch.title}</span>
                <span class="muted">{formatRelativeTimeVi(ch.published_at)}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {relatedStories.length > 0 && (
        <div style="margin-top:22px;">
          <div class="section-head" style="margin-top:0;">
            <h3 style="margin:0;">Truyện liên quan</h3>
          </div>
          <div class="grid grid-2 story-grid">
            {relatedStories.map((item) => (
              <div class="reco-item">
                <span class="pill pill-fandom" style="margin-bottom:6px;align-self:flex-start;">{item.reason}</span>
                <StoryCard story={item.story} />
              </div>
            ))}
          </div>
        </div>
      )}
    {similarStories.length > 0 && (
      <section style="margin-top:22px;">
        <div class="section-head">
          <h3 style="margin:0;">✨ Truyện Cùng Gu &amp; Tương Đồng Cốt Truyện</h3>
        </div>
        <div class="grid grid-2 story-grid">
          {similarStories.map((sim) => (
            <StoryCard story={sim} />
          ))}
        </div>
      </section>
    )}
    <section class="card" style="margin-top:18px;">
      <details>
        <summary style="cursor:pointer;font-weight:600;" class="muted">
          ⚑ Báo cáo vi phạm / Bản quyền DMCA
        </summary>
        <form action="/api/reports" method="post" class="grid" style="gap:8px;margin-top:10px;">
          <input type="hidden" name="target_type" value="story" />
          <input type="hidden" name="target_id" value={story.id} />
          <input type="hidden" name="redirect_to" value={`/story/${story.slug}`} />
          <textarea name="reason" rows={2} required minlength={5} placeholder="Mô tả lý do báo cáo vi phạm hoặc yêu cầu DMCA..." />
          <div>
            <button type="submit" class="btn btn-danger btn-sm">Gửi báo cáo tới Ban Quản Trị</button>
          </div>
        </form>
      </details>
    </section>
    </section>

    <section
      class="card story-tab-panel"
      id="story-toc"
      data-tab-panel="toc"
      role="tabpanel"
      aria-labelledby="story-tab-toc"
      hidden={activeTab !== 'toc'}
      style="margin-top:18px;padding:16px 18px;"
    >
      <div class="toc-head">
        <div class="toc-title-wrap">
          <h3 style="margin:0;font-size:1.08rem;">📑 Mục lục ({totalChapters.toLocaleString()} chương)</h3>
          {lastReadChapterNum && (
            <a
              href={`/story/${story.slug}/chapter/${lastReadChapterNum}?resume=1`}
              class="pill"
              style="border-color:var(--accent);color:var(--accent);font-size:0.75rem;"
            >
              Đọc tiếp C.{lastReadChapterNum} →
            </a>
          )}
        </div>
        {totalChapters > 0 && (
          <div class="toc-controls">
            <form
              action={`/story/${story.slug}#story-toc`}
              method="get"
              style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0;"
            >
              <input type="hidden" name="tab" value="toc" />
              {tocSort === 'desc' && <input type="hidden" name="sort" value="desc" />}
              <input
                type="search"
                name="q"
                value={tocQ}
                class="input toc-search"
                placeholder="🔍 Tìm số / tên chương (không dấu)..."
                aria-label="Tìm chương theo số hoặc tên"
              />
              <select name="access" class="input" style="width:auto;min-height:36px;padding:5px 8px;font-size:0.8rem;" aria-label="Lọc quyền đọc chương">
                <option value="all" selected={tocAccess === 'all'}>Tất cả chương</option>
                <option value="free" selected={tocAccess === 'free'}>Miễn phí</option>
                <option value="locked" selected={tocAccess === 'locked'}>Có khóa</option>
                <option value="vip" selected={tocAccess === 'vip'}>Thành viên/VIP</option>
                <option value="password" selected={tocAccess === 'password'}>Mật khẩu</option>
              </select>
              <button type="submit" class="btn btn-sm" style="padding:4px 9px;min-height:36px;font-size:0.78rem;">
                Lọc
              </button>
              {(tocQ || tocAccess !== 'all') && (
                <a href={buildTocUrl(1, { q: '', access: 'all' })} class="btn btn-sm" style="padding:4px 8px;min-height:36px;font-size:0.78rem;">
                  ✕ Xóa lọc
                </a>
              )}
            </form>
            <form
              method="get"
              action={`/story/${story.slug}#story-toc`}
              style="display:inline-flex;gap:6px;align-items:center;margin:0;"
              onsubmit={`return jumpToStoryChapter(event, '${story.slug}')`}
            >
              <input type="hidden" name="tab" value="toc" />
              <input
                type="number"
                name="focus"
                min={firstChapterNum}
                max={lastChapterNum}
                class="input"
                placeholder="Nhảy tới C."
                aria-label="Nhảy tới số chương"
                style="width:104px;min-height:36px;padding:5px 8px;font-size:0.8rem;"
              />
              <button type="submit" class="btn btn-sm" style="min-height:36px;">Nhảy</button>
            </form>
            <a href={buildTocUrl(1, { sort: tocSort === 'asc' ? 'desc' : 'asc' })} class="btn btn-sm" style="padding:4px 9px;min-height:36px;font-size:0.78rem;">
              {tocSort === 'desc' ? '⇅ Đang mới → cũ · đảo thứ tự' : '⇅ Đang cũ → mới · đảo thứ tự'}
            </a>
            <a href={`/story/${story.slug}/chapter/${lastChapterNum}`} class="btn btn-sm" style="min-height:36px;">
              Đọc chương cuối (C.{lastChapterNum})
            </a>
            {lastReadChapterNum && (
              <a href={buildTocUrl(1, { q: '', access: 'all', focus: lastReadChapterNum })} class="btn btn-sm" style="min-height:36px;">
                Tới chương đang đọc
              </a>
            )}
            {chapters.length > 12 && (
              <button type="button" id="toc-expand-btn" class="btn btn-sm" onclick="toggleOmniTocExpand()" aria-expanded="false" aria-controls="toc-scroll-box" style="padding:4px 9px;min-height:32px;font-size:0.78rem;">
                ▾ Mở rộng
              </button>
            )}
            {canManageChapters && (
              <button type="button" id="toc-manage-btn" class="btn btn-sm" onclick="toggleOmniTocManage()" style="padding:4px 9px;min-height:32px;font-size:0.78rem;">
                ⚙ Sửa nhanh
              </button>
            )}
          </div>
        )}
      </div>

      {latestChapters.length > 0 && (
        <div class="latest-chapters-strip" aria-label="Chương mới nhất">
          <strong>Chương mới nhất:</strong>
          {latestChapters.map((ch) => (
            <a href={`/story/${story.slug}/chapter/${ch.chapter_number}`} class="pill">
              C.{ch.chapter_number}
              {chapterGateBadge(ch) ? ` · ${chapterGateBadge(ch)}` : ''}
              {ch.is_vip ? ' · VIP' : ''}
              {ch.password_hash ? ' · 🔒' : ''}
            </a>
          ))}
        </div>
      )}

      {totalChapters === 0 ? (
        <p class="muted" style="margin:0;font-size:0.88rem;">Truyện chưa có chương nào.</p>
      ) : chapters.length === 0 ? (
        <p class="muted" style="margin:8px 0 0;font-size:0.88rem;">Không tìm thấy chương nào khớp bộ lọc hiện tại.</p>
      ) : (
        <>
          {tocTotalPages > 1 && !tocQ ? (
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0;">
              <span class="muted" style="font-size:0.8rem;">Chọn khoảng chương:</span>
              <select
                class="input"
                style="width:auto;min-width:180px;padding:4px 10px;min-height:32px;font-size:0.82rem;"
                onchange="if(this.value)window.location.href=this.value"
              >
                {Array.from({ length: tocTotalPages }, (_, i) => {
                  const p = i + 1;
                  const sNum =
                    tocSort === 'asc'
                      ? i * tocPageSize + 1
                      : Math.max(1, totalChapters - i * tocPageSize);
                  const eNum =
                    tocSort === 'asc'
                      ? Math.min((i + 1) * tocPageSize, totalChapters)
                      : Math.max(1, totalChapters - (i + 1) * tocPageSize + 1);
                  return (
                    <option value={buildTocUrl(p)} selected={p === tocPage}>
                      Chương {sNum} – {eNum} (Trang {p}/{tocTotalPages})
                    </option>
                  );
                })}
              </select>
            </div>
          ) : (
            chapters.length > 50 && (
              <div class="toc-ranges" id="toc-ranges">
                <button type="button" class="toc-range-btn active" data-range="all" onclick="selectOmniTocRange('all', this)">
                  Tất cả ({chapters.length})
                </button>
                {Array.from({ length: Math.ceil(chapters.length / 50) }).map((_, idx) => {
                  const start = idx * 50 + 1;
                  const end = Math.min((idx + 1) * 50, chapters.length);
                  return (
                    <button
                      type="button"
                      class="toc-range-btn"
                      data-range={`${start}-${end}`}
                      onclick={`selectOmniTocRange('${start}-${end}', this)`}
                    >
                      {start}–{end}
                    </button>
                  );
                })}
              </div>
            )
          )}

          {/* Mục lục mặc định thu gọn trong ô cuộn kể cả truyện dài nhiều
              trang; chỉ truyện ≤12 chương mới hiện hết và không có nút. */}
          <div id="toc-scroll-box" class={`toc-scroll-box ${chapters.length <= 12 ? 'expanded' : ''}`}>
            <div id="toc-grid" class="toc-grid">
              {chapters.map((ch, idx) => {
                const isRead = readChapterIds.has(ch.id);
                const isCurrent = lastReadChapterNum === ch.chapter_number;
                return (
                  <div
                    class={`toc-row ${isRead ? 'is-read' : ''} ${isCurrent ? 'is-current' : ''}`}
                    data-idx={idx + 1}
                    data-num={ch.chapter_number}
                    data-search={`chuong ${ch.chapter_number} c.${ch.chapter_number} ${ch.title.toLowerCase()}`}
                  >
                    <a
                      href={`/story/${story.slug}/chapter/${ch.chapter_number}`}
                      class="toc-link"
                      title={`${ch.title ? `Chương ${ch.chapter_number}: ${ch.title}` : `Chương ${ch.chapter_number}`} (${ch.word_count} từ · ${ch.views} lượt đọc)`}
                    >
                      {isRead && <span class="toc-read-mark">✓</span>}
                      <span class="toc-ch-num">C.{ch.chapter_number}</span>
                      <span class="toc-ch-title">{ch.title}</span>
                      {Boolean(ch.is_vip) && <span class="pill" style="padding:1px 5px;font-size:0.68rem;">Thành viên/VIP</span>}
                      {chapterGateBadge(ch) && <span class="pill toc-gate-badge" style="padding:1px 5px;font-size:0.68rem;border-color:var(--accent);color:var(--accent);white-space:nowrap;flex-shrink:0;" title="Chương đang khóa xu hoặc trong thời gian đọc sớm VIP; bấm vào để xem lựa chọn mở khóa">{chapterGateBadge(ch)}</span>}
                      {ch.password_hash && <span class="pill" style="padding:1px 5px;font-size:0.68rem;">🔒 Mật khẩu</span>}
                      {isCurrent && <span class="pill" style="padding:1px 5px;font-size:0.68rem;border-color:var(--accent);color:var(--accent);">Đang đọc</span>}
                      {!ch.is_published && (
                        <span class="pill pill-warning" style="padding:1px 5px;font-size:0.68rem;">Ẩn</span>
                      )}
                    </a>
                    <div class="toc-meta">
                      <a
                        href={`/story/${story.slug}/chapter/${ch.chapter_number}?autoplay_tts=1`}
                        class="toc-mini-btn"
                        title={`Nghe ngay Chương ${ch.chapter_number}`}
                      >
                        🔊
                      </a>
                      {ch.views > 0 && <span>{ch.views.toLocaleString()} đọc</span>}
                      {canManageChapters && (
                        <span class="toc-manage-actions">
                          <a href={`/studio/chapter/${ch.id}`} class="toc-mini-btn" title="Chỉnh sửa chương">
                            ✏
                          </a>
                          <form action={`/api/chapters/${ch.id}/toggle-publish`} method="post" style="margin:0;">
                            <button type="submit" class="toc-mini-btn">
                              {ch.is_published ? 'Ẩn' : 'Hiện'}
                            </button>
                          </form>
                          <form
                            action={`/api/chapters/${ch.id}/delete`}
                            method="post"
                            style="margin:0;"
                            onsubmit="return confirm('Xác nhận xóa chương này?')"
                          >
                            <button type="submit" class="toc-mini-btn danger">×</button>
                          </form>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {tocTotalPages > 1 && (
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px;padding-top:10px;border-top:1px solid var(--border);">
              <span class="muted" style="font-size:0.8rem;">
                Trang <strong>{tocPage}</strong> / <strong>{tocTotalPages}</strong> ({filteredChaptersCount.toLocaleString()} chương)
              </span>
              <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
                {tocPage > 1 && (
                  <a href={buildTocUrl(tocPage - 1)} class="btn btn-sm">← Trước</a>
                )}
                {tocWindowPages.map((tok) =>
                  tok === 'ellipsis' ? (
                    <span class="muted" style="padding:0 3px;">…</span>
                  ) : (
                    <a
                      href={buildTocUrl(tok)}
                      class={`btn btn-sm ${tok === tocPage ? 'btn-primary' : ''}`}
                    >
                      {tok}
                    </a>
                  )
                )}
                {tocPage < tocTotalPages && (
                  <a href={buildTocUrl(tocPage + 1)} class="btn btn-sm">Sau →</a>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>

    <section
      class="card story-tab-panel"
      id="reviews"
      data-tab-panel="reviews"
      role="tabpanel"
      aria-labelledby="story-tab-reviews"
      hidden={activeTab !== 'reviews'}
      style="margin-top:18px;"
    >
      <div class="section-head" style="margin-top:0;">
        <h2>Đánh giá truyện ({reviews.length})</h2>
        {reviews.length > 1 && (
          <div style="display:inline-flex;gap:6px;align-items:center;">
            <button
              type="button"
              id="rev-sort-helpful"
              class="btn btn-primary btn-sm"
              onclick="sortOmniReviews('helpful')"
              style="padding:4px 10px;font-size:0.77rem;"
            >
              🔥 Hữu ích nhất
            </button>
            <button
              type="button"
              id="rev-sort-newest"
              class="btn btn-sm"
              onclick="sortOmniReviews('newest')"
              style="padding:4px 10px;font-size:0.77rem;"
            >
              🕒 Mới nhất
            </button>
          </div>
        )}
      </div>
      {reviews.length > 0 ? (
        <div class="review-summary">
          <div class="review-summary-score">
            <strong>★ {reviewAverage.toFixed(1)}</strong>
            <span class="muted">{reviews.length} đánh giá · điểm tin cậy {reviewBayesian.toFixed(2)}</span>
          </div>
          <div class="review-distribution" aria-label="Phân bố sao đánh giá">
            {reviewDistribution.map((item) => (
              <div class="review-distribution-row">
                <span>{item.score}★</span>
                <span class="review-distribution-bar">
                  <span style={`width:${reviews.length ? Math.round((item.count / reviews.length) * 100) : 0}%;`} />
                </span>
                <span class="muted">{item.count}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p class="muted">Chưa có đánh giá nào nên chưa hiển thị điểm sao.</p>
      )}
      {user ? (
        <form action={`/api/stories/${story.id}/reviews`} method="post" class="grid" style="gap:10px;margin-bottom:16px;">
          {reviewEligibility ? (
            <p class="muted" style="margin:0;">
              Tiến độ đọc của bạn: {reviewEligibility.chaptersRead}/{reviewEligibility.totalChapters} chương
              ({reviewEligibility.progressPercent}%). Điều kiện mềm: đọc ít nhất {reviewEligibility.requiredChapters} chương
              {reviewEligibility.hasExistingReview ? ' — bạn đang sửa đánh giá cũ nên luôn được phép.' : reviewEligibility.eligible ? ' — bạn đã đủ điều kiện.' : ' — hãy đọc thêm để đánh giá đáng tin hơn.'}
            </p>
          ) : null}
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <select name="rating_score" style="width:160px;">
              {[5,4,3,2,1].map((score) => (
                <option value={score} selected={(ownReview?.rating_score || 5) === score}>{'★'.repeat(score)} ({score} sao)</option>
              ))}
            </select>
            <input class="input" name="title" value={ownReview?.title || ''} placeholder="Tiêu đề đánh giá (tùy chọn)" style="flex:1;" />
          </div>
          <textarea name="body" rows={3} required minlength={5} placeholder="Viết cảm nhận chi tiết của bạn về tác phẩm...">{ownReview?.body || ''}</textarea>
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
            <label class="muted"><input type="checkbox" name="is_spoiler" value="1" checked={Boolean(ownReview?.is_spoiler)} /> Đánh giá có spoiler</label>
            <button type="submit" class="btn btn-primary btn-sm" disabled={Boolean(reviewEligibility && !reviewEligibility.eligible)}>
              {ownReview ? 'Cập nhật đánh giá' : 'Gửi đánh giá'}
            </button>
          </div>
        </form>
      ) : (
        <p class="muted">
          <a href="/auth" style="text-decoration:underline;">Đăng nhập</a> để viết hoặc bình chọn đánh giá truyện.
        </p>
      )}

      {reviews.length === 0 ? (
        <p class="muted">Chưa có đánh giá nào.</p>
      ) : (
        <div class="grid" id="reviews-list" style="gap:10px;">
          {reviews.map((r) => {
            const up = Number(r.upvotes_count) || 0;
            const down = Number(r.downvotes_count) || 0;
            const net = up - down;
            const myVote = Number(r.viewer_vote) || 0;
            return (
              <div
                class="comment-item"
                id={`rev-card-${r.id}`}
                data-score={net}
                data-up={up}
                data-ts={r.created_at || ''}
              >
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                  <strong>
                    {r.author_name} {r.title ? `— ${r.title}` : ''}
                  </strong>
                  <div style="display:inline-flex;gap:6px;align-items:center;">
                    <span class="muted" style="font-size:0.75rem;">
                      {(r.created_at || '').slice(0, 10)}
                    </span>
                    <span class="pill">{'★'.repeat(r.rating_score)} ({r.rating_score}/5)</span>
                  </div>
                </div>
                {r.is_spoiler ? (
                  <div style="margin-bottom:10px;">
                    <button type="button" class="btn btn-sm" onclick="revealOmniSpoiler(this)">⚠ Spoiler — bấm để hiện</button>
                    <p data-spoiler-body style="margin:6px 0;white-space:pre-line;filter:blur(6px);user-select:none;">{r.body}</p>
                  </div>
                ) : <p style="margin:0 0 10px;white-space:pre-line;">{r.body}</p>}
                {(r.chapters_read_at_review || r.progress_percent) ? (
                  <p class="muted" style="font-size:.78rem;">Đã đọc {r.chapters_read_at_review || 0} chương ({r.progress_percent || 0}%) khi đánh giá{r.updated_at ? ` · sửa ${String(r.updated_at).slice(0, 10)}` : ''}</p>
                ) : null}
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <button
                    type="button"
                    id={`rev-up-${r.id}`}
                    class={`btn btn-sm ${myVote === 1 ? 'btn-primary' : ''}`}
                    onclick={`voteStoryReviewClient('${r.id}', 1)`}
                    style="padding:3px 10px;min-height:28px;font-size:0.78rem;"
                    title="Đánh giá này hữu ích (Upvote)"
                  >
                    ▲ Hữu ích (<span id={`rev-up-cnt-${r.id}`}>{up}</span>)
                  </button>
                  <button
                    type="button"
                    id={`rev-down-${r.id}`}
                    class="btn btn-sm"
                    onclick={`voteStoryReviewClient('${r.id}', -1)`}
                    style={`padding:3px 10px;min-height:28px;font-size:0.78rem;${myVote === -1 ? 'border-color:var(--danger);color:var(--danger);font-weight:700;' : ''}`}
                    title="Không đồng tình với đánh giá này (Downvote)"
                  >
                    ▼ Không đồng tình (<span id={`rev-down-cnt-${r.id}`}>{down}</span>)
                  </button>
                  <span
                    class="pill"
                    id={`rev-net-${r.id}`}
                    style={`font-size:0.74rem;${net > 0 ? 'color:var(--success);border-color:var(--success);' : net < 0 ? 'color:var(--danger);border-color:var(--danger);' : ''}`}
                  >
                    {net > 0 ? `+${net} điểm` : `${net} điểm`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>

    <section
      class="card story-tab-panel"
      id="story-comments"
      data-tab-panel="comments"
      role="tabpanel"
      aria-labelledby="story-tab-comments"
      hidden={activeTab !== 'comments'}
      style="margin-top:18px;"
    >
      <div class="section-head" style="margin-top:0;">
        <h2>Bình luận truyện ({storyCommentPage?.total ?? storyComments.length})</h2>
        <span style="display:flex;gap:6px;flex-wrap:wrap;">
          <a class={`btn btn-sm ${storyCommentPage?.sort !== 'newest' ? 'btn-primary' : ''}`} href={`/story/${story.slug}?tab=comments&comment_sort=best#story-comments`}>Hay nhất</a>
          <a class={`btn btn-sm ${storyCommentPage?.sort === 'newest' ? 'btn-primary' : ''}`} href={`/story/${story.slug}?tab=comments&comment_sort=newest#story-comments`}>Mới nhất</a>
        </span>
      </div>
      {user ? (
        <form action={`/api/stories/${story.id}/comments`} method="post" class="grid" style="gap:8px;margin-bottom:16px;">
          <input type="hidden" name="redirect_to" value={`/story/${story.slug}?tab=comments#story-comments`} />
          <textarea name="body" rows={3} required placeholder="Viết bình luận về truyện này..." />
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="display:flex;gap:12px;flex-wrap:wrap;">
              <label class="muted" style="font-size:0.84rem;"><input type="checkbox" name="is_private" value="1" /> Riêng tư</label>
              <label class="muted" style="font-size:0.84rem;"><input type="checkbox" name="is_spoiler" value="1" /> Spoiler</label>
            </span>
            <button type="submit" class="btn btn-primary btn-sm">Gửi bình luận</button>
          </div>
        </form>
      ) : (
        <p class="muted"><a href="/auth" style="text-decoration:underline;">Đăng nhập</a> để bình luận.</p>
      )}
      {topStoryComments.length === 0 ? (
        <p class="muted">Chưa có bình luận truyện nào.</p>
      ) : (
        <div class="grid" style="gap:10px;">
          {topStoryComments.map((cmt) => (
            <div class="comment-item">
              <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <strong>{cmt.author_name} {cmt.is_private ? '🔒' : ''} {vipBadgeLabel(cmt.author_vip_plan) ? <span class="pill" style="padding:1px 7px;font-size:0.68rem;background:linear-gradient(135deg,#22d3ee,#818cf8 55%,#c084fc);color:#071014;font-weight:800;">{vipBadgeLabel(cmt.author_vip_plan)}</span> : null}</strong>
                <span class="muted" style="font-size:0.78rem;">{cmt.created_at}</span>
              </div>
              <CommentBody comment={cmt} />
              <CommentActions comment={cmt} user={user} />
              {(storyCommentReplies.get(cmt.id) || []).map((rep) => (
                <div class="comment-item comment-reply" style="margin-top:6px;">
                  <strong>{rep.author_name} {vipBadgeLabel(rep.author_vip_plan) ? <span class="pill" style="padding:1px 7px;font-size:0.68rem;background:linear-gradient(135deg,#22d3ee,#818cf8 55%,#c084fc);color:#071014;font-weight:800;">{vipBadgeLabel(rep.author_vip_plan)}</span> : null}</strong>
                  <CommentBody comment={rep} />
                  <CommentActions comment={rep} user={user} />
                </div>
              ))}
              {user && (
                <form action={`/api/stories/${story.id}/comments`} method="post" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px;">
                  <input type="hidden" name="parent_id" value={cmt.id} />
                  <input type="hidden" name="redirect_to" value={`/story/${story.slug}?tab=comments#story-comments`} />
                  <input class="input" name="body" required placeholder="Trả lời bình luận này..." style="padding:6px 10px;flex:1;min-width:160px;" />
                  <label class="muted" style="font-size:.8rem;"><input type="checkbox" name="is_spoiler" value="1" /> Spoiler</label>
                  <button type="submit" class="btn btn-sm">Trả lời</button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
      {storyCommentPage && storyCommentPage.totalPages > 1 ? (
        <nav style="display:flex;gap:8px;justify-content:center;margin-top:16px;">
          {storyCommentPage.page > 1 ? <a class="btn btn-sm" href={`/story/${story.slug}?tab=comments&comment_sort=${storyCommentPage.sort}&comment_page=${storyCommentPage.page - 1}#story-comments`}>← Trước</a> : null}
          <span class="pill">Trang {storyCommentPage.page}/{storyCommentPage.totalPages}</span>
          {storyCommentPage.page < storyCommentPage.totalPages ? <a class="btn btn-sm" href={`/story/${story.slug}?tab=comments&comment_sort=${storyCommentPage.sort}&comment_page=${storyCommentPage.page + 1}#story-comments`}>Sau →</a> : null}
        </nav>
      ) : null}
    </section>

    <script dangerouslySetInnerHTML={{ __html: COMMENT_ACTIONS_SCRIPT }} />
    <script
      dangerouslySetInnerHTML={{
        __html: `
// Mục lục mặc định thu gọn: khi deep-link ?focus=<chương> hoặc có chương
// đang đọc, cuộn riêng ô mục lục tới chương đó thay vì mở rộng hết trang.
function scrollOmniTocBoxToFocus() {
  var box = document.getElementById('toc-scroll-box');
  if (!box || box.classList.contains('expanded') || !box.clientHeight) return;
  var focus = 0;
  try { focus = Number(new URLSearchParams(window.location.search).get('focus')) || 0; } catch (e) {}
  var row = focus
    ? box.querySelector('.toc-row[data-num="' + focus + '"]')
    : box.querySelector('.toc-row.is-current');
  if (!row) return;
  if (focus) row.classList.add('is-current');
  var boxRect = box.getBoundingClientRect();
  var rowRect = row.getBoundingClientRect();
  box.scrollTop += (rowRect.top - boxRect.top) - (box.clientHeight - rowRect.height) / 2;
}
window.switchStoryTab = function(event, key) {
  if (event) event.preventDefault();
  var tabs = document.querySelectorAll('[data-story-tab]');
  var panels = document.querySelectorAll('[data-tab-panel]');
  tabs.forEach(function(tab) {
    var active = tab.getAttribute('data-story-tab') === key;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  panels.forEach(function(panel) {
    panel.hidden = panel.getAttribute('data-tab-panel') !== key;
  });
  if (key === 'toc') {
    if (window.requestAnimationFrame) window.requestAnimationFrame(scrollOmniTocBoxToFocus);
    else scrollOmniTocBoxToFocus();
  }
  try {
    var url = new URL(window.location.href);
    url.searchParams.set('tab', key);
    url.hash = key === 'toc' ? 'story-toc' : key === 'reviews' ? 'reviews' : key === 'comments' ? 'story-comments' : '';
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch(e) {}
  return false;
};
window.shareStoryDetail = async function() {
  var url = window.location.origin + window.location.pathname;
  try {
    if (navigator.share) {
      await navigator.share({ title: document.title, url: url });
      return;
    }
    await navigator.clipboard.writeText(url);
    alert('Đã sao chép liên kết truyện.');
  } catch(e) {}
};
window.jumpToStoryChapter = function(event, slug) {
  var form = event && event.target;
  var input = form ? form.querySelector('input[name="focus"]') : null;
  var num = Math.floor(Number(input ? input.value : 0));
  if (!num || num < 1) return false;
  if (event && event.shiftKey) return true;
  event.preventDefault();
  var href = '/story/' + encodeURIComponent(slug) + '/chapter/' + num;
  if (typeof window.omniMarkReaderStartTop === 'function') window.omniMarkReaderStartTop(href);
  if (typeof window.omniChapterNavLoading === 'function') window.omniChapterNavLoading(true, 'Đang tải chương ' + num + '…');
  window.location.href = href;
  return false;
};
(function initStoryTabFromHash() {
  var hash = window.location.hash;
  var key = hash === '#story-toc' ? 'toc' : hash === '#reviews' ? 'reviews' : hash === '#story-comments' || hash === '#comments' ? 'comments' : '';
  if (key) window.switchStoryTab(null, key);
  document.querySelectorAll('[data-story-tab]').forEach(function(tab, idx, all) {
    tab.addEventListener('keydown', function(e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      var next = all[(idx + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
      next.focus();
      window.switchStoryTab(null, next.getAttribute('data-story-tab'));
    });
  });
})();
scrollOmniTocBoxToFocus();

async function toggleAction(url, btnId, label) {
  const res = await fetch(url, { method: 'POST' });
  const data = await res.json();
  if (!res.ok) { alert(data.error || 'Có lỗi xảy ra'); return; }
  const btn = document.getElementById(btnId);
  btn.textContent = (data.active ? label.replace('Theo dõi','Đang theo dõi').replace('Tủ sách','Đã lưu Tủ sách').replace('Yêu thích','Đã thích') : label) + ' (' + data.count + ')';
}

function escNomHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

window.submitStoryNomination = async function(storyId) {
  var btn = document.getElementById('btn-submit-nominate');
  var cntInp = document.getElementById('nom-ticket-input');
  var noteInp = document.getElementById('nom-note-input');
  var msgEl = document.getElementById('nom-feedback-msg');
  var count = Math.max(1, Math.floor(Number(cntInp ? cntInp.value : 1) || 1));
  var note = noteInp ? String(noteInp.value || '').trim() : '';
  if (btn) btn.disabled = true;
  if (msgEl) {
    msgEl.style.display = 'block';
    msgEl.style.color = 'var(--muted)';
    msgEl.textContent = '⏳ Đang gửi Phiếu Đề Cử...';
  }
  try {
    var res = await fetch('/api/stories/' + encodeURIComponent(storyId) + '/nominate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket_count: count, note: note })
    });
    var data = await res.json().catch(function(){ return {}; });
    if (!res.ok) {
      if (data.requireAuth) {
        window.location.href = '/auth';
        return;
      }
      if (msgEl) {
        msgEl.style.color = 'var(--danger)';
        msgEl.textContent = '⚠ ' + (data.error || 'Không thể gửi Phiếu Đề Cử.');
      }
      return;
    }
    var balEl = document.getElementById('nom-user-balance');
    if (balEl) balEl.textContent = String(data.balance == null ? 0 : data.balance);
    var statEl = document.getElementById('stat-nominations-val');
    if (statEl) statEl.textContent = Number(data.storyNominationsCount || 0).toLocaleString();
    var btnCntEl = document.getElementById('btn-nominate-cnt');
    if (btnCntEl) btnCntEl.textContent = String(data.storyNominationsCount || 0);
    if (noteInp) noteInp.value = '';
    if (msgEl) {
      msgEl.style.color = 'var(--success)';
      msgEl.textContent = '✓ ' + (data.message || ('Đã đề cử +' + count + ' phiếu thành công!'));
    }
    var recentBox = document.getElementById('story-recent-nominations');
    if (recentBox && Array.isArray(data.recent)) {
      recentBox.innerHTML = data.recent.map(function(ev) {
        var t = ev.created_at ? String(ev.created_at).slice(0, 16).replace('T', ' ') : (ev.day_vn || '');
        var nHtml = ev.note ? (' <span class="muted">— “' + escNomHtml(ev.note) + '”</span>') : '';
        return '<div style="padding:6px 10px;border-radius:8px;background:var(--surface);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.82rem;">' +
          '<div style="min-width:0;flex:1;"><strong>' + escNomHtml(ev.user_name) + '</strong> <span class="pill pill-fandom" style="padding:1px 7px;font-size:0.72rem;">+' + Number(ev.ticket_count || 1) + ' phiếu</span>' + nHtml + '</div>' +
          '<span class="muted" style="font-size:0.73rem;">' + escNomHtml(t) + '</span>' +
        '</div>';
      }).join('');
    }
  } catch (e) {
    if (msgEl) {
      msgEl.style.color = 'var(--danger)';
      msgEl.textContent = '⚠ Lỗi kết nối khi gửi Phiếu Đề Cử.';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
};

(function autoOpenNominationsHash(){
  if (window.location.hash === '#nominations') {
    var box = document.getElementById('story-nominate-box');
    if (box) box.style.display = 'block';
  }
})();

window.voteStoryReviewClient = async function(reviewId, vote) {
  try {
    var res = await fetch('/api/reviews/' + encodeURIComponent(reviewId) + '/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vote: vote })
    });
    var data = await res.json().catch(function(){ return {}; });
    if (!res.ok) {
      if (data.requireAuth) {
        if (confirm('Bạn cần đăng nhập để bình chọn bài đánh giá. Chuyển tới trang Đăng nhập?')) {
          window.location.href = '/auth';
        }
        return;
      }
      alert(data.error || 'Không thể bình chọn đánh giá.');
      return;
    }
    var upEl = document.getElementById('rev-up-cnt-' + reviewId);
    var downEl = document.getElementById('rev-down-cnt-' + reviewId);
    var upBtn = document.getElementById('rev-up-' + reviewId);
    var downBtn = document.getElementById('rev-down-' + reviewId);
    var netEl = document.getElementById('rev-net-' + reviewId);
    var cardEl = document.getElementById('rev-card-' + reviewId);
    if (upEl) upEl.textContent = String(data.upvotesCount || 0);
    if (downEl) downEl.textContent = String(data.downvotesCount || 0);
    if (upBtn) upBtn.classList.toggle('btn-primary', data.viewerVote === 1);
    if (downBtn) {
      downBtn.style.borderColor = data.viewerVote === -1 ? 'var(--danger)' : '';
      downBtn.style.color = data.viewerVote === -1 ? 'var(--danger)' : '';
      downBtn.style.fontWeight = data.viewerVote === -1 ? '700' : '';
    }
    var net = Number(data.netScore) || 0;
    if (netEl) {
      netEl.textContent = (net > 0 ? '+' + net : String(net)) + ' điểm';
      netEl.style.color = net > 0 ? 'var(--success)' : net < 0 ? 'var(--danger)' : '';
      netEl.style.borderColor = net > 0 ? 'var(--success)' : net < 0 ? 'var(--danger)' : '';
    }
    if (cardEl) {
      cardEl.setAttribute('data-score', String(net));
      cardEl.setAttribute('data-up', String(data.upvotesCount || 0));
    }
  } catch (e) {
    alert('Lỗi kết nối khi bình chọn.');
  }
};

window.sortOmniReviews = function(mode) {
  var list = document.getElementById('reviews-list');
  if (!list) return;
  var items = Array.prototype.slice.call(list.children);
  items.sort(function(a, b) {
    if (mode === 'newest') {
      return String(b.getAttribute('data-ts') || '').localeCompare(String(a.getAttribute('data-ts') || ''));
    }
    var sa = Number(a.getAttribute('data-score')) || 0;
    var sb = Number(b.getAttribute('data-score')) || 0;
    if (sb !== sa) return sb - sa;
    var ua = Number(a.getAttribute('data-up')) || 0;
    var ub = Number(b.getAttribute('data-up')) || 0;
    if (ub !== ua) return ub - ua;
    return String(b.getAttribute('data-ts') || '').localeCompare(String(a.getAttribute('data-ts') || ''));
  });
  items.forEach(function(el) { list.appendChild(el); });
  var bHelp = document.getElementById('rev-sort-helpful');
  var bNew = document.getElementById('rev-sort-newest');
  if (bHelp) bHelp.classList.toggle('btn-primary', mode !== 'newest');
  if (bNew) bNew.classList.toggle('btn-primary', mode === 'newest');
};

var _omniTocDesc = false;
var _omniTocRange = 'all';

function normalizeOmniSearch(value) {
  return String(value || '').replace(/[đĐ]/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
function applyOmniTocVisibility() {
  var grid = document.getElementById('toc-grid');
  if (!grid) return;
  var qEl = document.getElementById('toc-filter-input');
  var q = qEl ? normalizeOmniSearch(qEl.value) : '';
  var minIdx = 1;
  var maxIdx = 999999;
  if (_omniTocRange !== 'all') {
    var parts = _omniTocRange.split('-');
    minIdx = Number(parts[0]) || 1;
    maxIdx = Number(parts[1]) || 999999;
  }
  var rows = grid.querySelectorAll('.toc-row');
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var idx = Number(r.getAttribute('data-idx')) || (i + 1);
    var hay = normalizeOmniSearch(r.getAttribute('data-search') || '');
    var numStr = r.getAttribute('data-num') || '';
    var matchQ = !q || hay.indexOf(q) !== -1 || numStr === q;
    var matchRange = q ? true : (idx >= minIdx && idx <= maxIdx);
    r.style.display = (matchQ && matchRange) ? 'flex' : 'none';
  }
}

window.filterOmniToc = function() {
  applyOmniTocVisibility();
};

window.selectOmniTocRange = function(range, btn) {
  _omniTocRange = range;
  var btns = document.querySelectorAll('#toc-ranges .toc-range-btn');
  for (var i = 0; i < btns.length; i++) btns[i].classList.remove('active');
  if (btn) btn.classList.add('active');
  applyOmniTocVisibility();
};

window.toggleOmniTocSort = function() {
  var grid = document.getElementById('toc-grid');
  var btn = document.getElementById('toc-sort-btn');
  if (!grid) return;
  _omniTocDesc = !_omniTocDesc;
  var items = Array.prototype.slice.call(grid.children);
  items.reverse();
  for (var i = 0; i < items.length; i++) grid.appendChild(items[i]);
  if (btn) btn.textContent = _omniTocDesc ? '⇅ Cũ nhất' : '⇅ Mới nhất';
};

window.toggleOmniTocExpand = function() {
  var box = document.getElementById('toc-scroll-box');
  var btn = document.getElementById('toc-expand-btn');
  if (!box) return;
  var exp = box.classList.toggle('expanded');
  if (btn) {
    btn.textContent = exp ? '▴ Thu gọn' : '▾ Mở rộng';
    btn.setAttribute('aria-expanded', exp ? 'true' : 'false');
  }
  if (!exp) scrollOmniTocBoxToFocus();
};

window.toggleOmniTocManage = function() {
  var grid = document.getElementById('toc-grid');
  var btn = document.getElementById('toc-manage-btn');
  if (!grid) return;
  var on = grid.classList.toggle('show-manage');
  if (btn) btn.classList.toggle('btn-primary', on);
};

async function downloadOfflineStoryPack(slug) {
  const btn = document.getElementById('btn-offline-pack');
  if (!btn) return;
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ Đang tải gói 50 chương...';
  try {
    const res = await fetch('/api/stories/' + encodeURIComponent(slug) + '/offline-pack?from=1&limit=50');
    const pack = await res.json();
    if (!res.ok || !pack.chapters) {
      alert(pack.error || 'Không thể tải gói đọc ngoại tuyến.');
      btn.textContent = orig;
      btn.disabled = false;
      return;
    }
    const raw = localStorage.getItem('omni_offline_chapters');
    const map = raw ? JSON.parse(raw) : {};
    pack.chapters.forEach(function(ch) {
      map[ch.id] = {
        id: ch.id,
        storyId: ch.storyId,
        storySlug: ch.storySlug,
        storyTitle: ch.storyTitle,
        chapterNumber: ch.chapterNumber,
        title: ch.title,
        wordCount: ch.wordCount,
        authorNoteTop: ch.authorNoteTop || '',
        authorNoteBottom: ch.authorNoteBottom || '',
        html: ch.html,
        offlineToken: pack.offlineToken,
        viewConfig: pack.viewConfig,
        savedAt: Date.now()
      };
    });
    // Keep up to 100 chapters in storage
    const keys = Object.keys(map);
    if (keys.length > 100) {
      keys.sort(function(a, b) { return (map[a].savedAt || 0) - (map[b].savedAt || 0); });
      for (let i = 0; i < keys.length - 100; i++) delete map[keys[i]];
    }
    localStorage.setItem('omni_offline_chapters', JSON.stringify(map));
    // Warm up Service Worker cache for /offline page
    fetch('/offline').catch(function() {});
    btn.textContent = '✓ Đã tải ' + pack.chapters.length + ' chương — Mở đọc ngoại tuyến';
    btn.disabled = false;
    btn.onclick = function() { window.location.href = '/offline?story=' + encodeURIComponent(slug); };
  } catch (err) {
    alert('Bộ nhớ trình duyệt không đủ hoặc kết nối gián đoạn.');
    btn.textContent = orig;
    btn.disabled = false;
  }
}`,
      }}
    />
  </Layout>
  );
};

export const ReaderPage: FC<{
  user: SessionUser | null;
  unreadNotifications?: number;
  story: StoryRow;
  chapter: ChapterRow;
  prevNum: number | null;
  nextNum: number | null;
  totalChapters: number;
  comments: CommentRow[];
  commentPage?: CommentPage;
  paragraphCounts: Record<number, number>;
  ttsPreferences?: TtsPreferences | null;
  viewToken: string;
  viewConfig: {
    minReadSeconds: number;
    minScrollPercent: number;
    minChapterWords: number;
  };
  nominationStatus?: UserNominationStatus | null;
  canManage?: boolean;
  /** Coin-locked or inside VIP early-access for a guest (route-computed):
      JSON-LD must not claim the chapter is free even when this viewer
      (VIP / unlocked / owner) can read it. */
  lockedForGuests?: boolean;
  r2CdnUrl?: string;
  message?: string;
  error?: string;
  serverProgress?: {
    last_chapter_number: number;
    scroll_percent: number;
    paragraph_index: number | null;
    paragraph_hash: string | null;
    paragraph_offset: number;
    listening_chapter_id?: string | null;
    listening_chapter_number?: number | null;
    listening_paragraph_index?: number | null;
    listening_paragraph_id?: string | null;
  } | null;
}> = ({
  user,
  unreadNotifications = 0,
  story,
  chapter,
  prevNum,
  nextNum,
  totalChapters,
  comments,
  commentPage,
  paragraphCounts,
  ttsPreferences = null,
  viewToken,
  viewConfig,
  nominationStatus = null,
  canManage = false,
  lockedForGuests = false,
  r2CdnUrl = '',
  message,
  error,
  serverProgress = null,
}) => {
  const isAdmin = Boolean(user && isAdminRole(user.role));
  // Crawled source-site paywall stubs are missing content, not an
  // OmniNovel lock (translated/convert chapters are never locked).
  const renderedHtml = isPlaceholderChapterContent(chapter.content_md)
    ? '<p>Chương này đang thiếu nội dung trên web, đội ngũ sẽ bổ sung lại. Bạn đọc tiếp chương sau hoặc bấm Báo lỗi để nhắc đội ngũ nhé.</p>'
    : renderChapterMarkdown(chapter.content_md);
  const topComments = comments.filter((c) => !c.parent_id);
  const repliesByParent = new Map<string, CommentRow[]>();
  for (const c of comments) {
    if (c.parent_id) {
      const arr = repliesByParent.get(c.parent_id) || [];
      arr.push(c);
      repliesByParent.set(c.parent_id, arr);
    }
  }
  return (
    <Layout
      title={`${chapter.title || `Chương ${chapter.chapter_number}`} — ${story.title}`}
      user={user}
      unreadNotifications={unreadNotifications}
      description={story.seo_description || story.summary}
      canonicalUrl={`https://thegioimoiomninovel.id.vn/story/${story.slug}/chapter/${chapter.chapter_number}`}
      ogImage={story.cover_url}
      ogType="article"
      noIndex={!story.is_published || !chapter.is_published || Boolean(chapter.is_vip) || Boolean(chapter.password_hash) || lockedForGuests || story.rating === 'M' || story.rating === 'E'}
      jsonLd={[
        chapterJsonLd(undefined, story, chapter, { locked: Boolean(chapter.is_vip || chapter.password_hash || !chapter.is_published || lockedForGuests) }),
        breadcrumbJsonLd(undefined, [
          { name: 'Trang chủ', path: '/' },
          { name: story.title, path: `/story/${story.slug}` },
          { name: `Chương ${chapter.chapter_number}`, path: `/story/${story.slug}/chapter/${chapter.chapter_number}` },
        ]),
      ]}
    >
      <div class="read-progress" id="read-progress" />
      <div class="read-progress-label" id="read-progress-label">0%</div>
      <div class="reader-shell" id="reader-shell">
        <nav aria-label="Đường dẫn" class="muted" style="margin-bottom:8px;font-size:0.84rem;">
          <a href="/">Trang chủ</a>{' / '}<a href={`/story/${story.slug}`}>{story.title}</a>{' / '}<span id="reader-breadcrumb-ch" aria-current="page">Chương {chapter.chapter_number}</span>
        </nav>
        {message && (
          <div class="card" style="margin-bottom:12px;padding:10px 14px;border-color:var(--success);font-size:0.88rem;">
            ✓ {message}
          </div>
        )}
        {error && (
          <div class="card" style="margin-bottom:12px;padding:10px 14px;border-color:var(--danger);color:var(--danger);font-size:0.88rem;">
            ⚠ {error}
          </div>
        )}
        <div class="reader-top-actions" style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <a href={`/story/${story.slug}`} class="muted">
            ← Quay lại {story.title}
          </a>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <a
              href={`/feedback?type=chapter&chapter_id=${encodeURIComponent(chapter.id)}&story_id=${encodeURIComponent(story.id)}&story_slug=${encodeURIComponent(story.slug)}&chapter_num=${chapter.chapter_number}`}
              class="btn btn-sm"
              id="reader-report-ch-link"
              title="Báo lỗi chính tả, thiếu chữ hoặc nhầm chương (gắn sẵn mã chương cho Admin Phạm Anh Phúc sửa 1 chạm)"
            >
              🛠 Báo lỗi chương
            </a>
            {canManage && (
              <>
                {!chapter.is_published && <span class="pill pill-warning" id="reader-draft-pill">🔒 Đang xem Bản nháp (Ẩn)</span>}
                <a href={`/studio/chapter/${chapter.id}`} class="btn btn-primary btn-sm" id="reader-edit-ch-link">
                  ✏ Sửa chương này
                </a>
                <a href={`/studio/story/${story.id}`} class="btn btn-sm">
                  ⚙ Quản lý truyện
                </a>
              </>
            )}
          </div>
        </div>

        <script dangerouslySetInnerHTML={{ __html: `
(function(){try{
window.setReaderToolbarCollapsed=function(collapsed){var tb=document.getElementById('reader-toolbar');var pill=document.getElementById('reader-mini-pill');if(tb&&tb.classList)tb.classList.toggle('is-collapsed',!!collapsed);if(pill&&pill.classList)pill.classList.toggle('visible',!!collapsed);try{localStorage.setItem('omni_reader_tb_collapsed',collapsed?'1':'0');}catch(e){}if(typeof window.syncOmniReaderToolbarDock==='function'){try{window.syncOmniReaderToolbarDock();}catch(e){}}};
window.toggleReaderToolPanel=window.toggleReaderToolPanel||function(){};
}catch(e){}})();
` }} />
        <div class="reader-toolbar-slot">
        <div class="reader-toolbar-wrap" id="reader-toolbar-wrap">
          <button
            type="button"
            class="reader-mini-pill"
            id="reader-mini-pill"
            onclick="setReaderToolbarCollapsed(false)"
            title="Mở thanh cài đặt cỡ chữ, trình nghe và nhạc nền"
          >
            <span id="reader-mini-label">⚙ Công cụ đọc</span>
          </button>

          <div class="reader-toolbar" id="reader-toolbar">
            <div class="reader-toolbar-head">
              <div class="reader-tool-tabs">
                <button
                  type="button"
                  class="reader-tab-btn"
                  id="rt-tab-toc"
                  onclick="toggleReaderTocDrawer()"
                  title="Mở danh sách mục lục chương truyện"
                >
                  <span>📑 Mục lục</span>
                  <span id="rt-tab-toc-badge" style="opacity:0.78;font-weight:500;">{chapter.chapter_number}/{totalChapters}</span>
                </button>
                <button
                  type="button"
                  class="reader-tab-btn"
                  id="rt-tab-font"
                  onclick="toggleReaderToolPanel('font')"
                  title="Đóng/mở cài đặt giao diện & cỡ chữ"
                >
                  <span>Aa Cài đặt đọc</span>
                  <span id="rt-size-badge" style="opacity:0.78;font-weight:500;">19px</span>
                  <span id="rt-arrow-font">▾</span>
                </button>
                <button
                  type="button"
                  class="reader-tab-btn"
                  id="rt-tab-tts"
                  onclick="toggleReaderToolPanel('tts')"
                  title="Đóng/mở trình nghe đọc truyện"
                >
                  <span id="rt-tts-tab-label">🔊 Trình nghe</span>
                  <span id="rt-arrow-tts">▾</span>
                </button>
                <button
                  type="button"
                  class="reader-tab-btn"
                  id="rt-tab-bgm"
                  onclick="toggleReaderToolPanel('bgm')"
                  title="Tìm trong chương, nhạc nền, chia sẻ, báo lỗi và phím tắt"
                >
                  <span id="rt-bgm-tab-label">⋯ Thêm</span>
                  <span id="rt-arrow-bgm">▾</span>
                </button>
              </div>
              <button
                type="button"
                class="reader-collapse-btn"
                onclick="setReaderToolbarCollapsed(true)"
                title="Thu gọn thanh công cụ thành nút nhỏ ở góc để không chiếm chỗ và che chữ"
              >
                ▴ Thu thanh công cụ
              </button>
            </div>

            <div class="reader-tool-panel" id="rt-panel-font">
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;width:100%;">
                <button type="button" class="btn btn-sm" onclick="switchOmniTheme('xianxia')">🏮 Tiên Hiệp</button>
                <button type="button" class="btn btn-sm" onclick="switchOmniTheme('scifi')">⚡ Khoa Huyễn</button>
                <button type="button" class="btn btn-sm" onclick="switchOmniTheme('paper')">📜 Thư Hương</button>
                <button type="button" class="btn btn-sm" onclick="switchOmniTheme('light')">☀ Sáng</button>
                <select
                  id="r-font"
                  class="input"
                  style="width:auto;padding:5px 8px;min-height:34px;font-size:0.84rem;"
                  onchange="applyReaderPrefs()"
                >
                  <option value='"Noto Serif", Georgia, serif'>Noto Serif (Cổ điển)</option>
                  <option value='"Merriweather", Georgia, serif'>Merriweather (Sách in)</option>
                  <option value='"Lora", Georgia, serif'>Lora (Thanh lịch)</option>
                  <option value='"Be Vietnam Pro", system-ui, sans-serif'>Be Vietnam Pro (Hiện đại)</option>
                  <option value='ui-monospace, monospace'>Chữ đơn cách (Khoa huyễn)</option>
                </select>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;width:100%;justify-content:space-between;">
                <div style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;">
                  <button type="button" class="btn btn-sm" onclick="stepReaderFontSize(-1)" title="Giảm cỡ chữ">A−</button>
                  <input
                    id="r-size"
                    type="range"
                    min="15"
                    max="28"
                    value="19"
                    oninput="applyReaderPrefs()"
                    style="width:88px;vertical-align:middle;"
                  />
                  <button type="button" class="btn btn-sm" onclick="stepReaderFontSize(1)" title="Tăng cỡ chữ">A+</button>
                  <label
                    class="muted"
                    style="font-size:0.78rem;display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);"
                    title="Độ dãn dòng (khoảng cách giữa các dòng chữ)"
                  >
                    <span>↕ Giãn dòng</span>
                    <strong id="r-lh-label" style="color:var(--text);min-width:24px;text-align:center;">1.9</strong>
                    <input
                      id="r-lh"
                      type="range"
                      min="1.4"
                      max="2.4"
                      step="0.1"
                      value="1.9"
                      oninput="applyReaderPrefs()"
                      style="width:76px;vertical-align:middle;"
                    />
                  </label>
                  <button
                    type="button"
                    id="reader-mode-btn"
                    class="btn btn-sm"
                    onclick="toggleReaderPaginationMode()"
                    title="Chuyển đổi giữa chế độ Cuộn dọc và Lật trang"
                  >
                    📖 Lật trang
                  </button>
                  <select id="r-width" class="input" style="width:auto;min-height:36px;padding:5px 8px;font-size:0.82rem;" onchange="applyReaderPrefs()" aria-label="Độ rộng cột đọc">
                    <option value="640">Cột hẹp</option>
                    <option value="720" selected>Cột vừa</option>
                    <option value="760">Cột rộng</option>
                    <option value="840">Cột rất rộng</option>
                  </select>
                  <select id="r-align" class="input" style="width:auto;min-height:36px;padding:5px 8px;font-size:0.82rem;" onchange="applyReaderPrefs()" aria-label="Căn lề">
                    <option value="left">Căn trái</option>
                    <option value="justify">Căn đều</option>
                  </select>
                  <select id="r-bg" class="input" style="width:auto;min-height:36px;padding:5px 8px;font-size:0.82rem;" onchange="applyReaderPrefs()" aria-label="Màu nền đọc">
                    <option value="theme">Nền theo giao diện</option>
                    <option value="light">Sáng</option>
                    <option value="paper">Giấy</option>
                    <option value="sepia">Sepia</option>
                    <option value="dark-blue">Xanh tối</option>
                    <option value="dark">Tối</option>
                  </select>
                  <button type="button" id="reader-autoscroll-btn" class="btn btn-sm" onclick="toggleReaderAutoscroll()">
                    ▶ Tự cuộn
                  </button>
                  <label class="muted" style="font-size:0.78rem;display:inline-flex;align-items:center;gap:5px;">
                    Tốc độ
                    <input id="r-autoscroll-speed" type="range" min="10" max="120" step="10" value="40" oninput="applyReaderPrefs()" style="width:70px;" /><output id="r-autoscroll-speed-label" style="min-width:28px;text-align:center;">40</output>
                  </label>
                  <button type="button" id="reader-focus-btn" class="btn btn-sm" onclick="toggleReaderFocusMode()">
                    ◎ Tập trung
                  </button>
                  <button type="button" id="offline-save-btn" class="btn btn-sm" onclick="saveChapterOffline()">
                    📥 Lưu ngoại tuyến
                  </button>
                </div>
                <button type="button" class="reader-collapse-btn" onclick="toggleReaderToolPanel('font')">
                  ▴ Đóng cài đặt
                </button>
              </div>
            </div>

            <div class="reader-tool-panel" id="rt-panel-tts">
              {/* Settings only: playback transport lives solely in the
                  floating TTS dock. The single start button shows only
                  while idle (dock hidden), so nothing is duplicated. */}
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;width:100%;">
                <button type="button" id="tts-btn" class="btn btn-primary btn-sm" onclick="toggleTTS()" style="min-height:44px;padding:8px 16px;">
                  🔊 Nghe đọc
                </button>
                <span class="muted" id="tts-panel-transport-hint" style="display:none;font-size:0.78rem;">
                  Điều khiển phát ở thanh nổi phía dưới màn hình.
                </span>
                <select
                  id="tts-sleep"
                  class="input"
                  style="width:auto;max-width:176px;padding:5px 9px;min-height:34px;font-size:0.81rem;"
                  onchange="setTtsSleepTimer(this.value)"
                  title="Hẹn giờ tự động tắt giọng đọc"
                >
                  <option value="0">⏱ Hẹn giờ: Tắt</option>
                  <option value="15">⏱ Tắt sau 15 phút</option>
                  <option value="30">⏱ Tắt sau 30 phút</option>
                  <option value="45">⏱ Tắt sau 45 phút</option>
                  <option value="60">⏱ Tắt sau 60 phút</option>
                  <option value="90">⏱ Tắt sau 90 phút</option>
                  <option value="end">⏱ Tắt khi hết chương</option>
                </select>
                <span class="pill pill-fandom" id="tts-sleep-badge" style="display:none;font-size:0.75rem;" />
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;width:100%;">
                <select
                  id="tts-voice"
                  class="input"
                  style="width:auto;max-width:210px;padding:5px 9px;min-height:34px;font-size:0.82rem;"
                  onchange="onTtsPrefChange(true)"
                  title="Chọn giọng đọc Tiếng Việt"
                >
                  <option value="online-vi">🇻🇳 Giọng Việt trực tuyến · nghe nền tắt màn hình</option>
                </select>
                <label class="muted" style="font-size:0.78rem;display:inline-flex;align-items:center;gap:4px;" title="Tốc độ đọc">
                  ⚡ <span id="tts-rate-label" style="min-width:30px;">1.0x</span>
                  <input
                    id="tts-rate"
                    type="range"
                    min="0.6"
                    max="2.0"
                    step="0.1"
                    value={ttsPreferences?.rate || 1}
                    oninput="onTtsPrefChange(false)"
                    style="width:68px;vertical-align:middle;"
                  />
                </label>
                <label class="muted" style="font-size:0.78rem;display:inline-flex;align-items:center;gap:4px;" title="Âm lượng giọng đọc">
                  🔊 <span id="tts-vol-label" style="min-width:34px;">100%</span>
                  <input
                    id="tts-vol"
                    type="range"
                    min="10"
                    max="100"
                    value={Math.round((ttsPreferences?.volume || 1) * 100)}
                    oninput="onTtsPrefChange(false)"
                    style="width:66px;vertical-align:middle;"
                  />
                </label>
                <label class="muted" style="font-size:0.78rem;display:inline-flex;align-items:center;gap:4px;" title="Cao độ giọng hệ thống; giọng trực tuyến không đổi cao độ thật">
                  🎚 Cao độ <span id="tts-pitch-label">{(ttsPreferences?.pitch || 1).toFixed(1)}</span>
                  <input id="tts-pitch" type="range" min="0.5" max="1.8" step="0.1" value={ttsPreferences?.pitch || 1} oninput="onTtsPrefChange(false)" style="width:66px;vertical-align:middle;" />
                </label>
                <label class="muted" style="font-size:0.78rem;display:inline-flex;align-items:center;gap:5px;">
                  <input id="tts-continue-next" type="checkbox" checked={ttsPreferences?.continueNext !== false} onchange="onTtsPrefChange(false)" />
                  Nghe tiếp chương sau
                </label>
                <label class="muted" style="font-size:0.78rem;display:inline-flex;align-items:center;gap:5px;" title="Mặc định tắt: trang không tự cuộn theo đoạn đang nghe; đoạn đang nghe vẫn được tô sáng">
                  <input id="tts-follow-scroll" type="checkbox" onchange="onTtsFollowToggle(this)" />
                  Cuộn theo đoạn đang nghe
                </label>
                <span class="muted" id="tts-status" style="font-size:0.75rem;">
                  🌙 Giọng Việt trực tuyến nghe nền được khi tắt màn hình. Bấm đoạn văn để nghe từ đó; vị trí nghe được lưu theo đoạn.
                </span>
                <button
                  type="button"
                  class="reader-collapse-btn"
                  style="margin-left:auto;"
                  onclick="toggleReaderToolPanel('tts')"
                >
                  ▴ Đóng cài đặt
                </button>
              </div>
            </div>

            <div class="reader-tool-panel" id="rt-panel-bgm">
              <span style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;width:100%;">
                <input
                  id="reader-find-input"
                  type="search"
                  class="input"
                  placeholder="Tìm trong chương (không dấu)..."
                  style="flex:1;min-width:190px;min-height:36px;padding:6px 10px;"
                  onkeydown="if(event.key==='Enter'){event.preventDefault();findInReaderChapter();}"
                />
                <button type="button" class="btn btn-sm" onclick="findInReaderChapter()">Tìm tiếp</button>
                <span class="muted" id="reader-find-status" style="font-size:0.78rem;"></span>
                <button type="button" class="btn btn-sm" onclick="shareReaderChapter()">↗ Chia sẻ</button>
                <a
                  href={`/feedback?type=chapter&chapter_id=${encodeURIComponent(chapter.id)}&story_id=${encodeURIComponent(story.id)}&story_slug=${encodeURIComponent(story.slug)}&chapter_num=${chapter.chapter_number}`}
                  class="btn btn-sm"
                >
                  🛠 Báo lỗi
                </a>
              </span>
              <span class="muted" style="width:100%;font-size:0.78rem;">
                Phím tắt: ←/→ chương hoặc trang · Space tự cuộn · F tập trung · Esc đóng mục lục/công cụ
              </span>
              <button type="button" id="bgm-btn" class="btn btn-sm" onclick="toggleBGM()">
                🎵 Nhạc nền: Tắt
              </button>
              <select
                id="bgm-style"
                class="input"
                style="width:auto;padding:5px 9px;min-height:34px;font-size:0.82rem;"
                onchange="changeBGMStyle()"
              >
                <option value="dan-tranh">🎶 Đàn Tranh Cổ Phong</option>
                <option value="piano">🎹 Dương Cầm Ấm Áp</option>
                <option value="mua-dem">🌧 Mưa Đêm &amp; Đàn Nhẹ</option>
                <option value="tinh-lang">🌌 Không Gian Tĩnh Lặng</option>
              </select>
              <label class="muted" style="font-size:0.78rem;display:inline-flex;align-items:center;gap:4px;" title="Âm lượng nhạc nền">
                🔈 <span id="bgm-vol-label" style="min-width:34px;">55%</span>
                <input
                  id="bgm-vol"
                  type="range"
                  min="5"
                  max="100"
                  value="55"
                  oninput="updateBGMVolume()"
                  style="width:74px;vertical-align:middle;"
                />
              </label>
              <button
                type="button"
                class="reader-collapse-btn"
                style="margin-left:auto;"
                onclick="toggleReaderToolPanel('bgm')"
              >
                ▴ Đóng cài đặt
              </button>
            </div>
          </div>
        </div>
        </div>
        <audio id="bgm-audio" loop preload="none" crossorigin="anonymous" style="display:none;"></audio>
        <audio id="tts-audio" preload="auto" playsinline crossorigin="anonymous" style="display:none;"></audio>

        <div
          id="tts-autoplay-prompt"
          style="display:none;margin-bottom:12px;padding:10px 14px;border-radius:12px;border:1px solid var(--accent);background:color-mix(in srgb, var(--accent) 14%, var(--surface));align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;"
        >
          <span id="tts-autoplay-prompt-text" style="font-size:0.88rem;font-weight:600;">
            🔊 Trình nghe đã sẵn sàng — chạm một lần để bắt đầu phát âm thanh chương này
          </span>
          <button type="button" id="tts-autoplay-prompt-btn" class="btn btn-primary btn-sm" onclick="resumeAutoplayPromptTts()">
            ▶ Phát ngay
          </button>
        </div>

        <article class="card reader-paper" id="reader-paper" data-reader-bg="theme">
          <header style="margin-bottom:20px;border-bottom:1px solid var(--border);padding-bottom:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div class="muted" id="reader-ch-stats">
                Chương {chapter.chapter_number} / {totalChapters} · {chapter.word_count} từ · 👁 {chapter.views} lượt đọc
              </div>
              <div style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;">
                <span
                  class="pill pill-genre"
                  id="pack-cache-pill"
                  style="display:none;font-size:0.72rem;"
                  title="Đã tải sẵn gói nén 10 chương (Gzip BLOB) vào bộ nhớ đệm trình duyệt — chuyển chương tức thì không tốn lượt gọi máy chủ"
                />
                {isAdmin && (
                  <span class="pill" id="view-status-pill" style="font-size:0.74rem;">
                    {viewConfig.minChapterWords > 0 && chapter.word_count < viewConfig.minChapterWords
                      ? `Chương < ${viewConfig.minChapterWords} từ: ghi nhận giờ đọc`
                      : `Đang theo dõi lượt đọc (${viewConfig.minReadSeconds}s + ${viewConfig.minScrollPercent}%)`}
                  </span>
                )}
              </div>
            </div>
            <h1 id="reader-ch-title" style="margin:6px 0 0;font-size:1.55rem;">{chapter.title || `Chương ${chapter.chapter_number}`}</h1>
            <div id="reader-top-nav" class="reader-top-nav">
              <span id="reader-top-prev-slot">
                {prevNum ? (
                  <a
                    href={`/story/${story.slug}/chapter/${prevNum}`}
                    class="btn btn-sm js-chapter-nav"
                    data-target-ch={prevNum}
                  >
                    ← Chương trước
                  </a>
                ) : (
                  <span class="btn btn-sm is-disabled" aria-disabled="true">← Chương trước</span>
                )}
              </span>
              <button
                type="button"
                class="btn btn-sm"
                id="reader-top-toc-btn"
                onclick="openReaderTocDrawer()"
                title="Mở mục lục chương"
              >
                📑 {chapter.chapter_number}/{totalChapters}
              </button>
              <span id="reader-top-next-slot">
                {nextNum ? (
                  <a
                    href={`/story/${story.slug}/chapter/${nextNum}`}
                    class="btn btn-primary btn-sm js-chapter-nav"
                    data-target-ch={nextNum}
                  >
                    Chương sau →
                  </a>
                ) : (
                  <span class="btn btn-sm is-disabled" aria-disabled="true">Chương mới nhất</span>
                )}
              </span>
            </div>
          </header>

          <div
            class="reader-note"
            id="reader-note-top"
            style={chapter.author_note_top ? '' : 'display:none;'}
          >
            <strong>Lời tác giả đầu chương:</strong>{' '}
            <span id="reader-note-top-body">{chapter.author_note_top}</span>
          </div>

          <div
            id="reader-content"
            class="reader-content"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />

          <div
            id="reader-pager"
            style="display:none;justify-content:space-between;align-items:center;gap:10px;margin-top:20px;padding-top:14px;border-top:1px dashed var(--border);"
          >
            <button type="button" class="btn btn-sm" id="pager-prev-btn" onclick="flipReaderPage(-1)">
              ← Trang trước
            </button>
            <span class="pill" id="pager-indicator">Trang 1 / 1</span>
            <button type="button" class="btn btn-primary btn-sm" id="pager-next-btn" onclick="flipReaderPage(1)">
              Lật trang sau →
            </button>
          </div>

          <div
            class="reader-note"
            id="reader-note-bottom"
            style={chapter.author_note_bottom ? '' : 'display:none;'}
          >
            <strong>Lời tác giả cuối chương:</strong>{' '}
            <span id="reader-note-bottom-body">{chapter.author_note_bottom}</span>
          </div>
        </article>

        <div id="reader-nav-bar" style="display:flex;justify-content:space-between;gap:10px;margin-top:18px;flex-wrap:wrap;">
          <span id="reader-prev-slot">
            {prevNum ? (
              <a
                href={`/story/${story.slug}/chapter/${prevNum}`}
                class="btn js-chapter-nav"
                data-target-ch={prevNum}
              >
                ← Chương trước
              </a>
            ) : (
              <span class="btn is-disabled" aria-disabled="true">← Chương trước</span>
            )}
          </span>
          <div style="display:inline-flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn" id="reader-bottom-toc-btn" onclick="openReaderTocDrawer()">
              📑 Mục lục ({chapter.chapter_number}/{totalChapters})
            </button>
            <button
              type="button"
              class="btn"
              id="reader-nominate-toggle-btn"
              style="border-color:var(--accent);color:var(--accent);font-weight:700;"
              onclick="var b=document.getElementById('reader-nominate-box');if(b){b.style.display=b.style.display==='none'?'block':'none';}"
            >
              🎫 Đề cử (<span id="reader-story-nom-cnt">{story.nominations_count || 0}</span>)
            </button>
            <a
              href={`/feedback?type=chapter&chapter_id=${encodeURIComponent(chapter.id)}&story_id=${encodeURIComponent(story.id)}&story_slug=${encodeURIComponent(story.slug)}&chapter_num=${chapter.chapter_number}`}
              class="btn"
              id="reader-bottom-report-ch-link"
              title="Báo lỗi chương này (gắn sẵn mã chương cho Admin sửa 1 chạm)"
            >
              🛠 Báo lỗi chương
            </a>
            <a href={`/story/${story.slug}`} class="btn" title="Về trang thông tin truyện">
              Trang truyện
            </a>
          </div>
          <span id="reader-next-slot">
            {nextNum ? (
              <a
                href={`/story/${story.slug}/chapter/${nextNum}`}
                class="btn btn-primary js-next-chapter js-chapter-nav"
                data-target-ch={nextNum}
              >
                Chương sau →
              </a>
            ) : (
              <span class="btn is-disabled" aria-disabled="true">Chương mới nhất</span>
            )}
          </span>
        </div>

        <nav class="reader-mobile-bar" aria-label="Điều hướng đọc trên điện thoại">
          {prevNum ? (
            <a id="reader-mobile-prev" href={`/story/${story.slug}/chapter/${prevNum}`} class="js-chapter-nav" data-target-ch={prevNum}>← Trước</a>
          ) : (
            <span class="is-disabled" aria-disabled="true">← Trước</span>
          )}
          <button type="button" onclick="openReaderTocDrawer()">📑 Mục lục</button>
          {nextNum ? (
            <a id="reader-mobile-next" href={`/story/${story.slug}/chapter/${nextNum}`} class="js-chapter-nav" data-target-ch={nextNum}>Sau →</a>
          ) : (
            <span class="is-disabled" aria-disabled="true">Mới nhất</span>
          )}
          <button type="button" onclick="setReaderToolbarCollapsed(false);toggleReaderToolPanel('font');">Aa Cài đặt</button>
        </nav>
        <button type="button" class="btn btn-primary reader-focus-exit" onclick="toggleReaderFocusMode(false)">
          Thoát tập trung
        </button>

        <div
          id="reader-nominate-box"
          class="card"
          style="display:none;margin-top:12px;padding:12px 16px;border-color:var(--border-strong);"
        >
          {user ? (
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:0.83rem;">
                <strong style="color:var(--accent);">🎫 Đề cử "{story.title}"</strong>
                <span class="pill pill-fandom">
                  Ví phiếu: <strong id="reader-nom-balance">{nominationStatus?.balance ?? 0}</strong>
                </span>
                <span class="pill" id="reader-nom-progress">
                  📖 Đọc hôm nay: {nominationStatus?.validChaptersToday ?? 0}/40 chương (+
                  {nominationStatus?.readTicketsToday ?? 0}/2 phiếu)
                </span>
              </div>
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                <input
                  id="reader-nom-count"
                  class="input"
                  type="number"
                  min={1}
                  max={500}
                  value="1"
                  style="width:86px;height:36px;"
                />
                <input
                  id="reader-nom-note"
                  class="input"
                  type="text"
                  maxlength={200}
                  placeholder="Lời nhắn cổ vũ (tùy chọn)..."
                  style="flex:1;min-width:160px;max-width:260px;height:36px;"
                />
                <button
                  type="button"
                  id="reader-nom-submit"
                  class="btn btn-primary btn-sm"
                  style="height:36px;"
                  onclick={`submitReaderNomination('${story.id}')`}
                >
                  🎫 Gửi phiếu
                </button>
              </div>
              <div id="reader-nom-msg" style="width:100%;font-size:0.82rem;display:none;" />
            </div>
          ) : (
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:0.85rem;">
              <span class="muted">
                Đăng nhập để nhận <strong>+1 Phiếu Đề Cử/ngày</strong> và thêm tối đa{' '}
                <strong>+2 phiếu/ngày</strong> khi đọc hợp lệ mỗi 20 chương!
              </span>
              <a href="/auth" class="btn btn-primary btn-sm">Đăng nhập</a>
            </div>
          )}
        </div>

        <section class="card" id="comments" style="margin-top:24px;">
          <div class="section-head" style="margin-top:0;">
            <h2 id="reader-cmts-heading">Bình luận chương ({commentPage?.total ?? comments.length})</h2>
            <span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <a id="reader-cmt-sort-best" class={`btn btn-sm ${commentPage?.sort !== 'newest' ? 'btn-primary' : ''}`} href={`/story/${story.slug}/chapter/${chapter.chapter_number}?comment_sort=best#comments`}>Hay nhất</a>
              <a id="reader-cmt-sort-newest" class={`btn btn-sm ${commentPage?.sort === 'newest' ? 'btn-primary' : ''}`} href={`/story/${story.slug}/chapter/${chapter.chapter_number}?comment_sort=newest#comments`}>Mới nhất</a>
              <span class="muted">Bấm 💬 cạnh đoạn để bình luận theo đoạn</span>
            </span>
          </div>

          {user ? (
            <form
              id="reader-cmt-form"
              action={`/api/stories/${story.id}/comments`}
              method="post"
              class="grid"
              style="gap:8px;margin-bottom:18px;"
            >
              <input type="hidden" name="chapter_id" id="reader-cmt-chapter-id" value={chapter.id} />
              <input type="hidden" name="redirect_to" id="reader-cmt-redirect" value={`/story/${story.slug}/chapter/${chapter.chapter_number}#comments`} />
              <textarea name="body" rows={3} required placeholder="Viết bình luận về chương này..." />
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <span style="display:flex;gap:12px;flex-wrap:wrap;">
                  <label class="muted" style="font-size:0.84rem;"><input type="checkbox" name="is_private" value="1" /> Riêng tư</label>
                  <label class="muted" style="font-size:0.84rem;"><input type="checkbox" name="is_spoiler" value="1" /> Spoiler</label>
                </span>
                <button type="submit" class="btn btn-primary btn-sm">Gửi bình luận</button>
              </div>
            </form>
          ) : (
            <p class="muted">
              <a href="/auth" style="text-decoration:underline;">Đăng nhập</a> để tham gia bình luận.
            </p>
          )}

          <div id="reader-cmts-list">
          {topComments.length === 0 ? (
            <p class="muted">Chưa có bình luận nào cho chương này.</p>
          ) : (
            topComments.map((cmt) => (
              <div class="comment-item">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                  <strong>
                    {cmt.author_name} {cmt.is_private ? '🔒' : ''} {vipBadgeLabel(cmt.author_vip_plan) ? <span class="pill" style="padding:1px 7px;font-size:0.68rem;background:linear-gradient(135deg,#22d3ee,#818cf8 55%,#c084fc);color:#071014;font-weight:800;">{vipBadgeLabel(cmt.author_vip_plan)}</span> : null}
                  </strong>
                  <span class="muted" style="font-size:0.78rem;">{cmt.created_at}</span>
                </div>
                <CommentBody comment={cmt} />
                <CommentActions comment={cmt} user={user} />
                {(repliesByParent.get(cmt.id) || []).map((rep) => (
                  <div class="comment-item comment-reply" style="margin-top:6px;">
                    <strong>{rep.author_name} {vipBadgeLabel(rep.author_vip_plan) ? <span class="pill" style="padding:1px 7px;font-size:0.68rem;background:linear-gradient(135deg,#22d3ee,#818cf8 55%,#c084fc);color:#071014;font-weight:800;">{vipBadgeLabel(rep.author_vip_plan)}</span> : null}</strong>
                    <CommentBody comment={rep} />
                    <CommentActions comment={rep} user={user} />
                  </div>
                ))}
                {user && (
                  <form
                    action={`/api/stories/${story.id}/comments`}
                    method="post"
                    style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px;"
                  >
                    <input type="hidden" name="chapter_id" value={chapter.id} />
                    <input type="hidden" name="parent_id" value={cmt.id} />
                    <input type="hidden" name="redirect_to" value={`/story/${story.slug}/chapter/${chapter.chapter_number}#comments`} />
                    <input class="input" name="body" required placeholder="Trả lời bình luận này..." style="padding:6px 10px;flex:1;min-width:160px;" />
                    <label class="muted" style="font-size:.8rem;"><input type="checkbox" name="is_spoiler" value="1" /> Spoiler</label>
                    <button type="submit" class="btn btn-sm">Trả lời</button>
                  </form>
                )}
              </div>
            ))
          )}
          </div>
          {commentPage && commentPage.totalPages > 1 ? (
            <nav style="display:flex;gap:8px;justify-content:center;margin-top:16px;">
              {commentPage.page > 1 ? <a class="btn btn-sm" href={`/story/${story.slug}/chapter/${chapter.chapter_number}?comment_sort=${commentPage.sort}&comment_page=${commentPage.page - 1}#comments`}>← Trước</a> : null}
              <span class="pill">Trang {commentPage.page}/{commentPage.totalPages}</span>
              {commentPage.page < commentPage.totalPages ? <a class="btn btn-sm" href={`/story/${story.slug}/chapter/${chapter.chapter_number}?comment_sort=${commentPage.sort}&comment_page=${commentPage.page + 1}#comments`}>Sau →</a> : null}
            </nav>
          ) : null}
        </section>
      </div>
      <script dangerouslySetInnerHTML={{ __html: COMMENT_ACTIONS_SCRIPT }} />

      <div class="tts-floating-bar" id="tts-floating-bar" aria-label="Điều khiển nhanh trình nghe">
        <button type="button" class="btn btn-sm tts-dock-btn" onclick="stepTtsParagraph(-1)" title="Đoạn trước" aria-label="Đoạn trước">
          ⏮<span class="tts-dock-label">Trước</span>
        </button>
        <button type="button" id="tts-dock-play-btn" class="btn btn-primary btn-sm tts-dock-btn" onclick="toggleTTS()" aria-label="Tạm dừng nghe">
          ⏸<span class="tts-dock-label">Tạm dừng</span>
        </button>
        <button type="button" class="btn btn-sm tts-dock-btn" onclick="stepTtsParagraph(1)" title="Đoạn tiếp" aria-label="Đoạn tiếp">
          <span class="tts-dock-label">Tiếp</span>⏭
        </button>
        <span class="pill" id="tts-dock-seg" aria-label="Đoạn 1/1"><span class="tts-seg-word">Đoạn</span><span class="tts-seg-num">1/1</span></span>
        <button type="button" id="tts-follow-btn" class="btn btn-sm" onclick="returnToTtsReading()" title="Nhảy về đoạn đang nghe (chỉ nhảy một lần, không bật cuộn theo)" style="display:none;">
          ◎ Về đoạn đang nghe
        </button>
        <span class="pill pill-fandom" id="tts-dock-sleep" style="display:none;" />
        <button
          type="button"
          class="btn btn-sm tts-dock-btn"
          onclick="setReaderToolbarCollapsed(false);toggleReaderToolPanel('tts');"
          title="Mở bảng cài đặt giọng đọc & hẹn giờ"
          aria-label="Cài đặt trình nghe"
        >
          ⚙<span class="tts-dock-label">Cài đặt</span>
        </button>
        <button type="button" class="btn btn-sm tts-dock-btn" onclick="stopTTS()" title="Tắt trình nghe" aria-label="Dừng trình nghe">
          ⏹<span class="tts-dock-label">Dừng</span>
        </button>
        <button
          type="button"
          id="tts-collapse-btn"
          class="btn btn-sm tts-dock-btn tts-collapse-btn"
          onclick="toggleTtsDockCollapsed()"
          title="Thu gọn trình nghe"
          aria-label="Thu gọn trình nghe"
          aria-expanded="true"
          aria-controls="tts-floating-bar"
        >
          ⌄<span class="tts-dock-label">Thu gọn</span>
        </button>
      </div>

      <div class="toc-drawer-backdrop" id="reader-toc-backdrop" onclick="closeReaderTocDrawer()" />
      <aside class="toc-drawer" id="reader-toc-drawer" aria-label="Mục lục chương truyện">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div style="min-width:0;">
            <h3 style="margin:0;font-size:1.05rem;">📑 Mục lục ({totalChapters} chương)</h3>
            <div class="muted" id="rtoc-subtitle" style="font-size:0.78rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              {story.title} · Đang đọc Chương {chapter.chapter_number}
            </div>
          </div>
          <button type="button" class="btn btn-sm" onclick="closeReaderTocDrawer()">Đóng ×</button>
        </div>

        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <input
            type="search"
            id="rtoc-search"
            class="input"
            placeholder="🔍 Tìm số hoặc tên chương..."
            oninput="scheduleReaderTocSearch()"
            style="flex:1;min-width:140px;min-height:34px;padding:5px 10px;font-size:0.83rem;"
          />
          <button
            type="button"
            id="rtoc-sort-btn"
            class="btn btn-sm"
            onclick="toggleReaderTocSort()"
            style="padding:5px 9px;min-height:34px;font-size:0.78rem;"
            title="Đảo thứ tự chương"
          >
            ⇅ Mới nhất
          </button>
          <a
            href={`/story/${story.slug}?tab=toc#story-toc`}
            class="btn btn-sm"
            style="padding:5px 9px;min-height:34px;font-size:0.78rem;"
            title="Xem trang thông tin truyện"
          >
            ↗ Truyện
          </a>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <select id="rtoc-access" class="input" style="width:auto;min-height:36px;padding:5px 8px;font-size:0.8rem;" onchange="loadReaderTocPage(1)" aria-label="Lọc quyền đọc chương">
            <option value="all">Tất cả</option>
            <option value="free">Miễn phí</option>
            <option value="locked">Có khóa</option>
            <option value="vip">VIP</option>
            <option value="password">Mật khẩu</option>
          </select>
          <input id="rtoc-jump" type="number" min="1" class="input" placeholder="Nhảy C." style="width:92px;min-height:36px;padding:5px 8px;" aria-label="Nhảy tới số chương" />
          <button type="button" class="btn btn-sm" onclick="jumpReaderTocChapter()">Nhảy</button>
          <button type="button" class="btn btn-sm" onclick="loadReaderTocLatest()">Mới nhất</button>
          <button type="button" class="btn btn-sm" onclick="loadReaderTocCurrent()">Đang đọc</button>
        </div>

        <div class="toc-ranges" id="rtoc-ranges" style="margin-bottom:2px;display:none;" />

        <div class="toc-drawer-list" id="rtoc-list">
          <div class="muted" style="padding:12px 4px;">Đang tải danh sách chương...</div>
        </div>
        <div id="rtoc-pagination" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;" />
      </aside>

      <aside class="p-drawer" id="p-drawer">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 id="p-drawer-title" style="margin:0;">Bình luận đoạn văn</h3>
          <button type="button" class="btn btn-sm" onclick="closeParagraphDrawer()">Đóng ×</button>
        </div>
        <p id="p-drawer-excerpt" class="muted" style="font-size:.86rem;line-height:1.5;"></p>
        <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
          <a id="p-drawer-report" class="btn btn-sm" href={`/feedback?type=chapter&chapter_id=${chapter.id}&story_id=${story.id}&story_slug=${story.slug}&chapter_num=${chapter.chapter_number}`}>⚠️ Báo lỗi đoạn này</a>
          <button type="button" class="btn btn-sm" onclick="playTtsFromActiveParagraph()">🔊 Nghe từ đoạn này</button>
        </div>
        <div id="p-drawer-list" style="margin-bottom:14px;"></div>
        {user ? (
          <form onsubmit="submitParagraphComment(event)" class="grid" style="gap:8px;">
            <textarea id="p-drawer-input" rows={3} required maxlength={3000} placeholder="Bình luận về đoạn văn này..." />
            <label class="muted" style="font-size:.84rem;"><input id="p-drawer-spoiler" type="checkbox" /> Spoiler</label>
            <button type="submit" class="btn btn-primary btn-sm">Gửi bình luận đoạn</button>
          </form>
        ) : (
          <a href="/auth" class="btn btn-primary btn-sm">Đăng nhập để bình luận đoạn</a>
        )}
      </aside>

      <script
        dangerouslySetInnerHTML={{
          __html: `
const STORY_ID = ${JSON.stringify(story.id).replace(/</g, '\\u003c')};
let CHAPTER_ID = ${JSON.stringify(chapter.id).replace(/</g, '\\u003c')};
const TOTAL_CHAPTERS = ${Number(totalChapters) || 1};
const R2_CDN_URL = ${JSON.stringify((r2CdnUrl || '').replace(/\/+$/, '')).replace(/</g, '\\u003c')};
const STORY_VER = ${JSON.stringify(`${story.chapter_count || 0}-${(story.updated_at || '').replace(/[^0-9]/g, '')}`).replace(/</g, '\\u003c')};
const IS_LOGGED_IN = ${user ? 'true' : 'false'};
const VIEWER_USER_ID = ${JSON.stringify(user?.id || '').replace(/</g, '\\u003c')};
const IS_ADMIN_READER = ${isAdmin ? 'true' : 'false'};
const SERVER_PROGRESS = ${JSON.stringify(serverProgress).replace(/</g, '\\u003c')};
const CAN_MANAGE = ${canManage ? 'true' : 'false'};
const SERVER_TTS_PREFS = ${JSON.stringify(ttsPreferences).replace(/</g, '\\u003c')};
const SERVER_LISTENING = ${JSON.stringify(serverProgress ? { chapterId: serverProgress.listening_chapter_id || null, chapterNumber: serverProgress.listening_chapter_number || null, paragraphIndex: serverProgress.listening_paragraph_index ?? null, paragraphId: serverProgress.listening_paragraph_id || null } : null).replace(/</g, '\\u003c')};
const CHAPTER_META = ${JSON.stringify({
  storySlug: story.slug,
  storyTitle: story.title,
  chapterNumber: chapter.chapter_number,
  chapterTitle: chapter.title,
  wordCount: chapter.word_count,
  coverUrl: story.cover_url || '',
}).replace(/</g, '\\u003c')};
let VIEW_TOKEN = ${JSON.stringify(viewToken).replace(/</g, '\\u003c')};
const VIEW_CFG = ${JSON.stringify(viewConfig).replace(/</g, '\\u003c')};
let P_COUNTS = ${JSON.stringify(paragraphCounts).replace(/</g, '\\u003c')};
let activePIndex = null;
let activePId = null;
let activePExcerpt = '';


// iOS Safari ignores HTMLAudioElement.volume (hardware buttons only), so
// route media elements through a WebAudio GainNode for real volume control.
// TTS stays on the native <audio> pipeline at every volume so lock-screen /
// background listening keeps playing without WebAudio suspension.
let omniAudioCtx = null;
const omniGainNodes = {};
const omniIsIOSWebKit =
  /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function omniEnsureAudioGraph(elId, vol) {
  try {
    const el = document.getElementById(elId);
    if (!el) return null;
    const v = Math.max(0, Math.min(1, Number(vol)));
    // TTS never goes through a GainNode: iOS suspends AudioContext when the
    // screen locks, which would mute background listening. Native element
    // volume applies on desktop/Android; iOS uses the hardware buttons.
    if (elId === 'tts-audio') return null;
    if (!omniGainNodes[elId]) {
      if (!omniIsIOSWebKit) return null;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!omniAudioCtx) omniAudioCtx = new AC();
    if (omniAudioCtx.state === 'suspended' || omniAudioCtx.state === 'interrupted') {
      omniAudioCtx.resume().catch(() => {});
    }
    if (!omniGainNodes[elId]) {
      const src = omniAudioCtx.createMediaElementSource(el);
      const g = omniAudioCtx.createGain();
      src.connect(g);
      g.connect(omniAudioCtx.destination);
      omniGainNodes[elId] = g;
    }
    omniGainNodes[elId].gain.setTargetAtTime(v, omniAudioCtx.currentTime, 0.03);
    el.volume = 1;
    return omniGainNodes[elId];
  } catch (e) { return null; }
}
function omniSetElementVolume(elId, vol) {
  const v = Math.max(0, Math.min(1, Number(vol)));
  const g = omniEnsureAudioGraph(elId, v);
  const el = document.getElementById(elId);
  if (el && !g) {
    try { el.volume = v; } catch (e) {}
  }
  return g;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (omniAudioCtx && (omniAudioCtx.state === 'suspended' || omniAudioCtx.state === 'interrupted')) {
      omniAudioCtx.resume().catch(() => {});
    }
    if (typeof bgmCtx !== 'undefined' && bgmCtx && bgmPlaying && (bgmCtx.state === 'suspended' || bgmCtx.state === 'interrupted')) {
      bgmCtx.resume().catch(() => {});
    }
  }
});
window.__omniGainValue = function(id) { return omniGainNodes[id] ? omniGainNodes[id].gain.value : null; };
window.__omniAudioState = function() { return omniAudioCtx ? omniAudioCtx.state : null; };

// --- PAGINATED PAGE-FLIP MODE + VALID VIEW TRACKING (Active Dwell + True Scroll / Page-Flip + Anti-Cheat + Offline Queue) ---
let readerPaginationMode = 'scroll'; // 'scroll' | 'paged'
let readerPages = [];
let readerCurPage = 1;
let readerHasFlippedPage = false;
let notifyReaderPageFlip = function() {};

function buildReaderPages() {
  const container = document.getElementById('reader-content');
  if (!container) return [];
  const blocks = Array.from(container.children);
  if (blocks.length === 0) return [];
  const pages = [];
  let curGroup = [];
  let curChars = 0;
  blocks.forEach((node) => {
    const len = (node.textContent || '').length;
    if (curGroup.length > 0 && (curChars + len > 1650 || curGroup.length >= 7)) {
      pages.push(curGroup);
      curGroup = [];
      curChars = 0;
    }
    curGroup.push(node);
    curChars += len;
  });
  if (curGroup.length > 0) pages.push(curGroup);
  return pages;
}

function renderReaderPageView() {
  const pager = document.getElementById('reader-pager');
  const modeBtn = document.getElementById('reader-mode-btn');
  const container = document.getElementById('reader-content');
  if (!container) return;

  if (readerPaginationMode === 'scroll') {
    Array.from(container.children).forEach((el) => { el.style.display = ''; });
    if (pager) pager.style.display = 'none';
    if (modeBtn) {
      modeBtn.textContent = '📖 Lật trang';
      modeBtn.classList.remove('btn-primary');
    }
    return;
  }

  if (readerPages.length === 0) readerPages = buildReaderPages();
  const total = Math.max(1, readerPages.length);
  readerCurPage = Math.max(1, Math.min(total, readerCurPage));
  readerPages.forEach((group, idx) => {
    const visible = (idx + 1) === readerCurPage;
    group.forEach((el) => { el.style.display = visible ? '' : 'none'; });
  });
  if (pager) pager.style.display = 'flex';
  if (modeBtn) {
    modeBtn.textContent = '📜 Cuộn dọc';
    modeBtn.classList.add('btn-primary');
  }
  const ind = document.getElementById('pager-indicator');
  if (ind) ind.textContent = 'Trang ' + readerCurPage + ' / ' + total;
  const prevB = document.getElementById('pager-prev-btn');
  const nextB = document.getElementById('pager-next-btn');
  if (prevB) prevB.disabled = readerCurPage <= 1;
  if (nextB) {
    nextB.textContent = readerCurPage >= total ? '✓ Cuối chương' : 'Lật trang sau →';
    nextB.disabled = readerCurPage >= total;
  }
}

function toggleReaderPaginationMode() {
  readerPaginationMode = readerPaginationMode === 'scroll' ? 'paged' : 'scroll';
  readerPages = buildReaderPages();
  readerCurPage = 1;
  try { localStorage.setItem('omni_reader_mode', readerPaginationMode); } catch(e) {}
  renderReaderPageView();
}

function flipReaderPage(delta) {
  if (readerPaginationMode !== 'paged') return;
  if (readerPages.length === 0) readerPages = buildReaderPages();
  const total = Math.max(1, readerPages.length);
  const next = Math.max(1, Math.min(total, readerCurPage + delta));
  if (next !== readerCurPage || total === 1) {
    readerCurPage = next;
    if (readerCurPage >= 2 || (total === 1 && delta > 0)) {
      readerHasFlippedPage = true;
    }
    renderReaderPageView();
    const shell = document.getElementById('reader-shell');
    if (shell) shell.scrollIntoView({ behavior: 'smooth', block: 'start' });
    notifyReaderPageFlip();
  }
}

(function initSavedReaderMode() {
  try {
    if (localStorage.getItem('omni_reader_mode') === 'paged') {
      readerPaginationMode = 'paged';
      readerPages = buildReaderPages();
      renderReaderPageView();
    }
  } catch(e) {}
})();

(function initValidReadTracker() {
  const MIN_SECS = Math.max(5, Number(VIEW_CFG.minReadSeconds) || 20);
  const MIN_SCROLL = Math.max(5, Number(VIEW_CFG.minScrollPercent) || 35);
  let activeSeconds = 0;
  let maxScrollPct = 0;
  let humanEvents = 0;
  let scrollActions = 0;
  let pageHiddenMs = 0;
  let hiddenSince = document.visibilityState === 'hidden' ? Date.now() : null;
  let viewSent = false;
  let cachedWebglHeadless = null;

  function setStatusPill(text, color) {
    const pill = document.getElementById('view-status-pill');
    if (!pill) return;
    pill.textContent = text;
    if (color) pill.style.color = color;
  }

  function getSessionKey() {
    try {
      let sk = sessionStorage.getItem('omni_read_session');
      if (!sk) {
        sk = 'sess_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        sessionStorage.setItem('omni_read_session', sk);
      }
      return sk;
    } catch(e) {
      return 'sess_fallback';
    }
  }

  function detectHeadlessHint() {
    try {
      if (navigator.webdriver) return true;
      const ua = navigator.userAgent || '';
      if (/HeadlessChrome|PhantomJS|Puppeteer|Playwright|Selenium/i.test(ua)) return true;
      if (window.outerWidth === 0 && window.outerHeight === 0) return true;
      return false;
    } catch(e) {
      return false;
    }
  }

  function detectWebglHeadless() {
    if (cachedWebglHeadless !== null) return cachedWebglHeadless;
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) {
        cachedWebglHeadless = false;
        return false;
      }
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
        cachedWebglHeadless = /SwiftShader|llvmpipe|Mesa OffScreen|Software Rasterizer/i.test(renderer);
        return cachedWebglHeadless;
      }
    } catch(e) {}
    cachedWebglHeadless = false;
    return false;
  }

  function computeContentScrollPct() {
    if (readerPaginationMode === 'paged') {
      const total = Math.max(1, readerPages.length || 1);
      if (!readerHasFlippedPage && readerCurPage <= 1) return 0;
      return Math.max(0, Math.min(100, (readerCurPage / total) * 100));
    }
    const el = document.getElementById('reader-content');
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const docTop = rect.top + window.scrollY;
    const totalH = Math.max(1, el.scrollHeight);
    const scrollableSpan = (docTop + totalH) - window.innerHeight;

    // Ultra-short chapter where content fits inside viewport without scrolling
    if (scrollableSpan <= 48) {
      return (scrollActions > 0 || humanEvents >= 3) ? 100 : 0;
    }
    // Require actual scroll progress beyond top=0 so sitting idle at scrollY=0 reports 0%
    if (window.scrollY <= 4 && scrollActions === 0) {
      return 0;
    }
    const pct = (window.scrollY / scrollableSpan) * 100;
    return Math.max(0, Math.min(100, pct));
  }

  function updateScrollDepth() {
    const pct = computeContentScrollPct();
    if (pct > maxScrollPct) maxScrollPct = pct;
  }

  function onScrollActivity() {
    if (scrollActions < 1000) scrollActions++;
    if (humanEvents < 1000) humanEvents++;
    updateScrollDepth();
    maybeDispatchView('scroll_dwell');
  }

  function onPointerOrKeyActivity(e) {
    if (humanEvents < 1000) humanEvents++;
    if (e && e.type === 'keydown') {
      if (['ArrowDown', 'PageDown', ' '].includes(e.key)) scrollActions++;
      if (readerPaginationMode === 'paged' && e.key === 'ArrowRight') flipReaderPage(1);
      if (readerPaginationMode === 'paged' && e.key === 'ArrowLeft') flipReaderPage(-1);
    }
    updateScrollDepth();
    maybeDispatchView('scroll_dwell');
  }

  ['scroll', 'wheel', 'touchmove'].forEach((evt) => {
    window.addEventListener(evt, onScrollActivity, { passive: true });
  });
  ['pointerdown', 'touchstart', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, onPointerOrKeyActivity, { passive: true });
  });

  notifyReaderPageFlip = function() {
    humanEvents++;
    scrollActions++;
    updateScrollDepth();
    maybeDispatchView('page_flip');
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenSince = Date.now();
    } else if (hiddenSince) {
      pageHiddenMs += Date.now() - hiddenSince;
      hiddenSince = null;
    }
  });

  function enqueueOfflineView() {
    try {
      const raw = localStorage.getItem('omni_offline_view_queue');
      const queue = raw ? JSON.parse(raw) : [];
      if (!queue.some((item) => item.chapterId === CHAPTER_ID)) {
        queue.push({
          chapterId: CHAPTER_ID,
          dwellSeconds: activeSeconds,
          scrollPercent: Math.round(maxScrollPct),
          pageFlipped: readerHasFlippedPage,
          readAt: Math.floor(Date.now() / 1000),
          token: VIEW_TOKEN,
        });
        localStorage.setItem('omni_offline_view_queue', JSON.stringify(queue.slice(-100)));
      }
      if (typeof window.updateOmniOfflineBadge === 'function') window.updateOmniOfflineBadge();
      setStatusPill('📴 Đã lưu lượt đọc ngoại tuyến (tự cộng khi có mạng)', 'var(--accent)');
    } catch(e) {}
  }

  function buildPayload(triggerType) {
    return {
      token: VIEW_TOKEN,
      dwellSeconds: activeSeconds,
      scrollPercent: Math.round(maxScrollPct * 10) / 10,
      pageFlipped: readerHasFlippedPage,
      currentPage: readerPaginationMode === 'paged' ? readerCurPage : undefined,
      totalPages: readerPaginationMode === 'paged' ? Math.max(1, readerPages.length) : undefined,
      triggerType: triggerType || 'scroll_dwell',
      sessionKey: getSessionKey(),
      signals: {
        webdriver: Boolean(navigator.webdriver),
        headlessHint: detectHeadlessHint(),
        webglHeadless: detectWebglHeadless(),
        pluginsCount: navigator.plugins ? navigator.plugins.length : 0,
        languagesCount: navigator.languages ? navigator.languages.length : 1,
        viewportW: window.innerWidth || 0,
        viewportH: window.innerHeight || 0,
        humanEvents: humanEvents,
        scrollActions: scrollActions,
        pageHiddenMs: pageHiddenMs,
        deviceId: typeof window.getOmniDeviceId === 'function' ? window.getOmniDeviceId() : '',
      },
    };
  }

  function maybeDispatchView(triggerType) {
    if (viewSent) return;
    updateScrollDepth();
    const spatialSatisfied = maxScrollPct >= MIN_SCROLL || readerHasFlippedPage;
    if (activeSeconds < MIN_SECS || !spatialSatisfied) return;
    if (humanEvents <= 0) return;

    viewSent = true;
    const payload = buildPayload(triggerType);
    const url = '/api/chapters/' + encodeURIComponent(CHAPTER_ID) + '/view';
    const jsonBody = JSON.stringify(payload);

    if (!navigator.onLine) {
      enqueueOfflineView();
      return;
    }

    // Use sendBeacon during chapter navigation / page unload so browser never cancels the request
    if ((triggerType === 'next_chapter' || triggerType === 'page_leave') && typeof navigator.sendBeacon === 'function') {
      const queued = navigator.sendBeacon(url, new Blob([jsonBody], { type: 'text/plain;charset=UTF-8' }));
      if (queued) return;
    }

    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: jsonBody,
      keepalive: true,
    })
      .then((r) => r.json())
      .then((res) => {
        if (res && res.counted) {
          setStatusPill(
            res.buffered ? '✓ Đã ghi nhận +1 lượt đọc (gom lô)' : '✓ Đã cộng +1 lượt đọc hợp lệ',
            'var(--success)'
          );
        } else if (res && res.reason === 'cooldown_active') {
          setStatusPill('✓ Đã tính lượt đọc trong thời gian chờ chống trùng', 'var(--muted)');
        } else if (res && res.reason === 'below_min_words') {
          setStatusPill('✓ Đã ghi nhận thời gian đọc (chương ngắn)', 'var(--warn)');
        }
        if (res && res.nomination) {
          const nom = res.nomination;
          const balEl = document.getElementById('reader-nom-balance');
          if (balEl && typeof nom.newBalance === 'number') balEl.textContent = String(nom.newBalance);
          const progEl = document.getElementById('reader-nom-progress');
          if (progEl && typeof nom.validChaptersToday === 'number') {
            progEl.textContent =
              '📖 Đọc hôm nay: ' + nom.validChaptersToday + '/40 chương (+' + (nom.readTicketsToday || 0) + '/2 phiếu)';
          }
          if (nom.ticketsAwarded > 0) {
            const toast = document.createElement('div');
            toast.style.cssText =
              'position:fixed;right:18px;bottom:calc(144px + env(safe-area-inset-bottom, 0px));z-index:120;max-width:min(340px, calc(100vw - 36px));padding:12px 15px;border-radius:12px;background:var(--surface-solid);border:1px solid var(--accent);box-shadow:0 10px 30px rgba(0,0,0,0.45);color:var(--text);font-size:0.86rem;line-height:1.45;';
            toast.innerHTML =
              '<strong style="color:var(--accent);display:block;margin-bottom:3px;">🎉 +' +
              nom.ticketsAwarded +
              ' Phiếu Đề Cử miễn phí!</strong>' +
              'Bạn đã đọc hợp lệ <strong>' +
              nom.validChaptersToday +
              '</strong> chương hôm nay. Ví hiện có: <strong>' +
              nom.newBalance +
              ' phiếu</strong>.';
            document.body.appendChild(toast);
            setTimeout(() => {
              try { toast.remove(); } catch (e) {}
            }, 6500);
          }
        }
      })
      .catch(() => {
        // Network dropped mid-read: save to offline queue to sync once back online
        enqueueOfflineView();
      });
  }

  // Tick active reading timer ONLY while tab is visible
  setInterval(() => {
    if (viewSent) return;
    if (document.visibilityState === 'visible') {
      activeSeconds++;
      updateScrollDepth();
      maybeDispatchView('scroll_dwell');
    }
  }, 1000);

  window.flushCurrentChapterViewBeforeNav = function() {
    humanEvents++;
    maybeDispatchView('next_chapter');
  };

  window.submitReaderNomination = async function(storyId) {
    const btn = document.getElementById('reader-nom-submit');
    const cntEl = document.getElementById('reader-nom-count');
    const noteEl = document.getElementById('reader-nom-note');
    const msgEl = document.getElementById('reader-nom-msg');
    const count = Math.max(1, Math.floor(Number(cntEl ? cntEl.value : 1) || 1));
    const note = noteEl ? String(noteEl.value || '').trim() : '';
    if (btn) btn.disabled = true;
    if (msgEl) {
      msgEl.style.display = 'block';
      msgEl.style.color = 'var(--muted)';
      msgEl.textContent = '⏳ Đang gửi Phiếu Đề Cử...';
    }
    try {
      const res = await fetch('/api/stories/' + encodeURIComponent(storyId) + '/nominate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket_count: count, note })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (msgEl) {
          msgEl.style.color = 'var(--danger)';
          msgEl.textContent = '⚠ ' + (data.error || 'Không thể gửi phiếu.');
        }
        return;
      }
      const balEl = document.getElementById('reader-nom-balance');
      if (balEl) balEl.textContent = String(data.balance == null ? 0 : data.balance);
      const stCntEl = document.getElementById('reader-story-nom-cnt');
      if (stCntEl) stCntEl.textContent = String(data.storyNominationsCount == null ? 0 : data.storyNominationsCount);
      if (noteEl) noteEl.value = '';
      if (msgEl) {
        msgEl.style.color = 'var(--success)';
        msgEl.textContent = '✓ ' + (data.message || ('Đã gửi +' + count + ' Phiếu Đề Cử!'));
      }
    } catch (e) {
      if (msgEl) {
        msgEl.style.color = 'var(--danger)';
        msgEl.textContent = '⚠ Lỗi kết nối khi gửi Phiếu Đề Cử.';
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.resetReaderViewTracker = function() {
    activeSeconds = 0;
    maxScrollPct = 0;
    humanEvents = 1;
    scrollActions = 0;
    pageHiddenMs = 0;
    hiddenSince = document.visibilityState === 'hidden' ? Date.now() : null;
    viewSent = false;
    if (VIEW_CFG.minChapterWords > 0 && CHAPTER_META.wordCount < VIEW_CFG.minChapterWords) {
      setStatusPill('Chương < ' + VIEW_CFG.minChapterWords + ' từ: ghi nhận giờ đọc', '');
    } else {
      setStatusPill('Đang theo dõi lượt đọc (' + MIN_SECS + 's + ' + MIN_SCROLL + '%)', '');
    }
  };

  window.addEventListener('pagehide', () => {
    maybeDispatchView('page_leave');
  });
})();

function saveChapterOffline() {
  try {
    const contentEl = document.getElementById('reader-content');
    const raw = localStorage.getItem('omni_offline_chapters');
    const map = raw ? JSON.parse(raw) : {};
    map[CHAPTER_ID] = {
      id: CHAPTER_ID,
      storyId: STORY_ID,
      storySlug: CHAPTER_META.storySlug,
      storyTitle: CHAPTER_META.storyTitle,
      chapterNumber: CHAPTER_META.chapterNumber,
      title: CHAPTER_META.chapterTitle,
      wordCount: CHAPTER_META.wordCount,
      html: contentEl ? contentEl.innerHTML : '',
      offlineToken: VIEW_TOKEN,
      viewConfig: VIEW_CFG,
      savedAt: Date.now(),
    };
    const keys = Object.keys(map);
    if (keys.length > 100) {
      keys.sort((a, b) => (map[a].savedAt || 0) - (map[b].savedAt || 0));
      delete map[keys[0]];
    }
    localStorage.setItem('omni_offline_chapters', JSON.stringify(map));
    fetch('/offline').catch(() => {});
    const btn = document.getElementById('offline-save-btn');
    if (btn) btn.textContent = '✓ Đã lưu ngoại tuyến';
  } catch(e) {
    alert('Bộ nhớ trình duyệt đã đầy, không thể lưu chương ngoại tuyến.');
  }
}
function checkOfflineSaved() {
  try {
    const raw = localStorage.getItem('omni_offline_chapters');
    const map = raw ? JSON.parse(raw) : {};
    const btn = document.getElementById('offline-save-btn');
    if (btn) btn.textContent = map[CHAPTER_ID] ? '✓ Đã lưu ngoại tuyến' : '📥 Lưu ngoại tuyến';
  } catch(e) {}
}
checkOfflineSaved();

function mountParagraphButtons() {
  document.querySelectorAll('#reader-content .reader-paragraph').forEach((p) => {
    p.querySelectorAll('.p-cmt-btn').forEach((oldBtn) => oldBtn.remove());
    const idx = Number(p.getAttribute('data-p-index'));
    const cnt = P_COUNTS[idx] || 0;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'p-cmt-btn' + (cnt > 0 ? ' has-cmts' : '');
    btn.textContent = cnt > 0 ? '💬 ' + cnt : '💬';
    btn.title = 'Bình luận đoạn văn này';
    btn.onclick = () => openParagraphDrawer(idx);
    p.appendChild(btn);
  });
}
mountParagraphButtons();

// --- 50-CHAPTER R2 CDN GZIP PACK PREFETCH + INDEXEDDB & RAM CACHE (0 WORKER CALLS, 0 D1 READS) ---
const PACK_SIZE_CLIENT = 50;
const IDB_PACK_DB = 'omninovel_r2_packs_v2';
const IDB_PACK_STORE = 'packs';
const PACK_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours fresh in IndexedDB (versioned via STORY_VER)
const PACK_TOKEN_MAX_MS = 20 * 60 * 60 * 1000; // 20 hours token validity
const ramPackCache = new Map();
const inFlightPackLoads = new Map();

function getPackIndexForChapter(chNum) {
  return Math.max(0, Math.floor((Math.max(1, Number(chNum) || 1) - 1) / PACK_SIZE_CLIENT));
}

function openPackIndexedDb() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(IDB_PACK_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_PACK_STORE)) {
          db.createObjectStore(IDB_PACK_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}

async function idbGetPack(key) {
  const db = await openPackIndexedDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_PACK_STORE, 'readonly');
      const req = tx.objectStore(IDB_PACK_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}

async function idbPutPack(entry) {
  const db = await openPackIndexedDb();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_PACK_STORE, 'readwrite');
    const store = tx.objectStore(IDB_PACK_STORE);
    store.put(entry);
    // Keep IndexedDB bounded to at most 60 packs (~600 chapters)
    const keysReq = store.getAllKeys();
    keysReq.onsuccess = () => {
      const allKeys = keysReq.result || [];
      if (allKeys.length > 60) {
        for (let i = 0; i < allKeys.length - 60; i++) {
          store.delete(allKeys[i]);
        }
      }
    };
  } catch (e) {}
}

function updatePackCacheIndicator(pack) {
  const pill = document.getElementById('pack-cache-pill');
  if (!pill || !pack || !pack.data) return;
  pill.style.display = 'none';
}

async function ensureReaderPackLoaded(packIndex) {
  const pIdx = Math.max(0, Math.floor(Number(packIndex) || 0));
  const key = STORY_ID + ':v2:' + STORY_VER + ':' + pIdx;
  const now = Date.now();

  const mem = ramPackCache.get(key);
  if (mem && (now - mem.savedAt < PACK_TTL_MS || !navigator.onLine)) {
    return mem;
  }

  if (inFlightPackLoads.has(key)) {
    return inFlightPackLoads.get(key);
  }

  const loader = (async () => {
    const cached = mem || (await idbGetPack(key));
    if (cached && cached.data && (now - cached.savedAt < PACK_TTL_MS || !navigator.onLine)) {
      ramPackCache.set(key, cached);
      return cached;
    }

    if (!navigator.onLine) {
      return cached || null;
    }

    try {
      let data = null;
      let token = '';
      let etag = '';

      // 1) Primary 0-cost path: fetch 50-chapter .json.gz directly from Cloudflare R2 CDN Custom Domain!
      // Simple GET with no custom headers => 0 CORS preflight, 0 Worker requests, 0 D1 reads, CF-Cache-Status: HIT!
      if (R2_CDN_URL) {
        try {
          const cdnUrl =
            R2_CDN_URL +
            '/packs/' +
            encodeURIComponent(STORY_ID) +
            '/p50-' +
            pIdx +
            '.json.gz?v=' +
            encodeURIComponent(STORY_VER);
          const cdnRes = await fetch(cdnUrl);
          if (cdnRes.ok) {
            etag = cdnRes.headers.get('ETag') || '';
            data = await cdnRes.json();
          }
        } catch (cdnErr) {}
      }

      // 2) Fallback: Worker R2/D1 pack API (e.g. lazy self-heal for newly created chapters not yet on CDN)
      if (!data || !Array.isArray(data.chapters)) {
        const headers = {};
        if (cached && cached.etag) {
          headers['If-None-Match'] = cached.etag;
        }
        const res = await fetch('/api/stories/' + encodeURIComponent(STORY_ID) + '/chapter-pack/' + pIdx, {
          headers,
        });

        if (res.status === 304 && cached && cached.data) {
          const freshTok = res.headers.get('X-Omni-Pack-Token') || cached.token || '';
          cached.savedAt = now;
          if (freshTok) {
            cached.token = freshTok;
            cached.tokenAt = now;
          }
          ramPackCache.set(key, cached);
          idbPutPack(cached);
          return cached;
        }

        if (!res.ok) {
          return null;
        }

        token = res.headers.get('X-Omni-Pack-Token') || '';
        etag = res.headers.get('ETag') || '';
        data = await res.json();
      }

      if (!data || !Array.isArray(data.chapters)) return null;

      const entry = {
        key,
        packIndex: pIdx,
        data,
        token,
        etag,
        savedAt: now,
        tokenAt: now,
      };
      ramPackCache.set(key, entry);
      idbPutPack(entry);
      return entry;
    } catch (e) {
      return cached || null;
    } finally {
      inFlightPackLoads.delete(key);
    }
  })();

  inFlightPackLoads.set(key, loader);
  return loader;
}

function updateReaderPrevNextDom(curNum) {
  const slugEnc = encodeURIComponent(CHAPTER_META.storySlug);
  const prevSlot = document.getElementById('reader-prev-slot');
  const nextSlot = document.getElementById('reader-next-slot');
  if (prevSlot) {
    if (curNum > 1) {
      const pNum = curNum - 1;
      prevSlot.innerHTML = '<a href="/story/' + slugEnc + '/chapter/' + pNum + '" class="btn js-chapter-nav" data-target-ch="' + pNum + '">← Chương trước</a>';
    } else {
      prevSlot.innerHTML = '<span class="btn is-disabled" aria-disabled="true">← Chương trước</span>';
    }
  }
  if (nextSlot) {
    if (curNum < TOTAL_CHAPTERS) {
      const nNum = curNum + 1;
      nextSlot.innerHTML = '<a href="/story/' + slugEnc + '/chapter/' + nNum + '" class="btn btn-primary js-next-chapter js-chapter-nav" data-target-ch="' + nNum + '">Chương sau →</a>';
    } else {
      nextSlot.innerHTML = '<span class="btn is-disabled" aria-disabled="true">Chương mới nhất</span>';
    }
  }
  const topPrev = document.getElementById('reader-top-prev-slot');
  const topNext = document.getElementById('reader-top-next-slot');
  const topToc = document.getElementById('reader-top-toc-btn');
  if (topPrev) {
    topPrev.innerHTML = curNum > 1
      ? '<a href="/story/' + slugEnc + '/chapter/' + (curNum - 1) + '" class="btn btn-sm js-chapter-nav" data-target-ch="' + (curNum - 1) + '">← Chương trước</a>'
      : '<span class="btn btn-sm is-disabled" aria-disabled="true">← Chương trước</span>';
  }
  if (topNext) {
    topNext.innerHTML = curNum < TOTAL_CHAPTERS
      ? '<a href="/story/' + slugEnc + '/chapter/' + (curNum + 1) + '" class="btn btn-primary btn-sm js-chapter-nav" data-target-ch="' + (curNum + 1) + '">Chương sau →</a>'
      : '<span class="btn btn-sm is-disabled" aria-disabled="true">Chương mới nhất</span>';
  }
  if (topToc) topToc.textContent = '📑 ' + curNum + '/' + TOTAL_CHAPTERS;
  const mobileBar = document.querySelector('.reader-mobile-bar');
  if (mobileBar && mobileBar.children.length >= 4) {
    mobileBar.children[0].outerHTML = curNum > 1
      ? '<a id="reader-mobile-prev" href="/story/' + slugEnc + '/chapter/' + (curNum - 1) + '" class="js-chapter-nav" data-target-ch="' + (curNum - 1) + '">← Trước</a>'
      : '<span class="is-disabled" aria-disabled="true">← Trước</span>';
    mobileBar.children[2].outerHTML = curNum < TOTAL_CHAPTERS
      ? '<a id="reader-mobile-next" href="/story/' + slugEnc + '/chapter/' + (curNum + 1) + '" class="js-chapter-nav" data-target-ch="' + (curNum + 1) + '">Sau →</a>'
      : '<span class="is-disabled" aria-disabled="true">Mới nhất</span>';
  }
}


function renderClientComment(c, isReply) {
  const spoiler = c.is_spoiler ? ' style="filter:blur(5px);cursor:pointer;" title="Bấm để hiện spoiler" onclick="this.style.filter=\\'none\\'"' : '';
  const likeCount = Number(c.likes_count || 0);
  const canEditOwn = Boolean(VIEWER_USER_ID && c.user_id === VIEWER_USER_ID);
  const canDeleteCmt = Boolean(canEditOwn || IS_ADMIN_READER || CAN_MANAGE);
  const safeId = escapeHtmlClient(c.id);
  const actions = '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">' +
    '<button type="button" class="btn btn-sm" onclick="toggleOmniCommentLike(\\'' + safeId + '\\', this)">' + (c.viewer_liked ? '♥' : '♡') + ' <span>' + likeCount + '</span></button>' +
    (canEditOwn ? '<button type="button" class="btn btn-sm" onclick="editOmniComment(\\'' + safeId + '\\', this)">Sửa</button>' : '') +
    (canDeleteCmt ? '<button type="button" class="btn btn-sm" onclick="deleteOmniComment(\\'' + safeId + '\\', this)">Xóa</button>' : '') +
    (IS_LOGGED_IN ? '<button type="button" class="btn btn-sm" onclick="reportOmniComment(\\'' + safeId + '\\')">Báo cáo</button>' : '') +
    '</div>';
  return '<div class="comment-item' + (isReply ? ' comment-reply' : '') + '" style="margin-top:6px;"><div style="display:flex;justify-content:space-between;gap:8px;"><strong>' +
    escapeHtmlClient(c.author_name) + (c.is_private ? ' 🔒' : '') + (c.is_spoiler ? ' <span class="pill">Spoiler</span>' : '') +
    '</strong><span class="muted" style="font-size:.78rem;">' + escapeHtmlClient(c.created_at || '') + '</span></div>' +
    '<p class="omni-cmt-body" style="margin:4px 0 0;white-space:pre-line;"><span' + spoiler + '>' + escapeHtmlClient(c.body) + '</span></p>' + actions + '</div>';
}
async function refreshParagraphCounts() {
  try {
    const res = await fetch('/api/stories/' + encodeURIComponent(STORY_ID) + '/comments?chapter_id=' + encodeURIComponent(CHAPTER_ID) + '&page_size=50');
    const data = await res.json();
    const counts = {};
    (data.comments || []).forEach((c) => {
      if (!c.parent_id && c.paragraph_index !== null && c.paragraph_index !== undefined) counts[c.paragraph_index] = (counts[c.paragraph_index] || 0) + 1;
    });
    P_COUNTS = counts;
    mountParagraphButtons();
  } catch (e) {}
}
async function loadChapterCommentsOnDemand(chapterId) {
  const listEl = document.getElementById('reader-cmts-list');
  const headEl = document.getElementById('reader-cmts-heading');
  if (!listEl) return;
  listEl.innerHTML = '<p class="muted">⏳ Đang tải bình luận chương...</p>';
  try {
    const res = await fetch('/api/stories/' + encodeURIComponent(STORY_ID) + '/comments?chapter_id=' + encodeURIComponent(chapterId) + '&page_size=50&sort=best');
    const data = await res.json();
    const all = Array.isArray(data.comments) ? data.comments : [];
    const top = all.filter((c) => !c.parent_id && (c.paragraph_index === null || c.paragraph_index === undefined));
    if (headEl) headEl.textContent = 'Bình luận chương (' + (data.total == null ? top.length : data.total) + ')';
    if (top.length === 0) {
      listEl.innerHTML = '<p class="muted">Chưa có bình luận nào cho chương này.</p>';
      return;
    }
    const repliesMap = {};
    all.forEach((c) => {
      if (c.parent_id) {
        repliesMap[c.parent_id] = repliesMap[c.parent_id] || [];
        repliesMap[c.parent_id].push(c);
      }
    });
    listEl.innerHTML = top.map((cmt) => {
      const reps = (repliesMap[cmt.id] || []).map((r) => renderClientComment(r, true)).join('');
      return renderClientComment(cmt, false).replace(/<\\/div>$/, reps + '</div>');
    }).join('');
  } catch (e) {
    listEl.innerHTML = '<p class="muted">Không thể tải bình luận lúc này.</p>';
  }
}

window.loadCurrentChapterComments = function() {
  loadChapterCommentsOnDemand(CHAPTER_ID);
};


async function fetchChapterItemFromSsr(targetHref, num) {
  try {
    const res = await fetch(targetHref, { credentials: 'same-origin', headers: { 'X-Omni-Reader-Swap': '1' } });
    if (!res.ok) return null;
    const htmlText = await res.text();
    const doc = new DOMParser().parseFromString(htmlText, 'text/html');
    const content = doc.getElementById('reader-content');
    if (!content || !content.querySelector('.reader-paragraph')) return null;
    const titleEl = doc.getElementById('reader-ch-title');
    const idMatch = htmlText.match(/CHAPTER_ID = "([^"]+)"/);
    const noteTop = doc.getElementById('reader-note-top-body');
    const noteBot = doc.getElementById('reader-note-bottom-body');
    const words = (content.textContent || '').trim().split(/\s+/).filter(Boolean).length;
    return {
      id: idMatch ? idMatch[1] : CHAPTER_ID,
      n: num,
      title: titleEl ? titleEl.textContent.trim() : ('Chương ' + num),
      words: words,
      views: 0,
      html: content.innerHTML,
      noteTop: noteTop ? noteTop.textContent.trim() : '',
      noteBottom: noteBot ? noteBot.textContent.trim() : '',
    };
  } catch (e) {
    return null;
  }
}

async function navigateReaderChapterInstant(targetNum, targetHref, pushHistory, navOpts) {
  const opts = navOpts || {};
  const keepTtsPlaying = Boolean(opts.continueTts);
  const num = Number(targetNum);
  if (!Number.isInteger(num) || num < 1 || num > TOTAL_CHAPTERS) {
    window.location.href = targetHref;
    return;
  }
  if (num === CHAPTER_META.chapterNumber && pushHistory !== false) {
    closeReaderTocDrawer();
    if (typeof window.omniChapterNavLoading === 'function') window.omniChapterNavLoading(false);
    if (opts.fromToc) {
      // Re-picking the current chapter from the TOC means "read it from
      // the start": go to the top instead of staying at the saved
      // mid-chapter spot the drawer scroll-lock restores on close.
      readerProgressRestored = true;
      const toTop = () => window.scrollTo({ top: 0, behavior: 'instant' });
      if (window.requestAnimationFrame) window.requestAnimationFrame(toTop);
      else toTop();
      scheduleReaderProgressSave();
    }
    return;
  }
  if (!keepTtsPlaying && typeof window.omniChapterNavLoading === 'function') {
    window.omniChapterNavLoading(true, 'Đang tải chương ' + num + '…');
  }

  // Record valid view for outgoing chapter before switching if thresholds were met
  if (typeof window.flushCurrentChapterViewBeforeNav === 'function') {
    window.flushCurrentChapterViewBeforeNav();
  }
  if (!keepTtsPlaying && typeof ttsState !== 'undefined' && ttsState !== 'idle') {
    stopTTS();
  } else if (keepTtsPlaying && !opts.ttsAudioAdopted) {
    stopCurrentPlaybackOnly();
    clearTtsHighlight();
  } else if (keepTtsPlaying && opts.ttsAudioAdopted) {
    // Next chapter audio already playing on the same element: do not
    // pause/remove src, only clear the old chapter highlight.
    clearTtsHighlight();
  }
  closeReaderTocDrawer();
  closeParagraphDrawer();
  if (typeof saveReaderProgress === 'function') saveReaderProgress();
  stopReaderAutoscroll();

  const pIdx = getPackIndexForChapter(num);
  const pack = await ensureReaderPackLoaded(pIdx);
  let chItem = pack && pack.data && Array.isArray(pack.data.chapters)
    ? pack.data.chapters.find((c) => c.n === num)
    : null;

  // No chapter pack (new/exclusive stories, chapter beyond the pack): while
  // TTS is continuing, a full navigation would kill the adopted audio and
  // land on the autoplay prompt — the reported "new chapter, no reading".
  // Fetch the SSR chapter and swap the DOM in place instead.
  if (!chItem && keepTtsPlaying) {
    chItem = await fetchChapterItemFromSsr(targetHref, num);
  }

  // Fallback to full SSR page if chapter is VIP, password-gated, draft, or pack unavailable
  if (!chItem) {
    // Full-page fallback: keep the loading pill up until unload, and a
    // TOC pick still lands at the top of the chapter on the new page.
    if (opts.fromToc && typeof window.omniMarkReaderStartTop === 'function') {
      window.omniMarkReaderStartTop(targetHref.split(/[?#]/)[0]);
    }
    const fallbackUrl = keepTtsPlaying
      ? (targetHref + (targetHref.indexOf('?') === -1 ? '?autoplay_tts=1' : '&autoplay_tts=1'))
      : targetHref;
    window.location.href = fallbackUrl;
    return;
  }

  CHAPTER_ID = chItem.id;
  CHAPTER_META.chapterNumber = chItem.n;
  CHAPTER_META.chapterTitle = chItem.title;
  CHAPTER_META.wordCount = chItem.words;
  if (pack && pack.token) VIEW_TOKEN = pack.token;
  P_COUNTS = {};

  document.title = chItem.title + ' — ' + CHAPTER_META.storyTitle;
  if (pushHistory !== false && window.history && window.history.pushState) {
    window.history.pushState({ omniCh: chItem.n }, '', targetHref);
  }

  const statsEl = document.getElementById('reader-ch-stats');
  if (statsEl) {
    statsEl.textContent = 'Chương ' + chItem.n + ' / ' + TOTAL_CHAPTERS + ' · ' + chItem.words + ' từ · 👁 ' + (chItem.views || 0) + ' lượt đọc';
  }
  const bcCh = document.getElementById('reader-breadcrumb-ch');
  if (bcCh) bcCh.textContent = 'Chương ' + chItem.n;
  const titleEl = document.getElementById('reader-ch-title');
  if (titleEl) titleEl.textContent = chItem.title;
  const tocBadge = document.getElementById('rt-tab-toc-badge');
  if (tocBadge) tocBadge.textContent = chItem.n + '/' + TOTAL_CHAPTERS;
  const botTocBtn = document.getElementById('reader-bottom-toc-btn');
  if (botTocBtn) botTocBtn.textContent = '📑 Mục lục (' + chItem.n + '/' + TOTAL_CHAPTERS + ')';
  const rtocSub = document.getElementById('rtoc-subtitle');
  if (rtocSub) rtocSub.textContent = CHAPTER_META.storyTitle + ' · Đang đọc Chương ' + chItem.n;
  const editLink = document.getElementById('reader-edit-ch-link');
  if (editLink) editLink.setAttribute('href', '/studio/chapter/' + chItem.id);
  const reportHref =
    '/feedback?type=chapter&chapter_id=' + encodeURIComponent(chItem.id) +
    '&story_id=' + encodeURIComponent(STORY_ID) +
    '&story_slug=' + encodeURIComponent(CHAPTER_META.storySlug) +
    '&chapter_num=' + encodeURIComponent(String(chItem.n));
  const repTop = document.getElementById('reader-report-ch-link');
  if (repTop) repTop.setAttribute('href', reportHref);
  const repBot = document.getElementById('reader-bottom-report-ch-link');
  if (repBot) repBot.setAttribute('href', reportHref);
  const pDrawerRep = document.getElementById('p-drawer-report');
  if (pDrawerRep) pDrawerRep.setAttribute('href', reportHref);
  const sortBest = document.getElementById('reader-cmt-sort-best');
  if (sortBest) sortBest.setAttribute('href', targetHref + '?comment_sort=best#comments');
  const sortNew = document.getElementById('reader-cmt-sort-newest');
  if (sortNew) sortNew.setAttribute('href', targetHref + '?comment_sort=newest#comments');

  const noteTopWrap = document.getElementById('reader-note-top');
  const noteTopBody = document.getElementById('reader-note-top-body');
  if (noteTopWrap && noteTopBody) {
    noteTopBody.textContent = chItem.noteTop || '';
    noteTopWrap.style.display = chItem.noteTop ? '' : 'none';
  }
  const noteBotWrap = document.getElementById('reader-note-bottom');
  const noteBotBody = document.getElementById('reader-note-bottom-body');
  if (noteBotWrap && noteBotBody) {
    noteBotBody.textContent = chItem.noteBottom || '';
    noteBotWrap.style.display = chItem.noteBottom ? '' : 'none';
  }

  const contentEl = document.getElementById('reader-content');
  if (contentEl) {
    contentEl.innerHTML = chItem.html || '';
  }

  applyReaderPrefs();
  readerPages = buildReaderPages();
  readerCurPage = 1;
  readerHasFlippedPage = false;
  renderReaderPageView();
  mountParagraphButtons();
  refreshParagraphCounts();
  checkOfflineSaved();
  updateReaderPrevNextDom(chItem.n);
  updatePackCacheIndicator(pack);

  // Update comment form hidden inputs & show zero-cost on-demand loader (saves Worker requests while reading!)
  const cmtChInput = document.getElementById('reader-cmt-chapter-id');
  if (cmtChInput) cmtChInput.value = chItem.id;
  const cmtRedir = document.getElementById('reader-cmt-redirect');
  if (cmtRedir) cmtRedir.value = targetHref + '#comments';
  const cmtHead = document.getElementById('reader-cmts-heading');
  if (cmtHead) cmtHead.textContent = 'Bình luận chương';
  const cmtList = document.getElementById('reader-cmts-list');
  if (cmtList) {
    cmtList.innerHTML = '<button type="button" class="btn btn-sm" onclick="loadCurrentChapterComments()">💬 Tải bình luận của Chương ' + chItem.n + '</button>';
  }

  if (Array.isArray(rtocData)) {
    const tocHit = rtocData.find((x) => x.n === chItem.n);
    if (tocHit) tocHit.r = 1;
    initReaderTocRanges();
    renderReaderTocItems();
  }

  if (typeof window.resetReaderViewTracker === 'function') {
    window.resetReaderViewTracker();
  }

  if (typeof ttsProgrammaticScrollUntil !== 'undefined') { ttsProgrammaticScrollUntil = Date.now() + 400; ttsProgrammaticTargetY = 0; }
  // 'instant', not 'auto': html has scroll-behavior:smooth, so 'auto'
  // animated the jump and could leave the reader mid-chapter. A TOC or
  // prev/next pick starts at the top; only back/forward (popstate)
  // restores the saved position in that chapter.
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (opts.restoreProgress) {
    readerProgressRestored = false;
    setTimeout(restoreReaderProgress, 60);
  } else {
    readerProgressRestored = true;
  }
  scheduleReaderProgressSave();
  if (typeof window.omniChapterNavLoading === 'function') window.omniChapterNavLoading(false);

  if (keepTtsPlaying && opts.ttsAudioAdopted && typeof ttsContinuous !== 'undefined' && ttsContinuous && ttsContinuous.chapterNumber === chItem.n) {
    // Audio for this chapter is already playing (adopted on 'ended'):
    // attach queue/highlight/MediaSession without restarting playback.
    ttsQueue = buildTtsQueue();
    ttsIndex = 0;
    ttsLastTimingIdx = -1;
    if (ttsState !== 'paused' && !(typeof ttsNextPlayBlocked !== 'undefined' && ttsNextPlayBlocked)) ttsState = 'playing';
    updateTtsButtons();
    updateTtsSegmentBadges();
    saveListeningPosition();
    syncTtsFromContinuousTime();
    updateMediaSession();
    updateMediaSessionPosition();
    if (ttsState === 'playing' && typeof ttsPreparing !== 'undefined' && ttsPreparing) {
      setTtsStatus('⏳ Đang chuẩn bị audio chương ' + chItem.n + ' để nghe tiếp…');
    } else if (ttsState === 'playing') {
      setTtsStatus('🌙 Đang nghe nền cả chương — tắt màn hình vẫn đọc tiếp. Điều khiển trên màn hình khóa / thông báo phát nhạc.');
    } else if (typeof ttsNextPlayBlocked !== 'undefined' && ttsNextPlayBlocked) {
      showAutoplayPromptBanner(chItem.n);
      setTtsStatus('Chương ' + chItem.n + ' đã sẵn sàng. Bấm để nghe tiếp chương ' + chItem.n + '.');
    }
  } else if (keepTtsPlaying) {
    ttsQueue = buildTtsQueue();
    if (ttsQueue.length > 0) {
      ttsIndex = 0;
      ttsState = 'playing';
      ttsRunId++;
      updateTtsButtons();
      // fromAutoplayQuery=true: if the browser blocks autoplay after the
      // chapter change, show the play prompt instead of going silent.
      playTtsStep(ttsRunId, true);
    } else {
      stopTTS();
    }
  } else {
    ttsQueue = [];
    ttsIndex = 0;
    updateTtsSegmentBadges();
  }

  // Warm next 10-chapter pack quietly when reader reaches the final chapter of the current pack
  if (chItem.n % PACK_SIZE_CLIENT === 0 && chItem.n < TOTAL_CHAPTERS) {
    setTimeout(() => { ensureReaderPackLoaded(pIdx + 1); }, 1200);
  }
}

function parseChapterNumFromUrl(rawUrl) {
  const clean = String(rawUrl || '').split(/[?#]/)[0];
  const marker = '/chapter/';
  const pos = clean.lastIndexOf(marker);
  if (pos === -1) return 0;
  const tail = clean.slice(pos + marker.length);
  if (!tail) return 0;
  for (let i = 0; i < tail.length; i++) {
    const code = tail.charCodeAt(i);
    if (code < 48 || code > 57) return 0;
  }
  return Number(tail) || 0;
}

// Intercept clicks on Prev/Next chapter buttons and Reader TOC drawer items
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = e.target && e.target.closest ? e.target.closest('a.js-chapter-nav, #rtoc-list a.toc-drawer-item') : null;
  if (!link) return;
  const href = link.getAttribute('href') || '';
  const chNum = parseChapterNumFromUrl(href);
  if (!chNum) return;
  e.preventDefault();
  navigateReaderChapterInstant(chNum, href, true, {
    fromToc: Boolean(link.closest && link.closest('#rtoc-list a.toc-drawer-item')),
  });
});

window.addEventListener('popstate', () => {
  const chNum = parseChapterNumFromUrl(window.location.pathname || '');
  if (chNum) {
    // Back/forward is a return, not a fresh pick: restore the position
    // saved in that chapter.
    navigateReaderChapterInstant(chNum, window.location.pathname, false, { restoreProgress: true });
  }
});

// Prefetch the current 10-chapter Gzip BLOB pack into RAM + IndexedDB right after initial paint
(function bootReaderPackPrefetch() {
  const boot = () => {
    const curPackIdx = getPackIndexForChapter(CHAPTER_META.chapterNumber);
    ensureReaderPackLoaded(curPackIdx).then((pack) => {
      if (pack) updatePackCacheIndicator(pack);
    });
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(boot, { timeout: 1200 });
  } else {
    setTimeout(boot, 400);
  }
})();

async function openParagraphDrawer(idx) {
  activePIndex = idx;
  const el = document.querySelector('#reader-content [data-p-index="' + idx + '"]');
  activePId = el ? el.getAttribute('data-p-id') : null;
  activePExcerpt = el ? String(el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 280) : '';
  document.getElementById('p-drawer-title').textContent = 'Bình luận đoạn #' + (idx + 1);
  const excerptEl = document.getElementById('p-drawer-excerpt');
  if (excerptEl) excerptEl.textContent = activePExcerpt ? '“' + activePExcerpt + '”' : '';
  const reportEl = document.getElementById('p-drawer-report');
  if (reportEl) {
    reportEl.href = '/feedback?type=chapter&chapter_id=' + encodeURIComponent(CHAPTER_ID) +
      '&story_id=' + encodeURIComponent(STORY_ID) +
      '&story_slug=' + encodeURIComponent(CHAPTER_META.storySlug) +
      '&chapter_num=' + encodeURIComponent(String(CHAPTER_META.chapterNumber)) +
      '&paragraph_index=' + encodeURIComponent(String(idx)) +
      (activePId ? '&paragraph_id=' + encodeURIComponent(activePId) : '') +
      (activePExcerpt ? '&paragraph_excerpt=' + encodeURIComponent(activePExcerpt) : '');
  }
  document.getElementById('p-drawer').classList.add('open');
  const list = document.getElementById('p-drawer-list');
  list.innerHTML = '<div class="muted">Đang tải...</div>';
  const params = new URLSearchParams({ chapter_id: CHAPTER_ID, paragraph_index: String(idx), sort: 'best', page_size: '50' });
  if (activePId) params.set('paragraph_id', activePId);
  const res = await fetch('/api/stories/' + encodeURIComponent(STORY_ID) + '/comments?' + params.toString());
  const data = await res.json();
  const cmts = data.comments || [];
  if (cmts.length === 0) {
    list.innerHTML = '<div class="muted">Chưa có bình luận nào cho đoạn này.</div>';
    return;
  }
  const replies = {};
  cmts.forEach((c) => { if (c.parent_id) { replies[c.parent_id] = replies[c.parent_id] || []; replies[c.parent_id].push(c); } });
  list.innerHTML = cmts.filter((c) => !c.parent_id).map((c) => {
    const reps = (replies[c.id] || []).map((r) => renderClientComment(r, true)).join('');
    const replyForm = IS_LOGGED_IN
      ? '<form onsubmit="submitParagraphReply(event,\\'' + c.id + '\\')" style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;"><input class="input" name="body" required maxlength="3000" placeholder="Trả lời..." style="flex:1;min-width:160px;padding:6px 10px;" /><label class="muted" style="font-size:.8rem;"><input type="checkbox" name="is_spoiler" /> Spoiler</label><button class="btn btn-sm" type="submit">Trả lời</button></form>'
      : '';
    return renderClientComment(c, false).replace(/<\\/div>$/, reps + replyForm + '</div>');
  }).join('');
}
function playTtsFromActiveParagraph() {
  const el = activePIndex === null ? null : document.querySelector('#reader-content [data-p-index="' + activePIndex + '"]');
  if (el && typeof playTtsFromParagraphEl === 'function') playTtsFromParagraphEl(el);
}
async function submitParagraphReply(e, parentId) {
  e.preventDefault();
  const form = e.target;
  const body = form.body.value;
  const spoiler = form.is_spoiler && form.is_spoiler.checked;
  const res = await fetch('/api/stories/' + encodeURIComponent(STORY_ID) + '/comments', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chapter_id: CHAPTER_ID, paragraph_index: activePIndex, paragraph_id: activePId, paragraph_excerpt: activePExcerpt, parent_id: parentId, body, is_spoiler: spoiler ? 1 : 0 })
  });
  if (!res.ok) { const err = await res.json().catch(() => ({})); alert(err.error || 'Lỗi gửi trả lời'); return; }
  openParagraphDrawer(activePIndex);
}

function closeParagraphDrawer() {
  document.getElementById('p-drawer').classList.remove('open');
}

// --- READER TABLE OF CONTENTS (server-paginated drawer) ---
let rtocData = null;
let rtocLoading = false;
let rtocDesc = false;
let rtocRange = 'all';
let rtocPage = 1;
let rtocTotalPages = 1;
let rtocTotal = TOTAL_CHAPTERS;
let rtocFiltered = TOTAL_CHAPTERS;
let rtocSearchTimer = null;
let rtocAbort = null;

function syncReaderTocTabActive(isOpen) {
  const tab = document.getElementById('rt-tab-toc');
  if (tab) tab.classList.toggle('active', Boolean(isOpen));
}
function toggleReaderTocDrawer() {
  const drawer = document.getElementById('reader-toc-drawer');
  if (drawer && drawer.classList.contains('open')) closeReaderTocDrawer();
  else openReaderTocDrawer();
}
async function openReaderTocDrawer() {
  const drawer = document.getElementById('reader-toc-drawer');
  const backdrop = document.getElementById('reader-toc-backdrop');
  if (!drawer) return;
  if (typeof toggleReaderToolPanel === 'function') toggleReaderToolPanel(null);
  drawer.classList.add('open');
  if (backdrop) backdrop.classList.add('open');
  syncReaderTocTabActive(true);
  if (!rtocData) await loadReaderTocPage(1, { focus: CHAPTER_META.chapterNumber });
  else scrollToCurrentReaderTocItem();
}
function closeReaderTocDrawer() {
  const drawer = document.getElementById('reader-toc-drawer');
  const backdrop = document.getElementById('reader-toc-backdrop');
  if (drawer) drawer.classList.remove('open');
  if (backdrop) backdrop.classList.remove('open');
  syncReaderTocTabActive(false);
}
async function loadReaderTocPage(page, opts) {
  opts = opts || {};
  const listEl = document.getElementById('rtoc-list');
  if (rtocAbort) rtocAbort.abort();
  rtocAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
  rtocLoading = true;
  if (listEl) {
    listEl.setAttribute('aria-busy', 'true');
    listEl.innerHTML = '<div class="muted" style="padding:12px 4px;">⏳ Đang tải mục lục...</div>';
  }
  const qEl = document.getElementById('rtoc-search');
  const accessEl = document.getElementById('rtoc-access');
  const params = new URLSearchParams();
  params.set('page', String(Math.max(1, Number(page) || 1)));
  params.set('page_size', '50');
  params.set('sort', rtocDesc ? 'desc' : 'asc');
  if (qEl && qEl.value.trim()) params.set('q', qEl.value.trim());
  if (accessEl && accessEl.value !== 'all') params.set('access', accessEl.value);
  if (opts.focus) params.set('focus', String(opts.focus));
  try {
    const res = await fetch(
      '/api/stories/' + encodeURIComponent(CHAPTER_META.storySlug) + '/toc?' + params.toString(),
      rtocAbort ? { signal: rtocAbort.signal } : undefined
    );
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.chapters)) throw new Error('toc');
    rtocData = data.chapters;
    rtocPage = data.page || 1;
    rtocTotalPages = data.totalPages || 1;
    rtocTotal = data.total || TOTAL_CHAPTERS;
    rtocFiltered = data.filtered == null ? rtocTotal : data.filtered;
    initReaderTocRanges();
    renderReaderTocItems();
    if (opts.focus) scrollToCurrentReaderTocItem();
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    if (listEl) {
      listEl.innerHTML = '<div class="muted" style="padding:12px 4px;">Không thể tải mục lục. <a href="/story/' +
        encodeURIComponent(CHAPTER_META.storySlug) + '?tab=toc#story-toc" style="color:var(--accent);text-decoration:underline;">Mở trang truyện</a></div>';
    }
  } finally {
    rtocLoading = false;
    if (listEl) listEl.removeAttribute('aria-busy');
  }
}
function scheduleReaderTocSearch() {
  clearTimeout(rtocSearchTimer);
  rtocSearchTimer = setTimeout(() => loadReaderTocPage(1), 260);
}
function jumpReaderTocChapter() {
  const input = document.getElementById('rtoc-jump');
  const num = Math.floor(Number(input ? input.value : 0));
  if (!num || num < 1) return;
  const href = '/story/' + encodeURIComponent(CHAPTER_META.storySlug) + '/chapter/' + num;
  if (typeof window.omniMarkReaderStartTop === 'function') window.omniMarkReaderStartTop(href);
  if (typeof window.omniChapterNavLoading === 'function') window.omniChapterNavLoading(true, 'Đang tải chương ' + num + '…');
  window.location.href = href;
}
function loadReaderTocLatest() {
  rtocDesc = true;
  const btn = document.getElementById('rtoc-sort-btn');
  if (btn) btn.textContent = '⇅ Cũ nhất';
  loadReaderTocPage(1);
}
function loadReaderTocCurrent() {
  const qEl = document.getElementById('rtoc-search');
  const accessEl = document.getElementById('rtoc-access');
  if (qEl) qEl.value = '';
  if (accessEl) accessEl.value = 'all';
  loadReaderTocPage(1, { focus: CHAPTER_META.chapterNumber });
}
function initReaderTocRanges() {
  const box = document.getElementById('rtoc-ranges');
  if (!box) return;
  if (rtocTotalPages <= 1) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }
  const buttons = [];
  const step = rtocTotalPages > 40 ? Math.ceil(rtocTotalPages / 40) : 1;
  for (let page = 1; page <= rtocTotalPages; page += step) {
    const startNum = rtocDesc
      ? Math.max(1, rtocFiltered - (page - 1) * 50)
      : (page - 1) * 50 + 1;
    const endNum = rtocDesc
      ? Math.max(1, rtocFiltered - page * 50 + 1)
      : Math.min(page * 50, rtocFiltered);
    buttons.push(
      '<button type="button" class="toc-range-btn' + (page === rtocPage ? ' active' : '') +
      '" onclick="loadReaderTocPage(' + page + ')">' +
      Math.min(startNum, endNum) + '–' + Math.max(startNum, endNum) + '</button>'
    );
  }
  box.innerHTML = buttons.join('');
  box.style.display = 'flex';
}
function selectReaderTocRange(range) {
  rtocRange = range;
  loadReaderTocPage(1);
}
function toggleReaderTocSort() {
  rtocDesc = !rtocDesc;
  const btn = document.getElementById('rtoc-sort-btn');
  if (btn) btn.textContent = rtocDesc ? '⇅ Cũ nhất' : '⇅ Mới nhất';
  loadReaderTocPage(1);
}
function renderReaderTocItems() {
  const listEl = document.getElementById('rtoc-list');
  const pagerEl = document.getElementById('rtoc-pagination');
  if (!listEl || !Array.isArray(rtocData)) return;
  const curNum = Number(CHAPTER_META.chapterNumber) || 1;
  const slugEnc = encodeURIComponent(CHAPTER_META.storySlug);
  if (!rtocData.length) {
    listEl.innerHTML = '<div class="muted" style="padding:12px 4px;">Không tìm thấy chương phù hợp.</div>';
  } else {
    listEl.innerHTML = rtocData.map((ch) => {
      const isCur = ch.n === curNum;
      const cls = 'toc-drawer-item' + (ch.r ? ' is-read' : '') + (isCur ? ' is-current' : '');
      const badges =
        (ch.v ? '<span class="pill" style="padding:1px 5px;font-size:0.68rem;">VIP</span>' : '') +
        (ch.p ? '<span class="pill" style="padding:1px 5px;font-size:0.68rem;">🔒 Mật khẩu</span>' : '') +
        (ch.h ? '<span class="pill pill-warning" style="padding:1px 5px;font-size:0.68rem;">Ẩn</span>' : '') +
        (isCur ? '<span class="pill" style="padding:1px 6px;font-size:0.68rem;border-color:var(--accent);color:var(--accent);">Đang đọc</span>' : '');
      return '<a href="/story/' + slugEnc + '/chapter/' + ch.n + '" class="' + cls + '"' +
        (isCur ? ' id="rtoc-current-item"' : '') + '>' +
        (ch.r ? '<span class="toc-read-mark">✓</span>' : '') +
        '<span class="toc-ch-num">C.' + ch.n + '</span>' +
        '<span class="toc-ch-title">' + escapeHtmlClient(ch.t) + '</span>' + badges + '</a>';
    }).join('');
  }
  if (pagerEl) {
    pagerEl.innerHTML =
      '<button type="button" class="btn btn-sm" ' + (rtocPage <= 1 ? 'disabled' : '') +
      ' onclick="loadReaderTocPage(' + (rtocPage - 1) + ')">← Trước</button>' +
      '<span class="muted" style="font-size:0.8rem;">Trang ' + rtocPage + '/' + rtocTotalPages +
      ' · ' + rtocFiltered.toLocaleString() + ' chương</span>' +
      '<button type="button" class="btn btn-sm" ' + (rtocPage >= rtocTotalPages ? 'disabled' : '') +
      ' onclick="loadReaderTocPage(' + (rtocPage + 1) + ')">Sau →</button>';
  }
}
function scrollToCurrentReaderTocItem() {
  setTimeout(() => {
    const cur = document.getElementById('rtoc-current-item');
    if (cur && cur.scrollIntoView) {
      try { cur.scrollIntoView({ block: 'center' }); } catch (e) {}
    }
  }, 40);
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const drawer = document.getElementById('reader-toc-drawer');
    if (drawer && drawer.classList.contains('open')) closeReaderTocDrawer();
    const pDrawer = document.getElementById('p-drawer');
    if (pDrawer && pDrawer.classList.contains('open')) closeParagraphDrawer();
  }
});

function escapeHtmlClient(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

async function submitParagraphComment(e) {
  e.preventDefault();
  const input = document.getElementById('p-drawer-input');
  const res = await fetch('/api/stories/' + STORY_ID + '/comments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chapter_id: CHAPTER_ID, paragraph_index: activePIndex, paragraph_id: activePId, paragraph_excerpt: activePExcerpt, body: input.value, is_spoiler: (document.getElementById('p-drawer-spoiler') || {}).checked ? 1 : 0 })
  });
  if (!res.ok) { const err = await res.json(); alert(err.error || 'Lỗi gửi bình luận'); return; }
  input.value = '';
  const sp = document.getElementById('p-drawer-spoiler'); if (sp) sp.checked = false;
  P_COUNTS[activePIndex] = (P_COUNTS[activePIndex] || 0) + 1;
  openParagraphDrawer(activePIndex);
}

// --- COLLAPSIBLE READER TOOLBAR (FONT / TTS / BGM PANELS + MINI FLOATING PILL) ---
// An open settings panel (font / TTS / BGM) stays open while the page
// scrolls — manual scrolling and the TTS follow-scroll that jumps paragraph
// to paragraph must never close it, or the reader cannot adjust rate,
// volume or background music continuously. It closes only on an explicit
// action: its tab/close button, a clear tap outside the toolbar, or Esc.
let activeReaderPanel = null;

function renderReaderToolbarState(collapsed) {
  const tb = document.getElementById('reader-toolbar');
  const pill = document.getElementById('reader-mini-pill');
  if (!tb || !pill) return;
  tb.classList.toggle('is-collapsed', Boolean(collapsed));
  pill.classList.toggle('visible', Boolean(collapsed));
  if (typeof window.syncOmniReaderToolbarDock === 'function') window.syncOmniReaderToolbarDock();
}

function setReaderToolbarCollapsed(collapsed) {
  if (collapsed) {
    toggleReaderToolPanel(null);
  }
  renderReaderToolbarState(collapsed);
  try { localStorage.setItem('omni_reader_tb_collapsed', collapsed ? '1' : '0'); } catch(e) {}
}

function toggleReaderToolPanel(panel) {
  const next = (panel && activeReaderPanel !== panel) ? panel : null;
  activeReaderPanel = next;
  document.body.classList.toggle('reader-tool-panel-open', Boolean(next));
  if (next) {
    // While a settings panel is open the chapter nav bar must not
    // auto-hide (and drag the TTS dock with it): bring it back now; the
    // auto-hide scroll handler also pauses until the panel closes.
    const navBar = document.querySelector('.reader-mobile-bar');
    if (navBar) navBar.classList.remove('nav-auto-hidden');
    document.body.classList.remove('reader-nav-auto-hidden');
  }
  ['font', 'tts', 'bgm'].forEach((key) => {
    const pEl = document.getElementById('rt-panel-' + key);
    const tEl = document.getElementById('rt-tab-' + key);
    const aEl = document.getElementById('rt-arrow-' + key);
    const isOpen = next === key;
    if (pEl) pEl.classList.toggle('open', isOpen);
    if (tEl) tEl.classList.toggle('active', isOpen);
    if (aEl) aEl.textContent = isOpen ? '▴' : '▾';
  });
  if (typeof window.syncOmniReaderToolbarDock === 'function') window.syncOmniReaderToolbarDock();
  fitReaderToolPanelAboveDock();
}

// The CSS max-height assumes the toolbar is docked at the top; in flow it
// can sit lower (tall chapter header), letting an open panel slide over
// the TTS dock. Cap the panel against the dock's real position (and the
// follow/sleep chips floating above it) so the dock always stays tappable;
// the panel scrolls internally instead.
function fitReaderToolPanelAboveDock() {
  if (!activeReaderPanel) return;
  const panel = document.getElementById('rt-panel-' + activeReaderPanel);
  const dock = document.getElementById('tts-floating-bar');
  if (!panel) return;
  if (!dock || !dock.classList.contains('visible')) {
    panel.style.maxHeight = '';
    return;
  }
  let limitTop = dock.getBoundingClientRect().top;
  ['tts-follow-btn', 'tts-dock-sleep'].forEach((id) => {
    const chip = document.getElementById(id);
    if (chip && getComputedStyle(chip).display !== 'none') {
      limitTop = Math.min(limitTop, chip.getBoundingClientRect().top);
    }
  });
  const panelTop = panel.getBoundingClientRect().top;
  const available = Math.floor(limitTop - panelTop - 12);
  panel.style.maxHeight = Math.max(56, available) + 'px';
}
let readerPanelFitRaf = 0;
function scheduleReaderPanelFit() {
  if (!activeReaderPanel || readerPanelFitRaf) return;
  readerPanelFitRaf = requestAnimationFrame(() => {
    readerPanelFitRaf = 0;
    fitReaderToolPanelAboveDock();
  });
}
window.addEventListener('resize', scheduleReaderPanelFit, { passive: true });
window.addEventListener('scroll', scheduleReaderPanelFit, { passive: true });

// Close an open settings panel only on a clear tap outside it. A tap is a
// short press with almost no movement, so scrolling/swiping past the panel
// (manual or TTS follow-scroll) never closes it. Taps on the toolbar
// itself, the TTS dock, the chapter nav bar and drawers are not "outside".
(function bindReaderPanelOutsideTap() {
  let downX = 0; let downY = 0; let downAt = 0; let downOutside = false;
  function isOutside(target) {
    if (!target || !target.closest) return true;
    return !target.closest(
      '#reader-toolbar-wrap, #tts-floating-bar, .reader-mobile-bar, ' +
      '.toc-drawer, .toc-drawer-backdrop, .p-drawer, .admin-chat-dock'
    );
  }
  function tryClose(x, y, target) {
    if (!downOutside || !activeReaderPanel) return;
    if (Date.now() - downAt > 500) return;
    if (Math.abs(x - downX) > 10 || Math.abs(y - downY) > 10) return;
    if (!isOutside(target)) return;
    downOutside = false;
    toggleReaderToolPanel(null);
  }
  document.addEventListener('pointerdown', (e) => {
    downOutside = Boolean(activeReaderPanel) && isOutside(e.target);
    downX = e.clientX; downY = e.clientY; downAt = Date.now();
  }, { passive: true });
  document.addEventListener('pointerup', (e) => {
    tryClose(e.clientX, e.clientY, e.target);
    downOutside = false;
  }, { passive: true });
  // While the TTS follow-scroll is animating, the browser may cancel the
  // pointer stream for a genuine tap; touchend/click still report it.
  // A scroll swipe moves far past the tap threshold (and suppresses
  // click), so these fallbacks cannot close the panel on scroll.
  document.addEventListener('touchend', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (t) tryClose(t.clientX, t.clientY, e.target);
  }, { passive: true });
  document.addEventListener('click', (e) => {
    tryClose(e.clientX, e.clientY, e.target);
    downOutside = false;
  }, { passive: true });
  // Esc closes the panel even when a slider/checkbox inside it has focus;
  // native dropdowns and text fields keep their own Esc behaviour.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !activeReaderPanel) return;
    const t = e.target;
    if (t && (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (t && t.tagName === 'INPUT' && ['text', 'search', 'number', 'email', 'password'].indexOf(t.type) !== -1) return;
    toggleReaderToolPanel(null);
  });
})();

function stepReaderFontSize(delta) {
  const sizeEl = document.getElementById('r-size');
  if (!sizeEl) return;
  const next = Math.max(15, Math.min(28, (Number(sizeEl.value) || 19) + delta));
  sizeEl.value = String(next);
  applyReaderPrefs();
}

function syncReaderMiniIndicators() {
  const ttsActive = typeof ttsState !== 'undefined' && (ttsState === 'playing' || ttsState === 'paused');
  const bgmActive = typeof bgmPlaying !== 'undefined' && bgmPlaying;
  const ttsTab = document.getElementById('rt-tab-tts');
  const ttsLbl = document.getElementById('rt-tts-tab-label');
  const bgmTab = document.getElementById('rt-tab-bgm');
  const bgmLbl = document.getElementById('rt-bgm-tab-label');
  const miniLbl = document.getElementById('reader-mini-label');

  if (ttsTab) ttsTab.classList.toggle('is-playing', ttsActive);
  if (ttsLbl) {
    // Honest state: "Đang chuẩn bị" until audio is really playing;
    // "Đang đọc" only once sound has started.
    const preparing = typeof ttsPreparing !== 'undefined' && ttsPreparing && ttsState === 'playing';
    ttsLbl.textContent = preparing ? '⏳ Đang chuẩn bị' : ttsState === 'playing' ? '🔊 Đang đọc' : ttsState === 'paused' ? '⏸ Đã dừng' : '🔊 Trình nghe';
  }
  if (bgmTab) bgmTab.classList.toggle('is-playing', bgmActive);
  if (bgmLbl) {
    bgmLbl.textContent = bgmActive ? '⋯ Thêm · 🎵' : '⋯ Thêm';
  }
  if (miniLbl) {
    const tags = ['⚙ Công cụ'];
    if (ttsActive) tags.push(typeof ttsPreparing !== 'undefined' && ttsPreparing && ttsState === 'playing' ? '⏳' : ttsState === 'playing' ? '🔊' : '⏸');
    if (bgmActive) tags.push('🎵');
    miniLbl.textContent = tags.join(' · ');
  }
}

(function initReaderToolbarPrefs() {
  try {
    const savedCollapsed = localStorage.getItem('omni_reader_tb_collapsed') === '1';
    renderReaderToolbarState(savedCollapsed);
  } catch(e) {}
})();

function setReaderTheme(t) {
  if (typeof switchOmniTheme === 'function') switchOmniTheme(t);
}
window.addEventListener('scroll', () => {
  const bar = document.getElementById('read-progress');
  const max = document.documentElement.scrollHeight - window.innerHeight;
  const pct = max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0;
  if (bar) bar.style.width = pct + '%';
  const label = document.getElementById('read-progress-label');
  if (label) label.textContent = Math.round(pct) + '%';
  // Deliberately no panel handling here: scrolling (manual, autoscroll or
  // TTS follow-scroll between paragraphs) must not close an open settings
  // panel. See bindReaderPanelOutsideTap for the explicit close paths.
}, { passive: true });
let readerPrefsSyncTimer = null;
let readerPrefsHydratedFromServer = false;
function collectReaderPrefs() {
  const val = (id, fallback) => {
    const el = document.getElementById(id);
    return el ? el.value : fallback;
  };
  return {
    font: val('r-font', '"Noto Serif", Georgia, serif'),
    size: Number(val('r-size', 19)) || 19,
    lh: Number(val('r-lh', 1.85)) || 1.85,
    lineHeight: Number(val('r-lh', 1.85)) || 1.85,
    width: Number(val('r-width', 720)) || 720,
    align: val('r-align', 'left'),
    background: val('r-bg', 'theme'),
    autoscrollSpeed: Number(val('r-autoscroll-speed', 40)) || 40,
    focusMode: document.body.classList.contains('reader-focus-mode'),
    mode: typeof readerPaginationMode !== 'undefined' ? readerPaginationMode : 'scroll',
  };
}
function setReaderPrefsControls(saved) {
  if (!saved) return;
  const setVal = (id, value) => {
    const el = document.getElementById(id);
    if (!el || value === undefined || value === null) return;
    if (el.tagName === 'SELECT' && !Array.from(el.options).some((o) => o.value === String(value))) return;
    el.value = String(value);
  };
  setVal('r-font', saved.font);
  setVal('r-size', saved.size);
  setVal('r-lh', saved.lh || saved.lineHeight);
  setVal('r-width', saved.width);
  setVal('r-align', saved.align);
  setVal('r-bg', saved.background);
  setVal('r-autoscroll-speed', saved.autoscrollSpeed);
  if (saved.mode === 'paged' || saved.mode === 'scroll') {
    try { localStorage.setItem('omni_reader_mode', saved.mode); } catch(e) {}
  }
  if (saved.focusMode) document.body.classList.add('reader-focus-mode');
}
function applyReaderPrefs() {
  const fontEl = document.getElementById('r-font');
  const sizeEl = document.getElementById('r-size');
  const lhEl = document.getElementById('r-lh');
  const content = document.getElementById('reader-content');
  if (!fontEl || !sizeEl || !content) return;
  const prefs = collectReaderPrefs();
  const lh = Math.max(1.4, Math.min(2.4, prefs.lineHeight)).toFixed(2).replace(/0$/, '');
  content.style.setProperty('--reader-font', prefs.font);
  content.style.setProperty('--reader-size', prefs.size + 'px');
  content.style.setProperty('--reader-lh', lh);
  content.style.setProperty('--reader-align', prefs.align);
  const shell = document.getElementById('reader-shell');
  if (shell) shell.style.setProperty('--reader-width', prefs.width + 'px');
  const paper = document.getElementById('reader-paper');
  if (paper) paper.setAttribute('data-reader-bg', prefs.background);
  const badge = document.getElementById('rt-size-badge');
  if (badge) badge.textContent = prefs.size + 'px';
  const spdLbl = document.getElementById('r-autoscroll-speed-label');
  if (spdLbl) spdLbl.textContent = prefs.autoscrollSpeed;
  const lhLbl = document.getElementById('r-lh-label');
  if (lhLbl) lhLbl.textContent = lh;
  try { localStorage.setItem('omni_reader_prefs', JSON.stringify(prefs)); } catch(e) {}
  if (IS_LOGGED_IN && readerPrefsHydratedFromServer) {
    clearTimeout(readerPrefsSyncTimer);
    readerPrefsSyncTimer = setTimeout(() => {
      fetch('/api/reader/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prefs),
        keepalive: true,
      }).catch(() => {});
    }, 700);
  }
}
(function initPrefs(){
  try {
    const saved = JSON.parse(localStorage.getItem('omni_reader_prefs') || '{}');
    setReaderPrefsControls(saved);
    applyReaderPrefs();
  } catch(e){}
  if (IS_LOGGED_IN) {
    fetch('/api/reader/preferences')
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (data && data.preferences) {
          setReaderPrefsControls(data.preferences);
          readerPrefsHydratedFromServer = true;
          applyReaderPrefs();
          if (data.preferences.mode && typeof readerPaginationMode !== 'undefined' && data.preferences.mode !== readerPaginationMode && typeof toggleReaderPaginationMode === 'function') {
            toggleReaderPaginationMode();
          }
        } else {
          readerPrefsHydratedFromServer = true;
        }
      })
      .catch(() => { readerPrefsHydratedFromServer = true; });
  } else {
    readerPrefsHydratedFromServer = true;
  }
})();

let readerAutoscrollTimer = null;
function stopReaderAutoscroll() {
  if (readerAutoscrollTimer) clearInterval(readerAutoscrollTimer);
  readerAutoscrollTimer = null;
  const btn = document.getElementById('reader-autoscroll-btn');
  if (btn) btn.textContent = '▶ Tự cuộn';
}
function toggleReaderAutoscroll() {
  if (readerAutoscrollTimer) { stopReaderAutoscroll(); return; }
  const btn = document.getElementById('reader-autoscroll-btn');
  if (btn) btn.textContent = '⏸ Dừng cuộn';
  readerAutoscrollTimer = setInterval(() => {
    const speedEl = document.getElementById('r-autoscroll-speed');
    const speed = Math.max(10, Math.min(120, Number(speedEl ? speedEl.value : 40) || 40));
    window.scrollBy(0, Math.max(1, speed / 20));
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) stopReaderAutoscroll();
  }, 50);
}
['wheel', 'touchstart'].forEach((eventName) => {
  window.addEventListener(eventName, () => { if (readerAutoscrollTimer) stopReaderAutoscroll(); }, { passive: true });
});
function toggleReaderFocusMode(force) {
  const next = typeof force === 'boolean' ? force : !document.body.classList.contains('reader-focus-mode');
  document.body.classList.toggle('reader-focus-mode', next);
  const btn = document.getElementById('reader-focus-btn');
  if (btn) btn.textContent = next ? '◎ Đang tập trung' : '◎ Tập trung';
  applyReaderPrefs();
}
async function shareReaderChapter() {
  const url = window.location.origin + '/story/' + encodeURIComponent(CHAPTER_META.storySlug) + '/chapter/' + CHAPTER_META.chapterNumber;
  try {
    if (navigator.share) { await navigator.share({ title: document.title, url }); return; }
    await navigator.clipboard.writeText(url);
    alert('Đã sao chép liên kết chương.');
  } catch(e) {}
}
let readerFindIndex = -1;
function normalizeReaderFindText(value) {
  return String(value || '').replace(/[đĐ]/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function findInReaderChapter() {
  const input = document.getElementById('reader-find-input');
  const status = document.getElementById('reader-find-status');
  const q = normalizeReaderFindText(input ? input.value : '').trim();
  const paragraphs = Array.from(document.querySelectorAll('#reader-content [data-p-index]'));
  paragraphs.forEach((el) => el.classList.remove('find-hit'));
  if (!q) { if (status) status.textContent = ''; return; }
  const hits = paragraphs.filter((el) => normalizeReaderFindText(el.textContent).includes(q));
  if (!hits.length) {
    readerFindIndex = -1;
    if (status) status.textContent = 'Không thấy đoạn khớp.';
    return;
  }
  readerFindIndex = (readerFindIndex + 1) % hits.length;
  const hit = hits[readerFindIndex];
  hit.classList.add('find-hit');
  hit.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (status) status.textContent = 'Đoạn khớp ' + (readerFindIndex + 1) + '/' + hits.length;
}

// --- PARAGRAPH PROGRESS: localStorage for guests, server sync for members ---
let readerProgressTimer = null;
let readerProgressRestored = false;
function readerProgressStorageKey() {
  return 'omni_progress:' + CHAPTER_META.storySlug;
}
function currentReaderParagraph() {
  const paragraphs = Array.from(document.querySelectorAll('#reader-content [data-p-index]'));
  if (!paragraphs.length) return null;
  const anchor = window.innerHeight * 0.32;
  let current = paragraphs[0];
  for (const el of paragraphs) {
    const rect = el.getBoundingClientRect();
    if (rect.top <= anchor) current = el;
    else break;
  }
  const rect = current.getBoundingClientRect();
  const offset = rect.height > 0 ? Math.max(0, Math.min(1, (anchor - rect.top) / rect.height)) : 0;
  return {
    index: Number(current.getAttribute('data-p-index')) || 0,
    hash: current.getAttribute('data-p-id') || null,
    offset,
  };
}
function currentReaderScrollPercent() {
  const el = document.getElementById('reader-content');
  if (!el) return 0;
  const rect = el.getBoundingClientRect();
  const total = Math.max(1, rect.height - window.innerHeight * 0.5);
  return Math.max(0, Math.min(100, ((-rect.top + window.innerHeight * 0.32) / total) * 100));
}
function saveReaderProgress() {
  const para = currentReaderParagraph();
  const progress = {
    storyId: STORY_ID,
    storySlug: CHAPTER_META.storySlug,
    chapterId: CHAPTER_ID,
    chapterNumber: CHAPTER_META.chapterNumber,
    paragraphIndex: para ? para.index : null,
    paragraphHash: para ? para.hash : null,
    paragraphOffset: para ? para.offset : 0,
    scrollPercent: currentReaderScrollPercent(),
    updatedAt: Date.now(),
  };
  try { localStorage.setItem(readerProgressStorageKey(), JSON.stringify(progress)); } catch(e) {}
  try {
    // Per-chapter positions too: back/forward to an earlier chapter
    // restores where the reader left THAT chapter, which the single
    // latest-progress record above cannot represent.
    const byChapterKey = readerProgressStorageKey() + ':by-chapter';
    const byChapter = JSON.parse(localStorage.getItem(byChapterKey) || '{}');
    byChapter[String(progress.chapterNumber)] = progress;
    const kept = Object.values(byChapter)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 50);
    const pruned = {};
    kept.forEach((p) => { pruned[String(p.chapterNumber)] = p; });
    localStorage.setItem(byChapterKey, JSON.stringify(pruned));
  } catch(e) {}
  if (IS_LOGGED_IN) {
    fetch('/api/reader/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        story_id: progress.storyId,
        chapter_id: progress.chapterId,
        chapter_number: progress.chapterNumber,
        paragraph_index: progress.paragraphIndex,
        paragraph_hash: progress.paragraphHash,
        paragraph_offset: progress.paragraphOffset,
        scroll_percent: progress.scrollPercent,
      }),
      keepalive: true,
    }).catch(() => {});
  }
}
function scheduleReaderProgressSave() {
  clearTimeout(readerProgressTimer);
  readerProgressTimer = setTimeout(saveReaderProgress, 1500);
}
function restoreReaderProgress() {
  if (readerProgressRestored) return;
  readerProgressRestored = true;
  const params = new URLSearchParams(window.location.search);
  // Picked from a TOC: start at the top of the chapter, never auto-resume
  // the saved mid-chapter spot. The flag is consumed once, so a later
  // freshness auto-reload of this same page still restores scroll, and
  // ?resume=1 / direct entry / back-forward keep restoring as before.
  try {
    const startTop = JSON.parse(sessionStorage.getItem('omni_reader_start_top') || 'null');
    if (startTop && startTop.path === window.location.pathname &&
        startTop.at && Date.now() - startTop.at < 120000 && params.get('resume') !== '1') {
      sessionStorage.removeItem('omni_reader_start_top');
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (startTop && (!startTop.at || Date.now() - startTop.at >= 120000)) {
      sessionStorage.removeItem('omni_reader_start_top');
    }
  } catch(e) {}
  let progress = null;
  try {
    const byChapter = JSON.parse(localStorage.getItem(readerProgressStorageKey() + ':by-chapter') || '{}');
    progress = byChapter[String(CHAPTER_META.chapterNumber)] || null;
  } catch(e) {}
  if (!progress) {
    try { progress = JSON.parse(localStorage.getItem(readerProgressStorageKey()) || 'null'); } catch(e) {}
  }
  if (SERVER_PROGRESS && Number(SERVER_PROGRESS.last_chapter_number) === Number(CHAPTER_META.chapterNumber)) {
    progress = {
      chapterNumber: SERVER_PROGRESS.last_chapter_number,
      paragraphIndex: SERVER_PROGRESS.paragraph_index,
      paragraphHash: SERVER_PROGRESS.paragraph_hash,
      paragraphOffset: SERVER_PROGRESS.paragraph_offset,
      scrollPercent: SERVER_PROGRESS.scroll_percent,
    };
  }
  if (!progress || Number(progress.chapterNumber) !== Number(CHAPTER_META.chapterNumber)) return;
  if (params.get('resume') !== '1' && !(Number(progress.scrollPercent) > 2 && Number(progress.scrollPercent) < 96)) return;
  let target = null;
  if (progress.paragraphHash) {
    target = document.querySelector('#reader-content [data-p-id="' + CSS.escape(String(progress.paragraphHash)) + '"]');
  }
  if (!target && progress.paragraphIndex !== null && progress.paragraphIndex !== undefined) {
    target = document.querySelector('#reader-content [data-p-index="' + Number(progress.paragraphIndex) + '"]');
  }
  if (target) {
    const rect = target.getBoundingClientRect();
    const y = window.scrollY + rect.top - window.innerHeight * 0.32 + rect.height * (Number(progress.paragraphOffset) || 0);
    window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  }
}
window.addEventListener('scroll', scheduleReaderProgressSave, { passive: true });
window.addEventListener('beforeunload', saveReaderProgress);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveReaderProgress();
});
setTimeout(restoreReaderProgress, 80);
window.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
  if (e.key === ' ' && readerPaginationMode !== 'paged') {
    e.preventDefault();
    toggleReaderAutoscroll();
  } else if (e.key.toLowerCase() === 'f') {
    toggleReaderFocusMode();
  } else if (e.key === 'Escape') {
    if (document.body.classList.contains('reader-focus-mode')) toggleReaderFocusMode(false);
    toggleReaderToolPanel(null);
  }
});

// --- VIETNAMESE TTS ENGINE (PARAGRAPH CLICK, PREV/NEXT SEGMENT, SLEEP TIMER, AUTOPLAY) ---
let ttsState = 'idle'; // 'idle' | 'playing' | 'paused'
let ttsPreparing = false; // play requested but no sound yet (fetch/merge/buffer/voice load)
let ttsQueue = [];
let ttsIndex = 0;
let ttsTotalSegs = 0;
let ttsRunId = 0;
let ttsSysVoices = [];
let ttsPreloadAudio = null;
let ttsSleepMode = '0'; // '0' | '15' | '30' | '45' | '60' | '90' | 'end'
let ttsSleepDeadlineMs = 0;
let ttsSleepInterval = null;
let ttsAutoplayPending = false;
let ttsContinuous = null; // { audioUrl, timings, durationSeconds, chapterNumber }
let ttsContinuousPreparing = false;
let ttsNextChapterPreparedFor = 0;
let ttsNextPrepared = null; // { chapterNumber, data } meta of next chapter, fetched before this one ends
let ttsNextPreparePromise = null; // in-flight next-chapter meta fetch
let ttsNextLocked = null; // { chapterNumber, status } next chapter is VIP/coin/password gated
let ttsNextPlayBlocked = false; // adopted next-chapter play() was rejected by the browser
let ttsLastTimingIdx = -1;

let ttsPrefSaveTimer = null;
let ttsPositionSaveTimer = null;
function getTtsPrefs() {
  let local = {};
  try { local = JSON.parse(localStorage.getItem('omni_tts_prefs') || '{}'); } catch(e) {}
  const server = SERVER_TTS_PREFS || {};
  return Object.assign({}, {
    voice: server.voice,
    rate: server.rate,
    pitch: server.pitch,
    vol: server.volume ? Math.round(server.volume * 100) : undefined,
    continueNext: server.continueNext,
  }, local);
}
function setTtsStatus(text) {
  const el = document.getElementById('tts-status');
  if (el) el.textContent = text;
}
function saveTtsPrefs(patch) {
  let cur = {};
  try {
    cur = JSON.parse(localStorage.getItem('omni_tts_prefs') || '{}');
    localStorage.setItem('omni_tts_prefs', JSON.stringify(Object.assign(cur, patch)));
  } catch(e) {}
  if (!IS_LOGGED_IN) return;
  clearTimeout(ttsPrefSaveTimer);
  ttsPrefSaveTimer = setTimeout(() => {
    const prefs = getTtsPrefs();
    fetch('/api/reader/tts-preferences', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({
        voice: prefs.voice || 'online-vi', rate: prefs.rate || 1, pitch: prefs.pitch || 1,
        volume: Math.max(0.1, Math.min(1, (Number(prefs.vol) || 100) / 100)),
        continueNext: prefs.continueNext !== false,
      }),
    }).catch(() => {});
  }, 700);
}
function classifyTtsVoice(voice) {
  const name = String(voice.name || '');
  const lower = name.toLowerCase();
  const lang = String(voice.lang || '').toLowerCase();
  const vietnamese = lang.startsWith('vi') || lower.includes('vietnam') || lower.includes('tiếng việt') || lower.includes('hoaimy') || lower.includes('namminh');
  let region = '';
  if (/hoaimy|hoai my/.test(lower)) region = 'Miền Nam';
  else if (/namminh|nam minh/.test(lower)) region = 'Miền Bắc';
  else if (lower.includes('south')) region = 'Miền Nam';
  else if (lower.includes('north')) region = 'Miền Bắc';
  let gender = '';
  if (/female|woman|hoaimy|hoai my/.test(lower)) gender = 'Nữ';
  else if (/male|man|namminh|nam minh/.test(lower)) gender = 'Nam';
  return { vietnamese, region, gender };
}
function ttsVoiceValue(voice) {
  return 'sys:' + encodeURIComponent(String(voice.name || '')) + '|' + encodeURIComponent(String(voice.lang || ''));
}
function refreshTtsSysVoices() {
  // getVoices() is often empty on first paint and voiceschanged does not
  // fire on every browser; re-read it whenever we actually need a voice
  // instead of trusting the stale empty list from page load.
  if (!('speechSynthesis' in window)) return ttsSysVoices;
  const all = window.speechSynthesis.getVoices() || [];
  if (all.length) ttsSysVoices = all;
  return ttsSysVoices;
}
function findTtsVoice(value) {
  if (!ttsSysVoices.length) refreshTtsSysVoices();
  if (!value || !String(value).startsWith('sys:')) return null;
  const raw = String(value).slice(4);
  if (/^\\d+$/.test(raw)) return ttsSysVoices[Number(raw)] || null;
  const parts = raw.split('|');
  const name = decodeURIComponent(parts[0] || '');
  const lang = decodeURIComponent(parts[1] || '');
  return ttsSysVoices.find((v) => v.name === name && String(v.lang || '') === lang) || ttsSysVoices.find((v) => v.name === name) || null;
}
function saveListeningPosition() {
  const item = ttsQueue[ttsIndex];
  const el = item && item.el;
  const paragraphIndex = el ? Number(el.getAttribute('data-p-index')) : (item && item.paragraphIndex !== undefined ? item.paragraphIndex : 0);
  const paragraphId = el ? el.getAttribute('data-p-id') : (item ? item.paragraphId : null);
  const payload = {
    storyId: STORY_ID, chapterId: CHAPTER_ID, chapterNumber: CHAPTER_META.chapterNumber,
    paragraphIndex: Number.isFinite(paragraphIndex) ? paragraphIndex : 0, paragraphId: paragraphId || null,
  };
  try { localStorage.setItem('omni_listening_' + STORY_ID, JSON.stringify(payload)); } catch(e) {}
  if (!IS_LOGGED_IN) return;
  clearTimeout(ttsPositionSaveTimer);
  ttsPositionSaveTimer = setTimeout(() => {
    fetch('/api/reader/listening-position', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ story_id: payload.storyId, chapter_id: payload.chapterId, chapter_number: payload.chapterNumber, paragraph_index: payload.paragraphIndex, paragraph_id: payload.paragraphId }),
    }).catch(() => {});
  }, 600);
}
function restoreListeningPosition() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('omni_listening_' + STORY_ID) || 'null'); } catch(e) {}
  if ((!saved || saved.chapterId !== CHAPTER_ID) && SERVER_LISTENING && SERVER_LISTENING.chapterId === CHAPTER_ID) saved = SERVER_LISTENING;
  if (!saved || saved.chapterId !== CHAPTER_ID) return false;
  let target = null;
  if (saved.paragraphId && window.CSS && CSS.escape) target = document.querySelector('#reader-content [data-p-id="' + CSS.escape(String(saved.paragraphId)) + '"]');
  if (!target && saved.paragraphIndex !== null && saved.paragraphIndex !== undefined) target = document.querySelector('#reader-content [data-p-index="' + Number(saved.paragraphIndex) + '"]');
  if (!target) return false;
  ttsQueue = buildTtsQueue();
  const idx = ttsQueue.findIndex((q) => q.el === target);
  if (idx < 0) return false;
  ttsIndex = idx;
  clearTtsHighlight();
  target.classList.add('tts-reading');
  updateTtsSegmentBadges();
  setTtsStatus('Đã khôi phục vị trí nghe ở đoạn ' + (Number(target.getAttribute('data-p-index')) + 1) + '. Bấm Nghe đọc để tiếp tục.');
  return true;
}
function updateMediaSession() {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  try {
    const meta = {
      title: (CHAPTER_META.chapterTitle || ('Chương ' + CHAPTER_META.chapterNumber)),
      artist: CHAPTER_META.storyTitle,
      album: 'OmniNovel · Chương ' + CHAPTER_META.chapterNumber,
    };
    if (CHAPTER_META.coverUrl) {
      meta.artwork = [{ src: CHAPTER_META.coverUrl, sizes: '512x512', type: 'image/webp' }];
    }
    navigator.mediaSession.metadata = new MediaMetadata(meta);
    navigator.mediaSession.playbackState = ttsState === 'playing' ? 'playing' : ttsState === 'paused' ? 'paused' : 'none';
    navigator.mediaSession.setActionHandler('play', () => { if (ttsState !== 'playing') toggleTTS(); });
    navigator.mediaSession.setActionHandler('pause', () => { if (ttsState === 'playing') toggleTTS(); });
    navigator.mediaSession.setActionHandler('stop', () => stopTTS());
    navigator.mediaSession.setActionHandler('previoustrack', () => stepTtsParagraph(-1));
    navigator.mediaSession.setActionHandler('nexttrack', () => stepTtsParagraph(1));
    try {
      navigator.mediaSession.setActionHandler('seekbackward', (d) => seekTtsContinuousBy(-((d && d.seekOffset) || 15)));
      navigator.mediaSession.setActionHandler('seekforward', (d) => seekTtsContinuousBy((d && d.seekOffset) || 15));
      navigator.mediaSession.setActionHandler('seekto', (d) => {
        const audio = document.getElementById('tts-audio');
        if (audio && ttsContinuous && d && typeof d.seekTime === 'number') audio.currentTime = d.seekTime;
      });
    } catch(e2) {}
  } catch(e) {}
}

function populateTtsVoices() {
  const sel = document.getElementById('tts-voice');
  if (!sel) return;
  const prefs = getTtsPrefs();
  const prevVal = sel.value || prefs.voice || 'online-vi';
  sel.innerHTML = '';
  const online = document.createElement('option');
  online.value = 'online-vi';
  online.textContent = '🇻🇳 Giọng Việt trực tuyến · nghe nền tắt màn hình';
  sel.appendChild(online);
  if (!('speechSynthesis' in window)) {
    if (ttsState === 'idle') setTtsStatus('Trình duyệt không hỗ trợ giọng hệ thống; vẫn có thể dùng giọng Việt trực tuyến.');
    sel.value = 'online-vi';
    return;
  }
  const all = window.speechSynthesis.getVoices() || [];
  ttsSysVoices = all;
  if (all.length === 0 && ttsState === 'idle') {
    setTtsStatus('Giọng hệ thống chưa nạp được; đang chờ trình duyệt cung cấp danh sách giọng. Giọng Việt trực tuyến vẫn dùng được ngay.');
  }
  const viGroup = document.createElement('optgroup');
  viGroup.label = 'Giọng tiếng Việt trên thiết bị';
  const otherGroup = document.createElement('optgroup');
  otherGroup.label = 'Giọng khác trên thiết bị';
  all.forEach((v) => {
    const meta = classifyTtsVoice(v);
    const opt = document.createElement('option');
    opt.value = ttsVoiceValue(v);
    const cleanName = v.name.replace('Microsoft ', '').replace('Google ', '').replace('Online (Natural) - ', '');
    const labels = [meta.region, meta.gender].filter(Boolean).join(' · ');
    opt.textContent = (meta.vietnamese ? '🇻🇳 ' : '') + cleanName + (labels ? ' (' + labels + ')' : '') + (v.lang ? ' · ' + v.lang : '');
    (meta.vietnamese ? viGroup : otherGroup).appendChild(opt);
  });
  if (viGroup.children.length) sel.appendChild(viGroup);
  if (otherGroup.children.length) sel.appendChild(otherGroup);
  const hasPrev = Array.from(sel.options).some((o) => o.value === prevVal);
  sel.value = hasPrev ? prevVal : 'online-vi';
  if (all.length && ttsState === 'idle') {
    // Voices arrived after the initial empty list: the old "chưa nạp
    // được" status must not stick around once HoaiMy & co. are loaded.
    const statusEl = document.getElementById('tts-status');
    const statusText = statusEl ? String(statusEl.textContent || '') : '';
    if (statusText.indexOf('Giọng hệ thống chưa nạp được') === 0 || statusText.indexOf('Giọng hệ thống chưa tải xong') === 0) {
      const viCount = all.filter((v) => classifyTtsVoice(v).vietnamese).length;
      setTtsStatus(viCount
        ? 'Đã nạp ' + viCount + ' giọng tiếng Việt trên thiết bị; giọng Việt trực tuyến nghe nền được khi tắt màn hình.'
        : 'Thiết bị chưa có giọng tiếng Việt; giọng trực tuyến được chọn mặc định.');
    }
  }
}
(function initTtsUI() {
  const prefs = getTtsPrefs();
  const rateEl = document.getElementById('tts-rate');
  const rateLbl = document.getElementById('tts-rate-label');
  const volEl = document.getElementById('tts-vol');
  if (prefs.rate && rateEl) {
    rateEl.value = String(prefs.rate);
    if (rateLbl) rateLbl.textContent = Number(prefs.rate).toFixed(1) + 'x';
  }
  if (prefs.vol && volEl) {
    volEl.value = String(prefs.vol);
  }
  const pitchEl = document.getElementById('tts-pitch');
  const pitchLbl = document.getElementById('tts-pitch-label');
  if (prefs.pitch && pitchEl) {
    pitchEl.value = String(prefs.pitch);
    if (pitchLbl) pitchLbl.textContent = Number(prefs.pitch).toFixed(1);
  }
  const continueEl = document.getElementById('tts-continue-next');
  if (continueEl && prefs.continueNext !== undefined) continueEl.checked = prefs.continueNext !== false;
  populateTtsVoices();
  if ('speechSynthesis' in window) {
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', populateTtsVoices);
    } else if (typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
      window.speechSynthesis.onvoiceschanged = populateTtsVoices;
    }
    // Some browsers populate voices late without firing voiceschanged.
    [400, 1200, 3000].forEach((ms) => {
      setTimeout(() => { if (!ttsSysVoices.length) populateTtsVoices(); }, ms);
    });
  }
})();

function getTtsRate() {
  const el = document.getElementById('tts-rate');
  return el ? Math.max(0.6, Math.min(2.0, Number(el.value) || 1.0)) : 1.0;
}
function getTtsVol() {
  const el = document.getElementById('tts-vol');
  return el ? Math.max(0.1, Math.min(1.0, (Number(el.value) || 100) / 100)) : 1.0;
}
function getTtsPitch() {
  const el = document.getElementById('tts-pitch');
  return el ? Math.max(0.5, Math.min(1.8, Number(el.value) || 1)) : 1;
}
function getTtsContinueNext() {
  const el = document.getElementById('tts-continue-next');
  return el ? el.checked : getTtsPrefs().continueNext !== false;
}
function getTtsVoiceMode() {
  const el = document.getElementById('tts-voice');
  return el ? el.value : 'online-vi';
}

function formatSleepCountdown(msLeft) {
  const totalSec = Math.max(0, Math.ceil(msLeft / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return (mins < 10 ? '0' + mins : String(mins)) + ':' + (secs < 10 ? '0' + secs : String(secs));
}

function updateTtsSleepBadges() {
  const panelBadge = document.getElementById('tts-sleep-badge');
  const dockBadge = document.getElementById('tts-dock-sleep');
  let label = '';
  if (ttsSleepMode === 'end') {
    label = '⏱ Hết chương';
  } else if (ttsSleepMode !== '0' && ttsSleepDeadlineMs > Date.now()) {
    label = '⏱ ' + formatSleepCountdown(ttsSleepDeadlineMs - Date.now());
  }
  [panelBadge, dockBadge].forEach((el) => {
    if (!el) return;
    if (label) {
      el.textContent = label;
      el.style.display = 'inline-flex';
    } else {
      el.textContent = '';
      el.style.display = 'none';
    }
  });
}

function clearTtsSleepTimer() {
  if (ttsSleepInterval) {
    clearInterval(ttsSleepInterval);
    ttsSleepInterval = null;
  }
  ttsSleepMode = '0';
  ttsSleepDeadlineMs = 0;
  const sel = document.getElementById('tts-sleep');
  if (sel) sel.value = '0';
  updateTtsSleepBadges();
}

function setTtsSleepTimer(val) {
  if (ttsSleepInterval) {
    clearInterval(ttsSleepInterval);
    ttsSleepInterval = null;
  }
  const mode = String(val || '0');
  ttsSleepMode = mode;
  if (mode === '0') {
    ttsSleepDeadlineMs = 0;
    updateTtsSleepBadges();
    return;
  }
  if (mode === 'end') {
    ttsSleepDeadlineMs = 0;
    updateTtsSleepBadges();
    return;
  }
  const mins = Math.max(1, Number(mode) || 15);
  ttsSleepDeadlineMs = Date.now() + mins * 60 * 1000;
  updateTtsSleepBadges();
  ttsSleepInterval = setInterval(() => {
    const left = ttsSleepDeadlineMs - Date.now();
    if (left <= 0) {
      clearTtsSleepTimer();
      stopTTS();
      if (typeof bgmPlaying !== 'undefined' && bgmPlaying && typeof toggleBGM === 'function') {
        toggleBGM();
      }
      return;
    }
    updateTtsSleepBadges();
  }, 1000);
}

function updateTtsSegmentBadges() {
  // Segment position lives only in the dock; the settings panel has no
  // duplicate transport or segment badge.
  const dockSeg = document.getElementById('tts-dock-seg');
  let total = ttsTotalSegs;
  if (!total) {
    total = document.querySelectorAll('#reader-content .reader-paragraph').length;
  }
  let cur = 0;
  if (ttsQueue.length > 0 && ttsIndex >= 0 && ttsIndex < ttsQueue.length) {
    cur = Math.max(1, Number(ttsQueue[ttsIndex].displaySeg) || 1);
  }
  const num = total > 0 ? (cur + '/' + total) : '0/0';
  if (dockSeg) {
    // Stacked word/number keeps the one-row dock narrow on phones;
    // CSS lays it out on one line on wide screens.
    dockSeg.innerHTML = '<span class="tts-seg-word">Đoạn</span><span class="tts-seg-num">' + num + '</span>';
    dockSeg.setAttribute('aria-label', 'Đoạn ' + num);
  }
}

var TTS_DOCK_COLLAPSED_KEY = 'omni_tts_dock_collapsed';
function isTtsDockCollapsed() {
  try { return localStorage.getItem(TTS_DOCK_COLLAPSED_KEY) === '1'; } catch (e) { return false; }
}
function syncTtsDockCollapsed() {
  const dockBar = document.getElementById('tts-floating-bar');
  if (!dockBar) return;
  const collapsed = isTtsDockCollapsed();
  dockBar.classList.toggle('collapsed', collapsed);
  const collapseBtn = document.getElementById('tts-collapse-btn');
  if (collapseBtn) {
    collapseBtn.innerHTML = collapsed ? '⌃ Mở' : '⌄<span class="tts-dock-label">Thu gọn</span>';
    collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    collapseBtn.setAttribute('aria-label', collapsed ? 'Mở trình nghe' : 'Thu gọn trình nghe');
    collapseBtn.title = collapsed ? 'Mở trình nghe' : 'Thu gọn trình nghe';
  }
  const dockPlayBtn = document.getElementById('tts-dock-play-btn');
  if (dockPlayBtn) {
    // Collapsed pill keeps a quick play/pause; icon-only keeps it compact.
    // Expanded dock shows the word label only on wide screens (CSS).
    // While audio is still preparing (no sound yet) say so instead of
    // claiming it is already playing/pausable.
    const preparing = typeof ttsPreparing !== 'undefined' && ttsPreparing && ttsState === 'playing';
    dockPlayBtn.innerHTML = preparing
      ? (collapsed ? '⏳' : '⏳<span class="tts-dock-label">Đang chuẩn bị</span>')
      : collapsed
        ? (ttsState === 'playing' ? '⏸' : '▶')
        : (ttsState === 'playing'
          ? '⏸<span class="tts-dock-label">Tạm dừng</span>'
          : '▶<span class="tts-dock-label">Tiếp tục</span>');
    dockPlayBtn.setAttribute('aria-label', preparing ? 'Đang chuẩn bị audio, bấm để dừng' : ttsState === 'playing' ? 'Tạm dừng nghe' : 'Tiếp tục nghe');
    dockPlayBtn.setAttribute('aria-busy', preparing ? 'true' : 'false');
  }
}
function toggleTtsDockCollapsed() {
  // Collapsing only shrinks the dock; audio, highlight and background
  // playback keep running untouched.
  try { localStorage.setItem(TTS_DOCK_COLLAPSED_KEY, isTtsDockCollapsed() ? '0' : '1'); } catch (e) {}
  syncTtsDockCollapsed();
}

function updateTtsButtons() {
  // The panel start button exists only while idle (dock hidden). Once
  // listening, the floating dock is the single transport control and the
  // panel keeps settings plus a pointer to the dock.
  const btn = document.getElementById('tts-btn');
  const hint = document.getElementById('tts-panel-transport-hint');
  const dockBar = document.getElementById('tts-floating-bar');
  const active = ttsState === 'playing' || ttsState === 'paused';
  if (btn) {
    btn.textContent = '🔊 Nghe đọc';
    btn.style.display = active ? 'none' : 'inline-flex';
  }
  if (hint) hint.style.display = active ? 'inline' : 'none';
  if (dockBar) {
    dockBar.classList.toggle('visible', active);
  }
  syncTtsDockCollapsed();
  if (typeof fitReaderToolPanelAboveDock === 'function') fitReaderToolPanelAboveDock();
  updateTtsSegmentBadges();
  updateTtsSleepBadges();
  if (typeof syncTtsFollowButton === 'function') syncTtsFollowButton();
  updateMediaSession();
  if (typeof syncReaderMiniIndicators === 'function') syncReaderMiniIndicators();
}

// The dock/tab must not claim "Đang đọc / Tạm dừng" while the chapter
// audio is still being fetched/merged or buffered with no sound yet:
// preparing shows "⏳ Đang chuẩn bị" and only real playback (audio
// 'playing' / play() resolved / utterance onstart) clears it.
function setTtsPreparing(on) {
  const next = Boolean(on);
  if (ttsPreparing === next) return;
  ttsPreparing = next;
  updateTtsButtons();
}

function clearTtsHighlight() {
  document.querySelectorAll('#reader-content .tts-reading').forEach((el) => el.classList.remove('tts-reading'));
}

function ensureParagraphVisibleOnReaderPage(el) {
  if (!el || typeof readerPaginationMode === 'undefined' || readerPaginationMode !== 'paged') return;
  if (!Array.isArray(readerPages) || readerPages.length === 0) {
    readerPages = buildReaderPages();
  }
  for (let i = 0; i < readerPages.length; i++) {
    if (readerPages[i].indexOf(el) !== -1) {
      if (readerCurPage !== i + 1) {
        readerCurPage = i + 1;
        readerHasFlippedPage = true;
        renderReaderPageView();
      }
      break;
    }
  }
}

// --- TTS FOLLOW MODE: opt-in only, OFF by default ---
// The page must never yank itself back to the spoken paragraph while the
// reader is scrolling manually: highlight always tracks the paragraph,
// but auto-scroll happens only when the reader turned on "Cuộn theo đoạn
// đang nghe" (saved in TTS prefs) and has not scrolled away since. The
// "Về đoạn đang nghe" dock button jumps back once, on demand.
let ttsFollowPref = false;
let ttsFollowReading = false;
let ttsProgrammaticScrollUntil = 0;
let ttsProgrammaticTargetY = null;
let ttsFollowScrollRaf = 0;
function ttsPrefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
function currentTtsParagraphEl() {
  const item = ttsQueue[ttsIndex];
  if (item && item.el && item.el.isConnected) return item.el;
  return document.querySelector('#reader-content .tts-reading');
}
// Distance (px) the paragraph sits outside the comfortable reading zone; 0 = visible.
function ttsParagraphOutsideDistance(el) {
  const rect = el.getBoundingClientRect();
  const topSafe = 75;
  const bottomSafe = window.innerHeight - 105;
  if (rect.bottom < topSafe) return topSafe - rect.bottom;
  if (rect.top > bottomSafe) return rect.top - bottomSafe;
  return 0;
}
function syncTtsFollowButton() {
  const btn = document.getElementById('tts-follow-btn');
  if (!btn) return;
  const show = !ttsFollowReading && (ttsState === 'playing' || ttsState === 'paused');
  btn.style.display = show ? 'inline-flex' : 'none';
  if (typeof fitReaderToolPanelAboveDock === 'function') fitReaderToolPanelAboveDock();
}
function setTtsFollowReading(on) {
  ttsFollowReading = Boolean(on);
  syncTtsFollowButton();
}
function onTtsFollowToggle(el) {
  ttsFollowPref = Boolean(el && el.checked);
  saveTtsPrefs({ followScroll: ttsFollowPref });
  setTtsFollowReading(ttsFollowPref);
  if (ttsFollowPref && (ttsState === 'playing' || ttsState === 'paused')) {
    const current = currentTtsParagraphEl();
    if (current) {
      ensureParagraphVisibleOnReaderPage(current);
      scrollWindowToTtsParagraph(current, true);
    }
  }
}
(function initTtsFollowPref() {
  try { ttsFollowPref = getTtsPrefs().followScroll === true; } catch(e) { ttsFollowPref = false; }
  ttsFollowReading = ttsFollowPref;
  const box = document.getElementById('tts-follow-scroll');
  if (box) box.checked = ttsFollowPref;
})();
function scrollWindowToTtsParagraph(el, placeAtReadingLine) {
  const rect = el.getBoundingClientRect();
  let delta = 0;
  if (placeAtReadingLine) {
    delta = rect.top - window.innerHeight * 0.32;
  } else if (rect.top < 75) {
    delta = rect.top - 75;
  } else if (rect.bottom > window.innerHeight - 105) {
    delta = rect.bottom - (window.innerHeight - 105);
  }
  if (Math.abs(delta) < 2) return;
  const reduced = ttsPrefersReducedMotion();
  ttsProgrammaticTargetY = window.scrollY + delta;
  ttsProgrammaticScrollUntil = Date.now() + (reduced ? 150 : 900);
  window.scrollBy({ top: delta, behavior: reduced ? 'auto' : 'smooth' });
}
function returnToTtsReading() {
  // One-time jump only: it does not turn follow-scroll on, so later
  // paragraphs never drag the page away from manual scrolling again.
  const el = currentTtsParagraphEl();
  if (!el) return;
  ensureParagraphVisibleOnReaderPage(el);
  scrollWindowToTtsParagraph(el, true);
  syncTtsFollowButton();
}
function evaluateTtsFollowOnUserScroll() {
  if (ttsState !== 'playing' && ttsState !== 'paused') return;
  const el = currentTtsParagraphEl();
  if (!el) return;
  const dist = ttsParagraphOutsideDistance(el);
  const threshold = Math.min(180, window.innerHeight * 0.25);
  if (ttsFollowReading && dist > threshold) {
    // Manual scroll away pauses following even when the option is on;
    // the saved preference itself stays untouched.
    setTtsFollowReading(false);
  } else if (!ttsFollowReading && ttsFollowPref && dist === 0) {
    setTtsFollowReading(true);
  }
}
(function bindTtsFollowScrollWatch() {
  // Direct user input cancels the programmatic-scroll guard so a manual
  // interruption of a smooth follow-scroll is treated as user scrolling.
  ['wheel', 'touchmove'].forEach((eventName) => {
    window.addEventListener(eventName, () => { ttsProgrammaticScrollUntil = 0; }, { passive: true });
  });
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp', ' '].indexOf(e.key) !== -1) {
      ttsProgrammaticScrollUntil = 0;
    }
  }, { passive: true });
  window.addEventListener('scroll', () => {
    if (Date.now() < ttsProgrammaticScrollUntil) {
      // Still travelling toward the follow target: keep the guard alive
      // until arrival so long smooth scrolls never pause following.
      if (ttsProgrammaticTargetY !== null && Math.abs(window.scrollY - ttsProgrammaticTargetY) < 4) {
        ttsProgrammaticScrollUntil = 0;
        ttsProgrammaticTargetY = null;
      } else {
        ttsProgrammaticScrollUntil = Date.now() + 250;
      }
      return;
    }
    if (typeof readerAutoscrollTimer !== 'undefined' && readerAutoscrollTimer) return;
    if (ttsFollowScrollRaf) return;
    ttsFollowScrollRaf = requestAnimationFrame(() => {
      ttsFollowScrollRaf = 0;
      evaluateTtsFollowOnUserScroll();
    });
  }, { passive: true });
})();

(function initReaderMobileBarAutoHide() {
  // Chapter nav bar (Prev / TOC / Next / Settings) on phones: hide while
  // scrolling down to read, show again on scroll up or a single tap on the
  // chapter text. The body class mirrors the state so the TTS dock slides
  // down into the space the nav bar vacates (and back up when it returns);
  // the site bottom nav stays put.
  const bar = document.querySelector('.reader-mobile-bar');
  if (!bar) return;
  let lastY = window.scrollY || 0;
  let downAcc = 0;
  let upAcc = 0;
  let raf = 0;
  function show() {
    bar.classList.remove('nav-auto-hidden');
    document.body.classList.remove('reader-nav-auto-hidden');
  }
  function hide() {
    bar.classList.add('nav-auto-hidden');
    document.body.classList.add('reader-nav-auto-hidden');
  }
  function tocOpen() {
    const d = document.getElementById('reader-toc-drawer');
    return Boolean(d && d.classList.contains('open'));
  }
  function onScroll() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const y = window.scrollY || 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const dy = y - lastY;
      lastY = y;
      // TTS follow-scroll and autoscroll move the page for the reader;
      // never let them toggle the bar.
      if (typeof ttsProgrammaticScrollUntil !== 'undefined' && Date.now() < ttsProgrammaticScrollUntil) return;
      if (typeof readerAutoscrollTimer !== 'undefined' && readerAutoscrollTimer) return;
      // An open settings panel pauses auto-hide entirely so the nav bar
      // (and the TTS dock sliding with it) never moves under the reader
      // while they adjust TTS/BGM settings; closing resumes it.
      if (tocOpen() || activeReaderPanel || bar.contains(document.activeElement)) { show(); downAcc = 0; upAcc = 0; return; }
      if (y < 120 || (max > 0 && max - y < 240)) { show(); downAcc = 0; upAcc = 0; return; }
      if (dy > 0) { downAcc += dy; upAcc = 0; }
      else if (dy < 0) { upAcc += -dy; downAcc = 0; }
      if (downAcc > 28 && y > 180) { hide(); downAcc = 0; }
      else if (upAcc > 14) { show(); upAcc = 0; }
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  // Single tap on the reading area brings the bar back. A tap is a short
  // press with almost no movement, so scrolling/swiping and text selection
  // never trigger it, and interactive elements keep their own behaviour.
  const content = document.getElementById('reader-content');
  if (content) {
    let tapX = 0; let tapY = 0; let tapAt = 0;
    content.addEventListener('pointerdown', (e) => {
      tapX = e.clientX; tapY = e.clientY; tapAt = Date.now();
    }, { passive: true });
    content.addEventListener('pointerup', (e) => {
      if (!tapAt) return;
      const dt = Date.now() - tapAt;
      tapAt = 0;
      if (dt > 400) return;
      if (Math.abs(e.clientX - tapX) > 10 || Math.abs(e.clientY - tapY) > 10) return;
      const t = e.target;
      if (t && t.closest && t.closest('a, button, input, select, textarea, label, [contenteditable="true"]')) return;
      const sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed) return;
      show();
      downAcc = 0; upAcc = 0;
    }, { passive: true });
  }
  bar.addEventListener('focusin', show);
  bar.addEventListener('pointerdown', show, { passive: true });
})();

function highlightParagraph(el) {
  clearTtsHighlight();
  // Segment 1 is the chapter title (no paragraph element): highlight the
  // first paragraph instead of nothing, so playback visibly starts at
  // đoạn 1. Highlighting never scrolls by itself.
  if (!el) el = document.querySelector('#reader-content .reader-paragraph');
  if (!el) return;
  el.classList.add('tts-reading');
  if (!ttsFollowReading) {
    // Follow off (default) or reader scrolled away: keep the page
    // exactly where the reader put it. Only an opted-in follow resumes
    // when playback catches up to what they are looking at.
    if (ttsFollowPref && ttsParagraphOutsideDistance(el) === 0) setTtsFollowReading(true);
    else syncTtsFollowButton();
    return;
  }
  ensureParagraphVisibleOnReaderPage(el);
  scrollWindowToTtsParagraph(el, false);
}

function splitVietnameseChunks(text, maxLen) {
  const clean = text.split(/[ \\t\\r\\n]+/).join(' ').trim();
  if (!clean) return [];
  const sentences = [];
  let cur = '';
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    cur += ch;
    if ((ch === '.' || ch === '!' || ch === '?' || ch === ';' || ch === ':' || ch === '…') && (i + 1 === clean.length || clean[i + 1] === ' ')) {
      if (cur.trim()) sentences.push(cur.trim());
      cur = '';
    }
  }
  if (cur.trim()) sentences.push(cur.trim());

  const out = [];
  for (const s of sentences) {
    if (s.length <= maxLen) {
      out.push(s);
    } else {
      const parts = s.split(', ');
      let buf = '';
      for (let pi = 0; pi < parts.length; pi++) {
        const p = pi < parts.length - 1 ? parts[pi] + ',' : parts[pi];
        if ((buf + ' ' + p).trim().length <= maxLen) {
          buf = (buf + ' ' + p).trim();
        } else {
          if (buf) out.push(buf);
          if (p.length <= maxLen) {
            buf = p;
          } else {
            const words = p.split(' ');
            let wbuf = '';
            for (const w of words) {
              if ((wbuf + ' ' + w).trim().length <= maxLen) {
                wbuf = (wbuf + ' ' + w).trim();
              } else {
                if (wbuf) out.push(wbuf);
                wbuf = w;
              }
            }
            buf = wbuf;
          }
        }
      }
      if (buf) out.push(buf);
    }
  }
  return out.filter(Boolean);
}

function buildTtsQueue() {
  const queue = [];
  let segCounter = 0;
  let paraDisplayCounter = 0;
  const titleEl = document.querySelector('.reader-paper h1');
  if (titleEl && (titleEl.textContent || '').trim()) {
    queue.push({ text: (titleEl.textContent || '').trim(), el: null, segIdx: segCounter++, displaySeg: 1 });
  }
  const paragraphs = document.querySelectorAll('#reader-content .reader-paragraph');
  if (paragraphs.length > 0) {
    paragraphs.forEach((p) => {
      const clone = p.cloneNode(true);
      clone.querySelectorAll('.p-cmt-btn').forEach((b) => b.remove());
      const txt = (clone.textContent || '').trim();
      const chunks = splitVietnameseChunks(txt, 175);
      if (chunks.length > 0) {
        const curSeg = segCounter++;
        const disp = ++paraDisplayCounter;
        chunks.forEach((chunk) => {
          queue.push({ text: chunk, el: p, segIdx: curSeg, displaySeg: disp, paragraphIndex: Number(p.getAttribute('data-p-index')), paragraphId: p.getAttribute('data-p-id') });
        });
      }
    });
  } else {
    const content = document.getElementById('reader-content');
    if (content) {
      const chunks = splitVietnameseChunks(content.textContent || '', 175);
      chunks.forEach((chunk, idx) => {
        paraDisplayCounter = idx + 1;
        queue.push({ text: chunk, el: null, segIdx: segCounter++, displaySeg: idx + 1 });
      });
    }
  }
  ttsTotalSegs = Math.max(paraDisplayCounter, queue.length > 0 ? 1 : 0);
  return queue;
}

function hideAutoplayPromptBanner() {
  ttsAutoplayPending = false;
  const banner = document.getElementById('tts-autoplay-prompt');
  if (banner) { banner.style.display = 'none'; delete banner.dataset.lockedHref; }
}

function showAutoplayPromptBanner(chapterNumber, lockedHref) {
  ttsAutoplayPending = true;
  const banner = document.getElementById('tts-autoplay-prompt');
  if (!banner) return;
  const text = document.getElementById('tts-autoplay-prompt-text');
  const btn = document.getElementById('tts-autoplay-prompt-btn');
  if (lockedHref) {
    banner.dataset.lockedHref = lockedHref;
    if (text) text.textContent = '🔒 Chương ' + chapterNumber + ' đang trong thời gian đọc sớm VIP / khóa xu. Mở chương để xem lựa chọn mở khóa.';
    if (btn) btn.textContent = 'Mở chương ' + chapterNumber;
  } else {
    delete banner.dataset.lockedHref;
    if (text) text.textContent = chapterNumber
      ? '🔊 Bấm để nghe tiếp chương ' + chapterNumber
      : '🔊 Trình nghe đã sẵn sàng — chạm một lần để bắt đầu phát âm thanh chương này';
    if (btn) btn.textContent = '▶ Phát ngay';
  }
  banner.style.display = 'flex';
}

function resumeAutoplayPromptTts() {
  const bannerEl = document.getElementById('tts-autoplay-prompt');
  const lockedHref = bannerEl && bannerEl.dataset ? bannerEl.dataset.lockedHref : '';
  hideAutoplayPromptBanner();
  if (lockedHref) { window.location.href = lockedHref; return; }
  ttsNextPlayBlocked = false;
  // Adopted next-chapter audio is already loaded on the element: just play
  // it, do not restart preparation from paragraph one.
  const audio = document.getElementById('tts-audio');
  if (audio && ttsContinuous && ttsContinuous.chapterNumber === CHAPTER_META.chapterNumber && audio.getAttribute('src')) {
    if (ttsQueue.length === 0) ttsQueue = buildTtsQueue();
    ttsState = 'playing';
    setTtsPreparing(true);
    updateTtsButtons();
    audio.playbackRate = getTtsRate();
    audio.play().then(() => {
      setTtsPreparing(false);
      syncTtsFromContinuousTime();
      updateMediaSession();
    }).catch(() => {
      ttsState = 'paused';
      setTtsPreparing(false);
      updateTtsButtons();
      showAutoplayPromptBanner();
    });
    return;
  }
  if (ttsQueue.length === 0) ttsQueue = buildTtsQueue();
  if (ttsQueue.length === 0) return;
  ttsState = 'playing';
  ttsRunId++;
  setTtsPreparing(true);
  updateTtsButtons();
  playTtsStep(ttsRunId);
}

// One tap anywhere on the TTS dock resumes a browser-blocked chapter
// transition, not only the banner button.
(function bindDockTapResume() {
  const dock = document.getElementById('tts-floating-bar');
  if (!dock) return;
  dock.addEventListener('click', (e) => {
    if (!ttsAutoplayPending) return;
    const bannerEl = document.getElementById('tts-autoplay-prompt');
    if (bannerEl && bannerEl.dataset && bannerEl.dataset.lockedHref) return;
    if (e.target && e.target.closest && e.target.closest('button')) return;
    resumeAutoplayPromptTts();
  });
})();

function stopCurrentPlaybackOnly() {
  if (typeof setTtsPreparing === 'function') setTtsPreparing(false);
  ttsRunId++;
  ttsContinuous = null;
  ttsContinuousPreparing = false;
  ttsNextPrepared = null;
  ttsNextChapterPreparedFor = 0;
  ttsNextPreparePromise = null;
  ttsNextLocked = null;
  ttsNextPlayBlocked = false;
  ttsLastTimingIdx = -1;
  const audio = document.getElementById('tts-audio');
  if (audio) {
    audio.onended = null;
    audio.onerror = null;
    audio.ontimeupdate = null;
    audio.pause();
    audio.removeAttribute('src');
  }
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch(e) {}
  }
}

function stopTTS() {
  saveListeningPosition();
  hideAutoplayPromptBanner();
  stopCurrentPlaybackOnly();
  ttsState = 'idle';
  ttsIndex = 0;
  ttsQueue = [];
  if (typeof setTtsFollowReading === 'function') setTtsFollowReading(ttsFollowPref);
  clearTtsHighlight();
  updateTtsButtons();
}

// Prepare the NEXT chapter's continuous audio as early as possible (right
// when listening starts, in parallel with the current chapter). Preparing
// only in the last 150s lost the race whenever the listener seeked straight
// to the end, the server merge was slow, or the next chapter was gated:
// 'ended' fell back to navigate-then-fetch-then-play, which iOS/Android
// reject as autoplay, so the new chapter opened silent.
function prepareNextChapterTts(nextNum) {
  if (getTtsVoiceMode() !== 'online-vi' || !getTtsContinueNext() || ttsSleepMode === 'end') return null;
  if (!nextNum || nextNum > TOTAL_CHAPTERS) return null;
  if (ttsNextPrepared && ttsNextPrepared.chapterNumber === nextNum) return Promise.resolve(ttsNextPrepared);
  if (ttsNextLocked && ttsNextLocked.chapterNumber === nextNum) return Promise.resolve(null);
  if (ttsNextPreparePromise && ttsNextChapterPreparedFor === nextNum) return ttsNextPreparePromise;
  ttsNextChapterPreparedFor = nextNum;
  ttsNextPreparePromise = fetch(ttsChapterMetaUrl(nextNum), { credentials: 'same-origin' })
    .then(async (res) => {
      if (ttsNextChapterPreparedFor !== nextNum) return null;
      if (res.status === 401 || res.status === 402 || res.status === 403) {
        ttsNextLocked = { chapterNumber: nextNum, status: res.status };
        return null;
      }
      if (!res.ok) throw new Error('meta ' + res.status);
      const data = await res.json();
      if (!data || !data.audioUrl || !Array.isArray(data.timings) || !data.timings.length) throw new Error('meta empty');
      if (ttsNextChapterPreparedFor !== nextNum) return null;
      ttsNextPrepared = { chapterNumber: nextNum, data: data };
      try {
        ttsPreloadAudio = new Audio(data.audioUrl);
        ttsPreloadAudio.preload = 'auto';
        ttsPreloadAudio.load();
      } catch (e) {}
      if (typeof ensureReaderPackLoaded === 'function' && typeof getPackIndexForChapter === 'function') {
        ensureReaderPackLoaded(getPackIndexForChapter(nextNum)).catch(() => {});
      }
      return ttsNextPrepared;
    })
    .catch(() => {
      // Transient failure: allow a later retry instead of never preparing.
      if (ttsNextChapterPreparedFor === nextNum) ttsNextChapterPreparedFor = 0;
      return null;
    })
    .finally(() => {
      if (ttsNextChapterPreparedFor === nextNum || ttsNextPrepared || ttsNextLocked) ttsNextPreparePromise = null;
    });
  return ttsNextPreparePromise;
}

function adoptNextChapterAudio(nextNum, nextHref) {
  const audio = document.getElementById('tts-audio');
  if (!audio || !ttsNextPrepared || ttsNextPrepared.chapterNumber !== nextNum) return false;
  const data = ttsNextPrepared.data;
  ttsNextPrepared = null;
  ttsNextChapterPreparedFor = 0;
  ttsNextPreparePromise = null;
  ttsNextLocked = null;
  ttsNextPlayBlocked = false;
  ttsContinuous = {
    audioUrl: data.audioUrl,
    timings: data.timings,
    durationSeconds: data.durationSeconds || 0,
    chapterNumber: nextNum,
  };
  ttsLastTimingIdx = -1;
  ttsRunId++;
  const runId = ttsRunId;
  bindContinuousHandlers(audio, runId);
  // Swap the SAME audio element and play() synchronously: navigating or
  // fetching first loses the media-engagement allowance on iOS/Android.
  audio.src = data.audioUrl;
  audio.preload = 'auto';
  audio.load();
  audio.playbackRate = getTtsRate();
  omniSetElementVolume('tts-audio', getTtsVol());
  setTtsPreparing(true);
  const playPromise = audio.play();
  if (playPromise && playPromise.catch) {
    playPromise.then(() => {
      setTtsPreparing(false);
      hideAutoplayPromptBanner();
      updateMediaSession();
      updateMediaSessionPosition();
    }).catch((err) => {
      if (runId !== ttsRunId) return;
      // Browser still blocked it: never stay silent — pause with a
      // prominent one-tap prompt naming the new chapter.
      ttsNextPlayBlocked = true;
      ttsState = 'paused';
      setTtsPreparing(false);
      updateTtsButtons();
      showAutoplayPromptBanner(nextNum);
      setTtsStatus('Chương ' + nextNum + ' đã sẵn sàng. Bấm để nghe tiếp chương ' + nextNum + '.');
    });
  }
  navigateReaderChapterInstant(nextNum, nextHref, true, { continueTts: true, ttsAudioAdopted: true });
  return true;
}

async function handleTtsChapterFinished() {
  if (ttsSleepMode === 'end') {
    clearTtsSleepTimer();
    stopTTS();
    if (typeof bgmPlaying !== 'undefined' && bgmPlaying && typeof toggleBGM === 'function') {
      toggleBGM();
    }
    return;
  }
  if (getTtsContinueNext() && CHAPTER_META.chapterNumber < TOTAL_CHAPTERS) {
    const nextNum = CHAPTER_META.chapterNumber + 1;
    const nextHref = '/story/' + encodeURIComponent(CHAPTER_META.storySlug) + '/chapter/' + nextNum;
    if (getTtsVoiceMode() === 'online-vi') {
      if (adoptNextChapterAudio(nextNum, nextHref)) return;
      // Preparation still in flight (listener seeked straight to the end)
      // or not started yet: wait for it on the same element instead of
      // navigating first and losing the right to play.
      const runId = ttsRunId;
      setTtsPreparing(true);
      setTtsStatus('⏳ Đang chuẩn bị audio chương ' + nextNum + ' để nghe tiếp…');
      const pending = prepareNextChapterTts(nextNum);
      if (pending) await pending;
      if (runId !== ttsRunId || ttsState !== 'playing') return;
      if (adoptNextChapterAudio(nextNum, nextHref)) return;
      if (ttsNextLocked && ttsNextLocked.chapterNumber === nextNum) {
        // Gated next chapter: stop at the gate with a clear notice and a
        // button into the gate page, never silent.
        ttsState = 'paused';
        setTtsPreparing(false);
        updateTtsButtons();
        showAutoplayPromptBanner(nextNum, nextHref);
        setTtsStatus('🔒 Chương ' + nextNum + ' đang trong thời gian đọc sớm VIP / khóa xu. Mở chương để xem lựa chọn mở khóa.');
        updateMediaSession();
        return;
      }
    }
    navigateReaderChapterInstant(nextNum, nextHref, true, { continueTts: true });
    return;
  }
  stopTTS();
}

// --- CONTINUOUS BACKGROUND TTS (one merged MP3 per chapter) ---
// Per-chunk playback dies when the screen locks because JS timers/fetch
// freeze (iOS Safari and Android Chrome alike; speechSynthesis is frozen
// by both). The server merges the whole chapter into a single MP3; one
// native <audio> element + Media Session keeps playing on the lock screen
// (iOS) and in the media notification (Android Chrome).
function ttsChapterMetaUrl(chapterNumber) {
  return '/api/tts/chapter/' + encodeURIComponent(CHAPTER_META.storySlug) + '/' + chapterNumber + '/meta';
}
function timingIndexForQueueIndex(queueIdx) {
  if (!ttsContinuous || !Array.isArray(ttsContinuous.timings)) return -1;
  const item = ttsQueue[queueIdx];
  if (!item) return 0;
  const pIdx = item.el ? Number(item.el.getAttribute('data-p-index')) : -1;
  let occurrence = 0;
  for (let i = 0; i < queueIdx; i++) {
    const q = ttsQueue[i];
    const qp = q.el ? Number(q.el.getAttribute('data-p-index')) : -1;
    if (qp === pIdx && q.displaySeg === item.displaySeg) occurrence++;
  }
  let seen = 0;
  for (let i = 0; i < ttsContinuous.timings.length; i++) {
    const t = ttsContinuous.timings[i];
    if (t.paragraphIndex === pIdx && t.displaySeg === item.displaySeg) {
      if (seen === occurrence) return i;
      seen++;
    }
  }
  const first = ttsContinuous.timings.findIndex((t) => t.paragraphIndex === pIdx);
  return first >= 0 ? first : 0;
}
function queueIndexForTimingIndex(timingIdx) {
  if (!ttsContinuous || !ttsContinuous.timings[timingIdx]) return ttsIndex;
  const t = ttsContinuous.timings[timingIdx];
  let occurrence = 0;
  for (let i = 0; i < timingIdx; i++) {
    const x = ttsContinuous.timings[i];
    if (x.paragraphIndex === t.paragraphIndex && x.displaySeg === t.displaySeg) occurrence++;
  }
  let seen = 0;
  for (let i = 0; i < ttsQueue.length; i++) {
    const q = ttsQueue[i];
    const qp = q.el ? Number(q.el.getAttribute('data-p-index')) : -1;
    if (qp === t.paragraphIndex && q.displaySeg === t.displaySeg) {
      if (seen === occurrence) return i;
      seen++;
    }
  }
  const first = ttsQueue.findIndex((q) => (q.el ? Number(q.el.getAttribute('data-p-index')) : -1) === t.paragraphIndex);
  return first >= 0 ? first : Math.min(timingIdx, Math.max(0, ttsQueue.length - 1));
}
function syncTtsFromContinuousTime() {
  const audio = document.getElementById('tts-audio');
  if (!audio || !ttsContinuous) return;
  const now = audio.currentTime || 0;
  // Sleep timer must also fire from playback time: setInterval is frozen
  // while the screen is locked, timeupdate is not.
  if (ttsSleepDeadlineMs && Date.now() >= ttsSleepDeadlineMs && ttsState === 'playing') {
    clearTtsSleepTimer();
    stopTTS();
    if (typeof bgmPlaying !== 'undefined' && bgmPlaying && typeof toggleBGM === 'function') toggleBGM();
    return;
  }
  // Adopted next-chapter audio may start before the DOM swap finishes:
  // do not highlight/save position against the outgoing chapter.
  if (ttsContinuous.chapterNumber !== CHAPTER_META.chapterNumber) {
    updateMediaSessionPosition();
    return;
  }
  const timings = ttsContinuous.timings;
  let idx = ttsLastTimingIdx;
  if (idx < 0 || !timings[idx] || now < timings[idx].start || now >= timings[idx].end) {
    idx = timings.findIndex((t) => now >= t.start && now < t.end);
    if (idx < 0) idx = (!timings.length || now < timings[0].start) ? 0 : timings.length - 1;
  }
  if (idx !== ttsLastTimingIdx) {
    ttsLastTimingIdx = idx;
    ttsIndex = queueIndexForTimingIndex(idx);
    const item = ttsQueue[ttsIndex];
    if (item) {
      highlightParagraph(item.el);
      updateTtsSegmentBadges();
      saveListeningPosition();
    }
  } else if (ttsState === 'playing' && !document.querySelector('#reader-content .tts-reading')) {
    // Self-heal: audio is playing but nothing is highlighted (e.g. the
    // title segment, or a highlight cleared by a chapter swap).
    const item = ttsQueue[ttsIndex];
    if (item) highlightParagraph(item.el);
  }
  updateMediaSessionPosition();
  // Keep the next chapter prepared (also started at listen time); retry
  // here if an earlier attempt failed transiently.
  const remain = (ttsContinuous.durationSeconds || audio.duration || 0) - now;
  if (remain > 0 && remain < 150) prepareNextChapterTts(CHAPTER_META.chapterNumber + 1);
}
function updateMediaSessionPosition() {
  try {
    const audio = document.getElementById('tts-audio');
    if (!audio || !('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const duration = ttsContinuous ? ttsContinuous.durationSeconds : audio.duration;
    if (!duration || !Number.isFinite(duration) || duration <= 0) return;
    navigator.mediaSession.setPositionState({
      duration: duration,
      playbackRate: audio.playbackRate || 1,
      position: Math.min(audio.currentTime || 0, duration),
    });
  } catch(e) {}
}
function seekTtsContinuousBy(deltaSeconds) {
  const audio = document.getElementById('tts-audio');
  if (!audio || !ttsContinuous) return;
  const dur = ttsContinuous.durationSeconds || audio.duration || 0;
  audio.currentTime = Math.max(0, Math.min(dur || Infinity, (audio.currentTime || 0) + deltaSeconds));
  syncTtsFromContinuousTime();
}
function bindContinuousHandlers(audio, runId) {
  audio.onended = () => {
    if (runId !== ttsRunId || ttsState !== 'playing') return;
    ttsIndex = ttsQueue.length;
    handleTtsChapterFinished();
  };
  audio.onerror = () => {
    if (runId !== ttsRunId || ttsState !== 'playing') return;
    ttsContinuous = null;
    setTtsStatus('⚠ Audio nghe nền lỗi, chuyển sang đọc từng đoạn.');
    playTtsStepChunk(runId, false);
  };
  audio.ontimeupdate = syncTtsFromContinuousTime;
  audio.onplay = () => { updateMediaSession(); updateMediaSessionPosition(); };
  audio.onplaying = () => {
    if (ttsState !== 'playing') return;
    // Sound is really coming out now: leave the preparing state and make
    // sure the spoken paragraph is highlighted (segment 1 included).
    setTtsPreparing(false);
    const item = ttsQueue[ttsIndex];
    if (item) highlightParagraph(item.el);
    updateMediaSession();
    updateMediaSessionPosition();
  };
  audio.onwaiting = () => {
    if (ttsState === 'playing') setTtsPreparing(true);
  };
  audio.onpause = () => { updateMediaSession(); };
}
async function startContinuousTts(runId, fromAutoplayQuery) {
  const audio = document.getElementById('tts-audio');
  if (!audio) { playTtsStepChunk(runId, fromAutoplayQuery); return; }
  ttsContinuousPreparing = true;
  setTtsPreparing(true);
  // Prepare the next chapter in parallel from the very start so 'ended'
  // can swap + play synchronously even after a seek straight to the end.
  prepareNextChapterTts(CHAPTER_META.chapterNumber + 1);
  setTtsStatus('⏳ Đang chuẩn bị audio nghe nền cả chương… xong là tắt màn hình vẫn nghe tiếp (iPhone & Android).');
  updateTtsButtons();
  let data = null;
  try {
    const res = await fetch(ttsChapterMetaUrl(CHAPTER_META.chapterNumber), { credentials: 'same-origin' });
    if (!res.ok) throw new Error('meta ' + res.status);
    data = await res.json();
    if (!data || !data.audioUrl || !Array.isArray(data.timings) || !data.timings.length) throw new Error('meta empty');
  } catch (e) {
    ttsContinuousPreparing = false;
    if (runId !== ttsRunId || ttsState !== 'playing') return;
    setTtsStatus('⚠ Chưa chuẩn bị được audio nghe nền, đang đọc từng đoạn như cũ (tắt màn hình có thể dừng).');
    playTtsStepChunk(runId, fromAutoplayQuery);
    return;
  }
  ttsContinuousPreparing = false;
  if (runId !== ttsRunId || ttsState !== 'playing') return;
  ttsContinuous = {
    audioUrl: data.audioUrl,
    timings: data.timings,
    durationSeconds: data.durationSeconds || 0,
    chapterNumber: CHAPTER_META.chapterNumber,
  };
  if (ttsNextPrepared && ttsNextPrepared.chapterNumber <= CHAPTER_META.chapterNumber) ttsNextPrepared = null;
  if (ttsNextLocked && ttsNextLocked.chapterNumber <= CHAPTER_META.chapterNumber) ttsNextLocked = null;
  const timingIdx = timingIndexForQueueIndex(ttsIndex);
  ttsLastTimingIdx = timingIdx;
  const startAt = timingIdx > 0 && data.timings[timingIdx] ? data.timings[timingIdx].start : 0;
  bindContinuousHandlers(audio, runId);
  const begin = () => {
    if (runId !== ttsRunId || ttsState !== 'playing') return;
    if (startAt > 0.25) { try { audio.currentTime = startAt; } catch(e) {} }
    audio.playbackRate = getTtsRate();
    omniSetElementVolume('tts-audio', getTtsVol());
    audio.play().then(() => {
      setTtsPreparing(false);
      hideAutoplayPromptBanner();
      const item = ttsQueue[ttsIndex];
      if (item) highlightParagraph(item.el);
      updateTtsSegmentBadges();
      saveListeningPosition();
      setTtsStatus('🌙 Đang nghe nền cả chương — tắt màn hình vẫn đọc tiếp. Điều khiển trên màn hình khóa / thông báo phát nhạc.');
      updateMediaSession();
      updateMediaSessionPosition();
    }).catch((err) => {
      if (runId !== ttsRunId) return;
      if (err && (err.name === 'NotAllowedError' || String(err).indexOf('NotAllowed') !== -1)) {
        ttsState = 'paused';
        setTtsPreparing(false);
        updateTtsButtons();
        showAutoplayPromptBanner();
        return;
      }
      ttsContinuous = null;
      playTtsStepChunk(runId, false);
    });
  };
  if (audio.getAttribute('src') !== data.audioUrl) {
    audio.src = data.audioUrl;
    audio.preload = 'auto';
    let begun = false;
    const once = () => { if (!begun) { begun = true; begin(); } };
    audio.addEventListener('loadedmetadata', once, { once: true });
    audio.addEventListener('canplay', once, { once: true });
    setTimeout(once, 2500);
    audio.load();
  } else {
    begin();
  }
  updateTtsButtons();
}

function preloadNextTtsChunk(nextIdx) {
  if (getTtsVoiceMode() !== 'online-vi') return;
  if (nextIdx >= ttsQueue.length) return;
  try {
    ttsPreloadAudio = new Audio('/api/tts?q=' + encodeURIComponent(ttsQueue[nextIdx].text));
    ttsPreloadAudio.preload = 'auto';
  } catch(e) {}
}

function playTtsStep(runId, fromAutoplayQuery) {
  if (runId !== ttsRunId || ttsState !== 'playing') return;
  if (ttsIndex >= ttsQueue.length) { handleTtsChapterFinished(); return; }
  setTtsPreparing(true);
  if (getTtsVoiceMode() === 'online-vi') { startContinuousTts(runId, fromAutoplayQuery); return; }
  playTtsStepChunk(runId, fromAutoplayQuery);
}
function playTtsStepChunk(runId, fromAutoplayQuery) {
  if (runId !== ttsRunId || ttsState !== 'playing') return;
  if (ttsIndex >= ttsQueue.length) {
    handleTtsChapterFinished();
    return;
  }
  const item = ttsQueue[ttsIndex];
  setTtsPreparing(true);
  highlightParagraph(item.el);
  updateTtsSegmentBadges();
  saveListeningPosition();
  const segLabel = (item.displaySeg || 1) + '/' + (ttsTotalSegs || item.displaySeg || 1);
  const markChunkStarted = () => {
    if (runId !== ttsRunId || ttsState !== 'playing') return;
    setTtsPreparing(false);
    setTtsStatus('Đang đọc đoạn ' + segLabel + (getTtsVoiceMode() === 'online-vi' ? ' · cao độ chỉ áp dụng cho giọng hệ thống.' : '.'));
  };
  setTtsStatus('⏳ Đang chuẩn bị đoạn ' + segLabel + '…');
  const mode = getTtsVoiceMode();
  const rate = getTtsRate();
  const vol = getTtsVol();

  if (mode === 'online-vi') {
    const audio = document.getElementById('tts-audio');
    if (!audio) { stopTTS(); return; }
    audio.src = '/api/tts?q=' + encodeURIComponent(item.text);
    audio.playbackRate = rate;
    omniSetElementVolume('tts-audio', vol);
    preloadNextTtsChunk(ttsIndex + 1);
    audio.onended = () => {
      if (runId !== ttsRunId || ttsState !== 'playing') return;
      ttsIndex++;
      playTtsStepChunk(runId, false);
    };
    audio.onerror = () => {
      if (runId !== ttsRunId || ttsState !== 'playing') return;
      refreshTtsSysVoices();
      if (ttsSysVoices.length > 0) {
        speakWithSystemVoice(item.text, ttsSysVoices.find((v) => classifyTtsVoice(v).vietnamese) || ttsSysVoices[0], rate, vol, runId, markChunkStarted);
      } else {
        ttsIndex++;
        playTtsStepChunk(runId, false);
      }
    };
    audio.play().then(() => {
      markChunkStarted();
      hideAutoplayPromptBanner();
    }).catch((err) => {
      if (runId !== ttsRunId) return;
      if (err && (err.name === 'NotAllowedError' || String(err).indexOf('NotAllowed') !== -1)) {
        ttsState = 'paused';
        setTtsPreparing(false);
        updateTtsButtons();
        showAutoplayPromptBanner();
        return;
      }
      refreshTtsSysVoices();
      if (ttsSysVoices.length > 0) {
        speakWithSystemVoice(item.text, ttsSysVoices.find((v) => classifyTtsVoice(v).vietnamese) || ttsSysVoices[0], rate, vol, runId, markChunkStarted);
      } else {
        stopTTS();
      }
    });
  } else {
    refreshTtsSysVoices();
    const voice = findTtsVoice(mode) || ttsSysVoices.find((v) => classifyTtsVoice(v).vietnamese) || null;
    if (!voice) {
      setTtsStatus('Giọng hệ thống chưa nạp được; chuyển sang giọng Việt trực tuyến.');
      populateTtsVoices();
      const sel = document.getElementById('tts-voice');
      if (sel) sel.value = 'online-vi';
      playTtsStep(runId, false);
      return;
    }
    speakWithSystemVoice(item.text, voice, rate, vol, runId, markChunkStarted);
  }
}

function stepTtsParagraph(delta) {
  hideAutoplayPromptBanner();
  if (ttsQueue.length === 0) {
    ttsQueue = buildTtsQueue();
  }
  if (ttsQueue.length === 0) return;
  const curItem = ttsQueue[Math.max(0, Math.min(ttsQueue.length - 1, ttsIndex))];
  const curSeg = curItem ? curItem.segIdx : 0;
  const maxSeg = ttsQueue[ttsQueue.length - 1].segIdx;
  const targetSeg = Math.max(0, Math.min(maxSeg, curSeg + delta));
  const nextQueueIdx = ttsQueue.findIndex((q) => q.segIdx === targetSeg);
  if (nextQueueIdx === -1) return;
  if (ttsContinuous && ttsContinuous.chapterNumber === CHAPTER_META.chapterNumber && getTtsVoiceMode() === 'online-vi') {
    ttsIndex = nextQueueIdx;
    const tIdx = timingIndexForQueueIndex(ttsIndex);
    const audio = document.getElementById('tts-audio');
    if (audio && ttsContinuous.timings[tIdx]) {
      ttsLastTimingIdx = tIdx;
      audio.currentTime = ttsContinuous.timings[tIdx].start;
      ttsState = 'playing';
      if (typeof setTtsFollowReading === 'function') setTtsFollowReading(ttsFollowPref);
      const item = ttsQueue[ttsIndex];
      if (item) highlightParagraph(item.el);
      updateTtsSegmentBadges();
      saveListeningPosition();
      setTtsPreparing(true);
      audio.play().then(() => setTtsPreparing(false)).catch(() => setTtsPreparing(false));
      updateTtsButtons();
      return;
    }
  }
  stopCurrentPlaybackOnly();
  ttsIndex = nextQueueIdx;
  ttsState = 'playing';
  if (typeof setTtsFollowReading === 'function') setTtsFollowReading(ttsFollowPref);
  updateTtsButtons();
  playTtsStep(ttsRunId, false);
}

function playTtsFromParagraphEl(pEl) {
  if (!pEl) return;
  hideAutoplayPromptBanner();
  if (ttsQueue.length === 0 || !ttsQueue.some((q) => q.el && q.el.isConnected)) {
    ttsQueue = buildTtsQueue();
  }
  let targetIdx = ttsQueue.findIndex((q) => q.el === pEl);
  if (targetIdx === -1) {
    ttsQueue = buildTtsQueue();
    targetIdx = ttsQueue.findIndex((q) => q.el === pEl);
  }
  if (targetIdx === -1) return;
  if (ttsContinuous && ttsContinuous.chapterNumber === CHAPTER_META.chapterNumber && getTtsVoiceMode() === 'online-vi') {
    ttsIndex = targetIdx;
    const tIdx2 = timingIndexForQueueIndex(ttsIndex);
    const audio2 = document.getElementById('tts-audio');
    if (audio2 && ttsContinuous.timings[tIdx2]) {
      ttsLastTimingIdx = tIdx2;
      audio2.currentTime = ttsContinuous.timings[tIdx2].start;
      ttsState = 'playing';
      if (typeof setTtsFollowReading === 'function') setTtsFollowReading(ttsFollowPref);
      highlightParagraph(pEl);
      updateTtsSegmentBadges();
      saveListeningPosition();
      setTtsPreparing(true);
      audio2.play().then(() => setTtsPreparing(false)).catch(() => setTtsPreparing(false));
      updateTtsButtons();
      return;
    }
  }
  stopCurrentPlaybackOnly();
  ttsIndex = targetIdx;
  ttsState = 'playing';
  if (typeof setTtsFollowReading === 'function') setTtsFollowReading(ttsFollowPref);
  updateTtsButtons();
  playTtsStep(ttsRunId, false);
}

// Click directly on any paragraph in the chapter to start/jump TTS from that paragraph
(function bindParagraphClickToRead() {
  const container = document.getElementById('reader-content');
  if (!container) return;
  container.addEventListener('click', (e) => {
    if (e.defaultPrevented) return;
    const target = e.target;
    if (!target || !target.closest) return;
    // Ignore clicks on paragraph comment button, links, or interactive controls
    if (target.closest('.p-cmt-btn, a, button, input, textarea, select')) return;
    // Ignore when user is selecting text
    const sel = window.getSelection ? String(window.getSelection()).trim() : '';
    if (sel.length > 0) return;
    const pEl = target.closest('.reader-paragraph');
    if (!pEl || !container.contains(pEl)) return;
    playTtsFromParagraphEl(pEl);
  });
})();

restoreListeningPosition();
updateTtsSegmentBadges();
updateMediaSession();

// Prompt-first TTS when navigated via "🔊 Nghe ngay" (?autoplay_tts=1)
(function checkAutoplayTtsQuery() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autoplay_tts') !== '1') return;
    params.delete('autoplay_tts');
    const qs = params.toString();
    const cleanUrl = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
    if (window.history && window.history.replaceState) {
      window.history.replaceState(window.history.state, '', cleanUrl);
    }
    if (localStorage.getItem('omni_reader_tb_collapsed') !== '1') {
      toggleReaderToolPanel('tts');
    }
    if (!restoreListeningPosition()) {
      ttsQueue = buildTtsQueue();
      ttsIndex = 0;
    }
    if (ttsQueue.length === 0) return;
    ttsState = 'paused';
    updateTtsButtons();
    showAutoplayPromptBanner();
    setTtsStatus('Sẵn sàng nghe. Bấm nút phát để bắt đầu; trang không tự phát âm thanh.');
  } catch (e) {}
})();

let ttsActiveUtterance = null;
const ttsIsAndroid = /\bAndroid\b/i.test(navigator.userAgent || '');
function speakWithSystemVoice(text, voice, rate, vol, runId, onStarted) {
  if (!('speechSynthesis' in window)) {
    setTtsStatus('Trình duyệt không hỗ trợ giọng hệ thống. Hãy chọn giọng Việt trực tuyến.');
    stopTTS();
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  ttsActiveUtterance = utter;
  utter.lang = (voice && voice.lang) || 'vi-VN';
  if (voice) utter.voice = voice;
  utter.rate = rate;
  utter.volume = vol;
  utter.pitch = getTtsPitch();
  utter.onstart = () => {
    if (runId !== ttsRunId || ttsState !== 'playing') return;
    if (typeof onStarted === 'function') onStarted();
    else setTtsPreparing(false);
  };
  utter.onend = () => {
    if (ttsActiveUtterance === utter) ttsActiveUtterance = null;
    if (runId !== ttsRunId || ttsState !== 'playing') return;
    ttsIndex++;
    playTtsStep(runId);
  };
  utter.onerror = () => {
    if (ttsActiveUtterance === utter) ttsActiveUtterance = null;
    if (runId !== ttsRunId || ttsState !== 'playing') return;
    ttsIndex++;
    playTtsStep(runId);
  };
  window.speechSynthesis.speak(utter);
}

function toggleTTS() {
  hideAutoplayPromptBanner();
  const mode = getTtsVoiceMode();
  const audio = document.getElementById('tts-audio');
  omniSetElementVolume('tts-audio', getTtsVol());
  if (ttsState === 'playing') {
    saveListeningPosition();
    ttsState = 'paused';
    setTtsPreparing(false);
    if (mode === 'online-vi' && audio) {
      audio.pause();
    } else if ('speechSynthesis' in window) {
      // Android Chrome freezes speechSynthesis after pause()/resume(); cancel cleanly and resume from current ttsIndex.
      if (ttsIsAndroid) {
        ttsActiveUtterance = null;
        window.speechSynthesis.cancel();
      } else {
        window.speechSynthesis.pause();
      }
    }
    updateTtsButtons();
    return;
  }
  if (ttsState === 'paused') {
    ttsState = 'playing';
    setTtsPreparing(true);
    updateTtsButtons();
    if (mode === 'online-vi' && audio && audio.src) {
      audio.playbackRate = getTtsRate();
      omniSetElementVolume('tts-audio', getTtsVol());
      audio.play().then(() => setTtsPreparing(false)).catch(() => playTtsStep(ttsRunId, false));
    } else if (!ttsIsAndroid && 'speechSynthesis' in window && window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setTtsPreparing(false);
    } else {
      playTtsStep(ttsRunId, false);
    }
    return;
  }
  if (ttsQueue.length === 0 || !ttsQueue.some((q) => !q.el || q.el.isConnected)) {
    if (!restoreListeningPosition()) {
      ttsQueue = buildTtsQueue();
      ttsIndex = 0;
    }
  }
  if (ttsQueue.length === 0) {
    alert('Không tìm thấy nội dung chương để đọc.');
    return;
  }
  if (ttsIndex < 0 || ttsIndex >= ttsQueue.length) ttsIndex = 0;
  ttsState = 'playing';
  if (typeof setTtsFollowReading === 'function') setTtsFollowReading(ttsFollowPref);
  ttsRunId++;
  setTtsPreparing(true);
  updateTtsButtons();
  playTtsStep(ttsRunId, false);
}

function onTtsPrefChange(voiceChanged) {
  const rate = getTtsRate();
  const volEl = document.getElementById('tts-vol');
  const volPct = volEl ? Number(volEl.value) : 100;
  const rateLbl = document.getElementById('tts-rate-label');
  if (rateLbl) rateLbl.textContent = rate.toFixed(1) + 'x';
  const pitchLbl = document.getElementById('tts-pitch-label');
  if (pitchLbl) pitchLbl.textContent = getTtsPitch().toFixed(1);
  const volLbl = document.getElementById('tts-vol-label');
  if (volLbl) volLbl.textContent = volPct + '%';
  if (getTtsVoiceMode() !== 'online-vi') {
    refreshTtsSysVoices();
    if (!findTtsVoice(getTtsVoiceMode())) {
      populateTtsVoices();
      setTtsStatus('Giọng hệ thống chưa nạp được; đang chờ trình duyệt cung cấp danh sách giọng. Giọng Việt trực tuyến vẫn dùng được ngay.');
    } else {
      setTtsStatus('⚠ Giọng hệ thống không nghe nền được khi tắt màn hình (iPhone & Android đều đóng băng). Chọn Giọng Việt trực tuyến để tắt màn hình vẫn nghe tiếp.');
    }
  } else if (omniIsIOSWebKit) {
    setTtsStatus('🌙 Giọng Việt trực tuyến nghe nền khi tắt màn hình; âm lượng theo nút cứng của iPhone.');
  }
  saveTtsPrefs({ voice: getTtsVoiceMode(), rate, pitch: getTtsPitch(), vol: volPct, continueNext: getTtsContinueNext() });

  const audio = document.getElementById('tts-audio');
  omniSetElementVolume('tts-audio', volPct / 100);
  if (ttsState === 'playing') {
    if (!voiceChanged && getTtsVoiceMode() === 'online-vi' && audio && !audio.paused) {
      audio.playbackRate = rate;
      omniSetElementVolume('tts-audio', volPct / 100);
    } else {
      // Restart current chunk cleanly; ttsIndex/paragraph position is preserved.
      stopCurrentPlaybackOnly();
      playTtsStep(ttsRunId);
    }
  } else if (ttsState === 'paused' && audio) {
    audio.playbackRate = rate;
    omniSetElementVolume('tts-audio', volPct / 100);
  }
}

window.addEventListener('beforeunload', () => {
  try { saveListeningPosition(); stopCurrentPlaybackOnly(); } catch(e) {}
});

// --- NATIVE HTML5 MP3 BACKGROUND MUSIC + BUILT-IN AMBIENT FALLBACK (NO YOUTUBE NEEDED) ---
const BGM_TRACKS = {
  'dan-tranh': '/music/dan-tranh.mp3',
  'piano': '',
  'mua-dem': '',
  'tinh-lang': '',
};
let bgmCtx = null;
let bgmMaster = null;
let bgmPlaying = false;
let bgmTimer = null;
let bgmAmbientNodes = [];

function getBgmPrefs() {
  try { return JSON.parse(localStorage.getItem('omni_bgm_prefs') || '{}'); } catch(e) { return {}; }
}
function saveBgmPrefs(patch) {
  try {
    const cur = getBgmPrefs();
    localStorage.setItem('omni_bgm_prefs', JSON.stringify(Object.assign(cur, patch)));
  } catch(e) {}
}

function initBgmUI() {
  const prefs = getBgmPrefs();
  if (prefs.style && document.getElementById('bgm-style')) {
    const valid = Object.keys(BGM_TRACKS);
    document.getElementById('bgm-style').value = valid.includes(prefs.style) ? prefs.style : 'dan-tranh';
  }
  if (prefs.vol && document.getElementById('bgm-vol')) {
    document.getElementById('bgm-vol').value = prefs.vol;
  }
}
initBgmUI();

function stopHtmlAudio() {
  const audio = document.getElementById('bgm-audio');
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
}

function stopAmbientNodes() {
  bgmAmbientNodes.forEach((n) => { try { n.stop ? n.stop() : n.disconnect(); } catch(e) {} });
  bgmAmbientNodes = [];
  if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
}

function playPluckNote(ctx, dest, freq, dur, gainPeak, style) {
  const now = ctx.currentTime;
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  if (style === 'guzheng') {
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    // Subtle traditional guzheng pitch glide on occasional notes
    if (Math.random() < 0.25) {
      osc1.frequency.exponentialRampToValueAtTime(freq * 1.015, now + 0.14);
      osc1.frequency.exponentialRampToValueAtTime(freq, now + 0.35);
    }
    osc2.frequency.setValueAtTime(freq * 2, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + dur);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainPeak, now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  } else if (style === 'piano') {
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 0.5, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainPeak * 0.85, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  } else {
    osc1.type = 'sine';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 1.5, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainPeak * 0.65, now + 0.25);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  }

  const g2 = ctx.createGain();
  g2.gain.value = 0.25;
  osc1.connect(filter);
  osc2.connect(g2);
  g2.connect(filter);
  filter.connect(env);
  env.connect(dest);

  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + dur + 0.05);
  osc2.stop(now + dur + 0.05);
}

function startWarmPad(ctx, dest, freqs, gainVal) {
  freqs.forEach((f) => {
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    filt.type = 'lowpass';
    filt.frequency.value = 420;
    g.gain.value = gainVal;
    osc.connect(filt);
    filt.connect(g);
    g.connect(dest);
    osc.start();
    bgmAmbientNodes.push(osc, filt, g);
  });
}

function startSoftRain(ctx, dest) {
  const bufSize = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < bufSize; i++) {
    const white = Math.random() * 2 - 1;
    data[i] = (last + 0.04 * white) / 1.04;
    last = data[i];
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filt = ctx.createBiquadFilter();
  filt.type = 'bandpass';
  filt.frequency.value = 680;
  filt.Q.value = 0.6;
  const g = ctx.createGain();
  g.gain.value = 0.24;
  src.connect(filt);
  filt.connect(g);
  g.connect(dest);
  src.start();
  bgmAmbientNodes.push(src, filt, g);
}

function startBGMStyle(style) {
  stopHtmlAudio();
  stopAmbientNodes();
  const audio = document.getElementById('bgm-audio');
  const trackUrl = BGM_TRACKS[style];
  const volEl = document.getElementById('bgm-vol');
  const vol = (volEl ? Number(volEl.value) : 55) / 100;

  if (audio && trackUrl) {
    audio.src = trackUrl;
    omniSetElementVolume('bgm-audio', vol);
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Fallback to built-in warm Web Audio ambient if MP3 file not uploaded yet
        if (bgmPlaying) startSynthFallback(style);
      });
    }
    audio.onerror = () => {
      if (bgmPlaying) startSynthFallback(style);
    };
    return;
  }
  startSynthFallback(style);
}

function startSynthFallback(style) {
  stopAmbientNodes();
  const mapped = style === 'dan-tranh' ? 'guzheng' : style === 'mua-dem' ? 'rain' : style === 'tinh-lang' ? 'cosmos' : style;
  style = mapped;
  if (!bgmCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    bgmCtx = new AC();
    bgmMaster = bgmCtx.createGain();
    // Gentle echo delay for warm spacious resonance
    const delay = bgmCtx.createDelay();
    delay.delayTime.value = 0.36;
    const fb = bgmCtx.createGain();
    fb.gain.value = 0.28;
    const wet = bgmCtx.createGain();
    wet.gain.value = 0.35;
    bgmMaster.connect(bgmCtx.destination);
    bgmMaster.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(bgmCtx.destination);
  }
  if (bgmCtx.state === 'suspended' || bgmCtx.state === 'interrupted') bgmCtx.resume().catch(() => {});
  updateBGMVolume();

  if (style === 'guzheng') {
    // D major pentatonic (D4, E4, F#4, A4, B4, D5, E5, F#5, A5) — classic warm Đàn Tranh mood
    const scale = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0];
    startWarmPad(bgmCtx, bgmMaster, [146.83, 220.0], 0.045);
    let idx = 3;
    const tick = () => {
      if (!bgmPlaying) return;
      const step = Math.floor(Math.random() * 5) - 2;
      idx = Math.max(0, Math.min(scale.length - 1, idx + step));
      playPluckNote(bgmCtx, bgmMaster, scale[idx], 2.9, 0.22, 'guzheng');
      if (Math.random() < 0.32) {
        setTimeout(() => {
          if (bgmPlaying) playPluckNote(bgmCtx, bgmMaster, scale[Math.max(0, idx - 2)], 2.4, 0.14, 'guzheng');
        }, 280);
      }
    };
    tick();
    bgmTimer = setInterval(tick, 1450);
  } else if (style === 'piano') {
    const chords = [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ];
    let cIdx = 0;
    const tick = () => {
      if (!bgmPlaying) return;
      const ch = chords[cIdx % chords.length];
      cIdx++;
      ch.forEach((f, i) => {
        setTimeout(() => {
          if (bgmPlaying) playPluckNote(bgmCtx, bgmMaster, f, 3.6, 0.16, 'piano');
        }, i * 320);
      });
    };
    tick();
    bgmTimer = setInterval(tick, 3200);
  } else if (style === 'rain') {
    startSoftRain(bgmCtx, bgmMaster);
    const notes = [293.66, 329.63, 440.0, 493.88, 587.33];
    const tick = () => {
      if (!bgmPlaying) return;
      const f = notes[Math.floor(Math.random() * notes.length)];
      playPluckNote(bgmCtx, bgmMaster, f, 3.2, 0.13, 'guzheng');
    };
    tick();
    bgmTimer = setInterval(tick, 2400);
  } else {
    startWarmPad(bgmCtx, bgmMaster, [130.81, 196.0, 246.94, 293.66], 0.045);
    const chimes = [523.25, 587.33, 659.25, 783.99, 987.77];
    const tick = () => {
      if (!bgmPlaying) return;
      const f = chimes[Math.floor(Math.random() * chimes.length)];
      playPluckNote(bgmCtx, bgmMaster, f, 4.2, 0.11, 'cosmos');
    };
    tick();
    bgmTimer = setInterval(tick, 2800);
  }
}

function updateBGMVolume() {
  const el = document.getElementById('bgm-vol');
  const val = el ? Number(el.value) : 55;
  saveBgmPrefs({ vol: val });
  omniSetElementVolume('bgm-audio', val / 100);
  const bl = document.getElementById('bgm-vol-label'); if (bl) bl.textContent = val + '%';
  if (bgmMaster && bgmCtx) {
    bgmMaster.gain.setTargetAtTime((val / 100) * 0.55, bgmCtx.currentTime, 0.08);
  }
}

function changeBGMStyle() {
  const style = document.getElementById('bgm-style').value;
  saveBgmPrefs({ style });
  if (bgmPlaying) startBGMStyle(style);
}

function toggleBGM() {
  const btn = document.getElementById('bgm-btn');
  const style = document.getElementById('bgm-style').value;
  if (bgmPlaying) {
    bgmPlaying = false;
    stopHtmlAudio();
    stopAmbientNodes();
    btn.textContent = '🎵 Nhạc nền: Tắt';
    btn.classList.remove('btn-primary');
    saveBgmPrefs({ enabled: false });
  } else {
    bgmPlaying = true;
    const volEl0 = document.getElementById('bgm-vol');
    omniEnsureAudioGraph('bgm-audio', (volEl0 ? Number(volEl0.value) : 55) / 100);
    startBGMStyle(style);
    btn.textContent = '🎵 Nhạc nền: Đang phát';
    btn.classList.add('btn-primary');
    saveBgmPrefs({ enabled: true, style });
  }
  if (typeof syncReaderMiniIndicators === 'function') syncReaderMiniIndicators();
}
window.addEventListener('beforeunload', () => { bgmPlaying = false; stopHtmlAudio(); stopAmbientNodes(); });
`,
        }}
      />
    </Layout>
  );
};

export const AuthPage: FC<{
  user: SessionUser | null;
  googleEnabled: boolean;
  allowDevAuth: boolean;
  clerkConfig?: ResolvedClerkConfig;
  initialMode?: 'login' | 'register';
  error?: string;
  message?: string;
  nextPath?: string;
}> = ({ user, googleEnabled, allowDevAuth, clerkConfig, initialMode = 'login', error, message, nextPath }) => {
  const isRegInitial = initialMode === 'register';
  const googleAuthHref = nextPath ? `/api/auth/google?next=${encodeURIComponent(nextPath)}` : '/api/auth/google';
  const clerkActive = Boolean(clerkConfig?.isReady);
  const showLegacy = !clerkActive || Boolean(clerkConfig?.keepLegacyForm);
  const googleBtnInner = (
    <>
      <span class="oauth-provider-ico ico-google" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path
            fill="#4285F4"
            d="M23.49 12.275c0-.85-.075-1.675-.215-2.475H12v4.69h6.45c-.28 1.5-1.125 2.775-2.395 3.625v3.01h3.875c2.265-2.085 3.56-5.16 3.56-8.85z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.955-1.075 7.94-2.91l-3.875-3.01c-1.075.72-2.45 1.15-4.065 1.15-3.125 0-5.77-2.11-6.715-4.945H1.28v3.105C3.255 21.31 7.31 24 12 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.285 14.285A7.22 7.22 0 0 1 4.91 12c0-.795.135-1.565.375-2.285V6.61H1.28A11.996 11.996 0 0 0 0 12c0 1.935.465 3.765 1.28 5.39l4.005-3.105z"
          />
          <path
            fill="#EA4335"
            d="M12 4.77c1.76 0 3.34.605 4.585 1.795l3.435-3.435C17.95 1.19 15.235 0 12 0 7.31 0 3.255 2.69 1.28 6.61l4.005 3.105C6.23 6.88 8.875 4.77 12 4.77z"
          />
        </svg>
      </span>
      <span class="oauth-provider-label">Tiếp tục với Google</span>
      <span class="oauth-provider-arrow" aria-hidden="true">→</span>
    </>
  );

  return (
    <Layout title="Đăng Nhập & Đăng Ký" user={user} activePath="/auth">
      <div class="auth-portal">
        <aside class="auth-showcase">
          <span class="auth-showcase-watermark" aria-hidden="true">界</span>

          <div style="position:relative;z-index:2;">
            <span class="pill pill-fandom" style="margin-bottom:14px;">★ CỔNG TÀI KHOẢN THẾ GIỚI MỚI</span>
            <h1 style="margin:0 0 10px;font-size:clamp(1.65rem,2.6vw,2.15rem);line-height:1.3;">
              Bước Vào{' '}
              <span
                style="font-family:'Charm','Noto Serif',cursive;font-size:1.2em;color:var(--accent);display:inline-block;padding:0 4px;"
              >
                Thế Giới Mới
              </span>
            </h1>
            <p class="muted" style="margin:0 0 20px;font-size:0.93rem;">
              Một tài khoản duy nhất để đồng bộ hành trình đọc truyện, tuyển chọn bộ sưu tập và xuất bản tác phẩm của riêng bạn.
            </p>

            <div class="auth-feature-list">
              <div class="auth-feature-item">
                <span class="auth-feature-ico">📚</span>
                <div>
                  <strong style="display:block;font-size:0.92rem;margin-bottom:2px;">Tủ Sách Đám Mây &amp; Đọc Ngoại Tuyến</strong>
                  <span class="muted" style="font-size:0.81rem;">
                    Tự động lưu vị trí chương đang đọc, nhận thông báo chương mới và tải gói 50 chương đọc không cần mạng.
                  </span>
                </div>
              </div>
              <div class="auth-feature-item">
                <span class="auth-feature-ico">🎧</span>
                <div>
                  <strong style="display:block;font-size:0.92rem;margin-bottom:2px;">Trình Nghe &amp; Nhạc Nền Cổ Phong</strong>
                  <span class="muted" style="font-size:0.81rem;">
                    Thưởng thức giọng đọc tiếng Việt tự nhiên hòa cùng tiếng Đàn Tranh, Dương Cầm và Mưa Đêm thư thái.
                  </span>
                </div>
              </div>
              <div class="auth-feature-item">
                <span class="auth-feature-ico">✍️</span>
                <div>
                  <strong style="display:block;font-size:0.92rem;margin-bottom:2px;">Phòng Sáng Tác &amp; Chuyển Ngữ</strong>
                  <span class="muted" style="font-size:0.81rem;">
                    Đăng tiểu thuyết sáng tác, truyện dịch hoặc bản convert nhiều chương, quản lý bút danh và theo dõi thống kê thực.
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div
            style="position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding-top:14px;border-top:1px solid var(--border);font-size:0.78rem;"
            class="muted"
          >
            <span>🔒 Kết nối mã hóa HTTPS &amp; xác thực đa lớp</span>
            <a href="/browse" style="color:var(--accent);font-weight:600;">Khám phá Kho Truyện →</a>
          </div>
        </aside>

        <section class="auth-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;">
            <div>
              <h2 style="margin:0;font-size:1.38rem;">
                {user ? 'Bạn đã đăng nhập' : 'Chào mừng đạo hữu'}
              </h2>
              <div class="muted" style="font-size:0.83rem;margin-top:2px;">
                {user
                  ? 'Phiên đăng nhập của bạn vẫn đang hoạt động trên thiết bị này.'
                  : 'Đăng nhập hoặc tạo tài khoản mới chỉ trong vài giây'}
              </div>
            </div>
            <BrandMark size={40} idPrefix="auth" />
          </div>

          {user && (
            <div
              style="padding:13px 14px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border-strong);margin-bottom:16px;"
            >
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                <div>
                  <div style="font-size:0.78rem;" class="muted">Đang đăng nhập với tài khoản:</div>
                  <strong>{user.display_name}</strong>{' '}
                  <span class="pill pill-fandom" style="margin-left:4px;">{formatRoleVi(user.role)}</span>
                  <div class="muted" style="font-size:0.8rem;">{user.email}</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <a href={isAdminRole(user.role) ? '/admin' : '/'} class="btn btn-primary btn-sm">
                    {isAdminRole(user.role) ? '🛡 Vào Quản Trị' : '🏠 Về Trang Chủ'}
                  </a>
                  <a href="/profile" class="btn btn-sm">👤 Tài khoản của tôi</a>
                  <a href="/library" class="btn btn-sm">🔖 Tủ sách</a>
                  <a href="/settings" class="btn btn-sm">⚙ Cài đặt</a>
                  <form action="/api/auth/logout" method="post" style="margin:0;">
                    <button type="submit" class="btn btn-sm">Đăng xuất</button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {message && (
            <div style="padding:11px 13px;border-radius:10px;background:rgba(16,185,129,0.14);border:1px solid var(--success);margin-bottom:14px;font-size:0.88rem;">
              ✓ {message}
            </div>
          )}

          {error && (
            <div style="padding:11px 13px;border-radius:10px;background:rgba(239,68,68,0.16);border:1px solid var(--danger);margin-bottom:14px;font-size:0.88rem;">
              ⚠ {error}
            </div>
          )}

          {/* Already signed in (server session): show the account state
              above instead of a login/register form. Signing out first
              is the way to switch accounts. */}
          {!user && clerkActive && clerkConfig && (
            <div id="auth-pane-clerk" class="clerk-host-wrap">
              <div class="oauth-stack" role="group" aria-label="Đăng nhập nhanh bằng mạng xã hội">
                {googleEnabled ? (
                  <a
                    href={googleAuthHref}
                    class="oauth-provider-btn"
                    style="text-decoration:none;"
                    onclick="if(window.omniShowGoogleLoading){window.omniShowGoogleLoading();}"
                  >
                    {googleBtnInner}
                  </a>
                ) : (
                  <button
                    type="button"
                    class="oauth-provider-btn"
                    onclick="startOmniClerkOAuth('oauth_google', 'Google')"
                  >
                    {googleBtnInner}
                  </button>
                )}
              </div>

              <div
                id="clerk-status-banner"
                class="muted"
                style="display:none;text-align:center;padding:11px 12px;font-size:0.85rem;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);margin-bottom:12px;"
              />

              <div class="auth-or-divider">
                <span>Hoặc dùng Email &amp; Mật khẩu</span>
              </div>

              <script
                dangerouslySetInnerHTML={{
                  __html: `
(function initOmniClerkFastHeadless() {
  var PK = ${JSON.stringify(clerkConfig.publishableKey).replace(/</g, '\\u003c')};
  var FRONTEND_API = ${JSON.stringify(clerkConfig.frontendApi).replace(/</g, '\\u003c')};
  var GOOGLE_ENABLED = ${JSON.stringify(googleEnabled)};
  var NEXT_PATH = ${JSON.stringify(nextPath || '').replace(/</g, '\\u003c')};
  var NATIVE_GOOGLE_URL = NEXT_PATH ? ('/api/auth/google?next=' + encodeURIComponent(NEXT_PATH)) : '/api/auth/google';
  var AUTH_BASE = window.location.origin + '/auth';
  var CB_URL = AUTH_BASE + '?clerk_sync=1';
  var SSO_CB_URL = AUTH_BASE + '?clerk_sso_cb=1';
  var PROTECT_URL = AUTH_BASE + '?clerk_protect=1';
  var OAUTH_STRATEGY_KEY = 'omni_clerk_oauth_strategy';
  var SU_RETRY_KEY = 'omni_clerk_su_retry';
  var GOOGLE_FB_KEY = 'omni_google_fb_ts';
  var clerkBootPromise = null;
  var exchangePromise = null;
  var protectScriptErrored = false;
  var exchangeErrorMsg = '';
  var exchangeHardStop = false;

  function setBanner(txt, isErr, showGoogleBtn) {
    var b = document.getElementById('clerk-status-banner');
    if (!b) return;
    if (!txt) {
      b.style.display = 'none';
      b.textContent = '';
      return;
    }
    b.style.display = 'block';
    b.style.color = isErr ? 'var(--danger)' : 'var(--text)';
    b.style.borderColor = isErr ? 'var(--danger)' : 'var(--border)';
    b.textContent = txt;
    if (showGoogleBtn && GOOGLE_ENABLED) {
      var wrap = document.createElement('div');
      wrap.style.marginTop = '10px';
      var link = document.createElement('a');
      link.href = NATIVE_GOOGLE_URL;
      link.className = 'btn btn-primary btn-sm';
      link.textContent = '🌐 Đăng nhập trực tiếp bằng Google (Gmail)';
      wrap.appendChild(link);
      b.appendChild(wrap);
    }
  }

  function setOAuthButtonsDisabled(disabled) {
    var btns = document.querySelectorAll('.oauth-provider-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].disabled = !!disabled;
    }
  }

  function injectScript(src) {
    return new Promise(function(resolve, reject) {
      var s = document.createElement('script');
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.setAttribute('data-clerk-publishable-key', PK);
      s.src = src;
      s.onload = function() { resolve(true); };
      s.onerror = function() { reject(new Error('Failed to load ' + src)); };
      document.head.appendChild(s);
    });
  }

  function getErrCode(err) {
    return (err && err.errors && err.errors[0] && err.errors[0].code) || (err && err.code) || '';
  }

  function getErrMsg(err) {
    return (err && err.errors && err.errors[0] && (err.errors[0].longMessage || err.errors[0].message))
      || (err && err.message)
      || '';
  }

  function translateOAuthError(code, rawMsg) {
    if (code === 'external_account_not_found') {
      return 'Tài khoản Google/MXH chưa hoàn tất liên kết trên Clerk. Vui lòng thử lại hoặc dùng cổng Google trực tiếp bên dưới.';
    }
    if (code === 'action_blocked' || code === 'protect_check_required') {
      return 'Trình duyệt hoặc bộ lọc chặn quảng cáo đang chặn kiểm tra bảo mật của Clerk.';
    }
    if (code === 'oauth_access_denied') {
      return 'Bạn đã hủy quyền truy cập tài khoản mạng xã hội.';
    }
    return rawMsg || 'Không thể hoàn tất xác thực mạng xã hội.';
  }

  function fallbackToNativeGoogleIfPossible() {
    if (!GOOGLE_ENABLED) return false;
    try {
      var lastFb = Number(sessionStorage.getItem(GOOGLE_FB_KEY) || '0');
      if (lastFb && Date.now() - lastFb < 20000) return false;
      sessionStorage.setItem(GOOGLE_FB_KEY, String(Date.now()));
    } catch (e) {}
    setBanner('⏳ Đang chuyển sang cổng đăng nhập Google trực tiếp...', false);
    window.location.href = NATIVE_GOOGLE_URL;
    return true;
  }

  function hasStoredProtectToken() {
    try {
      var raw = localStorage.getItem('__clerk_protect_st:' + FRONTEND_API);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      return Boolean(parsed && parsed.token && typeof parsed.exp === 'number' && parsed.exp * 1000 > Date.now() + 5000);
    } catch (e) {
      return false;
    }
  }

  async function waitForProtectReady(clerk, timeoutMs) {
    var loaders = clerk && clerk.environment && clerk.environment.protectConfig && clerk.environment.protectConfig.loaders;
    if (!loaders || !loaders.length) return { ok: true, skipped: true };
    if (hasStoredProtectToken()) return { ok: true, cached: true };
    if (protectScriptErrored) return { ok: false, reason: 'script_error' };

    var pScript = document.querySelector('script[src*="protect.clerk.com"]');
    if (pScript && !pScript.getAttribute('data-omni-bound')) {
      pScript.setAttribute('data-omni-bound', '1');
      pScript.addEventListener('error', function() { protectScriptErrored = true; }, { once: true });
    }

    var deadline = Date.now() + (timeoutMs || 2500);
    while (!protectScriptErrored && Date.now() < deadline) {
      var sp = window.__clerk_specter;
      if (sp && sp.ready && typeof sp.ready.then === 'function') {
        try {
          var res = await Promise.race([
            sp.ready,
            new Promise(function(resolve) { setTimeout(function() { resolve({ status: 'timeout' }); }, Math.max(200, deadline - Date.now())); })
          ]);
          if (res && res.token) return { ok: true };
          return { ok: false, reason: (res && res.status) || 'no_token' };
        } catch (e) {
          return { ok: false, reason: 'specter_error' };
        }
      }
      if (!pScript) {
        pScript = document.querySelector('script[src*="protect.clerk.com"]');
        if (pScript && !pScript.getAttribute('data-omni-bound')) {
          pScript.setAttribute('data-omni-bound', '1');
          pScript.addEventListener('error', function() { protectScriptErrored = true; }, { once: true });
        }
      }
      await new Promise(function(r) { setTimeout(r, 50); });
    }
    return { ok: hasStoredProtectToken(), reason: protectScriptErrored ? 'script_error' : 'timeout' };
  }

  function syncClerkSessionToOmni(session) {
    if (!session) return Promise.resolve(false);
    if (exchangePromise) return exchangePromise;
    setBanner('⏳ Đang đồng bộ tài khoản vào Thế Giới Mới...', false);
    exchangePromise = (async function() {
      try {
        var token = null;
        for (var attempt = 0; attempt < 3; attempt++) {
          token = await session.getToken();
          if (token) break;
          await new Promise(function(r) { setTimeout(r, 250); });
        }
        if (!token) {
          exchangePromise = null;
          setBanner('', false);
          return false;
        }
        var res = await fetch('/api/auth/clerk/exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: token, next: NEXT_PATH })
        });
        var data = await res.json().catch(function() { return {}; });
        if (res.ok && data.ok) {
          setBanner('✓ Đăng nhập thành công! Đang mở Thế Giới Mới...', false);
          window.location.href = data.redirectTo || '/';
          return true;
        }
        if (window.Clerk) {
          try { await window.Clerk.signOut(function() {}); } catch(e) {}
        }
        exchangeErrorMsg = data.error || 'Không thể đồng bộ phiên đăng nhập.';
        exchangeHardStop = res.status === 401 && /khóa|banned|locked/i.test(exchangeErrorMsg);
        exchangePromise = null;
        setBanner('⚠ ' + exchangeErrorMsg, true, !exchangeHardStop);
      } catch (err) {
        exchangeErrorMsg = 'Lỗi kết nối khi đồng bộ tài khoản.';
        exchangePromise = null;
        setBanner('⚠ ' + exchangeErrorMsg, true, true);
      }
      return false;
    })();
    return exchangePromise;
  }

  function checkVerifiedPendingSignUp() {
    if (exchangePromise) return exchangePromise;
    if (!window.Clerk || !window.Clerk.client) return Promise.resolve(false);
    var su = window.Clerk.client.signUp;
    if (!su || !su.id) return Promise.resolve(false);
    if (su.status !== 'missing_requirements' && su.status !== 'complete') return Promise.resolve(false);
    var v = su.verifications || {};
    var emailOk = v.emailAddress && v.emailAddress.status === 'verified';
    var extOk = v.externalAccount && v.externalAccount.status === 'verified';
    if (!emailOk && !extOk) return Promise.resolve(false);

    setBanner('⏳ Đã xác thực thành công! Đang mở Thế Giới Mới...', false);
    exchangePromise = (async function() {
      try {
        var res = await fetch('/api/auth/clerk/exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signUpId: su.id, next: NEXT_PATH })
        });
        var data = await res.json().catch(function() { return {}; });
        if (res.ok && data.ok) {
          setBanner('✓ Đăng nhập thành công! Đang mở Thế Giới Mới...', false);
          window.location.href = data.redirectTo || '/';
          return true;
        }
        if (data && data.error) {
          exchangeErrorMsg = data.error;
          exchangeHardStop = res.status === 401 && /khóa|banned|locked/i.test(exchangeErrorMsg);
          setBanner('⚠ ' + data.error, true, !exchangeHardStop);
        }
      } catch(e) {
        exchangeErrorMsg = 'Lỗi kết nối khi đồng bộ tài khoản.';
        setBanner('⚠ ' + exchangeErrorMsg, true, true);
      }
      exchangePromise = null;
      return false;
    })();
    return exchangePromise;
  }

  function ensureClerkLoaded() {
    if (clerkBootPromise) return clerkBootPromise;
    clerkBootPromise = (async function() {
      if (!window.Clerk) {
        try {
          await injectScript('https://' + FRONTEND_API + '/npm/@clerk/clerk-js@6/dist/clerk.browser.js');
        } catch (e1) {
          await injectScript('https://cdn.jsdelivr.net/npm/@clerk/clerk-js@6/dist/clerk.browser.js');
        }
      }
      if (!window.Clerk) throw new Error('Không tải được Clerk SDK');
      if (!window.Clerk.loaded) {
        await window.Clerk.load({
          signInUrl: AUTH_BASE,
          signUpUrl: AUTH_BASE,
          signInForceRedirectUrl: CB_URL,
          signUpForceRedirectUrl: CB_URL,
          signInFallbackRedirectUrl: CB_URL,
          signUpFallbackRedirectUrl: CB_URL,
          afterSignInUrl: CB_URL,
          afterSignUpUrl: CB_URL,
          afterSignOutUrl: AUTH_BASE + '?clerk_signout=1',
          routerPush: function(to) {
            if (window.Clerk && window.Clerk.session) {
              syncClerkSessionToOmni(window.Clerk.session);
            } else {
              checkVerifiedPendingSignUp();
            }
          },
          routerReplace: function(to) {
            if (window.Clerk && window.Clerk.session) {
              syncClerkSessionToOmni(window.Clerk.session);
            } else {
              checkVerifiedPendingSignUp();
            }
          }
        });
      }
      return window.Clerk;
    })();
    clerkBootPromise.catch(function() { clerkBootPromise = null; });
    return clerkBootPromise;
  }

  window.omniShowGoogleLoading = function() {
    setBanner('⏳ Đang mở cổng đăng nhập Google...', false);
  };

  window.startOmniClerkOAuth = async function(strategy, label) {
    if (strategy === 'oauth_google' && GOOGLE_ENABLED) {
      setOAuthButtonsDisabled(true);
      setBanner('⏳ Đang mở cổng đăng nhập Google...', false);
      window.location.href = NATIVE_GOOGLE_URL;
      return;
    }
    setOAuthButtonsDisabled(true);
    setBanner('⏳ Đang mở cổng đăng nhập ' + (label || 'mạng xã hội') + '...', false);
    try {
      try {
        sessionStorage.setItem(OAUTH_STRATEGY_KEY, strategy);
        sessionStorage.removeItem(SU_RETRY_KEY);
      } catch (se) {}

      var clerk = await ensureClerkLoaded();
      if (strategy === 'oauth_google' && GOOGLE_ENABLED) {
        var protectCheck = await waitForProtectReady(clerk, 1500);
        if (!protectCheck.ok && protectCheck.reason === 'script_error') {
          window.location.href = NATIVE_GOOGLE_URL;
          return;
        }
      }
      if (clerk.session) {
        try { await clerk.signOut(function() {}); } catch (soErr) {}
      }
      var client = clerk.client;
      if (!client) throw new Error('Clerk client chưa sẵn sàng');
      var opts = {
        strategy: strategy,
        redirectUrl: SSO_CB_URL,
        redirectUrlComplete: CB_URL
      };
      if (client.signIn && client.signIn.authenticateWithRedirect) {
        await client.signIn.authenticateWithRedirect(opts);
      } else if (client.signUp && client.signUp.authenticateWithRedirect) {
        await client.signUp.authenticateWithRedirect(opts);
      } else {
        throw new Error('Phương thức đăng nhập mạng xã hội chưa được bật');
      }
    } catch (err) {
      if (strategy === 'oauth_google' && fallbackToNativeGoogleIfPossible()) {
        return;
      }
      try {
        var fbClerk = window.Clerk;
        if (fbClerk && fbClerk.client && fbClerk.client.signUp) {
          await fbClerk.client.signUp.authenticateWithRedirect({
            strategy: strategy,
            redirectUrl: SSO_CB_URL,
            redirectUrlComplete: CB_URL
          });
          return;
        }
      } catch (e2) {}
      setOAuthButtonsDisabled(false);
      var msg = translateOAuthError(getErrCode(err), getErrMsg(err)) || ('Không thể mở đăng nhập ' + (label || '') + '.');
      setBanner('⚠ ' + msg, true, strategy === 'oauth_google');
    }
  };

  var params = new URLSearchParams(window.location.search);
  var isSsoCb = params.get('clerk_sso_cb') === '1';
  var isSyncCb = params.get('clerk_sync') === '1';
  var isSignOut = params.get('clerk_signout') === '1';

  if (isSsoCb || isSyncCb) {
    setOAuthButtonsDisabled(true);
    setBanner('⏳ Đang xác thực tài khoản mạng xã hội...', false);
    var rememberedStrategy = '';
    try { rememberedStrategy = sessionStorage.getItem(OAUTH_STRATEGY_KEY) || ''; } catch (e) {}

    ensureClerkLoaded().then(async function(clerk) {
      var cbErrCode = '';
      var cbErrMsg = '';
      if (isSsoCb) {
        await waitForProtectReady(clerk, 2500);
        try {
          await clerk.handleRedirectCallback({
            signInUrl: AUTH_BASE,
            signUpUrl: AUTH_BASE,
            signInForceRedirectUrl: CB_URL,
            signUpForceRedirectUrl: CB_URL,
            signInFallbackRedirectUrl: CB_URL,
            signUpFallbackRedirectUrl: CB_URL,
            afterSignInUrl: CB_URL,
            afterSignUpUrl: CB_URL,
            continueSignUpUrl: AUTH_BASE,
            signInProtectCheckUrl: PROTECT_URL,
            signUpProtectCheckUrl: PROTECT_URL
          });
        } catch (cbErr) {
          cbErrCode = getErrCode(cbErr);
          cbErrMsg = getErrMsg(cbErr);
        }
      }

      if (clerk.session && await syncClerkSessionToOmni(clerk.session)) return;
      if (await checkVerifiedPendingSignUp()) return;

      var cObj = clerk.client;
      var ffv = cObj && cObj.signIn && cObj.signIn.firstFactorVerification;
      if (!cbErrCode && ffv && ffv.status === 'transferable' && cObj.signUp) {
        try {
          var transferred = await cObj.signUp.create({ transfer: true });
          if (transferred && transferred.status === 'complete' && transferred.createdSessionId) {
            await clerk.setActive({ session: transferred.createdSessionId });
          }
        } catch (trErr) {
          cbErrCode = getErrCode(trErr);
          cbErrMsg = getErrMsg(trErr);
        }
        if (clerk.session && await syncClerkSessionToOmni(clerk.session)) return;
        if (await checkVerifiedPendingSignUp()) return;
      }

      var extVer = (cObj && cObj.signUp && cObj.signUp.verifications && cObj.signUp.verifications.externalAccount) || null;
      var detectedStrategy = rememberedStrategy || (ffv && ffv.strategy) || (extVer && extVer.strategy) || '';
      var extErr = (extVer && extVer.error) || (ffv && ffv.error) || null;
      var extCode = getErrCode(extErr);
      var extMsg = getErrMsg(extErr);
      var needsProtect = Boolean(
        (cObj && cObj.signIn && (cObj.signIn.protectCheck || cObj.signIn.status === 'needs_protect_check'))
        || (cObj && cObj.signUp && (cObj.signUp.protectCheck || cObj.signUp.status === 'needs_protect_check'))
      );
      var finalCode = cbErrCode || extCode || (needsProtect ? 'protect_check_required' : '');
      var finalMsg = cbErrMsg || extMsg;
      var isGoogleFlow = detectedStrategy === 'oauth_google';

      if (exchangeHardStop && exchangeErrorMsg) {
        try { window.history.replaceState(null, '', '/auth'); } catch(e) {}
        setOAuthButtonsDisabled(false);
        setBanner('⚠ ' + exchangeErrorMsg, true, false);
        return;
      }

      if (isGoogleFlow && finalCode !== 'oauth_access_denied' && fallbackToNativeGoogleIfPossible()) {
        return;
      }

      if (finalCode === 'external_account_not_found' && detectedStrategy && cObj && cObj.signUp) {
        var retried = false;
        try { retried = sessionStorage.getItem(SU_RETRY_KEY) === '1'; } catch (e) {}
        if (!retried) {
          try { sessionStorage.setItem(SU_RETRY_KEY, '1'); } catch (e) {}
          try {
            await cObj.signUp.authenticateWithRedirect({
              strategy: detectedStrategy,
              redirectUrl: SSO_CB_URL,
              redirectUrlComplete: CB_URL
            });
            return;
          } catch (suErr) {
            finalCode = getErrCode(suErr) || finalCode;
            finalMsg = getErrMsg(suErr) || finalMsg;
          }
        }
      }

      try { window.history.replaceState(null, '', '/auth'); } catch(e) {}
      setOAuthButtonsDisabled(false);
      if (exchangeErrorMsg) {
        setBanner('⚠ ' + exchangeErrorMsg, true, !exchangeHardStop);
      } else if (finalCode || finalMsg) {
        setBanner('⚠ Xác thực mạng xã hội chưa hoàn tất: ' + translateOAuthError(finalCode, finalMsg), true, finalCode !== 'oauth_access_denied');
      } else {
        setBanner('', false);
      }
    }).catch(function() {
      if (rememberedStrategy === 'oauth_google' && fallbackToNativeGoogleIfPossible()) {
        return;
      }
      try { window.history.replaceState(null, '', '/auth'); } catch(e) {}
      setOAuthButtonsDisabled(false);
      setBanner('⚠ Không thể kết nối máy chủ xác thực mạng xã hội.', true, true);
    });
  } else if (isSignOut) {
    try { window.history.replaceState(null, '', '/auth'); } catch(e) {}
    ensureClerkLoaded().then(async function(clerk) {
      try { await clerk.signOut(function() {}); } catch(e) {}
    }).catch(function() {});
  } else {
    var warmFn = function() { ensureClerkLoaded().catch(function() {}); };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(warmFn, { timeout: 1200 });
    } else {
      setTimeout(warmFn, 350);
    }
  }
})();
`,
                }}
              />
            </div>
          )}

          {!user && (showLegacy || !clerkActive) && (
            <div id="auth-pane-native">
              {!clerkActive && googleEnabled && (
                <div style="margin-bottom:16px;">
                  <a href={googleAuthHref} class="btn btn-primary" style="width:100%;">
                    🌐 Tiếp tục nhanh bằng Google (Gmail)
                  </a>
                </div>
              )}

              {allowDevAuth && (
                <form
                  action="/api/auth/dev-gmail"
                  method="post"
                  style="padding:12px 14px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);margin-bottom:16px;"
                >
                  {nextPath && <input type="hidden" name="next" value={nextPath} />}
                  <strong style="display:block;margin-bottom:6px;font-size:0.88rem;">⚡ Đăng nhập nhanh thử nghiệm</strong>
                  <div style="display:flex;gap:8px;">
                    <input
                      class="input"
                      type="email"
                      name="email"
                      required
                      placeholder="email@example.com"
                      value=""
                    />
                    <button type="submit" class="btn btn-primary btn-sm" style="white-space:nowrap;">
                      Vào ngay
                    </button>
                  </div>
                </form>
              )}

              <div class="auth-subtabs">
                <button
                  type="button"
                  id="native-tab-login"
                  class={`auth-subtab ${isRegInitial ? '' : 'active'}`}
                  onclick="switchNativeAuthTab('login')"
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  id="native-tab-register"
                  class={`auth-subtab ${isRegInitial ? 'active' : ''}`}
                  onclick="switchNativeAuthTab('register')"
                >
                  Đăng ký tài khoản mới
                </button>
              </div>

              <form
                id="native-form-login"
                action="/api/auth/login"
                method="post"
                class="grid"
                style={`gap:14px;${isRegInitial ? 'display:none;' : ''}`}
                onsubmit="var b=this.querySelector('button[type=submit]');if(b){b.disabled=true;b.textContent='⏳ Đang đăng nhập...';}"
              >
                <input type="hidden" name="mode" value="login" />
                {nextPath && <input type="hidden" name="next" value={nextPath} />}
                <div class="auth-field">
                  <label class="auth-label" for="login-email">
                    <span>Địa chỉ Email</span>
                  </label>
                  <input
                    id="login-email"
                    class="input"
                    type="email"
                    name="email"
                    required
                    autocomplete="email"
                    placeholder="tenban@gmail.com"
                  />
                </div>
                <div class="auth-field">
                  <label class="auth-label" for="login-pw">
                    <span>Mật khẩu</span>
                    <a href="/forgot-password" style="color:var(--accent);font-weight:600;font-size:0.8rem;">
                      Quên mật khẩu?
                    </a>
                  </label>
                  <div class="pw-field-wrap">
                    <input
                      id="login-pw"
                      class="input"
                      type="password"
                      name="password"
                      required
                      minlength={6}
                      autocomplete="current-password"
                      placeholder="Nhập mật khẩu của bạn..."
                    />
                    <button
                      type="button"
                      class="pw-toggle-btn"
                      onclick="toggleOmniPw('login-pw', this)"
                      title="Hiện / ẩn mật khẩu"
                    >
                      👁
                    </button>
                  </div>
                </div>
                <button type="submit" class="btn btn-primary" style="width:100%;min-height:44px;margin-top:4px;">
                  Đăng nhập vào Thế Giới Mới →
                </button>
                <div class="muted" style="text-align:center;font-size:0.83rem;">
                  Chưa có tài khoản?{' '}
                  <button
                    type="button"
                    class="auth-switch-link"
                    onclick="switchNativeAuthTab('register')"
                    style="border:none;background:transparent;color:var(--accent);font-weight:700;cursor:pointer;font-family:inherit;font-size:inherit;"
                  >
                    Đăng ký miễn phí ngay
                  </button>
                </div>
              </form>

              <form
                id="native-form-register"
                action="/api/auth/login"
                method="post"
                class="grid"
                style={`gap:14px;${isRegInitial ? '' : 'display:none;'}`}
                onsubmit="var b=this.querySelector('button[type=submit]');if(b){b.disabled=true;b.textContent='⏳ Đang tạo tài khoản...';}"
              >
                <input type="hidden" name="mode" value="register" />
                {nextPath && <input type="hidden" name="next" value={nextPath} />}
                <div class="auth-field">
                  <label class="auth-label" for="reg-name">
                    <span>Tên hiển thị / Bút danh</span>
                  </label>
                  <input
                    id="reg-name"
                    class="input"
                    type="text"
                    name="display_name"
                    required
                    minlength={2}
                    placeholder="VD: Mặc Ngọc Đạo Nhân"
                  />
                </div>
                <div class="auth-field">
                  <label class="auth-label" for="reg-email">
                    <span>Địa chỉ Email</span>
                  </label>
                  <input
                    id="reg-email"
                    class="input"
                    type="email"
                    name="email"
                    required
                    autocomplete="email"
                    placeholder="tenban@gmail.com"
                  />
                </div>
                <div class="auth-field">
                  <label class="auth-label" for="reg-pw">
                    <span>Tạo mật khẩu (tối thiểu 6 ký tự)</span>
                  </label>
                  <div class="pw-field-wrap">
                    <input
                      id="reg-pw"
                      class="input"
                      type="password"
                      name="password"
                      required
                      minlength={6}
                      autocomplete="new-password"
                      placeholder="Nhập mật khẩu bảo mật..."
                    />
                    <button
                      type="button"
                      class="pw-toggle-btn"
                      onclick="toggleOmniPw('reg-pw', this)"
                      title="Hiện / ẩn mật khẩu"
                    >
                      👁
                    </button>
                  </div>
                  <div class="muted" style="font-size:0.82rem;margin-top:6px;">
                    Mật khẩu cần tối thiểu 6 ký tự. Nên dùng mật khẩu riêng, không trùng với email hay tài khoản khác.
                  </div>
                </div>
                <label style="display:flex;gap:8px;align-items:flex-start;font-size:0.88rem;line-height:1.45;cursor:pointer;">
                  <input type="checkbox" name="agree_terms" value="1" required style="margin-top:3px;" />
                  <span>
                    Tôi đồng ý với{' '}
                    <a href="/terms" target="_blank" rel="noopener">Điều Khoản</a>
                    {' '}và{' '}
                    <a href="/privacy" target="_blank" rel="noopener">Chính Sách Bảo Mật</a>
                    {' '}của Thế Giới Mới.
                  </span>
                </label>
                <button type="submit" class="btn btn-primary" style="width:100%;min-height:44px;margin-top:4px;">
                  ✨ Tạo tài khoản miễn phí
                </button>
                <div class="muted" style="text-align:center;font-size:0.83rem;">
                  Đã có tài khoản?{' '}
                  <button
                    type="button"
                    class="auth-switch-link"
                    onclick="switchNativeAuthTab('login')"
                    style="border:none;background:transparent;color:var(--accent);font-weight:700;cursor:pointer;font-family:inherit;font-size:inherit;"
                  >
                    Quay lại Đăng nhập
                  </button>
                </div>
              </form>
            </div>
          )}

          <script
            dangerouslySetInnerHTML={{
              __html: `
window.switchNativeAuthTab = function(tab) {
  var fLogin = document.getElementById('native-form-login');
  var fReg = document.getElementById('native-form-register');
  var tLogin = document.getElementById('native-tab-login');
  var tReg = document.getElementById('native-tab-register');
  if (fLogin) fLogin.style.display = tab === 'login' ? 'grid' : 'none';
  if (fReg) fReg.style.display = tab === 'register' ? 'grid' : 'none';
  if (tLogin) tLogin.classList.toggle('active', tab === 'login');
  if (tReg) tReg.classList.toggle('active', tab === 'register');
};
window.toggleOmniPw = function(inputId, btn) {
  var el = document.getElementById(inputId);
  if (!el) return;
  var next = el.type === 'password' ? 'text' : 'password';
  el.type = next;
  if (btn) btn.textContent = next === 'password' ? '👁' : '🙈';
};
`,
            }}
          />
        </section>
      </div>
    </Layout>
  );
};

export const ForgotPasswordPage: FC<{
  user: SessionUser | null;
  message?: string;
  error?: string;
}> = ({ user, message, error }) => (
  <Layout title="Quên Mật Khẩu" user={user} activePath="/auth">
    <div style="max-width:500px;margin:36px auto;">
      <div class="card">
        <a href="/auth" class="muted" style="font-size:0.84rem;display:inline-block;margin-bottom:8px;">
          ← Quay lại Đăng nhập
        </a>
        <h1 style="margin:0 0 8px;font-size:1.5rem;">🔑 Quên mật khẩu đăng nhập</h1>
        <p class="muted" style="margin:0 0 16px;">
          Nhập địa chỉ Email đã đăng ký tài khoản của bạn. Hệ thống sẽ gửi liên kết đặt lại mật khẩu qua Email (hiệu lực trong 30 phút).
        </p>

        {message && (
          <div style="padding:10px 12px;border-radius:8px;background:rgba(16,185,129,0.14);border:1px solid var(--success);margin-bottom:14px;">
            ✓ {message}
          </div>
        )}
        {error && (
          <div style="padding:10px 12px;border-radius:8px;background:rgba(239,68,68,0.16);border:1px solid var(--danger);margin-bottom:14px;">
            ⚠ {error}
          </div>
        )}

        <form action="/api/auth/forgot-password" method="post" class="grid" style="gap:10px;">
          <input class="input" type="email" name="email" required placeholder="Nhập địa chỉ email của bạn..." />
          <button type="submit" class="btn btn-primary">📨 Gửi liên kết đặt lại mật khẩu</button>
        </form>
      </div>
    </div>
  </Layout>
);

export const ResetPasswordPage: FC<{
  user: SessionUser | null;
  token: string;
  validEmail: string | null;
  error?: string;
}> = ({ user, token, validEmail, error }) => (
  <Layout title="Đặt Lại Mật Khẩu Mới" user={user} activePath="/auth">
    <div style="max-width:500px;margin:36px auto;">
      <div class="card">
        <h1 style="margin:0 0 8px;font-size:1.5rem;">🔐 Tạo mật khẩu mới</h1>
        {!validEmail ? (
          <>
            <div style="padding:10px 12px;border-radius:8px;background:rgba(239,68,68,0.16);border:1px solid var(--danger);margin-bottom:14px;">
              Liên kết đặt lại mật khẩu này không hợp lệ hoặc đã hết hạn (quá 30 phút).
            </div>
            <a href="/forgot-password" class="btn btn-primary">Yêu cầu gửi lại liên kết mới</a>
          </>
        ) : (
          <>
            <p class="muted" style="margin:0 0 16px;">
              Đặt mật khẩu mới cho tài khoản <strong>{validEmail}</strong>.
            </p>
            {error && (
              <div style="padding:10px 12px;border-radius:8px;background:rgba(239,68,68,0.16);border:1px solid var(--danger);margin-bottom:14px;">
                ⚠ {error}
              </div>
            )}
            <form action="/api/auth/reset-password" method="post" class="grid" style="gap:10px;">
              <input type="hidden" name="token" value={token} />
              <input
                class="input"
                type="password"
                name="new_password"
                required
                minlength={6}
                placeholder="Mật khẩu mới (tối thiểu 6 ký tự)"
              />
              <input
                class="input"
                type="password"
                name="confirm_password"
                required
                minlength={6}
                placeholder="Nhập lại mật khẩu mới"
              />
              <button type="submit" class="btn btn-primary">💾 Lưu mật khẩu mới</button>
            </form>
          </>
        )}
      </div>
    </div>
  </Layout>
);

export const StudioPage: FC<{
  user: SessionUser;
  unreadNotifications?: number;
  stories: StoryRow[];
  categories: CategoryItem[];
  pseuds: PseudRow[];
  seriesList: SeriesRow[];
  studioFilters?: { q: string; status: string; workType: string; sort: string };
  studioPagination?: { total: number; page: number; totalPages: number; pageSize: number };
  minChapterWords?: number;
  tagSuggestions?: Array<{ name: string; slug: string; usage_count: number }>;
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications = 0, stories, categories, pseuds, seriesList, studioFilters, studioPagination, minChapterWords = 500, tagSuggestions = [], message, error }) => {
  const isAdmin = isAdminRole(user.role);
  return (
  <Layout title="Phòng Sáng Tác" user={user} activePath="/studio" unreadNotifications={unreadNotifications}>
    <div class="section-head">
      <h2>✍ Phòng Sáng Tác — Đăng Truyện &amp; Xuất Bản Chương</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <span class="btn btn-primary btn-sm">✍ Phòng Sáng Tác</span>
        <a href="/convert-studio" class="btn btn-sm">🔄 Phòng Chuyển Ngữ</a>
        <a href="/studio/payout" class="btn btn-sm">💰 Doanh Thu &amp; Chi Trả</a>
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

    <div class="grid grid-2">
      <section class="card">
        <h3 style="margin-top:0;">Tạo tác phẩm mới</h3>
        <form action="/api/stories" method="post" enctype="multipart/form-data" class="grid" style="gap:10px;">
          <div>
            <label class="muted">Tên truyện *</label>
            <input class="input" id="studio-story-title" name="title" required placeholder="Nhập tên tiểu thuyết..." oninput="scheduleStoryDuplicateCheck();updateStoryPreview();" /><div id="studio-duplicate-result" class="muted" style="font-size:.8rem;margin-top:4px;"></div>
          </div>
          <div>
            <label class="muted">Tóm tắt nội dung *</label>
            <textarea id="studio-story-summary" name="summary" rows={4} required placeholder="Giới thiệu hấp dẫn về tác phẩm..." oninput="updateStoryPreview()" />
          </div>
          <div class="grid grid-3" style="gap:10px;">
            <div>
              <label class="muted">Góc nhìn / Nhân vật chính</label>
              <select name="audience" id="studio-audience">
                <option value="male">♂ Truyện Nam</option>
                <option value="female">♀ Truyện Nữ</option>
              </select>
            </div>
            <div>
              <label class="muted">Thể loại chính</label>
              <select name="category_id" id="studio-primary-category">
                {categories.map((c) => (
                  <option value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label class="muted">Độ tuổi</label>
              <select name="rating">
                <option value="G">Phổ thông</option>
                <option value="T">13+ Thiếu niên</option>
                <option value="M">16+ Trưởng thành</option>
                <option value="E">18+ Nhạy cảm</option>
              </select>
            </div>
          </div>
          <div class="grid grid-2" style="gap:10px;">
            <div>
              <label class="muted">Tác giả</label>
              <input class="input" name="original_author" placeholder="Nhập tên tác giả..." />
            </div>
            <div>
              <label class="muted">Người đăng</label>
              <select name="pseud_id">
                {pseuds.map((p) => (
                  <option value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label class="muted">Thể loại bổ sung (chọn nhiều)</label>
            <CategoryChips categories={categories} />
          </div>
          <div class="grid grid-2 studio-meta-grid" style="gap:10px;">
            <div><label class="muted">Nhân vật chính</label><input class="input" name="main_characters" maxlength={500} placeholder="VD: Nguyễn Văn A, Trần Thị B" /><div class="muted field-note">Nhiều nhân vật cách nhau bằng dấu phẩy.</div></div>
            <div><label class="muted">Lịch đăng truyện</label><VnDateTimeInput name="scheduled_publish_at" /><div class="muted field-note">Để trống để đăng ngay hoặc lưu nháp bên dưới.</div></div>
            <div><label class="muted">Tiêu đề SEO</label><input class="input" name="seo_title" maxlength={180} placeholder="Tiêu đề tìm kiếm (tùy chọn)" /></div>
            <div><label class="muted">Mô tả SEO</label><textarea name="seo_description" rows={2} maxlength={320} placeholder="Mô tả tìm kiếm (tùy chọn)" /></div>
          </div>
          <div>
            <label class="muted">Thẻ phân loại (phân cách bằng dấu phẩy)</label>
            <input class="input" name="tags" list="studio-tag-suggestions" placeholder="Huyền Huyễn, Hệ Thống, Slow Burn, LitRPG" />
            <datalist id="studio-tag-suggestions">
              {tagSuggestions.map((t) => <option value={t.name}>{`${t.usage_count} truyện`}</option>)}
            </datalist>
            {tagSuggestions.length > 0 && <div class="muted" style="font-size:.78rem;margin-top:4px;">Gợi ý: {tagSuggestions.slice(0, 8).map((t) => t.name).join(' · ')}</div>}
          </div>
          <div>
            <label class="muted">Ảnh bìa truyện</label>
            <input class="input" id="studio-cover-file" type="file" name="cover" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onchange="previewStudioCover(this)" />
            <input type="hidden" id="studio-cover-crop" name="cover_crop_json" value="" />
            <div class="grid grid-3" style="gap:10px;margin-top:10px;align-items:start;">
              <div><div class="muted" style="font-size:.78rem;">Thẻ truyện 2:3</div><div style="aspect-ratio:2/3;background:var(--surface-2);border:1px solid var(--border);border-radius:10px;overflow:hidden;"><img id="studio-cover-card" alt="Xem trước bìa thẻ truyện" style="width:100%;height:100%;object-fit:cover;object-position:center;display:none;" /></div></div>
              <div><div class="muted" style="font-size:.78rem;">Chi tiết</div><div style="aspect-ratio:4/5;background:var(--surface-2);border:1px solid var(--border);border-radius:10px;overflow:hidden;"><img id="studio-cover-detail" alt="Xem trước bìa chi tiết" style="width:100%;height:100%;object-fit:cover;object-position:center;display:none;" /></div></div>
              <div class="card" style="padding:10px;"><strong id="studio-preview-title">Tên truyện</strong><p id="studio-preview-summary" class="muted" style="font-size:.84rem;">Tóm tắt sẽ hiện tại đây.</p><span class="pill">Xem trước thẻ/chi tiết</span></div>
            </div>
            <div class="grid grid-3" style="gap:8px;margin-top:8px;">
              <label class="muted" style="font-size:.8rem;">Cắt ngang <input id="cover-crop-x" type="range" min="0" max="100" value="50" oninput="updateCoverCrop()" /></label>
              <label class="muted" style="font-size:.8rem;">Cắt dọc <input id="cover-crop-y" type="range" min="0" max="100" value="50" oninput="updateCoverCrop()" /></label>
              <label class="muted" style="font-size:.8rem;">Phóng to <input id="cover-crop-zoom" type="range" min="1" max="2" step="0.05" value="1" oninput="updateCoverCrop()" /></label>
            </div>
            <div class="muted" style="font-size:.76rem;">Crop được lưu dạng metadata và áp dụng bằng CSS object-position; chưa tạo biến thể ảnh phía server.</div>
          </div>
          <label class="muted"><input type="checkbox" name="is_draft" value="1" /> Lưu nháp, chưa công khai/SEO</label>
          <button type="submit" class="btn btn-primary">Tạo truyện mới</button>
        </form>
      </section>

      <section class="card">
        <h3 style="margin-top:0;">Đăng chương mới (Tự động cập nhật từ & bắn thông báo)</h3>
        {stories.length === 0 ? (
          <p class="muted">Hãy tạo truyện đầu tiên ở cột bên trái trước khi đăng chương.</p>
        ) : (
          <form action="/api/chapters" method="post" class="grid" style="gap:10px;">
            <div>
              <label class="muted">Chọn truyện *</label>
              <select name="story_id" required>
                {stories.map((s) => (
                  <option value={s.id}>
                    {s.title} ({s.chapter_count} chương)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label class="muted">Tiêu đề chương</label>
              <input class="input" name="title" placeholder="VD: Khởi đầu hành trình mới (không cần ghi Chương …)" />
            </div>
            <div>
              <label class="muted">Nội dung chương *</label>
              <textarea
                name="content_md"
                rows={8}
                required
                placeholder="Viết nội dung chương tại đây..."
                oninput="updateStudioWordMeter(this.value)"
              />
              <div id="studio-word-meter" class="muted" style="font-size:0.78rem;margin-top:4px;">
                {isAdmin
                  ? `0 từ · Ngưỡng tính lượt đọc hợp lệ: ≥ ${minChapterWords} từ/chương (chống cắt nhỏ chương cày lượt đọc)`
                  : '0 từ'}
              </div>
            </div>
            <div class="grid grid-2 studio-meta-grid" style="gap:10px;">
              <div><label class="muted">Lời tác giả đầu chương</label><input class="input" name="author_note_top" placeholder="Ghi chú gửi độc giả..." /></div>
              <div><label class="muted">Lời tác giả cuối chương</label><input class="input" name="author_note_bottom" placeholder="Lời nhắn cuối chương..." /></div>
              <div><label class="muted">Hẹn giờ xuất bản</label><VnDateTimeInput name="scheduled_publish_at" /></div>
            </div>
            <div class="grid grid-2" style="gap:10px;align-items:center;">
              <div><input class="input" type="password" name="chapter_password" autocomplete="new-password" placeholder="Mật khẩu chương (tùy chọn)" /><div class="muted field-note">Để trống nếu chương công khai.</div></div>
              <div style="display:flex;gap:12px;flex-wrap:wrap;">
                <label class="muted" style="font-size:0.86rem;">
                  <input type="checkbox" name="is_vip" value="1" /> Chương thành viên
                </label>
                <label class="muted" style="font-size:0.86rem;">
                  <input type="checkbox" name="is_draft" value="1" /> 📝 Lưu bản nháp (ẩn)
                </label>
              </div>
            </div>
            <button type="submit" class="btn btn-primary">Xuất bản chương ngay</button>
          </form>
        )}
      </section>
      <script
        dangerouslySetInnerHTML={{
          __html: `
function updateStudioWordMeter(txt) {
  var el = document.getElementById('studio-word-meter');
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
    el.textContent = words + ' từ · Chưa đạt ngưỡng ' + minW + ' từ/chương (chỉ ghi nhận thời gian đọc, không cộng +1 lượt đọc)';
  } else {
    el.style.color = 'var(--success)';
    el.textContent = words + ' từ · Đạt chuẩn tính lượt đọc hợp lệ (≥ ' + minW + ' từ)';
  }
}
let storyDuplicateTimer = null;
function scheduleStoryDuplicateCheck() {
  clearTimeout(storyDuplicateTimer);
  storyDuplicateTimer = setTimeout(checkStoryDuplicate, 450);
}
async function checkStoryDuplicate() {
  const title = document.getElementById('studio-story-title')?.value.trim() || '';
  const box = document.getElementById('studio-duplicate-result');
  if (!box || title.length < 3) { if (box) box.textContent = ''; return; }
  box.textContent = 'Đang kiểm tra trùng tên/slug...';
  try {
    const res = await fetch('/api/studio/story-duplicate?title=' + encodeURIComponent(title));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không kiểm tra được');
    const matches = [...(data.exactTitle || []), ...(data.similarTitle || [])];
    box.textContent = data.slugTaken
      ? '⚠ Slug dự kiến đã tồn tại: ' + data.slug
      : matches.length
        ? '⚠ Có truyện tương tự: ' + matches.slice(0, 3).map((m) => m.title).join(' · ')
        : '✓ Chưa thấy truyện trùng tên; slug dự kiến: ' + data.slug;
  } catch (e) { box.textContent = 'Chưa kiểm tra được trùng tên lúc này.'; }
}
function updateStoryPreview() {
  const title = document.getElementById('studio-story-title')?.value.trim();
  const summary = document.getElementById('studio-story-summary')?.value.trim();
  const t = document.getElementById('studio-preview-title');
  const s = document.getElementById('studio-preview-summary');
  if (t) t.textContent = title || 'Tên truyện';
  if (s) s.textContent = summary || 'Tóm tắt sẽ hiện tại đây.';
}
function previewStudioCover(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  ['studio-cover-card','studio-cover-detail'].forEach((id) => {
    const img = document.getElementById(id);
    if (img) { img.src = url; img.style.display = 'block'; }
  });
  updateCoverCrop();
}
function updateCoverCrop() {
  const x = Number(document.getElementById('cover-crop-x')?.value || 50);
  const y = Number(document.getElementById('cover-crop-y')?.value || 50);
  const zoom = Number(document.getElementById('cover-crop-zoom')?.value || 1);
  ['studio-cover-card','studio-cover-detail'].forEach((id) => {
    const img = document.getElementById(id);
    if (img) { img.style.objectPosition = x + '% ' + y + '%'; img.style.transform = 'scale(' + zoom + ')'; }
  });
  const hidden = document.getElementById('studio-cover-crop');
  if (hidden) hidden.value = JSON.stringify({ x, y, zoom, ratio: '2:3' });
}
`,
        }}
      />
    </div>

    <div class="grid grid-3" style="margin-top:18px;">
      <section class="card">
        <h3 style="margin-top:0;">✒ Quản lý &amp; Đổi Tên Người đăng</h3>
        <p class="muted" style="margin:0 0 8px;font-size:0.79rem;">
          Tạo mới hoặc đổi tên Người đăng (không được trùng tên với tài khoản khác).
        </p>
        <form action="/api/pseuds" method="post" class="grid" style="gap:8px;margin-bottom:12px;">
          <input type="hidden" name="redirect_to" value="/studio" />
          <input class="input" name="name" required minlength={2} maxlength={50} placeholder="Tên người đăng mới..." />
          <input class="input" name="bio" placeholder="Mô tả người đăng (tùy chọn)..." />
          <button type="submit" class="btn btn-primary btn-sm">+ Tạo tên người đăng</button>
        </form>
        <div style="display:grid;gap:6px;">
          {pseuds.map((p) => (
            <form
              action={`/api/pseuds/${p.id}/rename`}
              method="post"
              style="display:flex;gap:6px;align-items:center;"
            >
              <input type="hidden" name="redirect_to" value="/studio" />
              <input
                class="input"
                name="name"
                required
                minlength={2}
                maxlength={50}
                value={p.name}
                style="flex:1;height:34px;padding:4px 9px;font-size:0.84rem;"
              />
              <button type="submit" class="btn btn-sm" style="height:34px;padding:0 10px;white-space:nowrap;">
                Đổi tên
              </button>
            </form>
          ))}
        </div>
      </section>

      <section class="card">
        <h3 style="margin-top:0;">🤝 Mời Đồng Tác Giả</h3>
        {stories.length === 0 ? (
          <p class="muted">Tạo truyện trước để mời đồng tác giả.</p>
        ) : (
          <form
            action={`/api/stories/${stories[0].id}/coauthors`}
            method="post"
            id="coauthor-form"
            class="grid"
            style="gap:8px;"
          >
            <select onchange="document.getElementById('coauthor-form').action='/api/stories/'+this.value+'/coauthors'">
              {stories.map((s) => (
                <option value={s.id}>{s.title}</option>
              ))}
            </select>
            <input class="input" type="email" name="email" required placeholder="Email đồng tác giả..." />
            <button type="submit" class="btn btn-sm">+ Thêm đồng tác giả</button>
          </form>
        )}
      </section>

      <section class="card">
        <h3 style="margin-top:0;">📚 Tạo Bộ Truyện (Chuỗi tác phẩm)</h3>
        <form action="/api/series" method="post" class="grid" style="gap:8px;">
          <input class="input" name="title" required placeholder="Tên bộ truyện..." />
          {stories.length > 0 && (
            <select name="story_id">
              <option value="">-- Gắn truyện đầu tiên (tùy chọn) --</option>
              {stories.map((s) => (
                <option value={s.id}>{s.title}</option>
              ))}
            </select>
          )}
          <button type="submit" class="btn btn-sm">+ Tạo bộ truyện</button>
        </form>
        {seriesList.length > 0 && (
          <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">
            {seriesList.map((se) => (
              <a href={`/series/${se.slug}`} class="pill pill-fandom">{se.title}</a>
            ))}
          </div>
        )}
      </section>
    </div>

    <section class="card" style="margin-top:18px;">
      <h3 style="margin-top:0;">📥 Nhập Nhanh Truyện Nhiều Chương</h3>
      <p class="muted" style="margin-top:0;font-size:0.85rem;">
        Tự động tách nhiều chương khi mỗi chương bắt đầu bằng dòng tiêu đề <strong># Tên chương</strong>.
      </p>
      <form action="/api/stories/import" method="post" enctype="multipart/form-data" class="grid" style="gap:10px;">
        <div class="grid grid-4" style="gap:10px;">
          <input class="input" name="title" required placeholder="Tên truyện cần nhập..." />
          <select name="audience" id="studio-import-audience">
            <option value="male">♂ Truyện Nam</option>
            <option value="female">♀ Truyện Nữ</option>
          </select>
          <select name="category_id">
            {categories.map((c) => (
              <option value={c.id}>{c.name}</option>
            ))}
          </select>
          <input class="input" type="file" name="import_file" accept=".md,.txt,.html" />
        </div>
        <textarea name="raw_content" rows={4} placeholder="Hoặc dán trực tiếp nội dung nhiều chương (# Chương 1 ... # Chương 2 ...) tại đây..." />
        <div>
          <button type="submit" class="btn btn-primary btn-sm">Nhập truyện & tách chương tự động</button>
        </div>
      </form>
    </section>

    <div class="section-head">
      <h2>Quản lý tác phẩm đã đăng của bạn ({studioPagination?.total ?? stories.length})</h2>
    </div>
    <form method="get" action="/studio" class="grid grid-4" style="gap:8px;margin-bottom:14px;">
      <input class="input" name="q" value={studioFilters?.q || ''} placeholder="Tìm truyện, tác giả, người đăng…" title="Gõ không dấu cũng được" />
      <select name="status">
        {[['all', 'Mọi trạng thái'], ['published', 'Công khai'], ['hidden', 'Tạm ẩn'], ['ongoing', 'Đang ra'], ['completed', 'Hoàn thành'], ['hiatus', 'Tạm ngưng'], ['oneshot', 'Truyện ngắn']].map(([v, label]) => (
          <option value={v} selected={(studioFilters?.status || 'all') === v}>{label}</option>
        ))}
      </select>
      <select name="work_type">
        {[['all', 'Mọi loại'], ['original', 'Sáng tác'], ['translated', 'Dịch'], ['convert', 'Convert']].map(([v, label]) => (
          <option value={v} selected={(studioFilters?.workType || 'all') === v}>{label}</option>
        ))}
      </select>
      <select name="sort">
        {[['newest', 'Mới cập nhật'], ['oldest', 'Cũ nhất'], ['title', 'Tên A–Z'], ['views', 'Lượt đọc'], ['chapters', 'Số chương']].map(([v, label]) => (
          <option value={v} selected={(studioFilters?.sort || 'newest') === v}>{label}</option>
        ))}
      </select>
      <button class="btn btn-primary btn-sm" type="submit">Lọc tác phẩm</button>
      <a class="btn btn-sm" href="/studio">Xóa lọc</a>
    </form>
    {stories.length === 0 ? (
      <div class="card muted">Bạn chưa đăng tác phẩm nào.</div>
    ) : (
      <div class="grid grid-2">
        {stories.map((s) => (
          <div class="grid" style="gap:8px;align-content:start;">
            <StoryCard story={s} />
            <div style="display:flex;gap:6px;flex-wrap:wrap;padding:8px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);align-items:center;">
              {!s.is_published && <span class="pill pill-warning">🔒 Tạm ẩn</span>}
              {((s as any).data_issues || []).map((issue: string) => <span class="pill pill-warning">⚠ {issue}</span>)}
              <a href={`/studio/story/${s.id}`} class="btn btn-primary btn-sm">
                ⚙ Sửa thông tin truyện
              </a>
              <a href={`/studio/story/${s.id}#chapters-manager`} class="btn btn-sm">
                📑 Sửa / Xóa chương ({s.chapter_count})
              </a>
              <a href={`/studio/story/${s.id}#new-chapter`} class="btn btn-sm">
                + Đăng chương
              </a>
              {(s.author_id === user.id || isAdminRole(user.role)) && (
                <form
                  action={`/api/stories/${s.id}/delete`}
                  method="post"
                  style="margin:0;margin-left:auto;"
                  onsubmit="return confirm('XÁC NHẬN XÓA VĨNH VIỄN tác phẩm này và toàn bộ chương đã đăng?')"
                >
                  <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa truyện</button>
                </form>
              )}
            </div>
          </div>
        ))}
      </div>
    )}
    {studioPagination && studioPagination.totalPages > 1 && (
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:14px;">
        <span class="muted">Trang {studioPagination.page}/{studioPagination.totalPages} · {studioPagination.total} tác phẩm</span>
        {studioPagination.page > 1 && (
          <a class="btn btn-sm" href={`/studio?q=${encodeURIComponent(studioFilters?.q || '')}&status=${studioFilters?.status || 'all'}&work_type=${studioFilters?.workType || 'all'}&sort=${studioFilters?.sort || 'newest'}&page=${studioPagination.page - 1}`}>← Trước</a>
        )}
        {studioPagination.page < studioPagination.totalPages && (
          <a class="btn btn-sm" href={`/studio?q=${encodeURIComponent(studioFilters?.q || '')}&status=${studioFilters?.status || 'all'}&work_type=${studioFilters?.workType || 'all'}&sort=${studioFilters?.sort || 'newest'}&page=${studioPagination.page + 1}`}>Sau →</a>
        )}
      </div>
    )}
  </Layout>
  );
};

export const AdminPage: FC<{
  user: SessionUser;
  unreadNotifications?: number;
  stats: { users: number; stories: number; chapters: number; views: number };
  envAdmins: string[];
  whitelist: { email: string; role: string; note: string; added_by_email: string; created_at: string }[];
  users: { id: string; email: string; display_name: string; role: string; created_at: string }[];
  flags: { key: string; enabled: number; description: string }[];
  allTags: TagRow[];
  allStories: StoryRow[];
  challenges: ChallengeRow[];
  challengeEntries: ChallengeEntryRow[];
  allCollections?: CollectionRow[];
  reports: ReportRow[];
  wordFilters: WordFilterRow[];
  auditLogs: AuditLogRow[];
  viewStats: {
    settings: ViewSettings;
    pendingCount: number;
    flushed24h: number;
    rejectedCheat24h: number;
    cooldownBlocked24h: number;
    activeCooldownKeys: number;
    recentAntiCheatLogs: AntiCheatLogRow[];
  };
  emailConfig: ResolvedEmailConfig;
  emailLogs: EmailLogRow[];
  sentryConfig: ResolvedSentryConfig;
  errorLogs: ErrorLogRow[];
  clerkConfig: ResolvedClerkConfig;
  posthogConfig: ResolvedPostHogConfig;
  analyticsLogs: AnalyticsLogRow[];
  upstashConfig: ResolvedUpstashConfig;
  upstashMetrics: UpstashLiveMetrics;
  pineconeConfig: ResolvedPineconeConfig;
  pineconeStats: PineconeLiveStats;
  shardingOverview: ShardingOverview;
  r2Overview: R2BucketOverview;
  announcement: SiteAnnouncementConfig;
  feedbackTickets: FeedbackTicketRow[];
  chatThreads: AdminChatThreadSummary[];
  trollBoxSettings: TrollBoxSettingsRow;
  trollBoxDoBound: boolean;
  vipSettings?: VipPaymentConfig;
  payosAdmin?: PayosAdminData;
  payosStatus?: PayosStatus;
  coinAdmin?: CoinAdminData;
  payoutAdmin?: PayoutAdminData;
  operations?: AdminOperationsData;
  message?: string;
  error?: string;
}> = ({
  user,
  unreadNotifications = 0,
  stats,
  envAdmins,
  whitelist,
  users,
  flags,
  allTags,
  allStories,
  challenges,
  challengeEntries,
  allCollections = [],
  reports,
  wordFilters,
  auditLogs,
  viewStats,
  emailConfig,
  emailLogs,
  sentryConfig,
  errorLogs,
  clerkConfig,
  posthogConfig,
  analyticsLogs,
  upstashConfig,
  upstashMetrics,
  pineconeConfig,
  pineconeStats,
  shardingOverview,
  r2Overview,
  announcement,
  feedbackTickets,
  chatThreads,
  trollBoxSettings,
  trollBoxDoBound,
  vipSettings,
  payosAdmin,
  payosStatus,
  coinAdmin,
  payoutAdmin,
  operations,
  message,
  error,
}) => {
  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const entriesByChallenge = new Map<string, ChallengeEntryRow[]>();
  for (const ent of challengeEntries) {
    const list = entriesByChallenge.get(ent.challenge_id) || [];
    list.push(ent);
    entriesByChallenge.set(ent.challenge_id, list);
  }
  const activeServicesCount = [
    Boolean(emailConfig.apiKey && emailConfig.enabled),
    Boolean(sentryConfig.dsn && sentryConfig.enabled),
    Boolean(clerkConfig.isReady),
    Boolean(posthogConfig.isReady),
    Boolean(upstashConfig.isReady),
    Boolean(pineconeConfig.isReady),
  ].filter(Boolean).length;

  return (
  <Layout title="Bảng Quản Trị" user={user} activePath="/admin" unreadNotifications={unreadNotifications}>
    <div class="admin-shell">
    <div class="section-head" style="margin:16px 0 12px;">
      <h2 style="font-size:1.22rem;">🛡 Bảng Quản Trị Hệ Thống</h2>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <span class="pill pill-fandom">{formatRoleVi(user.role)}</span>
        <span class="pill">{user.email}</span>
      </div>
    </div>

    {message && (
      <div class="card" style="margin-bottom:12px;padding:10px 14px;border-color:var(--success);font-size:0.88rem;">
        ✓ {message}
      </div>
    )}
    {error && (
      <div class="card" style="margin-bottom:12px;padding:10px 14px;border-color:var(--danger);color:var(--danger);font-size:0.88rem;">
        ⚠ {error}
      </div>
    )}

    <div class="admin-kpi-grid" style="margin-bottom:12px;">
      <div class="admin-kpi-card">
        <span class="admin-kpi-label">Thành viên</span>
        <span class="admin-kpi-val">{stats.users.toLocaleString()}</span>
      </div>
      <div class="admin-kpi-card">
        <span class="admin-kpi-label">Tác phẩm</span>
        <span class="admin-kpi-val">{stats.stories.toLocaleString()}</span>
      </div>
      <div class="admin-kpi-card">
        <span class="admin-kpi-label">Tổng chương</span>
        <span class="admin-kpi-val">{stats.chapters.toLocaleString()}</span>
      </div>
      <div class="admin-kpi-card">
        <span class="admin-kpi-label">Tổng lượt đọc</span>
        <span class="admin-kpi-val" style="color:var(--accent);">{stats.views.toLocaleString()}</span>
      </div>
      <div class="admin-kpi-card">
        <span class="admin-kpi-label">Gzip BLOB ({shardingOverview.totalDatabases}/10 DB)</span>
        <span class="admin-kpi-val" style="font-size:1.08rem;">
          {((shardingOverview.shardedBytes + shardingOverview.primaryLegacyBytes) / (1024 * 1024)).toFixed(2)} MB
        </span>
      </div>
      {upstashConfig.isReady && upstashMetrics.reachable && (
        <div class="admin-kpi-card">
          <span class="admin-kpi-label">Online (5p)</span>
          <span class="admin-kpi-val" style="color:var(--success);">● {upstashMetrics.onlineReaders5m ?? 0}</span>
        </div>
      )}
    </div>

    <nav class="admin-tabs-bar" aria-label="Phân khu quản trị">
      <button type="button" class="admin-tab-btn active" data-admin-tab="overview" onclick="switchAdminTab('overview')">
        <span>📊 Tổng quan &amp; Lượt đọc</span>
        {viewStats.pendingCount > 0 && <span class="admin-tab-badge">{viewStats.pendingCount}</span>}
      </button>
      <button type="button" class="admin-tab-btn" data-admin-tab="operations" onclick="switchAdminTab('operations')">
        <span>🛡 Kiểm duyệt &amp; Hàng loạt</span>
        {operations && operations.moderation.total > 0 && <span class="admin-tab-badge">{operations.moderation.total}</span>}
      </button>
      <button type="button" class="admin-tab-btn" data-admin-tab="content" onclick="switchAdminTab('content')">
        <span>📚 Truyện &amp; Nội dung</span>
        <span class="admin-tab-badge">{allStories.length}</span>
      </button>
      <button type="button" class="admin-tab-btn" data-admin-tab="users" onclick="switchAdminTab('users')">
        <span>👥 Thành viên &amp; Kiểm duyệt</span>
        {openReportsCount > 0 && <span class="admin-tab-badge">{openReportsCount}</span>}
      </button>
      <button type="button" class="admin-tab-btn" data-admin-tab="storage" onclick="switchAdminTab('storage')">
        <span>🗄 Dữ liệu D1 &amp; R2</span>
      </button>
      <button type="button" class="admin-tab-btn" data-admin-tab="integrations" onclick="switchAdminTab('integrations')">
        <span>🔌 Dịch vụ tích hợp</span>
        <span class="admin-tab-badge">{activeServicesCount}/6</span>
      </button>
    </nav>

    <div class="admin-pane" id="admin-pane-operations">
      {operations ? <AdminOperationsPanel data={operations} /> : <section class="card">Chưa tải được dữ liệu vận hành.</section>}
    </div>

    <div class="admin-pane active" id="admin-pane-overview">
    <AdminAnnouncementAndSupportPanel
      announcement={announcement}
      feedbackTickets={feedbackTickets}
      chatThreads={chatThreads}
      trollBoxSettings={trollBoxSettings}
      trollBoxDoBound={trollBoxDoBound}
      currentAdminEmail={user.email}
    />
    <section class="card" id="view-system" style="margin-bottom:12px;">
      <div class="section-head" style="margin:0 0 10px;">
        <h3 style="margin:0;font-size:1rem;">📊 Hệ Thống Tính Lượt Đọc, Gom Lô &amp; Chống Gian Lận</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <form action="/api/admin/views/flush" method="post" style="margin:0;">
            <button type="submit" class="btn btn-primary btn-sm">
              🔄 Đồng bộ lô ({viewStats.pendingCount} chờ)
            </button>
          </form>
          <form
            action="/api/admin/views/recalculate-all"
            method="post"
            style="margin:0;"
            onsubmit="return confirm('Tính lại tổng lượt đọc ngoài bìa của tất cả truyện bằng tổng lượt đọc các chương đang hiển thị?')"
          >
            <button type="submit" class="btn btn-sm">🧮 Đồng bộ tổng lượt đọc</button>
          </form>
        </div>
      </div>

      <div class="admin-kpi-grid" style="margin-bottom:10px;">
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Bộ đệm chờ lô</div>
          <div style="font-size:1.18rem;font-weight:800;color:var(--accent);">{viewStats.pendingCount}</div>
        </div>
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Đã đồng bộ (24h)</div>
          <div style="font-size:1.18rem;font-weight:800;color:var(--success);">{viewStats.flushed24h}</div>
        </div>
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Chặn trùng (24h)</div>
          <div style="font-size:1.18rem;font-weight:800;">
            {viewStats.cooldownBlocked24h}{' '}
            <span class="muted" style="font-size:0.72rem;font-weight:500;">({viewStats.activeCooldownKeys} khóa)</span>
          </div>
        </div>
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Chặn gian lận (24h)</div>
          <div style="font-size:1.18rem;font-weight:800;color:var(--danger);">{viewStats.rejectedCheat24h}</div>
        </div>
      </div>

      <details style="margin-bottom:8px;">
        <summary style="cursor:pointer;font-weight:600;font-size:0.86rem;padding:6px 0;">
          ⚙ Cấu hình thông số tính lượt đọc &amp; giới hạn chống gian lận ({viewStats.settings.min_read_seconds}s · {viewStats.settings.min_scroll_percent}% · chờ {Math.round(viewStats.settings.cooldown_seconds / 60)}p)
        </summary>
      <form action="/api/admin/views/settings" method="post" class="grid grid-4" style="gap:10px;margin:10px 0 6px;align-items:end;">
        <div>
          <label class="muted" style="font-size:0.78rem;">Thời gian đọc tối thiểu (giây)</label>
          <input class="input" type="number" name="min_read_seconds" min={5} max={180} value={viewStats.settings.min_read_seconds} />
        </div>
        <div>
          <label class="muted" style="font-size:0.78rem;">Tỷ lệ cuộn tối thiểu (%)</label>
          <input class="input" type="number" name="min_scroll_percent" min={5} max={95} value={viewStats.settings.min_scroll_percent} />
        </div>
        <div>
          <label class="muted" style="font-size:0.78rem;">Chế độ thời gian chờ chống trùng</label>
          <select name="cooldown_mode">
            <option value="fixed" selected={viewStats.settings.cooldown_mode !== 'end_of_day'}>Theo số phút cố định (30p / 1h...)</option>
            <option value="end_of_day" selected={viewStats.settings.cooldown_mode === 'end_of_day'}>Đến hết ngày (24:00 GMT+7)</option>
          </select>
        </div>
        <div>
          <label class="muted" style="font-size:0.78rem;">Thời gian chờ cố định (phút, vd 30 / 60)</label>
          <input class="input" type="number" name="cooldown_minutes" min={1} max={1440} value={Math.round(viewStats.settings.cooldown_seconds / 60)} />
        </div>
        <div>
          <label class="muted" style="font-size:0.78rem;">Số từ tối thiểu/chương (chống cắt nhỏ)</label>
          <input class="input" type="number" name="min_chapter_words" min={0} max={5000} value={viewStats.settings.min_chapter_words} />
        </div>
        <div>
          <label class="muted" style="font-size:0.78rem;">Chế độ cộng dồn lượt đọc</label>
          <select name="batch_mode">
            <option value="buffered" selected={viewStats.settings.batch_mode === 'buffered'}>Gom theo lô qua bộ đệm (Khuyên dùng)</option>
            <option value="direct" selected={viewStats.settings.batch_mode === 'direct'}>Cập nhật trực tiếp cơ sở dữ liệu</option>
          </select>
        </div>
        <div>
          <label class="muted" style="font-size:0.78rem;">Chu kỳ đồng bộ lô (phút)</label>
          <input class="input" type="number" name="batch_flush_minutes" min={1} max={60} value={Math.round(viewStats.settings.batch_flush_interval_seconds / 60)} />
        </div>
        <div>
          <label class="muted" style="font-size:0.78rem;">Tổng lượt đọc bìa khi ẩn/xóa chương</label>
          <select name="story_views_sync_mode">
            <option value="independent" selected={viewStats.settings.story_views_sync_mode === 'independent'}>Độc lập (không giảm tổng lượt đọc bìa)</option>
            <option value="recalculate_sum" selected={viewStats.settings.story_views_sync_mode === 'recalculate_sum'}>Cộng tổng các chương (giảm khi ẩn/xóa)</option>
          </select>
        </div>
        <div>
          <label class="muted" style="font-size:0.78rem;">Giới hạn 1 TK / 1 IP (chương / 2 phút)</label>
          <input class="input" type="number" name="velocity_limit_2m" min={5} max={200} value={viewStats.settings.velocity_limit_2m} />
        </div>
        <div>
          <label class="muted" style="font-size:0.78rem;">Giới hạn 1 dải IP /24 (chương / 2 phút)</label>
          <input class="input" type="number" name="subnet_velocity_limit_2m" min={10} max={500} value={viewStats.settings.subnet_velocity_limit_2m || 60} />
        </div>
        <div style="grid-column: 1 / -1;">
          <button type="submit" class="btn btn-primary btn-sm">💾 Lưu cấu hình tính lượt đọc</button>
        </div>
      </form>
      </details>

      <details>
        <summary style="cursor:pointer;font-weight:600;font-size:0.84rem;" class="muted">
          🛡 Nhật ký lọc gian lận &amp; từ chối lượt đọc gần đây ({viewStats.recentAntiCheatLogs.length})
        </summary>
        {viewStats.recentAntiCheatLogs.length === 0 ? (
          <p class="muted" style="margin-top:8px;">Chưa có sự kiện chặn gian lận hoặc trùng lặp nào.</p>
        ) : (
          <div class="table-wrap" style="margin-top:8px;">
            <table class="table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Lý do</th>
                  <th>Định danh</th>
                  <th>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {viewStats.recentAntiCheatLogs.map((log) => (
                  <tr>
                    <td class="muted">{log.created_at}</td>
                    <td><span class="pill">{log.reason}</span></td>
                    <td class="muted">{log.actor_key}</td>
                    <td class="muted">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </section>

    <div class="grid grid-2" style="gap:12px;">
      <section class="card">
        <h3 style="margin:0 0 8px;font-size:0.98rem;">⚙ Bật / Tắt Tính Năng Hệ Thống</h3>
        {flags.map((f) => (
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--border);">
            <div style="flex:1;min-width:0;">
              <strong style="font-size:0.85rem;overflow-wrap:anywhere;">{f.key}</strong>
              <div class="muted" style="font-size:0.77rem;">{f.description}</div>
            </div>
            <form action="/api/admin/flags/toggle" method="post" style="margin:0;flex-shrink:0;">
              <input type="hidden" name="key" value={f.key} />
              <button type="submit" class={`btn btn-sm ${f.enabled ? 'btn-primary' : ''}`} style="padding:4px 10px;min-height:30px;font-size:0.76rem;">
                {f.enabled ? 'BẬT' : 'TẮT'}
              </button>
            </form>
          </div>
        ))}
      </section>

      <section class="card">
        <h3 style="margin:0 0 8px;font-size:0.98rem;">📜 Nhật Ký Quản Trị Gần Đây</h3>
        {auditLogs.length === 0 ? (
          <p class="muted" style="margin:0;">Chưa có thao tác kiểm duyệt nào.</p>
        ) : (
          <div class="table-wrap admin-scroll-table" style="max-height:260px;">
            <table class="table">
              <thead>
                <tr>
                  <th>Quản trị viên</th>
                  <th>Hành động</th>
                  <th>Đối tượng</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((l) => (
                  <tr>
                    <td class="muted">Quản trị viên</td>
                    <td><strong>{l.action}</strong></td>
                    <td class="muted">{l.target}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
    </div>

    <div class="admin-pane" id="admin-pane-users">
    <div class="grid grid-2" style="gap:12px;margin-bottom:12px;">
    <section class="card">
      <h3 style="margin:0 0 6px;font-size:0.98rem;">🔑 Quản Trị Viên Gmail ({whitelist.length})</h3>
      <p class="muted" style="margin:0 0 10px;font-size:0.78rem;overflow-wrap:anywhere;">
        Mặc định (ENV): {envAdmins.length > 0 ? `${envAdmins.length} tài khoản quản trị gốc (đã ẩn địa chỉ)` : '(chưa thiết lập)'}
      </p>

      <form action="/api/admin/whitelist" method="post" class="grid grid-2" style="gap:8px;margin-bottom:10px;align-items:end;">
        <div>
          <label class="muted" style="font-size:0.76rem;">Gmail *</label>
          <input class="input" type="email" name="email" required placeholder="tenban@gmail.com" />
        </div>
        <div>
          <label class="muted" style="font-size:0.76rem;">Vai trò</label>
          <select name="role">
            <option value="admin">Quản trị viên</option>
            <option value="super_admin">Quản trị tối cao</option>
            <option value="moderator">Kiểm duyệt viên</option>
          </select>
        </div>
        <div>
          <input class="input" name="note" placeholder="Ghi chú (tùy chọn)..." />
        </div>
        <button type="submit" class="btn btn-primary btn-sm">+ Cấp quyền</button>
      </form>

      <div class="table-wrap admin-scroll-table" style="max-height:240px;">
        <table class="table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Quyền</th>
              <th>Ghi chú</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {whitelist.map((w) => (
              <tr>
                <td><strong>{user.role === 'super_admin' ? w.email : maskEmail(w.email)}</strong></td>
                <td><span class="pill">{formatRoleVi(w.role)}</span></td>
                <td class="muted">{w.note || '—'}</td>
                <td>
                  <form action="/api/admin/whitelist/remove" method="post" style="margin:0;">
                    <input type="hidden" name="email" value={w.email} />
                    <button type="submit" class="btn btn-danger btn-sm" style="padding:3px 8px;min-height:28px;font-size:0.74rem;">Gỡ</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <h3 style="margin:0 0 8px;font-size:0.98rem;">👥 Thành Viên Mới Nhất ({users.length})</h3>
      <div class="table-wrap admin-scroll-table" style="max-height:360px;">
        <table class="table">
          <thead>
            <tr>
              <th>Tên / Email</th>
              <th>Vai trò</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr>
                <td>
                  <strong>{u.display_name}</strong>
                  <div class="muted" style="font-size:0.76rem;overflow-wrap:anywhere;">{user.role === 'super_admin' ? u.email : maskEmail(u.email)}</div>
                </td>
                <td><span class="pill">{formatRoleVi(u.role)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
    </div>

    <div class="grid grid-2" id="moderation" style="gap:12px;">
      <section class="card">
        <h3 style="margin:0 0 8px;font-size:0.98rem;">🛡 Báo cáo Vi phạm / DMCA ({reports.length})</h3>
        {reports.length === 0 ? (
          <p class="muted" style="margin:0;">Không có báo cáo nào đang chờ xử lý.</p>
        ) : (
          <div class="admin-scroll-table" style="max-height:300px;">
            {reports.map((r) => (
              <div class="comment-item" style="padding:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                  <strong>[{formatReportTargetVi(r.target_type)}] {r.target_id}</strong>
                  <span class="pill">{formatReportStatusVi(r.status)}</span>
                </div>
                <p style="margin:0 0 8px;font-size:0.84rem;">{r.reason}</p>
                {r.status === 'open' && (
                  <div style="display:flex;gap:6px;">
                    <form action={`/api/admin/reports/${r.id}/resolve`} method="post" style="margin:0;">
                      <input type="hidden" name="status" value="resolved" />
                      <button type="submit" class="btn btn-primary btn-sm">Đã xử lý</button>
                    </form>
                    <form action={`/api/admin/reports/${r.id}/resolve`} method="post" style="margin:0;">
                      <input type="hidden" name="status" value="dismissed" />
                      <button type="submit" class="btn btn-sm">Bỏ qua</button>
                    </form>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section class="card">
        <h3 style="margin:0 0 8px;font-size:0.98rem;">🚫 Bộ Lọc Từ Ngữ Tự Động ({wordFilters.length})</h3>
        <form action="/api/admin/word-filters" method="post" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
          <input class="input" name="word" required placeholder="Từ cần lọc..." style="flex:1;min-width:120px;" />
          <input class="input" name="replacement" value="***" placeholder="Thay bằng..." style="width:88px;flex-shrink:0;" />
          <button type="submit" class="btn btn-primary btn-sm" style="flex-shrink:0;">Thêm</button>
        </form>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          {wordFilters.length === 0 && <span class="muted" style="font-size:0.82rem;">Chưa có từ khóa bị chặn.</span>}
          {wordFilters.map((wf) => (
            <form action="/api/admin/word-filters/remove" method="post" style="margin:0;">
              <input type="hidden" name="id" value={wf.id} />
              <button type="submit" class="pill" style="cursor:pointer;">
                {wf.word} → {wf.replacement} ×
              </button>
            </form>
          ))}
        </div>
      </section>
    </div>
    </div>

    <div class="admin-pane" id="admin-pane-integrations">
    <details class="admin-acc" id="vip-payment">
      <summary>
        <span class="admin-acc-title">👑 VIP / Ủng Hộ Truyện Gốc — Thanh Toán &amp; Nhãn Độc Quyền</span>
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class={`pill ${vipSettings?.configured ? 'pill-genre' : 'pill-warning'}`}>
            {vipSettings?.configured ? '🟢 Đang mở đăng ký' : '🟠 Chưa mở (thiếu thông tin nhận tiền)'}
          </span>
          <span class="admin-acc-arrow">▾</span>
        </span>
      </summary>
      <div class="admin-acc-body">
        <p class="muted" style="line-height:1.7;margin-top:0;">
          Điền thông tin nhận tiền của chủ web (ngân hàng và/hoặc MoMo) rồi bật mở đăng ký để trang
          <a href="/vip"> /vip</a> hiển thị hướng dẫn chuyển khoản. Khi chưa điền đủ, trang VIP chỉ hiện
          trạng thái “sắp mở” và không hiển thị số tài khoản nào. Biến môi trường VIP_* (nếu đặt trên
          Cloudflare) sẽ ghi đè các giá trị tại đây. VIP chỉ gắn với truyện gốc/độc quyền, không thu phí truyện dịch.
        </p>
        <form action="/api/admin/vip/settings" method="post" class="grid" style="gap:12px;margin-bottom:18px;">
          <div class="grid grid-3" style="gap:10px;align-items:start;">
            <div>
              <label class="muted" style="font-size:0.8rem;">Tên ngân hàng</label>
              <input class="input" name="bank_name" value={vipSettings?.bankName || ''} placeholder="Ví dụ: Vietcombank" />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Số tài khoản</label>
              <input class="input" name="bank_account" value={vipSettings?.bankAccount || ''} inputMode="numeric" autocomplete="off" />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Chủ tài khoản</label>
              <input class="input" name="bank_holder" value={vipSettings?.bankHolder || ''} autocomplete="off" />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Số MoMo</label>
              <input class="input" name="momo_number" value={vipSettings?.momoNumber || ''} inputMode="tel" autocomplete="off" />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Chủ ví MoMo</label>
              <input class="input" name="momo_holder" value={vipSettings?.momoHolder || ''} autocomplete="off" />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Nội dung chuyển khoản mẫu</label>
              <input class="input" name="transfer_note" value={vipSettings?.transferNote || ''} placeholder="VIP [tên tài khoản] [gói]" />
            </div>
          </div>
          <div>
            <label class="muted" style="font-size:0.8rem;">Ghi chú liên hệ hiển thị trên trang VIP</label>
            <input class="input" name="contact_note" value={vipSettings?.contactNote || ''} />
          </div>
          <label style="display:flex;gap:8px;align-items:center;">
            <input type="checkbox" name="enabled" value="1" checked={Boolean(vipSettings?.enabled)} />
            Mở đăng ký VIP (chỉ có hiệu lực khi đã điền đủ ngân hàng hoặc MoMo)
          </label>
          <div>
            <button type="submit" class="btn btn-primary">💾 Lưu cấu hình VIP</button>
          </div>
        </form>
        <form action="/api/admin/stories/exclusive" method="post" class="grid" style="gap:10px;">
          <strong>★ Gắn / gỡ nhãn “Độc quyền” cho truyện gốc</strong>
          <p class="muted" style="margin:0;line-height:1.7;">
            Chỉ truyện sáng tác gốc mới gắn được nhãn này; hệ thống tự từ chối truyện dịch/convert.
            Danh sách dưới đây gồm các truyện gốc mới nhất.
          </p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;">
            <div style="flex:1;min-width:min(100%,280px);">
              <label class="muted" style="font-size:0.8rem;">Truyện gốc</label>
              <select class="input" name="story_id" required>
                <option value="">— Chọn truyện gốc —</option>
                {allStories.filter((st) => st.work_type === 'original').map((st) => (
                  <option value={st.id}>
                    {st.title}{Number(st.is_exclusive_original) === 1 ? ' (đang Độc quyền)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <label style="display:flex;gap:8px;align-items:center;min-height:44px;">
              <input type="checkbox" name="exclusive" value="1" />
              Gắn nhãn Độc quyền (bỏ chọn để gỡ)
            </label>
            <button type="submit" class="btn">Cập nhật nhãn</button>
          </div>
        </form>

        <div style="margin-top:22px;border-top:1px solid var(--border);padding-top:16px;">
          <strong>⚡ payOS (KienlongBank) — kích hoạt VIP / nạp xu tự động</strong>
          <p class="muted" style="line-height:1.7;">
            Trạng thái: {payosStatus?.configured
              ? <strong style="color:var(--accent);">🟢 Đã cấu hình đủ 3 khóa{payosStatus.clientIdMasked ? ` (Client ID ${payosStatus.clientIdMasked})` : ''}{payosStatus.source === 'env' ? ' qua biến môi trường PAYOS_*' : ''}</strong>
              : <strong>🟠 Chưa cấu hình đủ khóa — thanh toán tự động chưa mở</strong>}
            {payosStatus?.webhookConfirmedAt
              ? <> · Webhook đã đăng ký với payOS lúc {String(payosStatus.webhookConfirmedAt).slice(0, 16).replace('T', ' ')}.</>
              : <> · Webhook chưa đăng ký với payOS.</>}
            <br />
            Webhook URL của trang này: <code style="word-break:break-all;">/api/payos/webhook</code> trên tên miền hiện tại
            (staging: https://omninovel-staging.thegioimoi.workers.dev/api/payos/webhook ·
            production: https://thegioimoiomninovel.id.vn/api/payos/webhook).
            Khách thanh toán qua trang payOS, tiền vào KienlongBank, VIP/xu tự kích hoạt ngay.
          </p>
          {user.role === 'super_admin' ? (
            <div class="card" style="padding:14px;margin-bottom:14px;">
              <p class="muted" style="margin-top:0;line-height:1.7;font-size:0.9rem;">
                Lấy 3 khóa tại my.payos.vn → <strong>Kênh thanh toán</strong> → tạo kênh chọn ngân hàng chính
                <strong> KienlongBank</strong> → màn hình thành công hiện Client ID, API Key, Checksum Key.
                Dán vào đây (chỉ quản trị tối cao), không gửi khóa qua chat. Để trống ô nào là giữ nguyên khóa cũ của ô đó.
                Khóa không bao giờ hiển thị lại dạng đầy đủ.
              </p>
              <form action="/api/admin/payos/settings" method="post" class="grid" style="gap:10px;">
                <div class="grid grid-3" style="gap:10px;align-items:start;">
                  <div>
                    <label class="muted" style="font-size:0.8rem;">Client ID</label>
                    <input class="input" name="client_id" type="password" autocomplete="off" placeholder={payosStatus?.configured ? '•••••• (đã lưu, để trống nếu không đổi)' : 'Dán Client ID'} style="font-family:monospace;" />
                  </div>
                  <div>
                    <label class="muted" style="font-size:0.8rem;">API Key</label>
                    <input class="input" name="api_key" type="password" autocomplete="off" placeholder={payosStatus?.configured ? '•••••• (đã lưu, để trống nếu không đổi)' : 'Dán API Key'} style="font-family:monospace;" />
                  </div>
                  <div>
                    <label class="muted" style="font-size:0.8rem;">Checksum Key</label>
                    <input class="input" name="checksum_key" type="password" autocomplete="off" placeholder={payosStatus?.configured ? '•••••• (đã lưu, để trống nếu không đổi)' : 'Dán Checksum Key'} style="font-family:monospace;" />
                  </div>
                </div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                  <button type="submit" class="btn btn-primary">💾 Lưu khóa payOS</button>
                </div>
              </form>
              <form action="/api/admin/payos/confirm-webhook" method="post" style="margin-top:10px;">
                <button type="submit" class="btn btn-sm" disabled={!payosStatus?.configured}>🔗 Đăng ký webhook với payOS (kiểm tra kết nối)</button>
                <span class="muted" style="font-size:0.85rem;margin-left:8px;">payOS sẽ gọi thử webhook của trang này; thành công là kết nối đúng khóa.</span>
              </form>
            </div>
          ) : (
            <p class="muted" style="font-size:0.88rem;">Cấu hình khóa payOS chỉ dành cho quản trị tối cao.</p>
          )}
          <h4 style="margin:14px 0 8px;">Đơn VIP / nạp xu gần đây</h4>
          {payosAdmin && payosAdmin.orders.length > 0 ? (
            <div style="overflow-x:auto;">
              <table class="table" style="min-width:640px;">
                <thead><tr><th>Mã đơn</th><th>Người dùng</th><th>Loại/Gói</th><th>Số tiền</th><th>Trạng thái</th><th>Tạo lúc</th></tr></thead>
                <tbody>
                  {payosAdmin.orders.map((o) => (
                    <tr>
                      <td><code>{o.payment_code}</code>{o.payos_order_code ? <div class="muted" style="font-size:0.8rem;">payOS #{String(o.payos_order_code)}</div> : null}</td>
                      <td>{o.username || o.user_id}</td>
                      <td>{o.order_type === 'coin' ? `Xu · ${o.plan_id}` : `VIP · ${o.plan_id}`}</td>
                      <td>{Number(o.amount_vnd).toLocaleString('vi-VN')}đ</td>
                      <td>{o.status === 'paid' ? '✅ Đã thanh toán' : o.status === 'expired' ? '⌛ Hết hạn' : o.status === 'cancelled' ? '✖ Đã hủy' : '⏳ Chờ thanh toán'}</td>
                      <td>{String(o.created_at).slice(0, 16).replace('T', ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p class="muted">Chưa có đơn nào.</p>
          )}
          <h4 style="margin:16px 0 8px;">Giao dịch payOS gần đây</h4>
          {payosAdmin && payosAdmin.transactions.length > 0 ? (
            <div style="overflow-x:auto;">
              <table class="table" style="min-width:760px;">
                <thead><tr><th>payOS orderCode</th><th>Nội dung</th><th>Số tiền</th><th>Trạng thái</th><th>Lý do</th><th>Kích hoạt thủ công</th></tr></thead>
                <tbody>
                  {payosAdmin.transactions.map((tx) => (
                    <tr>
                      <td>{String(tx.order_code)}</td>
                      <td style="max-width:260px;word-break:break-word;">{String(tx.description || '')}</td>
                      <td>{Number(tx.amount_vnd || 0).toLocaleString('vi-VN')}đ</td>
                      <td>{tx.status === 'matched' ? '✅ Tự động khớp' : tx.status === 'manual_matched' ? '🛠 Admin kích hoạt' : '⚠ Chưa khớp'}</td>
                      <td>{String(tx.reason || '')}</td>
                      <td>
                        {tx.status === 'unmatched' ? (
                          <form action="/api/admin/payos/manual-activate" method="post" style="display:flex;gap:6px;flex-wrap:wrap;">
                            <input type="hidden" name="tx_key" value={String(tx.tx_key)} />
                            <select class="input" name="order_id" required style="min-width:200px;">
                              <option value="">— Chọn đơn đúng số tiền —</option>
                              {(payosAdmin?.openOrders || [])
                                .filter((o) => Number(o.amount_vnd) === Number(tx.amount_vnd))
                                .map((o) => (
                                  <option value={o.id}>{o.payment_code} · {o.username || o.user_id} · {Number(o.amount_vnd).toLocaleString('vi-VN')}đ · {o.status}</option>
                                ))}
                            </select>
                            <button type="submit" class="btn btn-sm btn-primary">Kích hoạt</button>
                          </form>
                        ) : (
                          <span class="muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p class="muted">Chưa nhận webhook payOS nào.</p>
          )}
        </div>
      </div>
    </details>

    <details class="admin-acc" id="coin-vip">
      <summary>
        <span class="admin-acc-title">🪙 Xu Khóa Chương &amp; Doanh Thu Tác Giả</span>
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class="pill pill-genre">
            Doanh thu mở khóa {(coinAdmin?.totals.coinRevenueVnd || 0).toLocaleString('vi-VN')}đ · chờ chia tác giả {(coinAdmin?.totals.authorPendingVnd || 0).toLocaleString('vi-VN')}đ
          </span>
          <span class="admin-acc-arrow">▾</span>
        </span>
      </summary>
      <div class="admin-acc-body">
        <p class="muted" style="line-height:1.7;margin-top:0;">
          Xu (1 xu = 100đ) chỉ khóa chương của <strong>truyện sáng tác gốc độc quyền</strong>; hệ thống từ chối
          khóa truyện dịch/convert. Chương gốc mới đăng: VIP đọc ngay, độc giả thường chờ 3 ngày hoặc mở bằng xu.
          VIP giảm 20% giá mở khóa, tặng xu mỗi kỳ (50/100/250 theo gói). Doanh thu tác giả chỉ ghi sổ chờ
          chi trả thủ công, không tự chuyển tiền.
        </p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
          <span class="pill">🪙 Xu đã phát hành: {(coinAdmin?.totals.coinsIssued || 0).toLocaleString('vi-VN')}</span>
          <span class="pill">🔓 Lượt mở khóa: {(coinAdmin?.totals.unlockCount || 0).toLocaleString('vi-VN')}</span>
          <span class="pill">👑 Quỹ VIP chờ phân bổ: {(coinAdmin?.totals.vipPoolVnd || 0).toLocaleString('vi-VN')}đ</span>
        </div>
        <form action="/api/admin/coin/settings" method="post" class="grid" style="gap:12px;margin-bottom:20px;">
          <strong>Cấu hình chia doanh thu</strong>
          <div class="grid grid-3" style="gap:10px;align-items:start;">
            <div>
              <label class="muted" style="font-size:0.8rem;">Tác giả nhận từ mở khóa xu (%)</label>
              <input class="input" name="author_share_percent" type="number" min="0" max="100" value={coinAdmin?.settings.author_share_percent ?? 60} />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Quỹ tác giả từ tiền VIP (%)</label>
              <input class="input" name="vip_pool_share_percent" type="number" min="0" max="100" value={coinAdmin?.settings.vip_pool_share_percent ?? 50} />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Giá xu mặc định mỗi chương (3–6 xu)</label>
              <input class="input" name="default_price_coins" type="number" min="3" max="6" step="1" value={coinAdmin?.settings.default_price_coins ?? 3} />
              <div class="muted" style="font-size:0.8rem;margin-top:4px;">Tác giả tự chọn 3–6 xu/chương (300đ–600đ); VIP giảm 20% làm tròn xuống còn 2–4 xu.</div>
            </div>
          </div>
          <div><button type="submit" class="btn btn-primary">💾 Lưu cấu hình xu</button></div>
        </form>
        <strong>Khóa xu theo truyện gốc độc quyền</strong>
        <p class="muted" style="line-height:1.7;">
          Chọn truyện, nhập chương bắt đầu khóa (0 = tắt khóa xu, các chương đầu để 0/miễn phí cho độc giả đọc thử)
          và giá xu mỗi chương do tác giả tự chọn trong khoảng 3–6 xu (300đ–600đ, VIP giảm 20% làm tròn xuống còn 2–4 xu), mặc định 3 xu.
        </p>
        {(coinAdmin?.exclusiveStories || []).length > 0 ? (
          <div style="display:grid;gap:10px;margin-bottom:20px;">
            {(coinAdmin?.exclusiveStories || []).map((st) => (
              <form action="/api/admin/stories/coin-config" method="post" style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;border:1px solid var(--border);border-radius:12px;padding:12px;">
                <input type="hidden" name="story_id" value={st.id} />
                <div style="flex:1;min-width:min(100%,240px);">
                  <strong>{st.title}</strong>
                  <div class="muted" style="font-size:0.85rem;">{st.author_name} · {st.chapter_count} chương · {st.lock_from_chapter > 0 ? `đang khóa từ chương ${st.lock_from_chapter}, ${st.price_coins} xu/chương` : 'chưa khóa xu'}</div>
                </div>
                <div>
                  <label class="muted" style="font-size:0.8rem;">Khóa từ chương</label>
                  <input class="input" name="lock_from_chapter" type="number" min="0" value={st.lock_from_chapter} style="width:120px;" />
                </div>
                <div>
                  <label class="muted" style="font-size:0.8rem;">Giá xu/chương (3–6)</label>
                  <input class="input" name="price_coins" type="number" min="3" max="6" step="1" value={st.price_coins} style="width:110px;" />
                </div>
                <button type="submit" class="btn btn-sm btn-primary">Lưu khóa xu</button>
              </form>
            ))}
          </div>
        ) : (
          <p class="muted">Chưa có truyện gốc độc quyền nào.</p>
        )}
        <h4 style="margin:14px 0 8px;">Sổ doanh thu tác giả gần đây</h4>
        {coinAdmin && coinAdmin.revenue.length > 0 ? (
          <div style="overflow-x:auto;">
            <table class="table" style="min-width:720px;">
              <thead><tr><th>Nguồn</th><th>Truyện / Tác giả</th><th>Doanh thu gốc</th><th>Tỷ lệ</th><th>Phần tác giả</th><th>Trạng thái</th><th>Lúc</th></tr></thead>
              <tbody>
                {coinAdmin.revenue.map((r) => (
                  <tr>
                    <td>{r.source === 'vip_pool' ? '👑 Quỹ VIP' : r.source === 'vip_allocation' ? '👑 Phân bổ quỹ VIP' : '🪙 Mở khóa xu'}</td>
                    <td>{String(r.story_title || '—')}{r.author_username ? ` · @${String(r.author_username)}` : ''}</td>
                    <td>{Number(r.gross_vnd || 0).toLocaleString('vi-VN')}đ</td>
                    <td>{String(r.share_percent)}%</td>
                    <td>{Number(r.author_amount_vnd || 0).toLocaleString('vi-VN')}đ</td>
                    <td>{r.status === 'pool' ? 'Chờ phân bổ' : r.status === 'paid' ? '✅ Đã chi' : r.status === 'in_batch' ? '🧾 Trong đợt chi' : '⏳ Chờ chi'}</td>
                    <td>{String(r.created_at || '').slice(0, 16).replace('T', ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p class="muted">Chưa có doanh thu xu/VIP nào được ghi sổ.</p>
        )}
      </div>
    </details>
    {payoutAdmin && <AdminPayoutSection data={payoutAdmin} />}
    <details class="admin-acc" id="resend-email">
      <summary>
        <span class="admin-acc-title">📧 Gửi Email Tự Động — Resend</span>
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class={`pill ${emailConfig.apiKey ? (emailConfig.enabled ? 'pill-genre' : 'pill-warning') : 'pill-warning'}`}>
            {emailConfig.apiKey
              ? emailConfig.enabled
                ? '🟢 Đã cấu hình'
                : `⏸ Đang TẮT`
              : '🟠 Chưa cấu hình'}
          </span>
          <span class="admin-acc-arrow">▾</span>
        </span>
      </summary>
      <div class="admin-acc-body">

      <form action="/api/admin/email/settings" method="post" class="grid" style="gap:12px;margin-bottom:16px;">
        <div class="grid grid-3" style="gap:10px;align-items:start;">
          <div>
            <label class="muted" style="font-size:0.8rem;">
              RESEND_API_KEY {emailConfig.apiKey ? '(Đã cấu hình — để trống để giữ nguyên)' : '*'}
            </label>
            <input
              class="input"
              type="password"
              name="api_key"
              placeholder={emailConfig.apiKey ? 'Để trống nếu giữ nguyên API Key hiện tại...' : 'Dán mã re_xxxxxxxxx vào đây...'}
            />
            {emailConfig.apiKeySource === 'db' && (
              <label class="muted" style="font-size:0.76rem;display:inline-flex;align-items:center;gap:5px;margin-top:4px;">
                <input type="checkbox" name="clear_api_key" value="1" /> Xóa API Key lưu trong DB
              </label>
            )}
          </div>
          <div>
            <label class="muted" style="font-size:0.8rem;">Địa chỉ người gửi</label>
            <input
              class="input"
              name="from_email"
              value={emailConfig.fromEmail}
              placeholder="Thế Giới Mới <onboarding@resend.dev>"
            />
          </div>
          <div>
            <label class="muted" style="font-size:0.8rem;">Email nhận phản hồi (tùy chọn)</label>
            <input
              class="input"
              type="email"
              name="reply_to"
              value={emailConfig.replyTo}
              placeholder="hotro@tenmien.com"
            />
          </div>
        </div>

        <div style="display:flex;gap:14px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;font-weight:600;">
            <input type="checkbox" name="enabled" value="1" checked={emailConfig.enabled} />
            Bật dịch vụ Resend
          </label>
          <label class="muted" style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_password_reset" value="1" checked={emailConfig.enablePasswordReset} />
            🔑 Quên mật khẩu
          </label>
          <label class="muted" style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_welcome" value="1" checked={emailConfig.enableWelcome} />
            👋 Chào mừng đăng ký mới
          </label>
          <label class="muted" style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_chapter_updates" value="1" checked={emailConfig.enableChapterUpdates} />
            📖 Báo chương mới (Theo dõi)
          </label>
          <label class="muted" style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_admin_reports" value="1" checked={emailConfig.enableAdminReports} />
            🛡 Báo cáo vi phạm về Quản trị viên
          </label>
        </div>

        <div>
          <button type="submit" class="btn btn-primary btn-sm">💾 Lưu cấu hình Resend</button>
        </div>
      </form>

      <form
        action="/api/admin/email/test"
        method="post"
        style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:12px;border-radius:10px;background:var(--surface-2);border:1px dashed var(--border-strong);margin-bottom:12px;"
      >
        <strong style="font-size:0.84rem;">📨 Gửi thử nghiệm:</strong>
        <input
          class="input"
          type="email"
          name="to_email"
          required
          value={user.email}
          placeholder="Nhập email nhận thử..."
          style="flex:1;min-width:200px;"
        />
        <button type="submit" class="btn btn-sm">Gửi Email Thử Ngay</button>
      </form>

      <details>
        <summary style="cursor:pointer;font-weight:600;" class="muted">
          📬 Nhật ký gửi Email gần đây ({emailLogs.length})
        </summary>
        {emailLogs.length === 0 ? (
          <p class="muted" style="margin-top:8px;">Chưa có lịch sử gửi email nào.</p>
        ) : (
          <div class="table-wrap" style="margin-top:8px;">
            <table class="table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Loại</th>
                  <th>Người nhận</th>
                  <th>Trạng thái</th>
                  <th>Mã Resend / Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {emailLogs.map((log) => (
                  <tr>
                    <td class="muted">{log.created_at}</td>
                    <td><span class="pill">{log.email_type}</span></td>
                    <td class="muted">{log.recipient}</td>
                    <td>
                      <span class={`pill ${log.status === 'sent' ? 'pill-genre' : 'pill-warning'}`}>
                        {log.status === 'sent' ? '✓ Đã gửi' : '✕ Lỗi'}
                      </span>
                    </td>
                    <td class="muted">{log.status === 'sent' ? log.provider_id : log.error_message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
      </div>
    </details>

    <details class="admin-acc" id="sentry-monitoring">
      <summary>
        <span class="admin-acc-title">🐞 Theo Dõi &amp; Cảnh Báo Lỗi — Sentry</span>
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class={`pill ${sentryConfig.dsn ? (sentryConfig.enabled ? 'pill-genre' : 'pill-warning') : 'pill-warning'}`}>
            {sentryConfig.dsn
              ? sentryConfig.enabled
                ? `🟢 Đang giám sát (${errorLogs.length} log)`
                : '⏸ Đang TẮT'
              : '🟠 Chưa cấu hình'}
          </span>
          <span class="admin-acc-arrow">▾</span>
        </span>
      </summary>
      <div class="admin-acc-body">

      <form action="/api/admin/sentry/settings" method="post" class="grid" style="gap:12px;margin-bottom:14px;">
        <div class="grid grid-3" style="gap:10px;align-items:start;">
          <div class="col-span-2">
            <label class="muted" style="font-size:0.8rem;">
              SENTRY_DSN {sentryConfig.dsn ? '(Đã cấu hình — để trống để giữ nguyên)' : '*'}
            </label>
            <input
              class="input"
              type="password"
              name="dsn"
              placeholder={
                sentryConfig.dsn
                  ? 'Để trống nếu giữ nguyên mã DSN hiện tại...'
                  : 'Dán https://xxxx@oxxxx.ingest.us.sentry.io/xxxx vào đây...'
              }
            />
            {sentryConfig.dsnSource === 'db' && (
              <label class="muted" style="font-size:0.76rem;display:inline-flex;align-items:center;gap:5px;margin-top:4px;">
                <input type="checkbox" name="clear_dsn" value="1" /> Xóa mã DSN lưu trong DB
              </label>
            )}
          </div>
          <div>
            <label class="muted" style="font-size:0.8rem;">Môi trường vận hành</label>
            <div style="padding:8px 10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);font-size:0.85rem;">
              {sentryConfig.environment === 'production' ? 'Chính thức (production)' : sentryConfig.environment === 'staging' ? 'Thử nghiệm (staging)' : sentryConfig.environment}
              <span class="muted" style="display:block;font-size:0.72rem;margin-top:2px;">Tự theo APP_ENV của máy chủ, không đổi tại đây để tránh gắn nhãn sai khi sao chép dữ liệu.</span>
            </div>
          </div>
        </div>

        <div style="display:flex;gap:16px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;font-weight:600;">
            <input type="checkbox" name="enabled" value="1" checked={sentryConfig.enabled} />
            Bật giám sát lỗi Sentry
          </label>
          <label class="muted" style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="capture_server" value="1" checked={sentryConfig.captureServer} />
            ⚡ Bắt lỗi Máy chủ, API &amp; Tác vụ ngầm
          </label>
          <label class="muted" style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="capture_client" value="1" checked={sentryConfig.captureClient} />
            📱 Bắt lỗi Trình duyệt &amp; Điện thoại độc giả
          </label>
        </div>

        <div>
          <button type="submit" class="btn btn-primary btn-sm">💾 Lưu cấu hình Sentry</button>
        </div>
      </form>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        <form action="/api/admin/sentry/test" method="post" style="margin:0;">
          <button type="submit" class="btn btn-sm">🚀 Gửi Lỗi Thử Lên Sentry Ngay</button>
        </form>
        {errorLogs.length > 0 && (
          <form
            action="/api/admin/sentry/clear-logs"
            method="post"
            style="margin:0;"
            onsubmit="return confirm('Xóa danh sách nhật ký lỗi lưu nội bộ bên dưới?')"
          >
            <button type="submit" class="btn btn-sm">🧹 Xóa nhật ký nội bộ</button>
          </form>
        )}
      </div>

      <details>
        <summary style="cursor:pointer;font-weight:600;" class="muted">
          🩺 Nhật ký lỗi hệ thống &amp; trình duyệt gần đây ({errorLogs.length})
        </summary>
        {errorLogs.length === 0 ? (
          <p class="muted" style="margin-top:8px;">Tuyệt vời! Chưa phát hiện lỗi nào trên Máy chủ và Trình duyệt người dùng.</p>
        ) : (
          <div class="table-wrap" style="margin-top:8px;">
            <table class="table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Nguồn</th>
                  <th>Lỗi</th>
                  <th>Đường dẫn</th>
                  <th>Sentry</th>
                </tr>
              </thead>
              <tbody>
                {errorLogs.map((el) => (
                  <tr>
                    <td class="muted">{el.created_at}</td>
                    <td><span class="pill">{formatLogSourceVi(el.source)}</span></td>
                    <td>
                      <strong>{el.error_type}:</strong> {el.message}
                    </td>
                    <td class="muted">{el.url || '—'}</td>
                    <td>
                      <span
                        class={`pill ${
                          el.sentry_status === 'sent'
                            ? 'pill-genre'
                            : el.sentry_status === 'failed'
                              ? 'pill-warning'
                              : ''
                        }`}
                      >
                        {el.sentry_status === 'sent'
                          ? `✓ Đã gửi (${el.sentry_event_id.slice(0, 8)})`
                          : el.sentry_status === 'failed'
                            ? `✕ ${el.sentry_error || 'Lỗi'}`
                            : 'Lưu nội bộ'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
      </div>
    </details>

    <details class="admin-acc" id="clerk-auth">
      <summary>
        <span class="admin-acc-title">🔐 Xác Thực Người Dùng — Clerk</span>
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class={`pill ${clerkConfig.isReady ? 'pill-genre' : 'pill-warning'}`}>
            {clerkConfig.isReady
              ? `🟢 Đang hoạt động (${clerkConfig.frontendApi})`
              : clerkConfig.publishableKey && clerkConfig.secretKey && !clerkConfig.enabled
                ? '⏸ Đang TẮT'
                : '🟠 Chưa cấu hình'}
          </span>
          <span class="admin-acc-arrow">▾</span>
        </span>
      </summary>
      <div class="admin-acc-body">

      <form action="/api/admin/clerk/settings" method="post" class="grid" style="gap:12px;margin-bottom:14px;">
        <div class="grid grid-2" style="gap:10px;">
          <div>
            <label class="muted" style="font-size:0.8rem;">
              CLERK_PUBLISHABLE_KEY {clerkConfig.publishableKey ? '(Đã cấu hình — để trống để giữ nguyên)' : '*'}
            </label>
            <input
              class="input"
              type="text"
              name="publishable_key"
              placeholder={
                clerkConfig.publishableKey
                  ? 'Để trống nếu giữ nguyên Publishable Key hiện tại...'
                  : 'Dán pk_test_... hoặc pk_live_... vào đây...'
              }
            />
          </div>
          <div>
            <label class="muted" style="font-size:0.8rem;">
              CLERK_SECRET_KEY {clerkConfig.secretKey ? '(Đã cấu hình — để trống để giữ nguyên)' : '*'}
            </label>
            <input
              class="input"
              type="password"
              name="secret_key"
              placeholder={
                clerkConfig.secretKey
                  ? 'Để trống nếu giữ nguyên Secret Key hiện tại...'
                  : 'Dán sk_test_... hoặc sk_live_... vào đây...'
              }
            />
          </div>
        </div>

        <div style="display:flex;gap:16px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;font-weight:600;">
            <input type="checkbox" name="enabled" value="1" checked={clerkConfig.enabled} />
            Bật khung Đăng nhập / Đăng ký Clerk trên trang /auth
          </label>
          <label class="muted" style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="keep_legacy_form" value="1" checked={clerkConfig.keepLegacyForm} />
            🛡 Giữ mục đăng nhập nội bộ dự phòng
          </label>
          {clerkConfig.keySource === 'db' && (
            <label class="muted" style="font-size:0.82rem;display:inline-flex;align-items:center;gap:5px;">
              <input type="checkbox" name="clear_keys" value="1" /> Xóa API Keys Clerk trong DB
            </label>
          )}
        </div>

        <div>
          <button type="submit" class="btn btn-primary btn-sm">💾 Lưu cấu hình Clerk</button>
        </div>
      </form>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <form action="/api/admin/clerk/test" method="post" style="margin:0;">
          <button type="submit" class="btn btn-sm">🔐 Kiểm Tra Kết Nối Clerk Ngay</button>
        </form>
        <a href="/auth" target="_blank" class="btn btn-sm">👁 Xem trang /auth</a>
      </div>
      </div>
    </details>

    <details class="admin-acc" id="posthog-analytics">
      <summary>
        <span class="admin-acc-title">📈 Phân Tích Hành Vi Độc Giả — PostHog</span>
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class={`pill ${posthogConfig.isReady ? 'pill-genre' : 'pill-warning'}`}>
            {posthogConfig.isReady
              ? `🟢 Đang hoạt động (${analyticsLogs.length} sự kiện)`
              : posthogConfig.projectApiKey
                ? '⏸ Đang TẮT'
                : '🟠 Chưa cấu hình'}
          </span>
          <span class="admin-acc-arrow">▾</span>
        </span>
      </summary>
      <div class="admin-acc-body">
        {posthogConfig.isReady && (
          <div style="margin-bottom:10px;">
            <a href={posthogConfig.uiHost} target="_blank" rel="noopener" class="btn btn-sm">
              ↗ Mở Bảng Điều Khiển PostHog
            </a>
          </div>
        )}

      <form action="/api/admin/posthog/settings" method="post" class="grid" style="gap:12px;margin-bottom:14px;">
        <div class="grid grid-2" style="gap:12px;">
          <div>
            <label class="muted" style="font-size:0.8rem;">
              POSTHOG PROJECT API KEY{' '}
              {posthogConfig.projectApiKey ? '(Đã cấu hình — để trống để giữ nguyên)' : '*'}
            </label>
            <input
              class="input"
              type="password"
              name="project_api_key"
              placeholder={
                posthogConfig.projectApiKey
                  ? 'Để trống nếu giữ nguyên Project API Key hiện tại...'
                  : 'Dán mã phc_... vào đây...'
              }
            />
          </div>
          <div>
            <label class="muted" style="font-size:0.8rem;">Cụm máy chủ PostHog</label>
            <select name="api_host">
              <option value="https://us.i.posthog.com" selected={posthogConfig.apiHost === 'https://us.i.posthog.com'}>
                🇺🇸 PostHog US Cloud (https://us.i.posthog.com) — Mặc định
              </option>
              <option value="https://eu.i.posthog.com" selected={posthogConfig.apiHost === 'https://eu.i.posthog.com'}>
                🇪🇺 PostHog EU Cloud (https://eu.i.posthog.com)
              </option>
              {posthogConfig.apiHost !== 'https://us.i.posthog.com' &&
                posthogConfig.apiHost !== 'https://eu.i.posthog.com' && (
                  <option value={posthogConfig.apiHost} selected>
                    🌐 Máy chủ tùy chỉnh ({posthogConfig.apiHost})
                  </option>
                )}
            </select>
          </div>
        </div>

        <div style="display:flex;gap:16px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;font-weight:600;">
            <input type="checkbox" name="enabled" value="1" checked={posthogConfig.enabled} />
            Bật dịch vụ phân tích PostHog
          </label>
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="capture_edge" value="1" checked={posthogConfig.captureEdge} />
            ⚡ Thu thập qua máy chủ biên
          </label>
          <label class="muted" style="font-size:0.83rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_web_sdk" value="1" checked={posthogConfig.enableWebSdk} />
            🎥 Bật ghi nhận tương tác trình duyệt &amp; bản đồ nhiệt
          </label>
          {posthogConfig.keySource === 'db' && (
            <label class="muted" style="font-size:0.82rem;display:inline-flex;align-items:center;gap:5px;">
              <input type="checkbox" name="clear_key" value="1" /> Xóa Project API Key trong DB
            </label>
          )}
        </div>

        <div>
          <button type="submit" class="btn btn-primary btn-sm">💾 Lưu cấu hình PostHog</button>
        </div>
      </form>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
        <form action="/api/admin/posthog/test" method="post" style="margin:0;">
          <button type="submit" class="btn btn-sm">🚀 Gửi Sự Kiện Kiểm Tra Tới PostHog</button>
        </form>
        {analyticsLogs.length > 0 && (
          <form action="/api/admin/posthog/clear-logs" method="post" style="margin:0;">
            <button type="submit" class="btn btn-sm">🧹 Xóa nhật ký sự kiện</button>
          </form>
        )}
      </div>

      <div>
        <strong style="display:block;margin-bottom:8px;font-size:0.88rem;">
          📡 Nhật ký sự kiện hành vi gần đây ({analyticsLogs.length})
        </strong>
        {analyticsLogs.length === 0 ? (
          <p class="muted" style="margin:0;font-size:0.84rem;">Chưa có sự kiện nào được ghi nhận.</p>
        ) : (
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Nguồn</th>
                  <th>Sự kiện</th>
                  <th>Đường dẫn / Chi tiết</th>
                  <th>Người dùng</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {analyticsLogs.map((al) => (
                  <tr>
                    <td class="muted" style="white-space:nowrap;font-size:0.78rem;">{al.created_at}</td>
                    <td><span class="pill">{formatLogSourceVi(al.source)}</span></td>
                    <td><strong>{al.event_name}</strong></td>
                    <td style="font-size:0.8rem;max-width:260px;overflow-wrap:anywhere;">
                      <div>{al.path}</div>
                      {al.properties_summary && (
                        <div class="muted" style="font-size:0.75rem;">{al.properties_summary}</div>
                      )}
                      {al.posthog_error && (
                        <div style="color:var(--danger);font-size:0.75rem;">{al.posthog_error}</div>
                      )}
                    </td>
                    <td class="muted" style="font-size:0.78rem;overflow-wrap:anywhere;">
                      {al.user_email || al.distinct_id}
                    </td>
                    <td>
                      <span
                        class="pill"
                        style={
                          al.posthog_status === 'sent'
                            ? 'border-color:var(--success);color:var(--success);'
                            : al.posthog_status === 'failed'
                              ? 'border-color:var(--danger);color:var(--danger);'
                              : ''
                        }
                      >
                        {formatLogStatusVi(al.posthog_status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>
    </details>

    <details class="admin-acc" id="upstash-redis">
      <summary>
        <span class="admin-acc-title">⚡ Bộ Nhớ Đệm &amp; Giới Hạn Tần Suất — Upstash Redis</span>
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class={`pill ${upstashConfig.isReady && upstashMetrics.reachable ? 'pill-genre' : 'pill-warning'}`}>
            {upstashConfig.isReady
              ? upstashMetrics.reachable
                ? `🟢 Đã kết nối (${upstashMetrics.pingMs}ms)`
                : '⚠ Lỗi kết nối'
              : upstashConfig.restUrl
                ? '⏸ Đang TẮT'
                : '🟠 Chưa cấu hình'}
          </span>
          <span class="admin-acc-arrow">▾</span>
        </span>
      </summary>
      <div class="admin-acc-body">
        <div style="margin-bottom:10px;">
          <a href="https://console.upstash.com/redis" target="_blank" rel="noopener" class="btn btn-sm">
            ↗ Bảng Điều Khiển Upstash
          </a>
        </div>

      {upstashConfig.restUrl && upstashConfig.restToken && (
        <div class="admin-kpi-grid" style="margin-bottom:14px;">
          <div style="padding:11px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
            <div class="muted" style="font-size:0.76rem;">Độ trễ phản hồi</div>
            <div style="font-size:1.25rem;font-weight:800;color:var(--accent);">
              {upstashMetrics.reachable ? `${upstashMetrics.pingMs} ms` : '—'}
            </div>
          </div>
          <div style="padding:11px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
            <div class="muted" style="font-size:0.76rem;">Độc giả trực tuyến (5p)</div>
            <div style="font-size:1.25rem;font-weight:800;color:var(--success);">
              {upstashMetrics.reachable ? (upstashMetrics.onlineReaders5m ?? 0) : '—'}
            </div>
          </div>
          <div style="padding:11px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
            <div class="muted" style="font-size:0.76rem;">Tổng khóa trên Redis</div>
            <div style="font-size:1.25rem;font-weight:800;">
              {upstashMetrics.reachable ? (upstashMetrics.totalKeys ?? 0) : '—'}
            </div>
          </div>
          <div style="padding:11px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
            <div class="muted" style="font-size:0.76rem;">Khóa bộ đệm Trang chủ</div>
            <div style="font-size:1.25rem;font-weight:800;">
              {upstashMetrics.reachable ? `${upstashMetrics.cachedKeysCount ?? 0} / 3` : '—'}
            </div>
          </div>
        </div>
      )}

      <form action="/api/admin/upstash/settings" method="post" class="grid" style="gap:12px;margin-bottom:14px;">
        <div class="grid grid-2" style="gap:12px;">
          <div>
            <label class="muted" style="font-size:0.8rem;">
              UPSTASH_REDIS_REST_URL {upstashConfig.restUrl ? `(${upstashConfig.hostLabel})` : '*'}
            </label>
            <input
              class="input"
              type="text"
              name="rest_url"
              placeholder={
                upstashConfig.restUrl
                  ? 'Để trống nếu giữ nguyên REST URL hiện tại...'
                  : 'https://xxxx.upstash.io'
              }
            />
          </div>
          <div>
            <label class="muted" style="font-size:0.8rem;">
              UPSTASH_REDIS_REST_TOKEN {upstashConfig.restToken ? '(Đã cấu hình — để trống để giữ nguyên)' : '*'}
            </label>
            <input
              class="input"
              type="password"
              name="rest_token"
              placeholder={
                upstashConfig.restToken
                  ? 'Để trống nếu giữ nguyên REST Token hiện tại...'
                  : 'Dán mã UPSTASH_REDIS_REST_TOKEN vào đây...'
              }
            />
          </div>
        </div>

        <div style="display:flex;gap:16px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;font-weight:600;">
            <input type="checkbox" name="enabled" value="1" checked={upstashConfig.enabled} />
            Bật Upstash Redis
          </label>
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_cache" value="1" checked={upstashConfig.enableCache} />
            ⚡ Bộ đệm Trang chủ &amp; Danh mục
          </label>
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_ratelimit" value="1" checked={upstashConfig.enableRateLimit} />
            🛡 Chống gửi dồn dập &amp; dò mật khẩu
          </label>
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_view_cooldown" value="1" checked={upstashConfig.enableViewCooldown} />
            ⏱ Lưu thời gian chờ lượt đọc trên Redis
          </label>
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_presence" value="1" checked={upstashConfig.enablePresence} />
            🟢 Đếm độc giả đang trực tuyến
          </label>
          {upstashConfig.keySource === 'db' && (
            <label class="muted" style="font-size:0.82rem;display:inline-flex;align-items:center;gap:5px;">
              <input type="checkbox" name="clear_keys" value="1" /> Xóa khóa Redis trong DB
            </label>
          )}
        </div>

        <div>
          <button type="submit" class="btn btn-primary btn-sm">💾 Lưu cấu hình Upstash</button>
        </div>
      </form>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <form action="/api/admin/upstash/test" method="post" style="margin:0;">
          <button type="submit" class="btn btn-sm">⚡ Kiểm Tra Kết Nối Redis</button>
        </form>
        <form action="/api/admin/upstash/flush-cache" method="post" style="margin:0;">
          <button type="submit" class="btn btn-sm">🧹 Xóa Bộ Nhớ Đệm</button>
        </form>
      </div>
      </div>
    </details>

    <details class="admin-acc" id="pinecone-vector">
      <summary>
        <span class="admin-acc-title">🧭 Tìm Kiếm Ngữ Nghĩa AI — Pinecone Vector</span>
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class={`pill ${pineconeConfig.isReady && pineconeStats.reachable ? 'pill-genre' : 'pill-warning'}`}>
            {pineconeConfig.isReady
              ? pineconeStats.reachable
                ? `🟢 Đang hoạt động (${pineconeStats.totalVectors ?? 0} vector)`
                : '⚠ Lỗi chỉ mục'
              : pineconeConfig.apiKey
                ? '⏸ Đang TẮT'
                : '🟠 Chưa cấu hình'}
          </span>
          <span class="admin-acc-arrow">▾</span>
        </span>
      </summary>
      <div class="admin-acc-body">
        <div style="margin-bottom:10px;">
          <a href="https://app.pinecone.io" target="_blank" rel="noopener" class="btn btn-sm">
            ↗ Bảng Điều Khiển Pinecone
          </a>
        </div>

      {pineconeConfig.apiKey && (
        <div class="admin-kpi-grid" style="margin-bottom:14px;">
          <div style="padding:11px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
            <div class="muted" style="font-size:0.76rem;">Chỉ mục / Phân vùng</div>
            <div style="font-size:1.05rem;font-weight:800;color:var(--accent);overflow-wrap:anywhere;">
              {pineconeConfig.indexName} / {pineconeConfig.namespace}
            </div>
          </div>
          <div style="padding:11px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
            <div class="muted" style="font-size:0.76rem;">Tổng bản ghi trên Pinecone</div>
            <div style="font-size:1.25rem;font-weight:800;color:var(--success);">
              {pineconeStats.reachable ? (pineconeStats.totalVectors ?? 0) : '—'}
            </div>
          </div>
          <div style="padding:11px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
            <div class="muted" style="font-size:0.76rem;">Số chiều dữ liệu</div>
            <div style="font-size:1.25rem;font-weight:800;">
              {pineconeStats.reachable ? (pineconeStats.dimension ?? 1024) : '1024'}
            </div>
          </div>
          <div style="padding:11px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
            <div class="muted" style="font-size:0.76rem;">Mô hình đa ngôn ngữ</div>
            <div style="font-size:0.95rem;font-weight:800;overflow-wrap:anywhere;">
              {pineconeConfig.embedModel}
            </div>
          </div>
        </div>
      )}

      <form action="/api/admin/pinecone/settings" method="post" class="grid" style="gap:12px;margin-bottom:14px;">
        <div class="grid grid-2" style="gap:12px;">
          <div>
            <label class="muted" style="font-size:0.8rem;">
              PINECONE_API_KEY {pineconeConfig.apiKey ? '(Đã cấu hình — để trống để giữ nguyên)' : '*'}
            </label>
            <input
              class="input"
              type="password"
              name="api_key"
              placeholder={
                pineconeConfig.apiKey
                  ? 'Để trống nếu giữ nguyên API Key hiện tại...'
                  : 'Dán mã pcsk_... vào đây...'
              }
            />
          </div>
          <div>
            <label class="muted" style="font-size:0.8rem;">
              PINECONE_INDEX_HOST {pineconeConfig.indexHost ? '(Đã nhận diện tự động)' : '(Tùy chọn — bỏ trống hệ thống tự tạo Index)'}
            </label>
            <input
              class="input"
              type="text"
              name="index_host"
              value={pineconeConfig.indexHost}
              placeholder="Để trống để hệ thống tự tìm hoặc tự tạo Serverless Index 1024 chiều..."
            />
          </div>
        </div>

        <div style="display:flex;gap:16px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;font-weight:600;">
            <input type="checkbox" name="enabled" value="1" checked={pineconeConfig.enabled} />
            Bật dịch vụ Pinecone
          </label>
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_semantic_search" value="1" checked={pineconeConfig.enableSemanticSearch} />
            🔍 Tìm kiếm theo cốt truyện trên Kho Truyện
          </label>
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="enable_recommendations" value="1" checked={pineconeConfig.enableRecommendations} />
            ✨ Gợi ý Truyện Tương Tự dưới mỗi truyện
          </label>
          <label style="font-size:0.84rem;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" name="auto_sync" value="1" checked={pineconeConfig.autoSync} />
            🔄 Tự động đồng bộ khi đăng/sửa truyện
          </label>
          {pineconeConfig.keySource === 'db' && (
            <label class="muted" style="font-size:0.82rem;display:inline-flex;align-items:center;gap:5px;">
              <input type="checkbox" name="clear_keys" value="1" /> Xóa khóa Pinecone trong DB
            </label>
          )}
        </div>

        <div>
          <button type="submit" class="btn btn-primary btn-sm">💾 Lưu cấu hình Pinecone</button>
        </div>
      </form>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <form action="/api/admin/pinecone/test" method="post" style="margin:0;">
          <button type="submit" class="btn btn-sm">🔌 Kiểm Tra &amp; Kết Nối Chỉ Mục</button>
        </form>
        <form action="/api/admin/pinecone/sync-all" method="post" style="margin:0;">
          <button type="submit" class="btn btn-sm">🚀 Đồng Bộ Toàn Bộ Truyện Lên Pinecone</button>
        </form>
        {pineconeConfig.lastSyncedAt && (
          <span class="muted" style="font-size:0.78rem;">
            Đồng bộ gần nhất: {pineconeConfig.lastSyncedCount} truyện ({pineconeConfig.lastSyncedAt})
          </span>
        )}
      </div>
      </div>
    </details>
    </div>

    <div class="admin-pane" id="admin-pane-storage">
    <section class="card" id="d1-sharding">
      <div class="section-head" style="margin:0 0 10px;">
        <h3 style="margin:0;font-size:1rem;">🗄 Phân Tán 10 D1 + Nén Gzip Nhị Phân BLOB (Gói 10 Chương/Cục · {(shardingOverview.totalCapacityBytes / (1024 * 1024 * 1024)).toFixed(1)} GB)</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <span class="pill pill-genre">
            ● {shardingOverview.totalDatabases} / 10 DB · {shardingOverview.totalPacks.toLocaleString()} gói BLOB
          </span>
          {(shardingOverview.unpackedChapters > 0 || shardingOverview.primaryLegacyChapters > 0) && (
            <form action="/api/admin/shards/migrate-legacy" method="post" style="margin:0;">
              <button type="submit" class="btn btn-primary btn-sm">
                🗜 Nén Gzip BLOB {shardingOverview.unpackedChapters || shardingOverview.primaryLegacyChapters} chương (10 ch/gói)
              </button>
            </form>
          )}
        </div>
      </div>

      <div class="admin-kpi-grid" style="margin-bottom:12px;">
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Dung lượng Gzip BLOB</div>
          <div style="font-size:1.18rem;font-weight:800;color:var(--accent);">
            {(shardingOverview.totalPackCompressedBytes / (1024 * 1024)).toFixed(2)} MB
          </div>
          <div class="muted" style="font-size:0.71rem;">
            Gốc {(shardingOverview.totalPackRawBytes / (1024 * 1024)).toFixed(2)} MB (tiết kiệm {shardingOverview.compressionSavedPercent}%)
          </div>
        </div>
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Gói 10 chương (BLOB)</div>
          <div style="font-size:1.18rem;font-weight:800;color:var(--success);">
            {shardingOverview.totalPacks.toLocaleString()} gói
          </div>
          <div class="muted" style="font-size:0.71rem;">0% phình Base64 · Content-Encoding: gzip</div>
        </div>
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Sức chịu tải (Free 100k req)</div>
          <div style="font-size:1.18rem;font-weight:800;">~1.000.000</div>
          <div class="muted" style="font-size:0.71rem;">lượt đọc chương/ngày (IndexedDB đệm 10 ch)</div>
        </div>
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Chưa đóng gói BLOB</div>
          <div style="font-size:1.18rem;font-weight:800;">
            {shardingOverview.unpackedChapters.toLocaleString()} ch
          </div>
          <div class="muted" style="font-size:0.71rem;">
            DB chính: {shardingOverview.primaryLegacyChapters} · Chữ rời: {shardingOverview.shards.reduce((a, s) => a + s.chapter_count, 0)}
          </div>
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Cơ sở dữ liệu</th>
              <th>Vai trò</th>
              <th>Trạng thái</th>
              <th>Gói BLOB (10 ch)</th>
              <th>Chữ rời (VIP/Nháp)</th>
              <th>Dung lượng thực / 500 MB</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>omninovel-db</strong></td>
              <td class="muted">DB chính (Tài khoản, Mục lục, Bình luận)</td>
              <td><span class="pill pill-genre">● Đang chạy</span></td>
              <td>—</td>
              <td>{shardingOverview.primaryLegacyChapters} cũ</td>
              <td class="muted">{(shardingOverview.primaryLegacyBytes / (1024 * 1024)).toFixed(2)} MB chữ cũ</td>
            </tr>
            {shardingOverview.shards.map((sh) => (
              <tr>
                <td><strong>{sh.db_name}</strong></td>
                <td class="muted">Shard #{sh.shard_id}</td>
                <td>
                  <span class={`pill ${sh.bound ? 'pill-genre' : 'pill-warning'}`}>
                    {sh.bound ? '● Đã gắn' : '○ Chưa gắn'}
                  </span>
                </td>
                <td>
                  <strong>{sh.pack_count.toLocaleString()} gói</strong>{' '}
                  <span class="muted" style="font-size:0.75rem;">
                    ({(sh.pack_compressed_bytes / (1024 * 1024)).toFixed(2)} MB)
                  </span>
                </td>
                <td class="muted">{sh.chapter_count.toLocaleString()} ch</td>
                <td class="muted">
                  {((sh.total_bytes + sh.pack_compressed_bytes) / (1024 * 1024)).toFixed(2)} MB / 500 MB ({sh.usage_percent}%)
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card" id="r2-storage" style="margin-top:14px;">
      <div class="section-head" style="margin:0 0 10px;">
        <div>
          <h3 style="margin:0;font-size:1rem;">☁ Dữ Liệu Cloudflare R2 ({r2Overview.bucketName})</h3>
          <div class="muted" style="font-size:0.78rem;margin-top:2px;">
            CDN:{' '}
            <a href={r2Overview.cdnUrl} target="_blank" rel="noopener noreferrer" style="text-decoration:underline;">
              {r2Overview.cdnUrl}
            </a>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <span class={`pill ${r2Overview.bound ? 'pill-genre' : 'pill-warning'}`}>
            {r2Overview.bound
              ? `● Đã gắn (${r2Overview.totalObjects.toLocaleString()}${r2Overview.truncated ? '+' : ''} tệp)`
              : '○ Chưa gắn MEDIA_BUCKET'}
          </span>
          {r2Overview.bound && (
            <form
              action="/api/admin/r2/purge-epub"
              method="post"
              style="margin:0;"
              onsubmit="return confirm('Xóa toàn bộ tệp EPUB đệm trên R2? (Hệ thống sẽ tự tạo lại khi có người tải)')"
            >
              <button type="submit" class="btn btn-sm">🧹 Dọn cache EPUB</button>
            </form>
          )}
        </div>
      </div>

      {r2Overview.error && (
        <div class="card" style="padding:10px 12px;margin-bottom:10px;border-color:var(--danger);color:var(--danger);font-size:0.84rem;">
          ⚠ Lỗi truy vấn R2: {r2Overview.error}
        </div>
      )}

      <div class="admin-kpi-grid" style="margin-bottom:12px;">
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Dung lượng R2 đang dùng</div>
          <div style="font-size:1.18rem;font-weight:800;color:var(--accent);">
            {(r2Overview.totalBytes / (1024 * 1024)).toFixed(2)} MB
          </div>
          <div class="muted" style="font-size:0.71rem;">
            {r2Overview.usagePercent}% / 10 GB miễn phí (không giới hạn băng thông)
          </div>
        </div>
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Tổng số tệp R2</div>
          <div style="font-size:1.18rem;font-weight:800;color:var(--success);">
            {r2Overview.totalObjects.toLocaleString()}{r2Overview.truncated ? '+' : ''} tệp
          </div>
          <div class="muted" style="font-size:0.71rem;">Gói chương, mục lục, bìa, EPUB</div>
        </div>
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Chương nén trên R2</div>
          <div style="font-size:1.18rem;font-weight:800;">
            {r2Overview.r2PackedChapters.toLocaleString()} ch
          </div>
          <div class="muted" style="font-size:0.71rem;">Gói 50 chương (.json.gz · 0 byte D1)</div>
        </div>
        <div style="padding:9px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border);">
          <div class="muted" style="font-size:0.74rem;">Ảnh bìa &amp; EPUB (DB)</div>
          <div style="font-size:1.18rem;font-weight:800;">
            {r2Overview.dbCoverCount} bìa · {r2Overview.dbEpubCount} EPUB
          </div>
          <div class="muted" style="font-size:0.71rem;">Đang liên kết với R2 CDN</div>
        </div>
      </div>

      <div class="table-wrap" style="margin-bottom:12px;">
        <table class="table">
          <thead>
            <tr>
              <th>Nhóm dữ liệu (Prefix)</th>
              <th>Mô tả</th>
              <th>Số tệp</th>
              <th>Dung lượng</th>
            </tr>
          </thead>
          <tbody>
            {r2Overview.categories.map((cat) => (
              <tr>
                <td><code>{cat.prefix}</code></td>
                <td class="muted">{cat.label}</td>
                <td><strong>{cat.count.toLocaleString()}</strong></td>
                <td class="muted">
                  {cat.bytes >= 1024 * 1024
                    ? `${(cat.bytes / (1024 * 1024)).toFixed(2)} MB`
                    : `${(cat.bytes / 1024).toFixed(1)} KB`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {r2Overview.recentObjects.length > 0 && (
        <details>
          <summary style="cursor:pointer;font-weight:600;font-size:0.86rem;" class="muted">
            📂 Danh sách {r2Overview.recentObjects.length} tệp mới nhất trên R2
          </summary>
          <div class="table-wrap admin-scroll-table" style="margin-top:8px;">
            <table class="table">
              <thead>
                <tr>
                  <th>Đường dẫn (Key)</th>
                  <th>Dung lượng</th>
                  <th>Cập nhật (UTC)</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {r2Overview.recentObjects.map((obj) => (
                  <tr>
                    <td style="font-size:0.8rem;word-break:break-all;">
                      {obj.cdnUrl ? (
                        <a href={obj.cdnUrl} target="_blank" rel="noopener noreferrer" style="text-decoration:underline;">
                          {obj.key}
                        </a>
                      ) : (
                        <span>{obj.key}</span>
                      )}
                    </td>
                    <td class="muted" style="white-space:nowrap;">
                      {obj.size >= 1024 * 1024
                        ? `${(obj.size / (1024 * 1024)).toFixed(2)} MB`
                        : `${(obj.size / 1024).toFixed(1)} KB`}
                    </td>
                    <td class="muted" style="white-space:nowrap;font-size:0.78rem;">{obj.uploaded}</td>
                    <td>
                      <form
                        action="/api/admin/r2/delete"
                        method="post"
                        style="margin:0;"
                        data-r2-key={obj.key}
                        onsubmit="return confirm('Xác nhận xóa tệp R2: ' + (this.getAttribute('data-r2-key') || '') + '?')"
                      >
                        <input type="hidden" name="key" value={obj.key} />
                        <button type="submit" class="btn btn-danger btn-sm" style="padding:3px 8px;min-height:26px;font-size:0.74rem;">
                          🗑 Xóa
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
    </div>

    <div class="admin-pane" id="admin-pane-content">
    <section class="card" style="margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
        <h3 style="margin:0;font-size:1rem;">📚 Quản Lý Truyện &amp; Ảnh Bìa ({allStories.length})</h3>
        <input
          type="search"
          id="admin-story-search"
          class="input"
          placeholder="🔍 Lọc nhanh tên truyện hoặc tác giả..."
          oninput="filterAdminStories()"
          style="width:min(240px, 100%);"
        />
      </div>
      <div class="table-wrap admin-scroll-table">
        <table class="table" id="admin-stories-table">
          <thead>
            <tr>
              <th>Tác phẩm</th>
              <th>Tác giả gốc / Người đăng</th>
              <th>Ảnh bìa</th>
              <th>Thống kê</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {allStories.map((s) => (
              <tr data-story-q={`${s.title} ${s.original_author || ''} ${s.author_name || ''} ${s.slug}`.toLowerCase()}>
                <td>
                  <a href={`/story/${s.slug}`} style="font-weight:700;">{s.title}</a>
                  {s.is_featured ? <span class="pill pill-fandom" style="margin-left:6px;">★ Đề cử</span> : null}
                </td>
                <td class="muted">
                  {s.original_author ? (
                    <>
                      <div>Tác giả gốc: {s.original_author}</div>
                      <div>Người đăng: {s.author_name || 'Ẩn danh'}</div>
                    </>
                  ) : (
                    <div>{formatStoryCreatorLineVi(s)}</div>
                  )}
                </td>
                <td>
                  {s.cover_url ? (
                    <span class="pill pill-genre">Có bìa</span>
                  ) : (
                    <span class="muted">Không</span>
                  )}
                </td>
                <td class="muted">{s.chapter_count} ch · {s.views} đọc</td>
                <td>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    <a href={`/studio/story/${s.id}`} class="btn btn-sm" style="padding:3px 8px;min-height:28px;font-size:0.75rem;">Sửa</a>
                    <form action={`/api/admin/stories/${s.id}/toggle-featured`} method="post" style="margin:0;">
                      <button type="submit" class="btn btn-sm" style="padding:3px 8px;min-height:28px;font-size:0.75rem;">{s.is_featured ? 'Bỏ ghim' : 'Ghim'}</button>
                    </form>
                    {s.cover_url && (
                      <form
                        action={`/api/admin/stories/${s.id}/remove-cover`}
                        method="post"
                        style="margin:0;"
                        onsubmit="return confirm('Xóa ảnh bìa của truyện này?')"
                      >
                        <button type="submit" class="btn btn-sm" style="padding:3px 8px;min-height:28px;font-size:0.75rem;">Xóa bìa</button>
                      </form>
                    )}
                    <form
                      action={`/api/admin/stories/${s.id}/delete`}
                      method="post"
                      style="margin:0;"
                      onsubmit="return confirm('XÓA VĨNH VIỄN truyện này và toàn bộ chương?')"
                    >
                      <button type="submit" class="btn btn-danger btn-sm" style="padding:3px 8px;min-height:28px;font-size:0.75rem;">Xóa</button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>

    <div class="grid grid-2" style="gap:12px;">
      <section class="card">
        <h3 style="margin:0 0 8px;font-size:0.98rem;">🏷 Gộp Thẻ Trùng Lặp / Đồng Nghĩa</h3>
        <form action="/api/admin/tags/wrangle" method="post" class="grid" style="gap:8px;">
          <div>
            <label class="muted" style="font-size:0.76rem;">Thẻ cần gộp</label>
            <select name="synonym_tag_id" required>
              {allTags.map((t) => (
                <option value={t.id}>
                  [{formatTagTypeVi(t.tag_type)}] {t.name} ({t.usage_count})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label class="muted" style="font-size:0.76rem;">Gộp vào thẻ chính</label>
            <select name="canonical_tag_id" required>
              {allTags.map((t) => (
                <option value={t.id}>
                  [{formatTagTypeVi(t.tag_type)}] {t.name} ({t.usage_count})
                </option>
              ))}
            </select>
          </div>
          <div>
            <button type="submit" class="btn btn-primary btn-sm">Gộp thẻ ngay</button>
          </div>
        </form>
      </section>

      <section class="card">
        <h3 style="margin:0 0 8px;font-size:0.98rem;">📰 Đăng Tin Tức / Thông Báo</h3>
        <form action="/api/admin/news" method="post" class="grid" style="gap:8px;">
          <input class="input" name="title" required placeholder="Tiêu đề thông báo..." />
          <textarea name="body_md" rows={3} required placeholder="Nhập nội dung thông báo..." />
          <div>
            <button type="submit" class="btn btn-primary btn-sm">Xuất bản lên trang Tin Tức</button>
          </div>
        </form>
      </section>
    </div>

    <section class="card" id="challenges-manage" style="margin-top:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
        <h3 style="margin:0;font-size:1rem;">🏆 Quản Lý &amp; Thiết Lập Các Thử Thách Đã Tạo ({challenges.length})</h3>
        <a href="/challenges" class="btn btn-sm">↗ Xem trang /challenges</a>
      </div>

      <details style="margin-bottom:10px;">
        <summary style="cursor:pointer;font-weight:600;font-size:0.85rem;color:var(--accent);">
          + Phát động thử thách sáng tác mới
        </summary>
        <form action="/api/challenges" method="post" class="grid" style="gap:8px;margin-top:8px;padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <input type="hidden" name="redirect_to" value="/admin#challenges-manage" />
          <div class="grid grid-2" style="gap:8px;">
            <div>
              <label class="muted" style="font-size:0.75rem;">Tên thử thách *</label>
              <input class="input" name="title" required placeholder="Tên thử thách..." />
            </div>
            <div>
              <label class="muted" style="font-size:0.75rem;">Hạn chót (tùy chọn)</label>
              <input class="input" type="date" name="deadline" />
            </div>
          </div>
          <div>
            <label class="muted" style="font-size:0.75rem;">Đề bài &amp; thể lệ *</label>
            <textarea name="prompt" rows={2} required placeholder="Nhập nội dung đề bài, yêu cầu hoặc gợi ý..." />
          </div>
          <div>
            <button type="submit" class="btn btn-primary btn-sm">+ Tạo thử thách</button>
          </div>
        </form>
      </details>

      {challenges.length === 0 ? (
        <p class="muted" style="margin:0;">Chưa có thử thách nào trong hệ thống.</p>
      ) : (
        <div class="grid" style="gap:8px;">
          {challenges.map((ch) => {
            const entries = entriesByChallenge.get(ch.id) || [];
            return (
              <details class="admin-acc" style="margin-bottom:0;">
                <summary>
                  <span class="admin-acc-title" style="min-width:0;flex:1;">
                    <span class={`pill ${ch.is_open ? 'pill-genre' : 'pill-warning'}`}>
                      {ch.is_open ? '🟢 Đang mở' : '🟠 Đã đóng'}
                    </span>
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">{ch.title}</span>
                  </span>
                  <span style="display:inline-flex;align-items:center;gap:8px;font-weight:500;font-size:0.78rem;" class="muted">
                    <span>Hạn: {ch.deadline || 'Không giới hạn'}</span>
                    <span class="pill">{entries.length} bài</span>
                    <span class="pill pill-fandom">🎫 {ch.total_votes || 0} phiếu</span>
                    <span class="admin-acc-arrow">▾</span>
                  </span>
                </summary>
                <div class="admin-acc-body">
                  <div class="muted" style="font-size:0.77rem;margin-bottom:8px;">
                    Tạo bởi: <strong>{ch.creator_name}</strong> · Mã: <code>{ch.id}</code>
                  </div>

                  <form action={`/api/challenges/${ch.id}/update`} method="post" class="grid" style="gap:8px;margin-bottom:10px;">
                    <input type="hidden" name="redirect_to" value="/admin#challenges-manage" />
                    <div class="grid grid-3" style="gap:8px;align-items:start;">
                      <div>
                        <label class="muted" style="font-size:0.75rem;">Tên thử thách *</label>
                        <input class="input" name="title" value={ch.title} placeholder="Không cần ghi Chương …" />
                      </div>
                      <div>
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px;">
                          <label class="muted" style="font-size:0.75rem;margin-bottom:0;">Hạn chót nhận bài</label>
                          {ch.deadline && (
                            <label class="muted" style="font-size:0.72rem;display:inline-flex;align-items:center;gap:4px;margin-bottom:0;cursor:pointer;">
                              <input type="checkbox" name="clear_deadline" value="1" /> Xóa hạn
                            </label>
                          )}
                        </div>
                        <input class="input" type="date" name="deadline" value={ch.deadline || ''} />
                      </div>
                      <div>
                        <label class="muted" style="font-size:0.75rem;">Trạng thái nhận bài</label>
                        <select name="is_open">
                          <option value="1" selected={Boolean(ch.is_open)}>🟢 Đang mở nhận bài</option>
                          <option value="0" selected={!ch.is_open}>🟠 Đã đóng nhận bài</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label class="muted" style="font-size:0.75rem;">Đề bài &amp; thể lệ *</label>
                      <textarea name="prompt" rows={3} required>{ch.prompt}</textarea>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                      <button type="submit" class="btn btn-primary btn-sm">💾 Lưu thiết lập</button>
                    </div>
                  </form>

                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--border);">
                    <form action={`/api/challenges/${ch.id}/toggle`} method="post" style="margin:0;">
                      <input type="hidden" name="redirect_to" value="/admin#challenges-manage" />
                      <button type="submit" class="btn btn-sm">
                        {ch.is_open ? '⏸ Đóng nhận bài nhanh' : '▶ Mở nhận bài lại'}
                      </button>
                    </form>
                    <form
                      action={`/api/challenges/${ch.id}/delete`}
                      method="post"
                      style="margin:0;"
                      onsubmit="return confirm('XÓA VĨNH VIỄN thử thách này cùng toàn bộ bài tham gia?')"
                    >
                      <input type="hidden" name="redirect_to" value="/admin#challenges-manage" />
                      <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa thử thách</button>
                    </form>
                  </div>

                  {entries.length > 0 && (
                    <div style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--border);">
                      <strong style="display:block;font-size:0.82rem;margin-bottom:6px;">
                        📚 Tác phẩm tham gia ({entries.length})
                      </strong>
                      <div class="grid" style="gap:5px;">
                        {entries.map((ent, idx) => (
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);font-size:0.82rem;">
                            <div style="min-width:0;flex:1;">
                              <strong style="color:var(--accent);margin-right:6px;">#{idx + 1}</strong>
                              <a href={`/story/${ent.story_slug}`} style="font-weight:700;">{ent.story_title}</a>
                              <span class="muted" style="margin-left:6px;">({ent.author_name})</span>
                              <span class="pill pill-fandom" style="margin-left:6px;padding:1px 7px;font-size:0.72rem;">
                                🎫 {ent.votes_count || 0} phiếu
                              </span>
                              {ent.note && <span class="muted"> — “{ent.note}”</span>}
                            </div>
                            <form
                              action={`/api/challenges/${ch.id}/entries/${ent.story_id}/remove`}
                              method="post"
                              style="margin:0;"
                              onsubmit="return confirm('Gỡ tác phẩm này khỏi thử thách?')"
                            >
                              <input type="hidden" name="redirect_to" value="/admin#challenges-manage" />
                              <button type="submit" class="btn btn-danger btn-sm" style="padding:2px 8px;min-height:26px;font-size:0.73rem;">
                                Gỡ bài
                              </button>
                            </form>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </section>

    <section class="card" id="collections-manage" style="margin-top:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
        <div>
          <h3 style="margin:0;font-size:1rem;">🗂 Quản Lý &amp; Ghim Bộ Sưu Tập Nổi Bật Trang Chủ ({allCollections.length})</h3>
          <span class="muted" style="font-size:0.78rem;">
            Các Bộ sưu tập được Admin ghim Nổi bật luôn hiển thị đầu tiên ngoài Trang chủ; các vị trí còn lại tự động lấy theo số lượt độc giả "Hợp gu" &amp; số truyện.
          </span>
        </div>
        <a href="/collections" class="btn btn-sm">↗ Xem trang /collections</a>
      </div>

      {allCollections.length === 0 ? (
        <p class="muted" style="margin:0;">Chưa có bộ sưu tập nào.</p>
      ) : (
        <div class="admin-scroll-table table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>Bộ sưu tập</th>
                <th>Người tạo</th>
                <th>Nhãn "Gu"</th>
                <th>Truyện</th>
                <th>❤ Hợp gu</th>
                <th>Trạng thái TC</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {allCollections.map((col) => (
                <tr>
                  <td>
                    <a href={`/collections/${col.slug}`} style="font-weight:700;">{col.title}</a>
                    {!col.is_public && <span class="pill pill-warning" style="margin-left:6px;">Riêng tư</span>}
                  </td>
                  <td>{col.owner_name}</td>
                  <td>
                    {(col.derived_tastes || []).length > 0 ? (
                      <div style="display:flex;gap:4px;flex-wrap:wrap;">
                        {(col.derived_tastes || []).slice(0, 3).map((tg) => (
                          <span class="pill pill-genre" style="font-size:0.69rem;padding:1px 6px;">#{tg}</span>
                        ))}
                      </div>
                    ) : (
                      <span class="muted">—</span>
                    )}
                  </td>
                  <td>{col.item_count || 0}</td>
                  <td>❤ {col.likes_count || 0}</td>
                  <td>
                    {col.is_featured ? (
                      <span class="pill pill-fandom">★ Đang ghim TC</span>
                    ) : (
                      <span class="muted">Tự động</span>
                    )}
                  </td>
                  <td>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      {Boolean(col.is_public) && (
                        <form action={`/api/admin/collections/${col.id}/toggle-featured`} method="post" style="margin:0;">
                          <input type="hidden" name="redirect_to" value="/admin#collections-manage" />
                          <button type="submit" class={`btn btn-sm ${col.is_featured ? '' : 'btn-primary'}`}>
                            {col.is_featured ? '☆ Bỏ ghim' : '★ Ghim TC'}
                          </button>
                        </form>
                      )}
                      <form
                        action={`/api/collections/${col.id}/delete`}
                        method="post"
                        style="margin:0;"
                        onsubmit="return confirm('Xóa vĩnh viễn bộ sưu tập này?')"
                      >
                        <input type="hidden" name="redirect_to" value="/admin#collections-manage" />
                        <button type="submit" class="btn btn-danger btn-sm">🗑</button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
    </div>

    </div>

    <script
      dangerouslySetInnerHTML={{
        __html: `
const ADMIN_HASH_MAP = {
  'site-announcement': 'overview',
  'trollbox-admin': 'overview',
  'feedback-center': 'overview',
  'admin-chat-center': 'overview',
  'view-system': 'overview',
  'challenges-manage': 'content',
  'collections-manage': 'content',
  'moderation': 'users',
  'moderation-queue': 'operations',
  'admin-data-table': 'operations',
  'd1-sharding': 'storage',
  'r2-storage': 'storage',
  'resend-email': 'integrations',
  'sentry-monitoring': 'integrations',
  'clerk-auth': 'integrations',
  'posthog-analytics': 'integrations',
  'upstash-redis': 'integrations',
  'pinecone-vector': 'integrations',
  'vip-payment': 'integrations',
};

window.switchAdminTab = function(tab, keepHash) {
  const valid = ['overview', 'operations', 'content', 'users', 'storage', 'integrations'];
  const next = valid.includes(tab) ? tab : 'overview';
  document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-admin-tab') === next);
  });
  document.querySelectorAll('.admin-pane').forEach((pane) => {
    pane.classList.toggle('active', pane.id === 'admin-pane-' + next);
  });
  try { sessionStorage.setItem('omni_admin_tab', next); } catch (e) {}
  if (!keepHash && window.history && window.history.replaceState) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search + '#tab-' + next);
  }
};

window.filterAdminStories = function() {
  const input = document.getElementById('admin-story-search');
  const q = input ? String(input.value || '').trim().toLowerCase() : '';
  document.querySelectorAll('#admin-stories-table tbody tr').forEach((tr) => {
    const hay = tr.getAttribute('data-story-q') || '';
    tr.style.display = (!q || hay.indexOf(q) !== -1) ? '' : 'none';
  });
};

(function initAdminWorkspace() {
  const rawHash = (window.location.hash || '').replace(/^#/, '');
  if (rawHash.startsWith('tab-')) {
    window.switchAdminTab(rawHash.slice(4), true);
    return;
  }
  if (rawHash && ADMIN_HASH_MAP[rawHash]) {
    const targetTab = ADMIN_HASH_MAP[rawHash];
    window.switchAdminTab(targetTab, true);
    const el = document.getElementById(rawHash);
    if (el) {
      if (el.tagName === 'DETAILS') el.open = true;
      setTimeout(() => { try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {} }, 60);
    }
    return;
  }
  try {
    const saved = sessionStorage.getItem('omni_admin_tab');
    if (saved) window.switchAdminTab(saved, true);
  } catch (e) {}
})();
`,
      }}
    />
  </Layout>
  );
};

export const OfflineReaderPage: FC<{
  user: SessionUser | null;
  unreadNotifications?: number;
  viewConfig: {
    minReadSeconds: number;
    minScrollPercent: number;
    minChapterWords: number;
  };
}> = ({ user, unreadNotifications = 0, viewConfig }) => {
  const isAdmin = Boolean(user && isAdminRole(user.role));
  return (
    <Layout
      title={isAdmin ? 'Kho Đọc Ngoại Tuyến & Đồng Bộ Lượt Đọc' : 'Kho Đọc Ngoại Tuyến'}
      user={user}
      activePath="/offline"
      unreadNotifications={unreadNotifications}
    >
      <div class="section-head">
        <h2>{isAdmin ? '📴 Kho Đọc Ngoại Tuyến & Đồng Bộ Lượt Đọc Khi Có Mạng' : '📴 Kho Đọc Truyện Ngoại Tuyến'}</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <span class="pill" id="offline-net-status">🌐 Đang kiểm tra mạng...</span>
          {isAdmin && (
            <button type="button" class="btn btn-primary btn-sm" id="offline-sync-btn" onclick="manualSyncOfflineQueue()">
              🔄 Đồng bộ lượt đọc ngay (0 chờ)
            </button>
          )}
        </div>
      </div>

      <div class="card" style="margin-bottom:18px;">
        <p class="muted" style="margin:0;">
          {isAdmin ? (
            <>
              Khi bấm <strong>📴 Tải đọc ngoại tuyến (50 chương)</strong> ở trang truyện rồi tắt mạng đọc, hệ thống theo dõi thời gian đọc thực (≥ {viewConfig.minReadSeconds}s) và thao tác cuộn/lật trang (≥ {viewConfig.minScrollPercent}%) ngay trên thiết bị, sau đó tự cộng bù lượt đọc hợp lệ khi có mạng lại.
            </>
          ) : (
            <>
              Bấm <strong>📴 Tải đọc ngoại tuyến (50 chương)</strong> ở trang bất kỳ bộ truyện nào để lưu chương vào thiết bị và đọc mượt mà ngay cả khi không có kết nối mạng.
            </>
          )}
        </p>
        {isAdmin && (
          <div id="offline-sync-feedback" style="margin-top:10px;display:none;" class="pill pill-genre"></div>
        )}
      </div>

      <div class={isAdmin ? 'grid grid-2' : 'grid'} id="offline-dashboard">
        <section class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <h3 style="margin:0;">📚 Chương đã tải về máy (<span id="offline-ch-count">0</span>)</h3>
            <button type="button" class="btn btn-sm" onclick="clearAllOfflineChapters()">Xóa bộ nhớ đệm</button>
          </div>
          <div id="offline-story-groups" class="grid" style="gap:10px;">
            <p class="muted">Đang tải danh sách chương đã lưu trong thiết bị...</p>
          </div>
        </section>

        {isAdmin && (
          <section class="card">
            <h3 style="margin-top:0;">⏳ Hàng đợi lượt đọc ngoại tuyến chờ cộng bù (Chỉ Quản trị viên)</h3>
            <div id="offline-queue-list" class="grid" style="gap:8px;">
              <p class="muted">Chưa có lượt đọc ngoại tuyến nào đang chờ đồng bộ.</p>
            </div>
          </section>
        )}
      </div>

      <section class="reader-shell" id="offline-reader-box" style="display:none;margin-top:22px;">
        <div class="reader-toolbar-slot">
        <div class="reader-toolbar-wrap">
          <button
            type="button"
            class="reader-mini-pill"
            id="off-mini-pill"
            onclick="setOfflineToolbarCollapsed(false)"
            title="Mở thanh công cụ đọc ngoại tuyến"
          >
            ⚙ Công cụ đọc
          </button>

          <div class="reader-toolbar" id="off-toolbar">
            <div class="reader-toolbar-head">
              <div class="reader-tool-tabs">
                <button type="button" class="btn btn-sm" onclick="closeOfflineReader()">← Danh sách</button>
                <button
                  type="button"
                  class="reader-tab-btn"
                  id="off-tab-font"
                  onclick="toggleOfflineFontPanel()"
                >
                  <span>Aa Cài đặt đọc</span>
                  <span id="off-size-badge" style="opacity:0.78;font-weight:500;">19px</span>
                  <span id="off-arrow-font">▾</span>
                </button>
                {isAdmin && (
                  <span class="pill" id="off-read-status">Đang tính thời gian đọc ngoại tuyến...</span>
                )}
              </div>
              <div style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm" id="off-prev-btn" onclick="stepOfflineChapter(-1)">← Trước</button>
                <button type="button" class="btn btn-primary btn-sm" id="off-next-btn" onclick="stepOfflineChapter(1)">Sau →</button>
                <button
                  type="button"
                  class="reader-collapse-btn"
                  onclick="setOfflineToolbarCollapsed(true)"
                  title="Thu gọn thanh công cụ để không che chữ"
                >
                  ▴ Thu gọn
                </button>
              </div>
            </div>

            <div class="reader-tool-panel" id="off-panel-font">
              <button type="button" class="btn btn-sm" onclick="switchOmniTheme('xianxia')">🏮 Tiên Hiệp</button>
              <button type="button" class="btn btn-sm" onclick="switchOmniTheme('scifi')">⚡ Khoa Huyễn</button>
              <button type="button" class="btn btn-sm" onclick="switchOmniTheme('paper')">📜 Thư Hương</button>
              <button type="button" class="btn btn-sm" onclick="switchOmniTheme('light')">☀ Sáng</button>
              <select
                id="off-r-font"
                class="input"
                style="width:auto;padding:5px 8px;min-height:34px;font-size:0.84rem;"
                onchange="applyOfflineReaderPrefs()"
              >
                <option value='"Noto Serif", Georgia, serif'>Noto Serif (Cổ điển)</option>
                <option value='"Merriweather", Georgia, serif'>Merriweather (Sách in)</option>
                <option value='"Lora", Georgia, serif'>Lora (Thanh lịch)</option>
                <option value='"Be Vietnam Pro", system-ui, sans-serif'>Be Vietnam Pro (Hiện đại)</option>
                <option value='ui-monospace, monospace'>Chữ đơn cách (Khoa huyễn)</option>
              </select>
              <button type="button" class="btn btn-sm" onclick="stepOfflineFontSize(-1)">A−</button>
              <input
                id="off-r-size"
                type="range"
                min="15"
                max="28"
                value="19"
                oninput="applyOfflineReaderPrefs()"
                style="width:86px;vertical-align:middle;"
              />
              <button type="button" class="btn btn-sm" onclick="stepOfflineFontSize(1)">A+</button>
              <label
                class="muted"
                style="font-size:0.78rem;display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);"
                title="Độ dãn dòng"
              >
                <span>↕ Giãn dòng</span>
                <strong id="off-r-lh-label" style="color:var(--text);min-width:24px;text-align:center;">1.9</strong>
                <input
                  id="off-r-lh"
                  type="range"
                  min="1.4"
                  max="2.4"
                  step="0.1"
                  value="1.9"
                  oninput="applyOfflineReaderPrefs()"
                  style="width:74px;vertical-align:middle;"
                />
              </label>
              <button
                type="button"
                class="reader-collapse-btn"
                style="margin-left:auto;"
                onclick="toggleOfflineFontPanel()"
              >
                ▴ Đóng cài đặt
              </button>
            </div>
          </div>
        </div>
        </div>

        <article class="card reader-paper" id="off-reader-paper" data-reader-bg="theme">
          <header style="margin-bottom:18px;border-bottom:1px solid var(--border);padding-bottom:12px;">
            <div class="muted" id="off-ch-meta"></div>
            <h1 id="off-ch-title" style="margin:6px 0 0;font-size:1.5rem;"></h1>
          </header>
          <div id="off-ch-content" class="reader-content"></div>
        </article>
      </section>

      <script
        dangerouslySetInnerHTML={{
          __html: `
const IS_ADMIN_OFF = ${isAdmin ? 'true' : 'false'};
const DEFAULT_OFF_CFG = ${JSON.stringify(viewConfig).replace(/</g, '\\u003c')};
let offSortedChapters = [];
let offCurrentIdx = -1;
let offTimer = null;
let offActiveSecs = 0;
let offMaxScroll = 0;
let offScrollEvents = 0;
let offQueuedCurrent = false;
let offFontPanelOpen = false;

window.setOfflineToolbarCollapsed = function(collapsed) {
  const tb = document.getElementById('off-toolbar');
  const pill = document.getElementById('off-mini-pill');
  if (collapsed && offFontPanelOpen) window.toggleOfflineFontPanel(false);
  if (tb) tb.classList.toggle('is-collapsed', Boolean(collapsed));
  if (pill) pill.classList.toggle('visible', Boolean(collapsed));
  try { localStorage.setItem('omni_reader_tb_collapsed', collapsed ? '1' : '0'); } catch(e) {}
  if (typeof window.syncOmniReaderToolbarDock === 'function') window.syncOmniReaderToolbarDock();
};

window.toggleOfflineFontPanel = function(force) {
  offFontPanelOpen = typeof force === 'boolean' ? force : !offFontPanelOpen;
  const panel = document.getElementById('off-panel-font');
  const tab = document.getElementById('off-tab-font');
  const arrow = document.getElementById('off-arrow-font');
  if (panel) panel.classList.toggle('open', offFontPanelOpen);
  if (tab) tab.classList.toggle('active', offFontPanelOpen);
  if (arrow) arrow.textContent = offFontPanelOpen ? '▴' : '▾';
};

window.applyOfflineReaderPrefs = function() {
  const sizeEl = document.getElementById('off-r-size');
  const fontEl = document.getElementById('off-r-font');
  const lhEl = document.getElementById('off-r-lh');
  const content = document.getElementById('off-ch-content');
  if (!sizeEl || !content) return;
  const size = sizeEl.value;
  const font = fontEl ? fontEl.value : '"Noto Serif", Georgia, serif';
  const lh = (lhEl ? Math.max(1.4, Math.min(2.4, Number(lhEl.value) || 1.9)) : 1.9).toFixed(1);
  content.style.setProperty('--reader-size', size + 'px');
  content.style.setProperty('--reader-font', font);
  content.style.setProperty('--reader-lh', lh);
  const badge = document.getElementById('off-size-badge');
  if (badge) badge.textContent = size + 'px';
  const lhLbl = document.getElementById('off-r-lh-label');
  if (lhLbl) lhLbl.textContent = lh;
  try {
    const cur = JSON.parse(localStorage.getItem('omni_reader_prefs') || '{}');
    cur.size = size;
    cur.font = font;
    cur.lh = lh;
    localStorage.setItem('omni_reader_prefs', JSON.stringify(cur));
  } catch(e) {}
};

window.stepOfflineFontSize = function(delta) {
  const sizeEl = document.getElementById('off-r-size');
  if (!sizeEl) return;
  sizeEl.value = String(Math.max(15, Math.min(28, (Number(sizeEl.value) || 19) + delta)));
  window.applyOfflineReaderPrefs();
};

(function initOffReaderPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem('omni_reader_prefs') || '{}');
    if (saved.size && document.getElementById('off-r-size')) {
      document.getElementById('off-r-size').value = saved.size;
    }
    const fontEl = document.getElementById('off-r-font');
    if (saved.font && fontEl) {
      const hasOpt = Array.from(fontEl.options).some((o) => o.value === saved.font);
      if (hasOpt) fontEl.value = saved.font;
    }
    if (saved.lh && document.getElementById('off-r-lh')) {
      document.getElementById('off-r-lh').value = saved.lh;
    }
    const paper = document.getElementById('off-reader-paper');
    const shell = document.getElementById('offline-reader-box');
    const content = document.getElementById('off-ch-content');
    if (paper && saved.bg) paper.setAttribute('data-reader-bg', saved.bg);
    if (shell && saved.width) shell.style.setProperty('--reader-width', saved.width + 'px');
    if (content && saved.align) content.style.setProperty('--reader-align', saved.align);
    window.applyOfflineReaderPrefs();
    if (localStorage.getItem('omni_reader_tb_collapsed') === '1') {
      window.setOfflineToolbarCollapsed(true);
    }
  } catch(e) {}
})();

function getSavedMap() {
  try { return JSON.parse(localStorage.getItem('omni_offline_chapters') || '{}'); } catch(e) { return {}; }
}
function getOfflineQueue() {
  try {
    const q = JSON.parse(localStorage.getItem('omni_offline_view_queue') || '[]');
    return Array.isArray(q) ? q : [];
  } catch(e) { return []; }
}

function escOff(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function refreshOfflineUI() {
  const netEl = document.getElementById('offline-net-status');
  if (netEl) {
    netEl.textContent = navigator.onLine ? '🟢 Đang trực tuyến' : '🟠 Đang ngoại tuyến';
  }

  const map = getSavedMap();
  const list = Object.values(map).sort((a, b) => {
    if (a.storySlug !== b.storySlug) return String(a.storySlug).localeCompare(String(b.storySlug));
    return (a.chapterNumber || 0) - (b.chapterNumber || 0);
  });
  offSortedChapters = list;

  const cntEl = document.getElementById('offline-ch-count');
  if (cntEl) cntEl.textContent = String(list.length);

  const queue = getOfflineQueue();
  const syncBtn = document.getElementById('offline-sync-btn');
  if (syncBtn) {
    syncBtn.textContent = '🔄 Đồng bộ lượt đọc ngay (' + queue.length + ' chờ)';
    syncBtn.disabled = !navigator.onLine || queue.length === 0;
  }

  const qContainer = document.getElementById('offline-queue-list');
  if (qContainer) {
    if (queue.length === 0) {
      qContainer.innerHTML = '<p class="muted" style="margin:0;">Không có lượt đọc nào đang chờ — tất cả đã đồng bộ lên máy chủ.</p>';
    } else {
      qContainer.innerHTML = queue.map((item) => {
        const ch = map[item.chapterId];
        const title = ch ? ('Chương ' + ch.chapterNumber + (ch.title ? ': ' + ch.title : '')) : item.chapterId;
        return '<div style="padding:10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
          '<div><strong>' + escOff(title) + '</strong><div class="muted" style="font-size:0.78rem;">Đọc ' + item.dwellSeconds + 's · Cuộn ' + item.scrollPercent + '%</div></div>' +
          '<span class="pill pill-fandom">Chờ cộng +1</span>' +
        '</div>';
      }).join('');
    }
  }

  const groupsEl = document.getElementById('offline-story-groups');
  if (!groupsEl) return;
  if (list.length === 0) {
    groupsEl.innerHTML = '<p class="muted" style="margin:0;">Chưa có chương nào được tải về máy. Hãy vào trang bất kỳ bộ truyện nào và bấm <strong>📴 Tải đọc ngoại tuyến (50 chương)</strong>.</p>';
    return;
  }

  const readIds = new Set(queue.map((q) => q.chapterId));
  groupsEl.innerHTML = list.map((ch, idx) => {
    const badge = (IS_ADMIN_OFF && readIds.has(ch.id)) ? '<span class="pill pill-genre">✓ Đã ghi nhận ngoại tuyến</span>' : '';
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);">' +
      '<div style="min-width:0;flex:1;">' +
        '<div class="muted" style="font-size:0.75rem;">' + escOff(ch.storyTitle) + ' · ' + (ch.wordCount || 0) + ' từ</div>' +
        '<strong>Chương ' + ch.chapterNumber + (ch.title ? ': ' + escOff(ch.title) : '') + '</strong>' +
      '</div>' +
      badge +
      '<button type="button" class="btn btn-primary btn-sm" onclick="openOfflineChapter(' + idx + ')">Đọc</button>' +
    '</div>';
  }).join('');
}

function computeOffScrollPct() {
  const el = document.getElementById('off-ch-content');
  if (!el) return 0;
  const rect = el.getBoundingClientRect();
  const docTop = rect.top + window.scrollY;
  const totalH = Math.max(1, el.scrollHeight);
  const span = (docTop + totalH) - window.innerHeight;
  if (span <= 48) return offScrollEvents > 0 ? 100 : 0;
  if (window.scrollY <= 4 && offScrollEvents === 0) return 0;
  return Math.max(0, Math.min(100, (window.scrollY / span) * 100));
}

function maybeRecordCurrentOfflineView() {
  if (offQueuedCurrent || offCurrentIdx < 0 || !offSortedChapters[offCurrentIdx]) return;
  const ch = offSortedChapters[offCurrentIdx];
  const cfg = ch.viewConfig || DEFAULT_OFF_CFG;
  const minS = Math.max(5, Number(cfg.minReadSeconds) || 20);
  const minP = Math.max(5, Number(cfg.minScrollPercent) || 35);
  const pct = computeOffScrollPct();
  if (pct > offMaxScroll) offMaxScroll = pct;

  const statusEl = document.getElementById('off-read-status');
  if (offActiveSecs < minS || offMaxScroll < minP) {
    if (statusEl) {
      statusEl.textContent = 'Đang đọc: ' + offActiveSecs + '/' + minS + 's · Cuộn ' + Math.round(offMaxScroll) + '/' + minP + '%';
    }
    return;
  }

  offQueuedCurrent = true;
  const queue = getOfflineQueue();
  if (!queue.some((item) => item.chapterId === ch.id)) {
    queue.push({
      chapterId: ch.id,
      dwellSeconds: offActiveSecs,
      scrollPercent: Math.round(offMaxScroll),
      readAt: Math.floor(Date.now() / 1000),
      token: ch.offlineToken || ''
    });
    localStorage.setItem('omni_offline_view_queue', JSON.stringify(queue.slice(-100)));
  }
  if (typeof window.updateOmniOfflineBadge === 'function') window.updateOmniOfflineBadge();
  if (statusEl) {
    statusEl.textContent = navigator.onLine
      ? '✓ Đạt chuẩn lượt đọc — đang đồng bộ lên máy chủ...'
      : '✓ Đã lưu +1 lượt đọc ngoại tuyến vào máy (sẽ cộng bù khi có mạng)';
  }
  refreshOfflineUI();
  if (navigator.onLine && typeof window.flushOmniOfflineViews === 'function') {
    window.flushOmniOfflineViews();
  }
}

window.openOfflineChapter = function(idx) {
  if (!offSortedChapters[idx]) return;
  offCurrentIdx = idx;
  const ch = offSortedChapters[idx];
  document.getElementById('off-ch-meta').textContent = ch.storyTitle + ' · Chương ' + ch.chapterNumber + ' · ' + (ch.wordCount || 0) + ' từ';
  document.getElementById('off-ch-title').textContent = ch.title || ('Chương ' + ch.chapterNumber);
  document.getElementById('off-ch-content').innerHTML = ch.html || '<p class="muted">Không có nội dung.</p>';
  document.getElementById('offline-reader-box').style.display = 'block';
  document.getElementById('off-prev-btn').disabled = idx <= 0;
  document.getElementById('off-next-btn').disabled = idx >= offSortedChapters.length - 1;

  offActiveSecs = 0;
  offMaxScroll = 0;
  offScrollEvents = 0;
  offQueuedCurrent = false;
  window.scrollTo({ top: document.getElementById('offline-reader-box').offsetTop - 70, behavior: 'smooth' });

  if (offTimer) clearInterval(offTimer);
  offTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      offActiveSecs++;
      maybeRecordCurrentOfflineView();
    }
  }, 1000);
  maybeRecordCurrentOfflineView();
};

window.stepOfflineChapter = function(delta) {
  maybeRecordCurrentOfflineView();
  const next = offCurrentIdx + delta;
  if (next >= 0 && next < offSortedChapters.length) {
    window.openOfflineChapter(next);
  }
};

window.closeOfflineReader = function() {
  if (offTimer) { clearInterval(offTimer); offTimer = null; }
  document.getElementById('offline-reader-box').style.display = 'none';
  refreshOfflineUI();
};

window.clearAllOfflineChapters = function() {
  if (!confirm('Xóa toàn bộ các chương truyện đã tải ngoại tuyến trên trình duyệt này?')) return;
  localStorage.removeItem('omni_offline_chapters');
  window.closeOfflineReader();
};

window.manualSyncOfflineQueue = async function() {
  if (!navigator.onLine) {
    alert('Thiết bị đang tắt mạng. Lượt đọc đã được lưu an toàn và sẽ tự động đồng bộ ngay khi có mạng lại.');
    return;
  }
  if (typeof window.flushOmniOfflineViews === 'function') {
    const res = await window.flushOmniOfflineViews();
    const fb = document.getElementById('offline-sync-feedback');
    if (res && fb) {
      fb.style.display = 'inline-flex';
      fb.textContent = '✓ Đã đồng bộ bù: +' + (res.accepted || 0) + ' lượt đọc hợp lệ (' + (res.skipped || 0) + ' bỏ qua do trùng/ngưỡng).';
    }
    refreshOfflineUI();
  }
};

['scroll', 'wheel', 'touchmove', 'keydown'].forEach((evt) => {
  window.addEventListener(evt, () => {
    if (offCurrentIdx >= 0) {
      offScrollEvents++;
      maybeRecordCurrentOfflineView();
    }
    // Scrolling must not close the offline font panel either; it closes
    // only via its tab/close button or collapsing the toolbar.
  }, { passive: true });
});

window.addEventListener('online', refreshOfflineUI);
window.addEventListener('offline', refreshOfflineUI);
window.addEventListener('omni:offline-synced', (e) => {
  const fb = document.getElementById('offline-sync-feedback');
  if (IS_ADMIN_OFF && fb && e.detail && typeof e.detail.accepted !== 'undefined') {
    fb.style.display = 'inline-flex';
    fb.textContent = '✓ Đã tự động đồng bộ bù +' + (e.detail.accepted || 0) + ' lượt đọc ngoại tuyến lên máy chủ!';
  }
  refreshOfflineUI();
});

refreshOfflineUI();
(function autoOpenStoryQuery() {
  try {
    const params = new URLSearchParams(window.location.search);
    const slug = params.get('story');
    if (slug && offSortedChapters.length > 0) {
      const idx = offSortedChapters.findIndex((c) => c.storySlug === slug);
      if (idx >= 0) window.openOfflineChapter(idx);
    }
  } catch(e) {}
})();
`,
        }}
      />
    </Layout>
  );
};
