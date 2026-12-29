/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { SessionUser, StoryRow } from '../types';
import type {
  ChallengeEntryRow,
  ChallengeRow,
  ChallengeVoteEventItem,
  NewsPostRow,
} from '../lib/advanced-service';
import type { UserNominationStatus } from '../lib/nomination-service';
import { isAdminRole } from '../lib/auth';
import { renderChapterMarkdown } from '../lib/markdown';
import { Layout } from './layout';
import { formatStoryCreatorLineVi, formatWorkTypeShortVi } from '../lib/vi-labels';

export const ChallengesPage: FC<{
  user: SessionUser | null;
  unreadNotifications: number;
  challenges: ChallengeRow[];
  challengeEntries: ChallengeEntryRow[];
  recentVotes?: ChallengeVoteEventItem[];
  nominationStatus?: UserNominationStatus | null;
  userStories: StoryRow[];
  message?: string;
  error?: string;
}> = ({
  user,
  unreadNotifications,
  challenges,
  challengeEntries,
  recentVotes = [],
  nominationStatus = null,
  userStories,
  message,
  error,
}) => {
  const isAdmin = Boolean(user && isAdminRole(user.role));
  const entriesByChallenge = new Map<string, ChallengeEntryRow[]>();
  for (const ent of challengeEntries) {
    const list = entriesByChallenge.get(ent.challenge_id) || [];
    list.push(ent);
    entriesByChallenge.set(ent.challenge_id, list);
  }
  const votesByChallenge = new Map<string, ChallengeVoteEventItem[]>();
  for (const v of recentVotes) {
    const list = votesByChallenge.get(v.challenge_id) || [];
    if (list.length < 6) {
      list.push(v);
      votesByChallenge.set(v.challenge_id, list);
    }
  }

  return (
    <Layout title="Thử Thách Sáng Tác & BXH Phiếu Bầu" user={user} activePath="/challenges" unreadNotifications={unreadNotifications}>
      <div class="section-head">
        <div>
          <h2 style="margin:0;">🏆 Đấu Trường Thử Thách Sáng Tác &amp; BXH Phiếu Bầu</h2>
          <p class="muted" style="margin:4px 0 0;font-size:0.86rem;">
            Sáng tác theo đề bài độc quyền — Độc giả dùng <strong>Phiếu Đề Cử</strong> bình chọn để đẩy bài dự thi lên đỉnh BXH Thử Thách kiêm Top Đề Cử toàn trang!
          </p>
        </div>
        <span class="pill pill-fandom">{challenges.length} thử thách</span>
      </div>

      {message && (
        <div class="card" style="margin-bottom:14px;border-color:var(--success);">
          ✓ {message}
        </div>
      )}
      {error && (
        <div class="card" style="margin-bottom:14px;border-color:var(--danger);color:var(--danger);">
          ⚠ {error}
        </div>
      )}

      <section
        class="card"
        style="margin-bottom:16px;padding:13px 16px;border-color:var(--border-strong);background:radial-gradient(circle at 92% 18%, var(--glow), transparent 52%), var(--surface);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;"
      >
        <div style="flex:1;min-width:240px;">
          <strong style="display:block;color:var(--accent);font-size:0.94rem;margin-bottom:2px;">
            🎫 Phiếu Bầu
          </strong>
          <span class="muted" style="font-size:0.82rem;">
            Dùng chung <strong>Ví Phiếu Đề Cử</strong>. Mỗi phiếu bầu cho bài dự thi vừa tăng <strong>+1 phiếu trên BXH Thử Thách</strong> vừa cộng <strong>+1 đề cử cho bộ truyện</strong>!
          </span>
        </div>
        {user && nominationStatus ? (
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="pill pill-fandom" style="font-size:0.84rem;padding:5px 12px;">
              🎫 Ví của bạn: <strong id="chl-wallet-balance">{nominationStatus.balance}</strong> phiếu
            </span>
            <span class="pill" style="border-color:var(--accent-2);color:var(--accent-2);">
              📖 Hôm nay: {nominationStatus.validChaptersToday}/40 chương (+{nominationStatus.readTicketsToday}/2 phiếu)
            </span>
            <a href="/ranking?board=nominations" class="btn btn-sm">
              🏆 Xem Top Đề Cử →
            </a>
          </div>
        ) : (
          <a href="/auth" class="btn btn-primary btn-sm">
            Đăng nhập nhận +1 Phiếu Bầu ngay
          </a>
        )}
      </section>

      {message && (
        <div class="card" style="margin-bottom:14px;padding:11px 14px;border-color:var(--success);font-size:0.88rem;">
          ✓ {message}
        </div>
      )}

      {user && (
        <details class="card" style="margin-bottom:18px;padding:14px 16px;">
          <summary style="cursor:pointer;font-weight:700;font-size:0.96rem;color:var(--accent);">
            ✨ + Phát động Thử Thách / Đề Bài Sáng Tác Mới
          </summary>
          <form action="/api/challenges" method="post" class="grid" style="gap:10px;margin-top:12px;">
            <div class="grid grid-2" style="gap:10px;">
              <div>
                <label class="muted" style="font-size:0.78rem;">Tên thử thách *</label>
                <input class="input" name="title" required placeholder="VD: Đại Chiến Tiên Ma — Mở Đầu Gây Cấn..." />
              </div>
              <div>
                <label class="muted" style="font-size:0.78rem;">Hạn chót nhận bài &amp; bình chọn (tùy chọn)</label>
                <input class="input" type="date" name="deadline" />
              </div>
            </div>
            <div>
              <label class="muted" style="font-size:0.78rem;">Mô tả đề bài &amp; thể lệ *</label>
              <textarea name="prompt" rows={3} required placeholder="Mô tả đề bài, thể lệ hoặc gợi ý sáng tác..." />
            </div>
            <div>
              <button type="submit" class="btn btn-primary btn-sm">+ Phát động thử thách</button>
            </div>
          </form>
        </details>
      )}

      <div class="grid">
        {challenges.length === 0 && (
          <div class="card">
            <p class="muted" style="margin:0;">Chưa có thử thách sáng tác nào được tạo.</p>
          </div>
        )}
        {challenges.map((ch) => {
          const canManage = Boolean(user && (user.id === ch.creator_id || isAdmin));
          const entries = entriesByChallenge.get(ch.id) || [];
          const chVotes = votesByChallenge.get(ch.id) || [];
          const totalVotes =
            typeof ch.total_votes === 'number'
              ? ch.total_votes
              : entries.reduce((sum, e) => sum + (e.votes_count || 0), 0);

          return (
            <article class="card" id={`challenge-${ch.id}`} style="border-color:var(--border-strong);">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px;">
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                  <span class={`pill ${ch.is_open ? 'pill-fandom' : 'pill-warning'}`}>
                    {ch.is_open ? '🟢 Đang mở nhận bài & bình chọn' : '🏁 Đã chốt kết quả BXH'}
                  </span>
                  <span class="pill pill-genre">
                    🎫 <strong id={`chl-total-votes-${ch.id}`}>{totalVotes.toLocaleString()}</strong> phiếu bầu
                  </span>
                  <span class="pill">📚 {entries.length} tác phẩm</span>
                  {user && user.id === ch.creator_id && (
                    <span class="pill pill-character">Thử thách của bạn</span>
                  )}
                </div>
                <span class="muted" style="font-size:0.83rem;">
                  Hạn chót: <strong>{ch.deadline || 'Không giới hạn'}</strong>
                </span>
              </div>

              <h3 style="margin:4px 0 6px;font-size:1.22rem;">{ch.title}</h3>
              <p style="margin:0 0 10px;white-space:pre-line;">{ch.prompt}</p>
              <div class="muted" style="font-size:0.82rem;margin-bottom:14px;">
                Người tổ chức: <strong>{ch.creator_name || 'Ban Tổ Chức'}</strong>
              </div>

              {user && Boolean(ch.is_open) && userStories.length > 0 && (
                <form
                  action={`/api/challenges/${ch.id}/submit`}
                  method="post"
                  style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);"
                >
                  <strong style="font-size:0.82rem;color:var(--accent);">✍ Nộp bài dự thi:</strong>
                  <select name="story_id" style="max-width:260px;">
                    {userStories.map((s) => (
                      <option value={s.id}>{s.title}</option>
                    ))}
                  </select>
                  <input class="input" name="note" placeholder="Lời giới thiệu bài dự thi..." style="flex:1;min-width:160px;" />
                  <button type="submit" class="btn btn-primary btn-sm">Gửi truyện tham gia</button>
                </form>
              )}

              <div
                style="padding:12px 14px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);margin-bottom:10px;"
              >
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                  <strong style="font-size:0.95rem;color:var(--accent);">
                    🏆 Bảng Xếp Hạng Phiếu Bầu ({entries.length} tác phẩm)
                  </strong>
                  <span class="muted" style="font-size:0.78rem;">
                    {ch.is_open ? 'Xếp hạng cập nhật trực tiếp theo số Phiếu Đề Cử' : 'Bảng xếp hạng chung cuộc'}
                  </span>
                </div>

                {entries.length === 0 ? (
                  <p class="muted" style="margin:0;font-size:0.86rem;">
                    Chưa có tác phẩm nào dự thi. Hãy gửi truyện mở màn để dẫn đầu BXH ngay!
                  </p>
                ) : (
                  <div class="grid" style="gap:8px;" id={`chl-leaderboard-${ch.id}`}>
                    {entries.map((ent, idx) => {
                      const canRemoveEntry = Boolean(
                        canManage || (user && user.id === ent.submitted_by)
                      );
                      const rankBadge =
                        idx === 0 ? '🥇 #1' : idx === 1 ? '🥈 #2' : idx === 2 ? '🥉 #3' : `#${idx + 1}`;
                      const rankBorder =
                        idx === 0
                          ? 'border-color:var(--accent);box-shadow:0 0 16px var(--glow);'
                          : idx === 1
                            ? 'border-color:var(--accent-2);'
                            : '';

                      return (
                        <div
                          id={`chl-entry-${ch.id}-${ent.story_id}`}
                          data-votes={ent.votes_count || 0}
                          data-noms={ent.story_nominations_count || 0}
                          style={`padding:10px 12px;border-radius:10px;background:var(--surface);border:1px solid var(--border);${rankBorder}`}
                        >
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                            <div style="display:flex;gap:10px;align-items:center;min-width:0;flex:1;">
                              <strong
                                class={`rank-num ${idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : ''}`}
                                data-role="rank-badge"
                                style="min-width:48px;height:32px;padding:0 8px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-size:0.82rem;background:var(--surface-2);border:1px solid var(--border-strong);flex-shrink:0;"
                              >
                                {rankBadge}
                              </strong>

                              <a
                                href={`/story/${ent.story_slug}`}
                                class="story-cover-wrap"
                                style="width:44px;height:62px;flex-shrink:0;"
                              >
                                {ent.story_cover_url ? (
                                  <img src={ent.story_cover_url} alt={ent.story_title} class="story-cover" loading="lazy" />
                                ) : (
                                  <div class="story-cover" style="font-size:0.85rem;padding:4px;">
                                    <span>{ent.story_title.slice(0, 2).toUpperCase()}</span>
                                  </div>
                                )}
                              </a>

                              <div style="min-width:0;flex:1;">
                                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                                  <a href={`/story/${ent.story_slug}`} style="font-weight:700;font-size:0.96rem;">
                                    {ent.story_title}
                                  </a>
                                  {ent.story_category_name && (
                                    <span class="pill" style="font-size:0.7rem;padding:1px 7px;">
                                      {ent.story_category_name}
                                    </span>
                                  )}
                                </div>
                                <div class="muted" style="font-size:0.78rem;">
                                  ✍ {ent.author_name}
                                  {typeof ent.story_chapter_count === 'number'
                                    ? ` · 📖 ${ent.story_chapter_count} chương`
                                    : ''}
                                  {typeof ent.story_nominations_count === 'number'
                                    ? ` · 🎫 Tổng ${ent.story_nominations_count} đề cử`
                                    : ''}
                                </div>
                                {ent.note && (
                                  <div class="muted" style="font-size:0.79rem;margin-top:2px;font-style:italic;">
                                    “{ent.note}”
                                  </div>
                                )}
                              </div>
                            </div>

                            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                              <div
                                style="padding:5px 11px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border-strong);text-align:center;min-width:88px;"
                              >
                                <strong
                                  id={`chl-entry-votes-${ch.id}-${ent.story_id}`}
                                  style="display:block;color:var(--accent);font-size:1rem;line-height:1.15;"
                                >
                                  🎫 {(ent.votes_count || 0).toLocaleString()}
                                </strong>
                                <span class="muted" style="font-size:0.7rem;">phiếu thử thách</span>
                              </div>

                              {Boolean(ch.is_open) && (
                                user ? (
                                  <button
                                    type="button"
                                    class="btn btn-primary btn-sm"
                                    onclick={`var p=document.getElementById('chl-vote-box-${ch.id}-${ent.story_id}');if(p){p.style.display=p.style.display==='none'?'flex':'none';}`}
                                  >
                                    🗳 Bầu phiếu
                                  </button>
                                ) : (
                                  <a href="/auth" class="btn btn-primary btn-sm">
                                    🗳 Đăng nhập bầu
                                  </a>
                                )
                              )}

                              {canRemoveEntry && (
                                <form
                                  action={`/api/challenges/${ch.id}/entries/${ent.story_id}/remove`}
                                  method="post"
                                  style="margin:0;"
                                  onsubmit="return confirm('Gỡ tác phẩm này khỏi thử thách?')"
                                >
                                  <input type="hidden" name="redirect_to" value="/challenges" />
                                  <button
                                    type="submit"
                                    class="btn btn-sm"
                                    style="padding:4px 8px;min-height:28px;font-size:0.74rem;"
                                    title="Gỡ bài dự thi"
                                  >
                                    ✕
                                  </button>
                                </form>
                              )}
                            </div>
                          </div>

                          {user && Boolean(ch.is_open) && (
                            <div
                              id={`chl-vote-box-${ch.id}-${ent.story_id}`}
                              style="display:none;gap:6px;align-items:center;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px dashed var(--border);"
                            >
                              <span class="muted" style="font-size:0.78rem;">Số Phiếu Đề Cử:</span>
                              {[1, 2, 3, 5].map((n) => (
                                <button
                                  type="button"
                                  class="btn btn-sm"
                                  style="padding:3px 9px;font-size:0.76rem;"
                                  onclick={`var inp=document.getElementById('chl-vote-cnt-${ch.id}-${ent.story_id}');if(inp)inp.value='${n}';`}
                                >
                                  +{n}
                                </button>
                              ))}
                              <input
                                id={`chl-vote-cnt-${ch.id}-${ent.story_id}`}
                                class="input"
                                type="number"
                                min={1}
                                max={500}
                                value="1"
                                style="width:78px;height:34px;"
                              />
                              <input
                                id={`chl-vote-note-${ch.id}-${ent.story_id}`}
                                class="input"
                                type="text"
                                maxlength={200}
                                placeholder="Lời cổ vũ bài dự thi (tùy chọn)..."
                                style="flex:1;min-width:180px;height:34px;"
                              />
                              <button
                                type="button"
                                id={`chl-vote-btn-${ch.id}-${ent.story_id}`}
                                class="btn btn-primary btn-sm"
                                style="height:34px;"
                                onclick={`voteChallengeEntryClient('${ch.id}', '${ent.story_id}')`}
                              >
                                🎫 Xác nhận bầu
                              </button>
                              <span
                                id={`chl-vote-msg-${ch.id}-${ent.story_id}`}
                                style="width:100%;font-size:0.8rem;display:none;"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div
                  id={`chl-recent-votes-${ch.id}`}
                  style={`margin-top:10px;padding-top:8px;border-top:1px dashed var(--border);display:${
                    chVotes.length > 0 ? 'grid' : 'none'
                  };gap:4px;font-size:0.78rem;`}
                >
                  {chVotes.map((v) => (
                    <div class="muted">
                      🎫 <strong style="color:var(--text);">{v.user_name}</strong> vừa bầu{' '}
                      <strong style="color:var(--accent);">+{v.ticket_count} phiếu</strong> cho{' '}
                      <a href={`/story/${v.story_slug}`} style="color:var(--accent-2);font-weight:600;">
                        {v.story_title}
                      </a>
                      {v.note ? ` — “${v.note}”` : ''}
                    </div>
                  ))}
                </div>
              </div>

              {canManage && (
                <details style="border-top:1px dashed var(--border);padding-top:10px;margin-top:6px;">
                  <summary style="cursor:pointer;font-weight:600;font-size:0.85rem;color:var(--accent);">
                    ⚙ Quản lý &amp; Thiết lập thử thách này
                  </summary>
                  <div style="margin-top:10px;padding:12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
                    <form action={`/api/challenges/${ch.id}/update`} method="post" class="grid" style="gap:10px;margin-bottom:10px;">
                      <input type="hidden" name="redirect_to" value="/challenges" />
                      <div class="grid grid-3" style="gap:10px;align-items:start;">
                        <div>
                          <label class="muted" style="font-size:0.76rem;">Tên thử thách *</label>
                          <input class="input" name="title" required value={ch.title} />
                        </div>
                        <div>
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px;">
                            <label class="muted" style="font-size:0.76rem;margin-bottom:0;">Hạn chót nhận bài</label>
                            {ch.deadline && (
                              <label class="muted" style="font-size:0.73rem;display:inline-flex;align-items:center;gap:4px;margin-bottom:0;cursor:pointer;">
                                <input type="checkbox" name="clear_deadline" value="1" /> Xóa hạn
                              </label>
                            )}
                          </div>
                          <input class="input" type="date" name="deadline" value={ch.deadline || ''} />
                        </div>
                        <div>
                          <label class="muted" style="font-size:0.76rem;">Trạng thái nhận bài</label>
                          <select name="is_open">
                            <option value="1" selected={Boolean(ch.is_open)}>🟢 Đang mở nhận bài</option>
                            <option value="0" selected={!ch.is_open}>🟠 Đã đóng nhận bài</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label class="muted" style="font-size:0.76rem;">Mô tả đề bài &amp; thể lệ *</label>
                        <textarea name="prompt" rows={3} required>{ch.prompt}</textarea>
                      </div>
                      <div>
                        <button type="submit" class="btn btn-primary btn-sm">💾 Lưu thiết lập</button>
                      </div>
                    </form>

                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border);">
                      <form action={`/api/challenges/${ch.id}/toggle`} method="post" style="margin:0;">
                        <input type="hidden" name="redirect_to" value="/challenges" />
                        <button type="submit" class="btn btn-sm">
                          {ch.is_open ? '⏸ Đóng nhận bài nhanh' : '▶ Mở nhận bài lại'}
                        </button>
                      </form>
                      <form
                        action={`/api/challenges/${ch.id}/delete`}
                        method="post"
                        style="margin:0;"
                        onsubmit="return confirm('XÓA VĨNH VIỄN thử thách này cùng toàn bộ danh sách bài tham gia?')"
                      >
                        <input type="hidden" name="redirect_to" value="/challenges" />
                        <button type="submit" class="btn btn-danger btn-sm">🗑 Xóa thử thách</button>
                      </form>
                    </div>
                  </div>
                </details>
              )}
            </article>
          );
        })}
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
function escChlHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

window.voteChallengeEntryClient = async function(challengeId, storyId) {
  var btn = document.getElementById('chl-vote-btn-' + challengeId + '-' + storyId);
  var cntInp = document.getElementById('chl-vote-cnt-' + challengeId + '-' + storyId);
  var noteInp = document.getElementById('chl-vote-note-' + challengeId + '-' + storyId);
  var msgEl = document.getElementById('chl-vote-msg-' + challengeId + '-' + storyId);
  var count = Math.max(1, Math.floor(Number(cntInp ? cntInp.value : 1) || 1));
  var note = noteInp ? String(noteInp.value || '').trim() : '';

  if (btn) btn.disabled = true;
  if (msgEl) {
    msgEl.style.display = 'block';
    msgEl.style.color = 'var(--muted)';
    msgEl.textContent = '⏳ Đang gửi Phiếu Đề Cử bình chọn...';
  }

  try {
    var res = await fetch('/api/challenges/' + encodeURIComponent(challengeId) + '/entries/' + encodeURIComponent(storyId) + '/vote', {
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
        msgEl.textContent = '⚠ ' + (data.error || 'Không thể gửi phiếu bầu.');
      }
      return;
    }

    var balEl = document.getElementById('chl-wallet-balance');
    if (balEl && typeof data.balance === 'number') balEl.textContent = String(data.balance);
    var totalEl = document.getElementById('chl-total-votes-' + challengeId);
    if (totalEl && typeof data.challengeTotalVotes === 'number') {
      totalEl.textContent = Number(data.challengeTotalVotes).toLocaleString();
    }
    var entryVoteEl = document.getElementById('chl-entry-votes-' + challengeId + '-' + storyId);
    if (entryVoteEl && typeof data.entryVotesCount === 'number') {
      entryVoteEl.textContent = '🎫 ' + Number(data.entryVotesCount).toLocaleString();
    }
    var rowEl = document.getElementById('chl-entry-' + challengeId + '-' + storyId);
    if (rowEl) {
      rowEl.setAttribute('data-votes', String(data.entryVotesCount || 0));
      rowEl.setAttribute('data-noms', String(data.storyNominationsCount || 0));
    }

    // Re-sort leaderboard rows in-place and refresh 🥇/🥈/🥉 rank badges
    var boardEl = document.getElementById('chl-leaderboard-' + challengeId);
    if (boardEl) {
      var rows = Array.prototype.slice.call(boardEl.children);
      rows.sort(function(a, b) {
        var va = Number(a.getAttribute('data-votes')) || 0;
        var vb = Number(b.getAttribute('data-votes')) || 0;
        if (vb !== va) return vb - va;
        return (Number(b.getAttribute('data-noms')) || 0) - (Number(a.getAttribute('data-noms')) || 0);
      });
      rows.forEach(function(r, idx) {
        boardEl.appendChild(r);
        var badge = r.querySelector('[data-role="rank-badge"]');
        if (badge) {
          badge.textContent = idx === 0 ? '🥇 #1' : idx === 1 ? '🥈 #2' : idx === 2 ? '🥉 #3' : ('#' + (idx + 1));
          badge.classList.toggle('rank-1', idx === 0);
          badge.classList.toggle('rank-2', idx === 1);
          badge.classList.toggle('rank-3', idx === 2);
        }
        r.style.borderColor = idx === 0 ? 'var(--accent)' : idx === 1 ? 'var(--accent-2)' : 'var(--border)';
        r.style.boxShadow = idx === 0 ? '0 0 16px var(--glow)' : '';
      });
    }

    var recentEl = document.getElementById('chl-recent-votes-' + challengeId);
    if (recentEl && Array.isArray(data.recentVotes) && data.recentVotes.length > 0) {
      recentEl.style.display = 'grid';
      recentEl.innerHTML = data.recentVotes.slice(0, 6).map(function(v) {
        var nHtml = v.note ? (' — “' + escChlHtml(v.note) + '”') : '';
        return '<div class="muted">🎫 <strong style="color:var(--text);">' + escChlHtml(v.user_name) + '</strong> vừa bầu <strong style="color:var(--accent);">+' + Number(v.ticket_count || 1) + ' phiếu</strong> cho <a href="/story/' + escChlHtml(v.story_slug) + '" style="color:var(--accent-2);font-weight:600;">' + escChlHtml(v.story_title) + '</a>' + nHtml + '</div>';
      }).join('');
    }

    if (noteInp) noteInp.value = '';
    if (msgEl) {
      msgEl.style.color = 'var(--success)';
      msgEl.textContent = '✓ ' + (data.message || ('Đã bầu +' + count + ' Phiếu Đề Cử thành công!'));
    }
  } catch (e) {
    if (msgEl) {
      msgEl.style.color = 'var(--danger)';
      msgEl.textContent = '⚠ Lỗi kết nối khi gửi phiếu bầu.';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
};
`,
        }}
      />
    </Layout>
  );
};

export const NewsPage: FC<{
  user: SessionUser | null;
  unreadNotifications: number;
  posts: NewsPostRow[];
}> = ({ user, unreadNotifications, posts }) => (
  <Layout title="Tin Tức & Thông Báo" user={user} activePath="/news" unreadNotifications={unreadNotifications}>
    <div class="section-head">
      <h2>Tin Tức &amp; Thông Báo</h2>
      <span class="muted">{posts.length} bài viết</span>
    </div>

    <div class="grid">
      {posts.map((p) => (
        <article class="card">
          <div class="muted" style="font-size:0.82rem;margin-bottom:6px;">
            Đăng bởi <strong>{p.author_name}</strong> · {p.created_at}
          </div>
          <h2 style="margin:0 0 10px;">{p.title}</h2>
          <div dangerouslySetInnerHTML={{ __html: renderChapterMarkdown(p.body_md) }} />
        </article>
      ))}
    </div>
  </Layout>
);

function formatReadDuration(seconds?: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s} giây`;
  const mins = Math.floor(s / 60);
  if (mins < 60) return `${mins} phút`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}g ${remMins}p` : `${hours} giờ`;
}

export const AuthorAnalyticsPage: FC<{
  user: SessionUser;
  unreadNotifications: number;
  summary: {
    story_count: number;
    chapter_count: number;
    word_count: number;
    total_views: number;
    total_read_seconds: number;
    total_words_read: number;
    total_kudos: number;
    total_bookmarks: number;
    total_follows: number;
    total_comments: number;
  };
  stories: StoryRow[];
  period?: any;
}> = ({ user, unreadNotifications, summary, stories, period }) => (
  <Layout title="Thống Kê Tác Giả" user={user} activePath="/analytics" unreadNotifications={unreadNotifications}>
    <div class="section-head">
      <h2>Thống Kê &amp; Hiệu Suất Tác Giả</h2>
      <a href="/studio" class="btn btn-sm">← Quay lại Phòng Sáng Tác</a>
    </div>

    {period && (
      <section class="card" style="margin-bottom:16px;">
        <div class="section-head" style="margin:0 0 10px;">
          <h3 style="margin:0;">Hiệu suất theo khoảng ngày</h3>
          <a class="btn btn-sm" href={`/api/analytics/export?from=${period.range.from}&to=${period.range.to}`}>⬇ Xuất CSV</a>
        </div>
        <form method="get" action="/analytics" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <input class="input" type="date" name="from" value={period.range.from} aria-label="Từ ngày" />
          <input class="input" type="date" name="to" value={period.range.to} aria-label="Đến ngày" />
          <button class="btn btn-primary btn-sm" type="submit">Xem kỳ</button>
          <span class="muted" style="align-self:center;font-size:0.82rem;">So với {period.range.prevFrom} → {period.range.prevTo}</span>
        </form>
        <div class="admin-kpi-grid">
          {period.metrics.map((m: any) => (
            <div class="admin-kpi-card">
              <span class="admin-kpi-label">{m.label}</span>
              <span class="admin-kpi-val">{Number(m.current).toLocaleString()}</span>
              <span class="muted" style="font-size:0.76rem;">{m.change >= 0 ? '+' : ''}{Number(m.change).toLocaleString()} so kỳ trước</span>
            </div>
          ))}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
          {period.byWorkType.map((row: any) => (
            <span class="pill">
              {row.work_type}: {row.story_count} truyện · {Number(row.chapter_count).toLocaleString()} chương · {Number(row.word_count).toLocaleString()} từ trong tác phẩm
            </span>
          ))}
        </div>
        <p class="muted" style="font-size:0.8rem;margin-bottom:0;">Số từ của truyện dịch/convert được ghi là “từ trong tác phẩm”, không tính thành thành tích sáng tác.</p>
      </section>
    )}

    <div class="admin-kpi-grid" style="margin-bottom:20px;">
      <div class="card">
        <div class="muted">{isAdminRole(user.role) ? 'Tổng lượt đọc hợp lệ' : 'Tổng lượt đọc'}</div>
        <div style="font-size:1.7rem;font-weight:800;">{summary.total_views.toLocaleString()}</div>
      </div>
      <div class="card">
        <div class="muted">Tổng thời gian đọc thực</div>
        <div style="font-size:1.7rem;font-weight:800;">{formatReadDuration(summary.total_read_seconds)}</div>
        <div class="muted" style="font-size:0.78rem;">{summary.total_words_read.toLocaleString()} chữ đã đọc</div>
      </div>
      <div class="card">
        <div class="muted">Tổng Yêu Thích</div>
        <div style="font-size:1.7rem;font-weight:800;">{summary.total_kudos.toLocaleString()}</div>
      </div>
      <div class="card">
        <div class="muted">Theo dõi & Tủ sách</div>
        <div style="font-size:1.7rem;font-weight:800;">
          {summary.total_follows} / {summary.total_bookmarks}
        </div>
        <div class="muted" style="font-size:0.78rem;">{summary.word_count.toLocaleString()} từ trong tác phẩm</div>
      </div>
    </div>

    <section class="card">
      <h3 style="margin-top:0;">Chi tiết hiệu suất từng tác phẩm</h3>
      <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Tác phẩm</th>
            <th>Chương</th>
            <th>Số từ</th>
            <th>Lượt đọc</th>
            <th>Thời gian đọc</th>
            <th>Chữ đã đọc</th>
            <th>Yêu thích</th>
            <th>Theo dõi</th>
            <th>Bình luận</th>
            <th>Đánh giá</th>
            <th>Quản lý</th>
          </tr>
        </thead>
        <tbody>
          {stories.map((s) => (
            <tr>
              <td>
                <a href={`/story/${s.slug}`} style="font-weight:600;">{s.title}</a>
                <div class="muted" style="font-size:0.76rem;margin-top:2px;">
                  {formatWorkTypeShortVi(s.work_type)} · {formatStoryCreatorLineVi(s)}
                </div>
              </td>
              <td>{s.chapter_count}</td>
              <td>{s.word_count.toLocaleString()}</td>
              <td>{s.views}</td>
              <td>{formatReadDuration(s.total_read_seconds)}</td>
              <td>{(s.total_words_read || 0).toLocaleString()}</td>
              <td>{s.kudos_count}</td>
              <td>{s.follows_count}</td>
              <td>{s.comments_count}</td>
              <td>★ {s.rating_avg ? s.rating_avg.toFixed(1) : '—'}</td>
              <td>
                <a href={`/studio/story/${s.id}`} class="btn btn-sm">⚙ Sửa</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  </Layout>
);

export const ContentGatePage: FC<{
  user: SessionUser | null;
  story: StoryRow;
  chapterId: string;
  chapterNumber: number;
  gateType: 'age' | 'password' | 'vip';
  redirectTo: string;
  error?: string;
}> = ({ user, story, chapterId, chapterNumber, gateType, redirectTo, error }) => (
  <Layout title={`Xác nhận truy cập — ${story.title}`} user={user}>
    <div style="max-width:540px;margin:40px auto;">
      <section class="card">
        {gateType === 'age' && (
          <>
            <span class="pill pill-rating-E" style="margin-bottom:10px;">Cảnh báo độ tuổi ({story.rating})</span>
            <h2 style="margin:6px 0 8px;">Nội dung dành cho độc giả trưởng thành (18+)</h2>
            <p class="muted">
              Tác phẩm <strong>{story.title}</strong> được gắn nhãn <strong>{story.rating}</strong>. Bạn xác nhận đã đủ tuổi theo quy định để tiếp tục đọc?
            </p>
            <form action="/api/age-gate/accept" method="post" style="display:flex;gap:10px;flex-wrap:wrap;">
              <input type="hidden" name="redirect_to" value={redirectTo} />
              <button type="submit" class="btn btn-primary">Tôi xác nhận đủ tuổi — Tiếp tục đọc</button>
              <a href={`/story/${story.slug}`} class="btn">Quay lại</a>
            </form>
          </>
        )}

        {gateType === 'password' && (
          <>
            <span class="pill pill-warning" style="margin-bottom:10px;">🔒 Chương bảo vệ bằng mật khẩu</span>
            <h2 style="margin:6px 0 8px;">Nhập mật khẩu để mở Chương {chapterNumber}</h2>
            {error && (
              <div style="padding:8px 12px;border-radius:8px;background:rgba(239,68,68,0.16);border:1px solid var(--danger);margin-bottom:10px;">
                {error}
              </div>
            )}
            <form action={`/api/chapters/${chapterId}/unlock`} method="post" class="grid" style="gap:10px;">
              <input type="hidden" name="redirect_to" value={redirectTo} />
              <input class="input" type="password" name="password" required placeholder="Nhập mật khẩu chương..." />
              <div style="display:flex;gap:10px;flex-wrap:wrap;">
                <button type="submit" class="btn btn-primary">Mở khóa chương</button>
                <a href={`/story/${story.slug}`} class="btn">Quay lại</a>
              </div>
            </form>
          </>
        )}

        {gateType === 'vip' && (
          <>
            <span class="pill pill-fandom" style="margin-bottom:10px;">⭐ Chương Dành Cho Thành Viên</span>
            <h2 style="margin:6px 0 8px;">Đăng nhập để đọc Chương {chapterNumber}</h2>
            <p class="muted">
              Chương này được tác giả đánh dấu dành riêng cho thành viên đã đăng nhập.
            </p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <a href="/auth" class="btn btn-primary">Đăng nhập ngay</a>
              <a href={`/story/${story.slug}`} class="btn">Quay lại</a>
            </div>
          </>
        )}
      </section>
    </div>
  </Layout>
);
