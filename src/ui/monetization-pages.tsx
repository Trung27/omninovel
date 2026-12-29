/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { SessionUser, StoryRow } from '../types';
import { Layout } from './layout';
import { StoryCard } from './pages';
import { VIP_PLANS, type VipPaymentConfig } from '../lib/monetization-service';
import type { VipEntitlement } from '../lib/sepay-service';

// Khoa Huyễn brand gradient (cyan -> purple), matching the site's sci-fi theme.
const BRAND_GRADIENT = 'linear-gradient(135deg,#22d3ee,#818cf8 55%,#c084fc)';

const heroStyle =
  'margin:22px 0 18px;padding:26px 22px;border-radius:18px;border:1px solid var(--border-strong);' +
  'background:radial-gradient(circle at 18% 0%,rgba(34,211,238,0.20),transparent 55%),' +
  'radial-gradient(circle at 85% 10%,rgba(192,132,252,0.20),transparent 55%),var(--surface-solid);' +
  'box-shadow:var(--card-shadow);text-align:center;';

export const OriginalStoriesPage: FC<{
  user: SessionUser | null;
  stories: StoryRow[];
  total: number;
  page: number;
  totalPages: number;
  exclusiveOnly: boolean;
  unreadNotifications?: number;
}> = ({ user, stories, total, page, totalPages, exclusiveOnly, unreadNotifications = 0 }) => (
  <Layout
    title="Truyện Gốc Thế Giới Mới"
    user={user}
    activePath="/truyen-goc"
    unreadNotifications={unreadNotifications}
    description="Truyện sáng tác gốc và độc quyền của Thế Giới Mới — đọc sớm chương mới, ủng hộ trực tiếp tác giả Việt qua gói VIP."
    canonicalUrl="https://thegioimoiomninovel.id.vn/truyen-goc"
  >
    <section style={heroStyle}>
      <div style={`display:inline-block;padding:4px 14px;border-radius:999px;font-weight:800;font-size:0.8rem;color:#071014;background:${BRAND_GRADIENT};`}>
        ✦ TRUYỆN GỐC · ĐỘC QUYỀN
      </div>
      <h1 style="margin:12px 0 8px;font-size:clamp(1.5rem,4vw,2.2rem);">Truyện Gốc Thế Giới Mới</h1>
      <p class="muted" style="max-width:680px;margin:0 auto;line-height:1.7;">
        Những tác phẩm sáng tác gốc đăng tại Thế Giới Mới. Truyện mang nhãn
        <strong style="color:var(--accent);"> Độc quyền</strong> là truyện gốc được ban quản trị
        xác nhận quyền đăng tải tại đây — đọc sớm và ủng hộ qua gói VIP sẽ trực tiếp nuôi tác giả
        và đội ngũ vận hành.
      </p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px;">
        <a href="/vip" class="btn btn-primary">👑 Xem gói VIP / Ủng hộ</a>
        <a href="/studio" class="btn">✍ Đăng truyện gốc của bạn</a>
      </div>
    </section>

    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
      <span class="btn btn-sm btn-primary" aria-current="page">✦ Truyện gốc Độc quyền đã sẵn sàng</span>
      <span class="muted" style="font-size:0.86rem;">
        {total.toLocaleString('vi-VN')} truyện · Chỉ hiển thị tác phẩm gốc đã hoàn thiện và được ban quản trị xác nhận
      </span>
    </div>

    {stories.length > 0 ? (
      <div class="grid grid-2">
        {stories.map((story) => (
          <StoryCard story={story} />
        ))}
      </div>
    ) : (
      <div class="card" style="text-align:center;padding:34px 20px;line-height:1.75;">
        <div style="font-size:2rem;">🌌</div>
        <h2 style="margin:8px 0;">Truyện gốc độc quyền sắp ra mắt</h2>
        <p class="muted" style="max-width:560px;margin:0 auto;">
          {'Các tác phẩm gốc đầu tiên của nhà đang trong quá trình hoàn thiện, kiểm duyệt chất lượng và sẽ lên kệ tại đây khi thật sự sẵn sàng. Trong lúc chờ, bạn có thể khám phá kho truyện hoặc đăng tác phẩm của chính mình.'}
        </p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px;">
          <a href="/browse" class="btn btn-primary">📚 Khám phá kho truyện</a>
          <a href="/studio" class="btn">✍ Vào Phòng Sáng Tác</a>
        </div>
      </div>
    )}

    {totalPages > 1 && (
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:16px;">
        <span class="muted">Trang {page}/{totalPages}</span>
        {page > 1 && (
          <a class="btn btn-sm" href={`/truyen-goc?page=${page - 1}`}>← Trước</a>
        )}
        {page < totalPages && (
          <a class="btn btn-sm" href={`/truyen-goc?page=${page + 1}`}>Sau →</a>
        )}
      </div>
    )}
  </Layout>
);

const formatVnd = (n: number): string => `${n.toLocaleString('vi-VN')}đ`;

const formatDateVi = (iso: string): string =>
  new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const VipPage: FC<{
  user: SessionUser | null;
  payment: VipPaymentConfig;
  entitlement?: VipEntitlement | null;
  unreadNotifications?: number;
}> = ({ user, payment, entitlement = null, unreadNotifications = 0 }) => (
  <Layout
    title="VIP & Ủng Hộ Truyện Gốc"
    user={user}
    activePath="/vip"
    unreadNotifications={unreadNotifications}
    description="Gói VIP Thế Giới Mới từ 29.000đ/tháng: đọc sớm truyện gốc độc quyền, huy hiệu VIP, TTS ưu tiên. Không thu phí truyện dịch."
    canonicalUrl="https://thegioimoiomninovel.id.vn/vip"
  >
    <section style={heroStyle}>
      <div style={`display:inline-block;padding:4px 14px;border-radius:999px;font-weight:800;font-size:0.8rem;color:#071014;background:${BRAND_GRADIENT};`}>
        👑 VIP · ỦNG HỘ TRUYỆN GỐC
      </div>
      <h1 style="margin:12px 0 8px;font-size:clamp(1.5rem,4vw,2.2rem);">Đồng hành cùng Thế Giới Mới</h1>
      <p class="muted" style="max-width:700px;margin:0 auto;line-height:1.7;">
        Gói VIP chỉ gắn với <strong style="color:var(--accent);">truyện sáng tác gốc và độc quyền</strong> của
        Thế Giới Mới: đọc sớm chương mới, huy hiệu, nghe TTS ưu tiên. Tiền ủng hộ giúp trả công tác giả
        gốc và duy trì máy chủ, đội ngũ vận hành.
      </p>
      <p style="max-width:700px;margin:10px auto 0;line-height:1.7;font-weight:700;">
        Thế Giới Mới không thu phí đọc truyện dịch/convert. Kho truyện dịch vẫn đọc miễn phí như hiện nay.
      </p>
    </section>

    {entitlement?.active && (
      <section class="card" style="margin-bottom:18px;padding:18px 22px;text-align:center;line-height:1.7;border-color:var(--accent);">
        <strong style="font-size:1.05rem;">👑 Bạn đang là VIP — gói {VIP_PLANS.find((p) => p.id === entitlement.planId)?.name || entitlement.planId}</strong>
        <div class="muted">Hạn dùng tới <strong>{formatDateVi(entitlement.vipUntil)}</strong>. Mua thêm gói sẽ cộng dồn 30 ngày vào hạn hiện tại.</div>
      </section>
    )}
    <div class="grid grid-3" style="align-items:stretch;">
      {VIP_PLANS.map((plan) => (
        <article
          class="card"
          style={`display:flex;flex-direction:column;gap:10px;padding:22px;${plan.highlighted ? 'border-color:var(--accent);box-shadow:0 0 0 1px var(--accent),var(--card-shadow);' : ''}`}
        >
          {plan.highlighted && (
            <span style={`align-self:flex-start;padding:3px 12px;border-radius:999px;font-size:0.76rem;font-weight:800;color:#071014;background:${BRAND_GRADIENT};`}>
              Được chọn nhiều nhất
            </span>
          )}
          <h2 style="margin:0;font-size:1.2rem;">{plan.name}</h2>
          <div>
            <span style="font-size:1.7rem;font-weight:800;color:var(--accent);">{formatVnd(plan.priceVnd)}</span>
            <span class="muted"> / tháng</span>
          </div>
          <p class="muted" style="margin:0;line-height:1.65;">{plan.tagline}</p>
          <ul style="margin:0;padding-left:20px;line-height:1.8;flex:1;">
            {plan.perks.map((perk) => (
              <li>{perk}</li>
            ))}
          </ul>
          {payment.configured && payment.hasBank ? (
            user ? (
              <button type="button" class={`btn ${plan.highlighted ? 'btn-primary' : ''}`} data-vip-plan={plan.id} style="text-align:center;cursor:pointer;">
                ⚡ Đăng ký {plan.name} — kích hoạt tự động
              </button>
            ) : (
              <a href="/auth?next=/vip" class={`btn ${plan.highlighted ? 'btn-primary' : ''}`} style="text-align:center;">
                Đăng nhập để đăng ký {plan.name}
              </a>
            )
          ) : payment.configured ? (
            <a href="#thanh-toan" class={`btn ${plan.highlighted ? 'btn-primary' : ''}`} style="text-align:center;">
              Ủng hộ gói {plan.name}
            </a>
          ) : (
            <span class="btn" style="text-align:center;opacity:0.75;" aria-disabled="true">
              Sắp mở đăng ký
            </span>
          )}
        </article>
      ))}
    </div>

    <section id="thanh-toan" class="card" style="margin-top:20px;padding:24px;line-height:1.75;">
      <h2 style="margin-top:0;">💳 Thanh toán / Ủng hộ</h2>
      {payment.configured ? (
        <>
          <p class="muted">
            <strong style="color:var(--accent);">Chuyển khoản {payment.bankName} theo mã QR của đơn: VIP được kích hoạt tự động ngay khi tiền vào tài khoản</strong>,
            kể cả ban đêm — không cần chờ admin đối soát. Hãy bấm nút đăng ký ở gói bạn chọn để nhận mã QR riêng
            (đã điền sẵn số tiền và nội dung chuyển khoản), quét bằng app ngân hàng và giữ nguyên nội dung.
            Riêng <strong>MoMo là kênh thủ công dự phòng</strong>: ghi nội dung kèm tên tài khoản, admin kích hoạt
            sau đối soát tối đa 24 giờ. Nếu có trục trặc, liên hệ admin qua <a href="/feedback">Góp ý / Liên hệ</a> kèm ảnh biên lai.
          </p>
          <div id="vip-order-panel" class="card" style="display:none;padding:20px;text-align:center;margin-bottom:16px;border-color:var(--accent);">
            <h3 style="margin-top:0;">⚡ Đơn VIP của bạn</h3>
            <img id="vip-order-qr" alt="Mã QR chuyển khoản theo đơn VIP" width="260" height="260" style="width:min(260px,100%);height:auto;border-radius:12px;background:#fff;padding:8px;box-sizing:border-box;" />
            <p style="margin:12px 0 4px;">Số tiền: <strong id="vip-order-amount"></strong>
              <button type="button" class="btn btn-sm" data-copy-target="vip-order-amount-raw" style="margin-left:8px;cursor:pointer;">Sao chép số tiền</button>
              <span id="vip-order-amount-raw" style="display:none;"></span>
            </p>
            <p style="margin:4px 0;">Nội dung chuyển khoản (bắt buộc giữ nguyên): <strong id="vip-order-code" style="font-size:1.1rem;color:var(--accent);"></strong>
              <button type="button" class="btn btn-sm" data-copy-target="vip-order-code" style="margin-left:8px;cursor:pointer;">Sao chép nội dung</button>
            </p>
            <p class="muted" id="vip-order-meta" style="margin:4px 0;font-size:0.9rem;"></p>
            <p id="vip-order-status" style="font-weight:700;margin:10px 0 0;">⏳ Đang chờ chuyển khoản… trang sẽ tự cập nhật khi tiền vào.</p>
          </div>
          <div class="grid grid-2">
            {payment.hasBank && (
              <div class="card" style="padding:16px;text-align:center;">
                <h3 style="margin-top:0;">🏦 Chuyển khoản {payment.bankName}</h3>
                <img
                  src="/vip-qr-tpbank.png"
                  alt={`Mã QR chuyển khoản ${payment.bankName} — ${payment.bankHolder}`}
                  width="240"
                  height="240"
                  loading="lazy"
                  style="width:min(240px,100%);height:auto;border-radius:12px;background:#fff;padding:8px;box-sizing:border-box;"
                />
                <p style="margin:10px 0 4px;">Ngân hàng: <strong>{payment.bankName}</strong></p>
                <p style="margin:4px 0;">Số tài khoản: <strong>{payment.bankAccount}</strong></p>
                <p style="margin:4px 0;">Chủ tài khoản: <strong>{payment.bankHolder}</strong></p>
                <p class="muted" style="margin:4px 0;font-size:0.88rem;">Quét mã QR theo đơn ở trên để kích hoạt tự động. Mã QR tĩnh này chỉ để chuyển thủ công dự phòng, kích hoạt sau đối soát tối đa 24 giờ.</p>
              </div>
            )}
            {payment.hasMomo && (
              <div class="card" style="padding:16px;text-align:center;">
                <h3 style="margin-top:0;">📱 Ví MoMo</h3>
                <img
                  src="/vip-qr-momo.png"
                  alt={`Mã QR MoMo — ${payment.momoHolder}`}
                  width="240"
                  height="240"
                  loading="lazy"
                  style="width:min(240px,100%);height:auto;border-radius:12px;background:#fff;padding:8px;box-sizing:border-box;"
                />
                <p style="margin:10px 0 4px;">Số MoMo: <strong>{payment.momoNumber}</strong></p>
                <p style="margin:4px 0;">Chủ ví: <strong>{payment.momoHolder}</strong></p>
                <p class="muted" style="margin:4px 0;font-size:0.88rem;">Kênh thủ công dự phòng: quét mã QR bằng app MoMo/ngân hàng, ghi nội dung kèm tên tài khoản; admin kích hoạt sau đối soát tối đa 24 giờ.</p>
              </div>
            )}
          </div>
          {payment.transferNote && (
            <p style="margin-top:14px;">Nội dung chuyển khoản mẫu: <strong>{payment.transferNote}</strong></p>
          )}
          {payment.contactNote && <p class="muted">{payment.contactNote}</p>}
        </>
      ) : (
        <>
          <p style="font-weight:700;">⏳ Cổng đăng ký VIP sắp mở.</p>
          <p class="muted">
            Ban quản trị đang hoàn thiện thông tin nhận thanh toán chính thức. Để tránh lừa đảo, Thế Giới Mới
            chỉ công bố số tài khoản/ví tại đúng trang này — đừng chuyển tiền theo bất kỳ thông tin nào khác
            ngoài trang <strong>/vip</strong>.
          </p>
          <p class="muted">
            Muốn được báo khi mở đăng ký hoặc ủng hộ sớm, hãy nhắn cho admin qua{' '}
            <a href="/feedback">Góp ý / Liên hệ</a> hoặc xem <a href="/lien-he">trang Liên hệ</a>.
            {payment.contactNote ? ` ${payment.contactNote}` : ''}
          </p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;">
            <a href="/truyen-goc" class="btn btn-primary">✦ Đọc truyện gốc</a>
            <a href="/feedback" class="btn">💬 Liên hệ admin</a>
          </div>
        </>
      )}
    </section>

    <section class="card" style="margin-top:16px;padding:22px;line-height:1.8;">
      <h2 style="margin-top:0;">Cam kết minh bạch</h2>
      <ul style="margin:0;padding-left:20px;">
        <li>VIP chỉ mở quyền lợi trên truyện gốc/độc quyền có quyền đăng tải; không bán chương truyện dịch.</li>
        <li>Không tự động gia hạn, không trừ tiền tự động — mỗi kỳ bạn chủ động chuyển khoản.</li>
        <li>Nếu gói VIP chưa kích hoạt được do lỗi của Thế Giới Mới, bạn được hoàn lại hoặc cộng bù thời gian.</li>
        <li>Chi tiết quyền lợi và điều kiện xem tại <a href="/terms">Điều khoản dịch vụ</a>.</li>
      </ul>
    </section>

    <script
      dangerouslySetInnerHTML={{
        __html: `
(function(){
  var panel=document.getElementById('vip-order-panel');
  if(!panel) return;
  var timer=null;
  function fmt(n){return Number(n).toLocaleString('vi-VN')+'đ';}
  function showOrder(o){
    panel.style.display='block';
    document.getElementById('vip-order-qr').src=o.qrUrl;
    document.getElementById('vip-order-amount').textContent=fmt(o.amountVnd);
    document.getElementById('vip-order-amount-raw').textContent=String(o.amountVnd);
    document.getElementById('vip-order-code').textContent=o.paymentCode;
    document.getElementById('vip-order-meta').textContent=o.bankName+' · '+o.bankAccount+' · '+o.bankHolder+' · Đơn hết hạn '+new Date(o.expiresAt).toLocaleString('vi-VN');
    panel.scrollIntoView({behavior:'smooth',block:'center'});
    poll(o.id);
  }
  function poll(id){
    if(timer) clearInterval(timer);
    var tries=0;
    timer=setInterval(function(){
      tries++;
      if(tries>180){clearInterval(timer);return;}
      fetch('/api/vip/orders/'+encodeURIComponent(id),{credentials:'same-origin'})
        .then(function(r){return r.json();})
        .then(function(d){
          if(!d.order) return;
          var st=document.getElementById('vip-order-status');
          if(d.order.status==='paid'){
            clearInterval(timer);
            var until=d.entitlement&&d.entitlement.vipUntil?new Date(d.entitlement.vipUntil).toLocaleString('vi-VN'):'';
            st.innerHTML='🎉 Thanh toán thành công! VIP đã kích hoạt'+(until?' — hạn dùng tới <strong>'+until+'</strong>':'')+'. <a href="/truyen-goc">Đọc truyện gốc ngay</a>';
          }else if(d.order.status==='expired'){
            clearInterval(timer);
            st.textContent='⌛ Đơn đã hết hạn. Hãy tạo đơn mới bằng nút đăng ký ở gói bạn chọn.';
          }
        }).catch(function(){});
    },4000);
  }
  document.querySelectorAll('[data-vip-plan]').forEach(function(btn){
    btn.addEventListener('click',function(){
      btn.disabled=true; var old=btn.textContent; btn.textContent='Đang tạo đơn…';
      fetch('/api/vip/orders',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan:btn.getAttribute('data-vip-plan')})})
        .then(function(r){return r.json().then(function(d){return {ok:r.ok,d:d};});})
        .then(function(res){
          btn.disabled=false; btn.textContent=old;
          if(!res.ok||!res.d.order){alert((res.d&&res.d.error)||'Không tạo được đơn, vui lòng thử lại.');return;}
          showOrder(res.d.order);
        }).catch(function(){btn.disabled=false;btn.textContent=old;alert('Lỗi mạng, vui lòng thử lại.');});
    });
  });
  document.querySelectorAll('[data-copy-target]').forEach(function(btn){
    btn.addEventListener('click',function(){
      var el=document.getElementById(btn.getAttribute('data-copy-target'));
      if(el&&navigator.clipboard) navigator.clipboard.writeText(el.textContent.trim());
      btn.textContent='Đã sao chép ✓';
      setTimeout(function(){btn.textContent=btn.getAttribute('data-copy-target')==='vip-order-code'?'Sao chép nội dung':'Sao chép số tiền';},1500);
    });
  });
})();
`,
      }}
    />
  </Layout>
);

const policyCardStyle = 'max-width:820px;margin:24px auto;line-height:1.8;padding:26px;';

export const CopyrightPage: FC<{ user: SessionUser | null; unreadNotifications?: number }> = ({
  user,
  unreadNotifications = 0,
}) => (
  <Layout
    title="Bản Quyền & Gỡ Bỏ Nội Dung"
    user={user}
    activePath="/ban-quyen"
    unreadNotifications={unreadNotifications}
    description="Chính sách bản quyền của Thế Giới Mới và quy trình yêu cầu gỡ bỏ nội dung vi phạm (DMCA/takedown)."
    canonicalUrl="https://thegioimoiomninovel.id.vn/ban-quyen"
  >
    <div class="card" style={policyCardStyle}>
      <h1 style="margin-top:0;">Bản Quyền &amp; Gỡ Bỏ Nội Dung — Thế Giới Mới</h1>
      <p class="muted">Cập nhật lần cuối: 30/12/2026 · Tên miền chính thức: thegioimoiomninovel.id.vn</p>

      <h3>1. Quyền của tác giả</h3>
      <p>
        Tác giả giữ quyền sở hữu đối với tác phẩm sáng tác gốc do mình đăng tải. Việc đăng truyện tại
        Thế Giới Mới chỉ cấp cho nền tảng quyền hiển thị, lưu trữ và quảng bá tác phẩm trong phạm vi
        vận hành trang, trừ khi có thỏa thuận riêng bằng văn bản (ví dụ truyện gốc độc quyền/VIP).
      </p>

      <h3>2. Truyện dịch, convert và nội dung do người dùng đăng</h3>
      <p>
        Truyện dịch/convert và nội dung do thành viên đăng thuộc trách nhiệm của người đăng; người đăng
        phải bảo đảm mình có quyền đăng tải. Thế Giới Mới không thu phí đọc truyện dịch/convert và không
        gắn nhãn “Độc quyền” cho các tác phẩm này.
      </p>

      <h3>3. Yêu cầu gỡ bỏ nội dung (takedown)</h3>
      <p>
        Nếu bạn là chủ sở hữu quyền hoặc đại diện được ủy quyền và cho rằng nội dung trên Thế Giới Mới
        xâm phạm quyền của bạn, hãy gửi yêu cầu qua <a href="/feedback">Góp ý / Liên hệ</a> (chọn mục báo
        cáo vi phạm/bản quyền) hoặc trang <a href="/lien-he">Liên hệ</a>, kèm các thông tin:
      </p>
      <ul>
        <li>Họ tên, thông tin liên hệ và tư cách của người yêu cầu (chủ quyền/đại diện được ủy quyền).</li>
        <li>Tên tác phẩm gốc và bằng chứng quyền sở hữu hoặc ủy quyền.</li>
        <li>Đường dẫn (URL) cụ thể của nội dung bị cho là vi phạm trên Thế Giới Mới.</li>
        <li>Tuyên bố thiện chí rằng việc sử dụng chưa được chủ quyền cho phép, và thông tin cung cấp là chính xác.</li>
      </ul>

      <h3>4. Xử lý yêu cầu</h3>
      <p>
        Ban quản trị kiểm tra yêu cầu hợp lệ và gỡ bỏ hoặc vô hiệu hóa quyền truy cập nội dung bị khiếu
        nại trong thời gian sớm nhất có thể, đồng thời thông báo cho người đăng khi phù hợp. Người đăng
        có thể phản hồi kèm bằng chứng quyền đăng tải để yêu cầu xem xét lại. Tài khoản cố tình đăng nội
        dung vi phạm nhiều lần sẽ bị hạn chế hoặc khóa.
      </p>

      <h3>5. Liên hệ bản quyền</h3>
      <p>
        Mọi vấn đề bản quyền xin gửi qua <a href="/feedback">Góp ý / Liên hệ</a> để được ghi nhận thành
        phiếu và theo dõi xử lý. Xem thêm <a href="/terms">Điều khoản dịch vụ</a> và{' '}
        <a href="/privacy">Chính sách quyền riêng tư</a>.
      </p>
    </div>
  </Layout>
);

export const ContactPage: FC<{ user: SessionUser | null; unreadNotifications?: number }> = ({
  user,
  unreadNotifications = 0,
}) => (
  <Layout
    title="Liên Hệ"
    user={user}
    activePath="/lien-he"
    unreadNotifications={unreadNotifications}
    description="Liên hệ ban quản trị Thế Giới Mới: góp ý, báo lỗi, bản quyền, hợp tác tác giả và VIP/ủng hộ."
    canonicalUrl="https://thegioimoiomninovel.id.vn/lien-he"
  >
    <div class="card" style={policyCardStyle}>
      <h1 style="margin-top:0;">Liên Hệ — Thế Giới Mới</h1>
      <p class="muted">Tên miền chính thức: thegioimoiomninovel.id.vn</p>
      <p>
        Cách liên hệ nhanh và được theo dõi xử lý nhất là gửi phiếu qua trang{' '}
        <a href="/feedback"><strong>Góp ý / Báo lỗi</strong></a>. Ban quản trị đọc và phản hồi trực tiếp
        trên phiếu của bạn.
      </p>
      <div class="grid grid-2" style="margin-top:16px;">
        <div class="card" style="padding:16px;">
          <h3 style="margin-top:0;">🛠 Góp ý &amp; báo lỗi</h3>
          <p class="muted">Lỗi trang, lỗi chương, đề xuất tính năng.</p>
          <a href="/feedback" class="btn btn-sm btn-primary">Gửi góp ý</a>
        </div>
        <div class="card" style="padding:16px;">
          <h3 style="margin-top:0;">⚖ Bản quyền</h3>
          <p class="muted">Yêu cầu gỡ bỏ nội dung, khiếu nại quyền tác giả.</p>
          <a href="/ban-quyen" class="btn btn-sm">Xem quy trình gỡ bỏ</a>
        </div>
        <div class="card" style="padding:16px;">
          <h3 style="margin-top:0;">✍ Tác giả &amp; hợp tác</h3>
          <p class="muted">Đăng truyện gốc, truyện độc quyền, chia sẻ doanh thu VIP.</p>
          <a href="/studio" class="btn btn-sm">Vào Phòng Sáng Tác</a>
        </div>
        <div class="card" style="padding:16px;">
          <h3 style="margin-top:0;">👑 VIP &amp; ủng hộ</h3>
          <p class="muted">Đăng ký gói, đối soát chuyển khoản, kích hoạt quyền lợi.</p>
          <a href="/vip" class="btn btn-sm">Xem trang VIP</a>
        </div>
      </div>
      <p class="muted" style="margin-top:18px;">
        Lưu ý an toàn: Thế Giới Mới không yêu cầu mật khẩu qua tin nhắn và chỉ công bố thông tin nhận
        thanh toán VIP tại trang <a href="/vip">/vip</a>. Hãy cảnh giác với tài khoản mạo danh ban quản trị.
      </p>
    </div>
  </Layout>
);
