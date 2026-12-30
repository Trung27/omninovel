/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { SessionUser } from '../types';
import { Layout } from './layout';
import {
  PAYOUT_AGREEMENT_VERSION,
  hasAcceptedAgreement,
  hasReceivingChannel,
  maskAccount,
  type AuthorPayoutSummary,
  type PayoutAdminData,
  type PayoutItemRow,
  type PayoutProfile,
  type PayoutSettings,
} from '../lib/payout-service';

const vnd = (n: unknown) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;
const dt = (s: unknown) => String(s || '').slice(0, 16).replace('T', ' ');

function ledgerStatusLabel(status: string): string {
  if (status === 'paid') return '✅ Đã chi';
  if (status === 'in_batch') return '🧾 Trong đợt chi';
  if (status === 'pool') return '👑 Quỹ VIP';
  return '⏳ Chờ chi';
}

function ledgerSourceLabel(source: string): string {
  if (source === 'vip_allocation') return '👑 Phân bổ quỹ VIP';
  if (source === 'vip_pool') return '👑 Quỹ VIP';
  return '🪙 Mở khóa xu';
}

// ---------------------------------------------------------------------------
// Author view: /studio/payout
// ---------------------------------------------------------------------------

export const AuthorPayoutPage: FC<{
  user: SessionUser;
  unreadNotifications?: number;
  settings: PayoutSettings;
  profile: PayoutProfile | null;
  summary: AuthorPayoutSummary;
  items: PayoutItemRow[];
  revenueRows: Array<Record<string, unknown>>;
  message?: string;
  error?: string;
}> = ({ user, unreadNotifications = 0, settings, profile, summary, items, revenueRows, message, error }) => {
  const accepted = hasAcceptedAgreement(profile);
  const hasChannel = hasReceivingChannel(profile);
  return (
    <Layout title="Doanh Thu & Chi Trả Tác Giả" user={user} activePath="/studio" unreadNotifications={unreadNotifications}>
      <div class="section-head">
        <h2>💰 Doanh Thu &amp; Chi Trả Tác Giả</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <a href="/studio" class="btn btn-sm">✍ Phòng Sáng Tác</a>
          <a href="/analytics" class="btn btn-sm">📊 Thống Kê</a>
        </div>
      </div>

      {message && <div class="card" style="margin-bottom:16px;border-color:var(--success);">✓ {message}</div>}
      {error && <div class="card" style="margin-bottom:16px;border-color:var(--danger);">⚠ {error}</div>}

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
        <span class="pill">⏳ Chờ chi: {vnd(summary.pendingVnd)}</span>
        <span class="pill">🧾 Đang trong đợt chi: {vnd(summary.inBatchVnd)}</span>
        <span class="pill">✅ Đã nhận: {vnd(summary.paidVnd)}</span>
        <span class={summary.meetsThreshold ? 'pill pill-genre' : 'pill pill-warning'}>
          {summary.meetsThreshold
            ? `Đã đạt ngưỡng chi ${vnd(settings.payout_min_vnd)}`
            : `Chưa đạt ngưỡng chi ${vnd(settings.payout_min_vnd)} — cộng dồn kỳ sau`}
        </span>
      </div>
      <p class="muted" style="line-height:1.7;">
        Doanh thu chỉ tính từ <strong>truyện sáng tác gốc độc quyền</strong>: tác giả nhận{' '}
        <strong>{settings.author_share_percent}%</strong> tiền mở khóa chương bằng xu và phần phân bổ từ quỹ{' '}
        <strong>{settings.vip_pool_share_percent}%</strong> tiền VIP. Chi trả thủ công qua chuyển khoản/MoMo
        vào khoảng <strong>ngày {settings.payout_day} hằng tháng</strong> khi số chờ chi đạt{' '}
        {vnd(settings.payout_min_vnd)} trở lên.
      </p>

      <div class="grid grid-2" style="align-items:start;">
        <section class="card">
          <h3 style="margin-top:0;">🏦 Thông tin nhận tiền</h3>
          {hasChannel ? (
            <p class="muted" style="line-height:1.8;">
              {profile?.bank_account && (
                <>
                  Ngân hàng: <strong>{profile.bank_name}</strong> · {maskAccount(profile.bank_account)} ·{' '}
                  {profile.bank_holder}
                  <br />
                </>
              )}
              {profile?.momo_phone && (
                <>
                  MoMo: {maskAccount(profile.momo_phone)}
                  {profile.momo_holder ? ` · ${profile.momo_holder}` : ''}
                </>
              )}
            </p>
          ) : (
            <p class="muted">Bạn chưa có thông tin nhận tiền. Hãy nhập ít nhất một kênh bên dưới để được đưa vào đợt chi.</p>
          )}
          <form action="/api/studio/payout/profile" method="post" class="grid" style="gap:10px;">
            <div>
              <label class="muted">Tên ngân hàng</label>
              <input class="input" name="bank_name" value={profile?.bank_name || ''} placeholder="Ví dụ: KienlongBank, Vietcombank..." maxlength={80} />
            </div>
            <div>
              <label class="muted">Số tài khoản {profile?.bank_account ? `(đang lưu ${maskAccount(profile.bank_account)} — để trống nếu không đổi)` : ''}</label>
              <input class="input" name="bank_account" inputmode="numeric" autocomplete="off" placeholder="Nhập số tài khoản mới nếu muốn thay đổi" maxlength={30} />
            </div>
            <div>
              <label class="muted">Tên chủ tài khoản</label>
              <input class="input" name="bank_holder" value={profile?.bank_holder || ''} placeholder="Tên in trên tài khoản" maxlength={80} />
            </div>
            <div>
              <label class="muted">Số MoMo (tùy chọn) {profile?.momo_phone ? `(đang lưu ${maskAccount(profile.momo_phone)} — để trống nếu không đổi)` : ''}</label>
              <input class="input" name="momo_phone" inputmode="tel" autocomplete="off" placeholder="0xxxxxxxxx" maxlength={15} />
            </div>
            <div>
              <label class="muted">Tên chủ ví MoMo (tùy chọn)</label>
              <input class="input" name="momo_holder" value={profile?.momo_holder || ''} maxlength={80} />
            </div>
            <div style="display:flex;gap:14px;flex-wrap:wrap;">
              <label class="muted" style="font-size:0.85rem;">
                <input type="checkbox" name="clear_bank" value="1" /> Xóa kênh ngân hàng
              </label>
              <label class="muted" style="font-size:0.85rem;">
                <input type="checkbox" name="clear_momo" value="1" /> Xóa kênh MoMo
              </label>
            </div>
            <button type="submit" class="btn btn-primary">💾 Lưu thông tin nhận tiền</button>
            <p class="muted" style="font-size:0.82rem;line-height:1.6;margin:0;">
              Thông tin này chỉ bạn và quản trị viên trong màn hình chi trả mới xem được; số tài khoản hiển thị
              che một phần. Hãy kiểm tra kỹ trước khi lưu — chuyển nhầm số tài khoản rất khó thu hồi.
            </p>
          </form>
        </section>

        <section class="card">
          <h3 style="margin-top:0;">📜 Thỏa thuận tác giả</h3>
          <div class="muted" style="line-height:1.75;font-size:0.92rem;">
            <p style="margin-top:0;">
              Phiên bản {PAYOUT_AGREEMENT_VERSION}. Khi đồng ý, bạn xác nhận:
            </p>
            <ul style="margin:0;padding-left:18px;">
              <li>Truyện nhận doanh thu là sáng tác gốc của chính bạn, bạn có quyền đăng và nhận tiền từ truyện đó; nếu vi phạm bản quyền, truyện có thể bị gỡ và doanh thu liên quan bị giữ lại.</li>
              <li>Tỷ lệ chia hiện hành: <strong>{settings.author_share_percent}%</strong> tiền mở khóa chương bằng xu; quỹ tác giả từ tiền VIP là <strong>{settings.vip_pool_share_percent}%</strong>, phân bổ theo kỳ. Tỷ lệ có thể được điều chỉnh và thông báo trước khi áp dụng cho kỳ mới.</li>
              <li>Ngưỡng chi tối thiểu <strong>{vnd(settings.payout_min_vnd)}</strong>, chi hằng tháng vào khoảng ngày {settings.payout_day} qua chuyển khoản ngân hàng hoặc MoMo theo thông tin bạn cung cấp; chưa đủ ngưỡng sẽ cộng dồn kỳ sau.</li>
              <li>Doanh thu phát sinh từ giao dịch hoàn tiền, gian lận hoặc mở khóa bất thường có thể bị trừ lại vào kỳ chi tiếp theo.</li>
              <li>Thuế thu nhập cá nhân (nếu phát sinh) sẽ được xử lý theo quy định pháp luật hiện hành; hai bên phối hợp cung cấp thông tin khi cơ quan thuế yêu cầu.</li>
            </ul>
          </div>
          {accepted ? (
            <p style="margin-bottom:0;">
              <span class="pill pill-genre">✅ Đã đồng ý phiên bản {profile?.agreement_version} lúc {dt(profile?.agreement_accepted_at)}</span>
            </p>
          ) : (
            <form action="/api/studio/payout/agreement" method="post" class="grid" style="gap:10px;margin-top:12px;">
              <label style="display:flex;gap:8px;align-items:flex-start;line-height:1.6;">
                <input type="checkbox" name="agree" value="1" required style="margin-top:4px;" />
                <span>Tôi đã đọc và đồng ý thỏa thuận tác giả phiên bản {PAYOUT_AGREEMENT_VERSION}.</span>
              </label>
              <button type="submit" class="btn btn-primary">Đồng ý thỏa thuận</button>
              <p class="muted" style="font-size:0.82rem;margin:0;">
                Chưa đồng ý thì doanh thu vẫn được ghi sổ, nhưng chưa được đưa vào đợt chi.
              </p>
            </form>
          )}
        </section>
      </div>

      <section class="card" style="margin-top:16px;">
        <h3 style="margin-top:0;">🧾 Lịch sử đợt chi của bạn</h3>
        {items.length > 0 ? (
          <div style="overflow-x:auto;">
            <table class="table" style="min-width:640px;">
              <thead>
                <tr><th>Kỳ</th><th>Số tiền</th><th>Trạng thái</th><th>Phương thức</th><th>Mã giao dịch</th><th>Ngày chi</th></tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr>
                    <td>{i.period_label}</td>
                    <td>{vnd(i.amount_vnd)}</td>
                    <td>{i.status === 'paid' ? '✅ Đã chi' : i.status === 'cancelled' ? 'Đã hủy đợt' : '⏳ Chờ chi'}</td>
                    <td>{i.method === 'momo' ? 'MoMo' : i.method === 'bank' ? 'Chuyển khoản' : '—'}</td>
                    <td>{i.txn_ref || '—'}</td>
                    <td>{i.paid_date || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p class="muted">Chưa có đợt chi nào. Khi doanh thu chờ chi đạt ngưỡng và bạn đã đủ thông tin nhận tiền + thỏa thuận, khoản chi sẽ xuất hiện ở đây.</p>
        )}
      </section>

      <section class="card" style="margin-top:16px;">
        <h3 style="margin-top:0;">📒 Sổ doanh thu gần đây</h3>
        {revenueRows.length > 0 ? (
          <div style="overflow-x:auto;">
            <table class="table" style="min-width:640px;">
              <thead>
                <tr><th>Nguồn</th><th>Truyện</th><th>Doanh thu gốc</th><th>Tỷ lệ</th><th>Phần của bạn</th><th>Trạng thái</th><th>Lúc</th></tr>
              </thead>
              <tbody>
                {revenueRows.map((r) => (
                  <tr>
                    <td>{ledgerSourceLabel(String(r.source || ''))}</td>
                    <td>{String(r.story_title || '—')}</td>
                    <td>{vnd(r.gross_vnd)}</td>
                    <td>{String(r.share_percent)}%</td>
                    <td>{vnd(r.author_amount_vnd)}</td>
                    <td>{ledgerStatusLabel(String(r.status || ''))}</td>
                    <td>{dt(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p class="muted">Chưa có doanh thu nào được ghi sổ.</p>
        )}
      </section>
    </Layout>
  );
};

// ---------------------------------------------------------------------------
// Admin section: rendered inside /admin (anchor #author-payout)
// ---------------------------------------------------------------------------

export const AdminPayoutSection: FC<{ data: PayoutAdminData }> = ({ data }) => {
  const { settings, eligibility, batches, itemsByBatch, profilesByAuthor, pool } = data;
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date();
  const defaultPeriod = `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  return (
    <details class="admin-acc" id="author-payout">
      <summary>
        <span class="admin-acc-title">💸 Chi Trả Tác Giả</span>
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class="pill pill-genre">
            Quỹ VIP còn phân bổ được {vnd(pool.availableVnd)} · ngưỡng chi {vnd(settings.payout_min_vnd)}
          </span>
          <span class="admin-acc-arrow">▾</span>
        </span>
      </summary>
      <div class="admin-acc-body">
        <p class="muted" style="line-height:1.7;margin-top:0;">
          Hệ thống <strong>không tự chuyển tiền</strong>: tạo đợt chi để gom khoản chờ của tác giả đủ điều kiện,
          xuất CSV hoặc bấm “Xem đầy đủ” để lấy thông tin nhận tiền, chuyển khoản/MoMo thủ công rồi đánh dấu đã
          chi kèm mã giao dịch. Khoản đã chi bị khóa cứng, không sửa/xóa. Mọi lần xem thông tin nhận tiền đầy đủ
          đều ghi nhật ký kiểm toán.
        </p>

        <form action="/api/admin/payout/settings" method="post" class="grid" style="gap:12px;margin-bottom:20px;">
          <strong>Cấu hình chi trả</strong>
          <div class="grid grid-3" style="gap:10px;align-items:start;">
            <div>
              <label class="muted" style="font-size:0.8rem;">Ngưỡng chi tối thiểu (VND)</label>
              <input class="input" name="payout_min_vnd" type="number" min="1000" step="1000" value={settings.payout_min_vnd} />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Ngày chi hằng tháng (1–28, chỉ để nhắc)</label>
              <input class="input" name="payout_day" type="number" min="1" max="28" value={settings.payout_day} />
            </div>
            <div class="muted" style="font-size:0.85rem;line-height:1.6;">
              Tỷ lệ chia hiện hành: tác giả {settings.author_share_percent}% mở khóa xu · quỹ VIP{' '}
              {settings.vip_pool_share_percent}% (đổi ở khối Xu &amp; Doanh Thu phía trên).
            </div>
          </div>
          <div><button type="submit" class="btn btn-primary">💾 Lưu cấu hình chi trả</button></div>
        </form>

        <strong>Tác giả đang có doanh thu chờ chi</strong>
        {eligibility.length > 0 ? (
          <div style="overflow-x:auto;margin:10px 0 20px;">
            <table class="table" style="min-width:760px;">
              <thead>
                <tr><th>Tác giả</th><th>Chờ chi</th><th>Thông tin nhận tiền</th><th>Thỏa thuận</th><th>Đủ điều kiện?</th></tr>
              </thead>
              <tbody>
                {eligibility.map((r) => {
                  const p = profilesByAuthor[r.author_id];
                  return (
                    <tr>
                      <td>{r.display_name || r.username || r.author_id}{r.username ? ` · @${r.username}` : ''}</td>
                      <td>{vnd(r.pending_vnd)} ({r.pending_count} khoản)</td>
                      <td>
                        {p?.bank_account
                          ? `${p.bank_name} ${maskAccount(p.bank_account)}`
                          : p?.momo_phone
                            ? `MoMo ${maskAccount(p.momo_phone)}`
                            : '— chưa có —'}
                      </td>
                      <td>{r.hasAgreement ? '✅ Đã đồng ý' : 'Chưa đồng ý'}</td>
                      <td>
                        {r.eligible ? (
                          <span class="pill pill-genre">Đủ điều kiện</span>
                        ) : (
                          <span class="muted" style="font-size:0.85rem;">{r.reasons.join('; ')}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p class="muted">Chưa có tác giả nào có doanh thu chờ chi.</p>
        )}

        <form action="/api/admin/payout/batches" method="post" class="grid" style="gap:12px;margin-bottom:20px;">
          <strong>Tạo đợt chi trả</strong>
          <div class="grid grid-3" style="gap:10px;align-items:start;">
            <div>
              <label class="muted" style="font-size:0.8rem;">Kỳ chi (MM/YYYY)</label>
              <input class="input" name="period_label" value={defaultPeriod} maxlength={40} required />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Ghi chú đợt (tùy chọn)</label>
              <input class="input" name="note" maxlength={500} />
            </div>
            <div class="muted" style="font-size:0.85rem;line-height:1.6;">
              Chỉ gom tác giả đủ ngưỡng + có thông tin nhận tiền + đã đồng ý thỏa thuận. Tạo đợt hai lần không
              nhân đôi tiền; tác giả chưa đủ điều kiện cộng dồn kỳ sau.
            </div>
          </div>
          <div><button type="submit" class="btn btn-primary">🧾 Tạo đợt chi</button></div>
        </form>

        <form action="/api/admin/payout/vip-pool/allocate" method="post" class="grid" style="gap:12px;margin-bottom:20px;">
          <strong>Phân bổ quỹ VIP cho tác giả</strong>
          <p class="muted" style="margin:0;line-height:1.6;">
            Quỹ VIP tổng {vnd(pool.poolTotalVnd)} · đã phân bổ {vnd(pool.allocatedVnd)} · còn{' '}
            <strong>{vnd(pool.availableVnd)}</strong>. Phân bổ tạo khoản chờ chi cho tác giả, tổng phân bổ không
            vượt quỹ còn lại.
          </p>
          <div class="grid grid-3" style="gap:10px;align-items:start;">
            <div>
              <label class="muted" style="font-size:0.8rem;">Tác giả (chủ truyện gốc độc quyền)</label>
              <select name="author_id" class="input" required>
                <option value="">— Chọn tác giả —</option>
                {data.exclusiveAuthors.map((a) => (
                  <option value={a.id}>{a.display_name || a.username} (@{a.username})</option>
                ))}
              </select>
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Truyện (tùy chọn)</label>
              <select name="story_id" class="input">
                <option value="">— Không gắn truyện —</option>
                {data.exclusiveStories.map((s) => (
                  <option value={s.id}>{s.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Số tiền phân bổ (VND)</label>
              <input class="input" name="amount_vnd" type="number" min="1" step="1000" required />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Kỳ</label>
              <input class="input" name="period_label" value={defaultPeriod} maxlength={40} />
            </div>
            <div>
              <label class="muted" style="font-size:0.8rem;">Lý do / ghi chú</label>
              <input class="input" name="note" maxlength={500} placeholder="Ví dụ: chia quỹ VIP theo lượt đọc sớm tháng này" />
            </div>
          </div>
          <div><button type="submit" class="btn btn-primary">👑 Phân bổ quỹ VIP</button></div>
          {data.recentAllocations.length > 0 && (
            <div style="overflow-x:auto;">
              <table class="table" style="min-width:640px;">
                <thead><tr><th>Tác giả</th><th>Truyện</th><th>Số tiền</th><th>Kỳ</th><th>Ghi chú</th><th>Lúc</th></tr></thead>
                <tbody>
                  {data.recentAllocations.map((a) => (
                    <tr>
                      <td>@{String(a.author_username || '')}</td>
                      <td>{String(a.story_title || '—')}</td>
                      <td>{vnd(a.amount_vnd)}</td>
                      <td>{String(a.period_label || '')}</td>
                      <td>{String(a.note || '')}</td>
                      <td>{dt(a.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </form>

        <strong>Các đợt chi gần đây</strong>
        {batches.length > 0 ? (
          batches.map((b) => (
            <div style="border:1px solid var(--border);border-radius:12px;padding:14px;margin-top:12px;">
              <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
                <div>
                  <strong>Đợt kỳ {b.period_label}</strong>{' '}
                  <span class="pill">
                    {b.status === 'completed' ? '✅ Hoàn thành' : b.status === 'cancelled' ? 'Đã hủy' : '🧾 Đang mở'}
                  </span>{' '}
                  <span class="muted" style="font-size:0.88rem;">
                    {b.paid_count}/{b.item_count} tác giả đã chi · tổng {vnd(b.total_vnd)} · đã chi {vnd(b.paid_vnd)} · tạo {dt(b.created_at)} bởi {b.created_by}
                    {b.note ? ` · ${b.note}` : ''}
                  </span>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <a href={`/api/admin/payout/batches/${b.id}/csv`} class="btn btn-sm">⬇ Xuất CSV</a>
                  {b.status === 'open' && Number(b.paid_count) === 0 && (
                    <form action={`/api/admin/payout/batches/${b.id}/cancel`} method="post" style="margin:0;">
                      <button type="submit" class="btn btn-sm">Hủy đợt (trả khoản về chờ chi)</button>
                    </form>
                  )}
                </div>
              </div>
              <div style="display:grid;gap:10px;margin-top:12px;">
                {(itemsByBatch[b.id] || []).map((item) => {
                  const p = profilesByAuthor[item.author_id];
                  return (
                    <div style="border:1px solid var(--border);border-radius:10px;padding:12px;">
                      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
                        <div>
                          <strong>{item.display_name || item.username || item.author_id}</strong>
                          {item.username ? ` · @${item.username}` : ''} — <strong>{vnd(item.amount_vnd)}</strong>{' '}
                          <span class="muted" style="font-size:0.88rem;">
                            {p?.bank_account
                              ? `${p.bank_name} ${maskAccount(p.bank_account)} · ${p.bank_holder}`
                              : p?.momo_phone
                                ? `MoMo ${maskAccount(p.momo_phone)}${p.momo_holder ? ` · ${p.momo_holder}` : ''}`
                                : 'chưa có thông tin nhận tiền'}
                          </span>
                        </div>
                        <span class="pill">
                          {item.status === 'paid'
                            ? `✅ Đã chi ${item.paid_date || ''} · ${item.method === 'momo' ? 'MoMo' : 'Chuyển khoản'} · mã ${item.txn_ref}`
                            : item.status === 'cancelled'
                              ? 'Đã hủy'
                              : '⏳ Chờ chi'}
                        </span>
                      </div>
                      {item.status === 'pending' && (
                        <form
                          action={`/api/admin/payout/items/${item.id}/mark-paid`}
                          method="post"
                          style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-top:10px;"
                        >
                          <a href={`/api/admin/payout/items/${item.id}/reveal`} class="btn btn-sm" target="_blank" rel="noopener">
                            👁 Xem đầy đủ để chuyển tiền
                          </a>
                          <div>
                            <label class="muted" style="font-size:0.8rem;">Phương thức</label>
                            <select name="method" class="input" style="width:170px;">
                              <option value="bank">Chuyển khoản ngân hàng</option>
                              <option value="momo">MoMo</option>
                            </select>
                          </div>
                          <div>
                            <label class="muted" style="font-size:0.8rem;">Mã giao dịch *</label>
                            <input class="input" name="txn_ref" required maxlength={120} style="width:190px;" placeholder="Mã tham chiếu ngân hàng/MoMo" />
                          </div>
                          <div>
                            <label class="muted" style="font-size:0.8rem;">Ngày chi</label>
                            <input class="input" name="paid_date" type="date" value={today} style="width:160px;" />
                          </div>
                          <div>
                            <label class="muted" style="font-size:0.8rem;">Ghi chú</label>
                            <input class="input" name="note" maxlength={500} style="width:190px;" />
                          </div>
                          <button type="submit" class="btn btn-sm btn-primary">✅ Đánh dấu đã chi</button>
                        </form>
                      )}
                      {item.status === 'paid' && item.note && (
                        <div class="muted" style="font-size:0.88rem;margin-top:6px;">Ghi chú: {item.note}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        ) : (
          <p class="muted">Chưa có đợt chi nào.</p>
        )}
      </div>
    </details>
  );
};
