/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { SessionUser, StoryRow } from '../types';
import { Layout, SocialLinks } from './layout';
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
        ★ TRUYỆN GỐC · ĐỘC QUYỀN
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
      <span class="btn btn-sm btn-primary" aria-current="page">★ Truyện gốc Độc quyền đã sẵn sàng</span>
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
  payosConfigured?: boolean;
  entitlement?: VipEntitlement | null;
  coinBalance?: number;
  unreadNotifications?: number;
}> = ({ user, payment, payosConfigured = false, entitlement = null, coinBalance = 0, unreadNotifications = 0 }) => (
  <Layout
    title="VIP & Ủng Hộ Truyện Gốc"
    user={user}
    activePath="/vip"
    unreadNotifications={unreadNotifications}
    description="Gói VIP Thế Giới Mới từ 29.000đ/tháng: 10 chương đầu truyện độc quyền miễn phí, đọc sớm chương gốc mới từ chương 11 trong 3 ngày, giảm 20% mở khóa xu, tặng xu mỗi kỳ, huy hiệu VIP, TTS ưu tiên. Không thu phí truyện dịch."
    canonicalUrl="https://thegioimoiomninovel.id.vn/vip"
  >
    <section style={heroStyle}>
      <div style={`display:inline-block;padding:4px 14px;border-radius:999px;font-weight:800;font-size:0.8rem;color:#071014;background:${BRAND_GRADIENT};`}>
        👑 VIP · ỦNG HỘ TRUYỆN GỐC
      </div>
      <h1 style="margin:12px 0 8px;font-size:clamp(1.5rem,4vw,2.2rem);">Đồng hành cùng Thế Giới Mới</h1>
      <p class="muted" style="max-width:700px;margin:0 auto;line-height:1.7;">
        Gói VIP chỉ gắn với <strong style="color:var(--accent);">truyện sáng tác gốc và độc quyền</strong> của
        Thế Giới Mới: <strong>10 chương đầu đọc miễn phí</strong>, từ chương 11 <strong>đọc sớm chương mới ngay khi đăng</strong> (độc giả thường chờ 3 ngày),
        <strong> giảm 20% giá mở khóa xu</strong> (chương khóa 3–6 xu, VIP còn 2–4 xu), tặng xu mỗi kỳ, huy hiệu VIP, nghe TTS ưu tiên.
        Một phần tiền VIP vào quỹ chia cho tác giả gốc.
      </p>
      <p style="max-width:700px;margin:10px auto 0;line-height:1.7;font-weight:700;">
        Thế Giới Mới không thu phí đọc truyện dịch/convert. Kho truyện dịch vẫn đọc miễn phí như hiện nay.
      </p>
    </section>

    {user && (
      <p style="text-align:center;margin:0 0 16px;">
        Số dư xu của bạn: <strong style="color:var(--accent);">🪙 {coinBalance.toLocaleString('vi-VN')} xu</strong>
        {' · '}<a href="/xu#lich-su-xu">Nạp xu / xem lịch sử xu</a>
      </p>
    )}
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
          {payosConfigured ? (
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
      {payosConfigured || payment.hasMomo ? (
        <>
          <p class="muted">
            {payosConfigured ? (
              <>
                <strong style="color:var(--accent);">Thanh toán tự động qua payOS (KienlongBank): VIP được kích hoạt ngay khi tiền vào</strong>,
                kể cả ban đêm — không cần chờ admin đối soát. Bấm nút đăng ký ở gói bạn chọn, hệ thống chuyển bạn
                sang trang thanh toán payOS để quét mã VietQR bằng app ngân hàng/ví bất kỳ.
              </>
            ) : (
              <>Thanh toán tự động qua payOS đang được ban quản trị cấu hình. Trong lúc chờ, bạn có thể ủng hộ qua kênh thủ công bên dưới.</>
            )}
            {payment.hasMomo && (
              <> Riêng <strong>MoMo là kênh thủ công dự phòng</strong>: ghi nội dung kèm tên tài khoản, admin kích hoạt
              sau đối soát tối đa 24 giờ.</>
            )}
            {' '}Nếu có trục trặc, liên hệ admin qua <a href="/feedback">Góp ý / Liên hệ</a> kèm ảnh biên lai.
          </p>
          <div id="vip-order-panel" class="card" style="display:none;padding:20px;text-align:center;margin-bottom:16px;border-color:var(--accent);">
            <h3 style="margin-top:0;">⚡ Đơn VIP của bạn</h3>
            <p id="vip-order-status" style="font-weight:700;margin:10px 0 0;">⏳ Đang chờ thanh toán… trang sẽ tự cập nhật khi tiền vào.</p>
            <p style="margin:12px 0 0;"><a id="vip-order-pay-link" href="/xu" class="btn btn-primary" style="display:none;">Mở trang thanh toán payOS</a></p>
          </div>
          <div class="grid grid-2">
            {payment.hasMomo && (
              <div class="card" style="padding:16px;text-align:center;">
                <h3 style="margin-top:0;">📱 Ví MoMo (thủ công)</h3>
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
            <a href="/truyen-goc" class="btn btn-primary">★ Đọc truyện gốc</a>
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
            document.getElementById('vip-order-pay-link').style.display='none';
          }else if(d.order.status==='expired'||d.order.status==='cancelled'){
            clearInterval(timer);
            st.textContent='⌛ Đơn đã '+(d.order.status==='cancelled'?'bị hủy':'hết hạn')+'. Hãy tạo đơn mới bằng nút đăng ký ở gói bạn chọn.';
            document.getElementById('vip-order-pay-link').style.display='none';
          }
        }).catch(function(){});
    },4000);
  }
  function showWaiting(id,checkoutUrl){
    panel.style.display='block';
    var link=document.getElementById('vip-order-pay-link');
    if(checkoutUrl){link.href=checkoutUrl;link.style.display='inline-block';}
    panel.scrollIntoView({behavior:'smooth',block:'center'});
    poll(id);
  }
  document.querySelectorAll('[data-vip-plan]').forEach(function(btn){
    btn.addEventListener('click',function(){
      btn.disabled=true; var old=btn.textContent; btn.textContent='Đang tạo đơn…';
      fetch('/api/vip/orders',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan:btn.getAttribute('data-vip-plan')})})
        .then(function(r){return r.json().then(function(d){return {ok:r.ok,d:d};});})
        .then(function(res){
          btn.disabled=false; btn.textContent=old;
          if(!res.ok||!res.d.order||!res.d.order.checkoutUrl){alert((res.d&&res.d.error)||'Không tạo được đơn, vui lòng thử lại.');return;}
          showWaiting(res.d.order.id,res.d.order.checkoutUrl);
          window.location.href=res.d.order.checkoutUrl;
        }).catch(function(){btn.disabled=false;btn.textContent=old;alert('Lỗi mạng, vui lòng thử lại.');});
    });
  });
  var params=new URLSearchParams(window.location.search);
  var returnOrder=params.get('orderId');
  if(returnOrder&&params.get('payos')){
    if(params.get('payos')==='cancel'){
      fetch('/api/payment/orders/'+encodeURIComponent(returnOrder)+'/cancel',{method:'POST',credentials:'same-origin'})
        .then(function(){showWaiting(returnOrder,null);})
        .catch(function(){showWaiting(returnOrder,null);});
    }else{
      showWaiting(returnOrder,null);
    }
  }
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
      <div class="card" style="padding:16px;margin-top:16px;">
        <h3 style="margin-top:0;">🌐 Kênh chính thức</h3>
        <p class="muted">
          Theo dõi truyện mới, chương mới và thông báo của Thế Giới Mới trên các kênh chính thức dưới
          đây. Đây là các địa chỉ duy nhất do ban quản trị vận hành.
        </p>
        <SocialLinks showDetail />
      </div>
      <p class="muted" style="margin-top:18px;">
        Lưu ý an toàn: Thế Giới Mới không yêu cầu mật khẩu qua tin nhắn và chỉ công bố thông tin nhận
        thanh toán VIP tại trang <a href="/vip">/vip</a>. Hãy cảnh giác với tài khoản mạo danh ban quản trị.
      </p>
    </div>
  </Layout>
);

// ---------------------------------------------------------------------------
// Coin (xu) top-up page + locked-chapter gate. Coins only ever lock
// exclusive-original chapters; 1 xu = 100đ, top-up via payOS auto-credit.
// ---------------------------------------------------------------------------
import { COIN_PACKAGES, type CoinLedgerRow } from '../lib/coin-service';
import type { ChapterRow } from '../types';

const LEDGER_LABELS: Record<string, string> = {
  topup: 'Nạp xu',
  topup_bonus: 'Xu thưởng nạp',
  vip_bonus: 'Xu thưởng VIP',
  unlock: 'Mở khóa chương',
  refund: 'Hoàn xu',
  admin_adjust: 'Điều chỉnh',
};

export const CoinPage: FC<{
  user: SessionUser | null;
  payment: VipPaymentConfig;
  payosConfigured?: boolean;
  balance: number;
  ledger: CoinLedgerRow[];
  entitlement?: VipEntitlement | null;
  unreadNotifications?: number;
}> = ({ user, payment, payosConfigured = false, balance, ledger, entitlement = null, unreadNotifications = 0 }) => (
  <Layout
    title="Nạp Xu — Mở Khóa Chương Truyện Gốc"
    user={user}
    activePath="/xu"
    unreadNotifications={unreadNotifications}
    description="Nạp xu Thế Giới Mới (1 xu = 100đ) để mở khóa chương truyện sáng tác gốc độc quyền. VIP giảm 20% giá mở khóa."
    canonicalUrl="https://thegioimoiomninovel.id.vn/xu"
  >
    <section style={heroStyle}>
      <div style={`display:inline-block;padding:4px 14px;border-radius:999px;font-weight:800;font-size:0.8rem;color:#071014;background:${BRAND_GRADIENT};`}>
        🪙 XU · MỞ KHÓA CHƯƠNG GỐC
      </div>
      <h1 style="margin:12px 0 8px;font-size:clamp(1.5rem,4vw,2.2rem);">Nạp Xu Thế Giới Mới</h1>
      <p class="muted" style="max-width:700px;margin:0 auto;line-height:1.7;">
        <strong style="color:var(--accent);">1 xu = 100đ.</strong> Xu dùng để mở khóa chương của
        truyện sáng tác gốc độc quyền — mở chương nào đọc vĩnh viễn chương đó, và một phần doanh thu
        được chia cho tác giả. Giá mở khóa do tác giả chọn 3–6 xu/chương (300đ–600đ), nạp 50.000đ được 525 xu, mở khoảng 87–175 chương. Truyện dịch/convert vẫn đọc miễn phí, không khóa xu.
        {entitlement?.active ? ' Bạn đang là VIP: mở khóa chương được giảm 20%.' : ' VIP được giảm 20% giá mở khóa và tặng xu mỗi kỳ.'}
      </p>
      {user && (
        <p style="margin:14px auto 0;font-size:1.1rem;">
          Số dư của bạn: <strong style="color:var(--accent);">🪙 {balance.toLocaleString('vi-VN')} xu</strong>
        </p>
      )}
    </section>

    {!user && (
      <section
        class="card"
        style="margin-bottom:18px;padding:18px 22px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:space-between;border-color:var(--accent);"
        aria-label="Đăng nhập hoặc đăng ký để nạp xu"
      >
        <p style="margin:0;line-height:1.65;max-width:680px;">
          <strong>Bạn chưa đăng nhập.</strong>{' '}
          <span class="muted">
            Bốn gói nạp bên dưới: 20.000đ = 200 xu, 50.000đ = 525 xu, 100.000đ = 1.100 xu,
            200.000đ = 2.300 xu. Đăng nhập hoặc đăng ký miễn phí để nạp xu, mở khóa chương truyện
            gốc đọc vĩnh viễn và ủng hộ trực tiếp tác giả.
          </span>
        </p>
        <span style="display:inline-flex;gap:8px;flex-wrap:wrap;">
          <a href="/auth?next=/xu" class="btn btn-primary btn-sm">Đăng nhập để nạp xu</a>
          <a href="/auth?mode=register&next=/xu" class="btn btn-sm">Đăng ký miễn phí</a>
        </span>
      </section>
    )}

    <div class="grid grid-4" style="align-items:stretch;" aria-label="Bốn gói nạp xu">
      {COIN_PACKAGES.map((pkg) => (
        <article class="card" style="display:flex;flex-direction:column;gap:10px;padding:22px;text-align:center;">
          <h2 style="margin:0;font-size:1.15rem;">{pkg.label}</h2>
          <div>
            <span style="font-size:1.7rem;font-weight:800;color:var(--accent);">🪙 {(pkg.coins + pkg.bonusCoins).toLocaleString('vi-VN')} xu</span>
          </div>
          <p class="muted" style="margin:0;line-height:1.65;">
            {pkg.bonusCoins > 0
              ? `${pkg.coins.toLocaleString('vi-VN')} xu + thưởng ${pkg.bonusCoins.toLocaleString('vi-VN')} xu`
              : `${pkg.coins.toLocaleString('vi-VN')} xu · không cộng xu thưởng`}
          </p>
          {payosConfigured ? (
            user ? (
              <button type="button" class="btn btn-primary" data-coin-package={pkg.id} style="text-align:center;cursor:pointer;">
                ⚡ Nạp {formatVnd(pkg.priceVnd)} — cộng xu tự động
              </button>
            ) : (
              <a href="/auth?next=/xu" class="btn btn-primary" style="text-align:center;">Đăng nhập để nạp xu</a>
            )
          ) : (
            <span class="btn" style="text-align:center;opacity:0.75;" aria-disabled="true">Sắp mở nạp xu</span>
          )}
        </article>
      ))}
    </div>

    <section class="card" id="coin-order-panel" style="display:none;margin-top:20px;padding:20px;text-align:center;border-color:var(--accent);">
      <h3 style="margin-top:0;">⚡ Đơn nạp xu của bạn</h3>
      <p id="coin-order-status" style="font-weight:700;margin:10px 0 0;">⏳ Đang chờ thanh toán… xu sẽ tự cộng khi tiền vào, kể cả ban đêm.</p>
      <p style="margin:12px 0 0;"><a id="coin-order-pay-link" href="/xu" class="btn btn-primary" style="display:none;">Mở trang thanh toán payOS</a></p>
    </section>

    {user && (
      <section class="card" id="lich-su-xu" style="margin-top:20px;padding:22px;">
        <h2 style="margin-top:0;">Lịch sử xu</h2>
        {ledger.length === 0 ? (
          <p class="muted" style="margin:0;line-height:1.7;">Chưa có giao dịch xu nào. Khi bạn nạp xu, nhận xu thưởng VIP hoặc mở khóa chương, lịch sử sẽ hiện tại đây.</p>
        ) : (
        <div style="display:grid;gap:8px;">
          {ledger.map((row) => (
            <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;border-bottom:1px solid var(--border);padding-bottom:8px;">
              <span>{LEDGER_LABELS[row.reason] || row.reason} <span class="muted" style="font-size:0.85rem;">· {formatDateVi(row.created_at)}</span></span>
              <strong style={`color:${row.delta >= 0 ? 'var(--accent)' : 'inherit'};`}>
                {row.delta >= 0 ? '+' : ''}{row.delta.toLocaleString('vi-VN')} xu
                <span class="muted" style="font-weight:400;font-size:0.85rem;"> · dư {row.balance_after.toLocaleString('vi-VN')}</span>
              </strong>
            </div>
          ))}
        </div>
        )}
      </section>
    )}
    {!user && (
      <section class="card" id="lich-su-xu" style="margin-top:20px;padding:22px;">
        <h2 style="margin-top:0;">Lịch sử xu</h2>
        <p class="muted" style="margin:0;line-height:1.7;"><a href="/auth?next=/xu%23lich-su-xu">Đăng nhập</a> để xem lịch sử nạp xu, xu thưởng và mở khóa chương của bạn.</p>
      </section>
    )}

    <p class="muted" style="margin-top:16px;line-height:1.7;">
      Xu không quy đổi ngược thành tiền mặt và không chuyển nhượng giữa tài khoản. Chương đã mở khóa
      đọc vĩnh viễn kể cả khi hết VIP. Xem thêm <a href="/vip">quyền lợi VIP</a> và <a href="/terms">điều khoản</a>.
    </p>

    <script
      dangerouslySetInnerHTML={{
        __html: `
(function(){
  var panel=document.getElementById('coin-order-panel');
  if(!panel) return;
  var timer=null;
  function poll(id){
    if(timer) clearInterval(timer);
    var tries=0;
    timer=setInterval(function(){
      tries++; if(tries>180){clearInterval(timer);return;}
      fetch('/api/coin/orders/'+encodeURIComponent(id),{credentials:'same-origin'})
        .then(function(r){return r.json();})
        .then(function(d){
          if(!d.order) return;
          var st=document.getElementById('coin-order-status');
          if(d.order.status==='paid'){
            clearInterval(timer);
            st.innerHTML='🎉 Nạp xu thành công! Số dư hiện tại: <strong>'+Number(d.balance||0).toLocaleString('vi-VN')+' xu</strong>. <a href="/truyen-goc">Đọc truyện gốc ngay</a>';
            document.getElementById('coin-order-pay-link').style.display='none';
          }else if(d.order.status==='expired'||d.order.status==='cancelled'){
            clearInterval(timer);
            st.textContent='⌛ Đơn đã '+(d.order.status==='cancelled'?'bị hủy':'hết hạn')+'. Hãy tạo đơn mới bằng nút nạp ở gói bạn chọn.';
            document.getElementById('coin-order-pay-link').style.display='none';
          }
        }).catch(function(){});
    },4000);
  }
  function showWaiting(id,checkoutUrl){
    panel.style.display='block';
    var link=document.getElementById('coin-order-pay-link');
    if(checkoutUrl){link.href=checkoutUrl;link.style.display='inline-block';}
    panel.scrollIntoView({behavior:'smooth',block:'center'});
    poll(id);
  }
  document.querySelectorAll('[data-coin-package]').forEach(function(btn){
    btn.addEventListener('click',function(){
      btn.disabled=true; var old=btn.textContent; btn.textContent='Đang tạo đơn…';
      fetch('/api/coin/orders',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({package:btn.getAttribute('data-coin-package')})})
        .then(function(r){return r.json().then(function(d){return {ok:r.ok,d:d};});})
        .then(function(res){
          btn.disabled=false; btn.textContent=old;
          if(!res.ok||!res.d.order||!res.d.order.checkoutUrl){alert((res.d&&res.d.error)||'Không tạo được đơn, vui lòng thử lại.');return;}
          showWaiting(res.d.order.id,res.d.order.checkoutUrl);
          window.location.href=res.d.order.checkoutUrl;
        }).catch(function(){btn.disabled=false;btn.textContent=old;alert('Lỗi mạng, vui lòng thử lại.');});
    });
  });
  var params=new URLSearchParams(window.location.search);
  var returnOrder=params.get('orderId');
  if(returnOrder&&params.get('payos')){
    if(params.get('payos')==='cancel'){
      fetch('/api/payment/orders/'+encodeURIComponent(returnOrder)+'/cancel',{method:'POST',credentials:'same-origin'})
        .then(function(){showWaiting(returnOrder,null);})
        .catch(function(){showWaiting(returnOrder,null);});
    }else{
      showWaiting(returnOrder,null);
    }
  }
})();
`,
      }}
    />
  </Layout>
);

export const CoinGatePage: FC<{
  user: SessionUser | null;
  story: StoryRow;
  chapter: ChapterRow;
  reason: 'coin_locked' | 'early_access';
  priceCoins: number;
  vipPriceCoins: number;
  balance: number;
  isVipActive: boolean;
  freeAt: string | null;
  unreadNotifications?: number;
}> = ({ user, story, chapter, reason, priceCoins, vipPriceCoins, balance, isVipActive, freeAt, unreadNotifications = 0 }) => {
  const payPrice = isVipActive ? vipPriceCoins : priceCoins;
  const enough = balance >= payPrice;
  return (
    <Layout
      title={`${story.title} — Chương ${chapter.chapter_number}`}
      user={user}
      unreadNotifications={unreadNotifications}
      noIndex
    >
      <section class="card" style="max-width:640px;margin:32px auto;padding:28px 24px;text-align:center;line-height:1.75;">
        <div style="font-size:2.2rem;">🪙</div>
        <h1 style="margin:8px 0;font-size:1.35rem;">
          {reason === 'early_access' ? 'Chương đọc sớm dành cho VIP' : 'Chương khóa xu'}
        </h1>
        <p class="muted" style="margin:0 auto;max-width:520px;">
          <strong>{story.title}</strong> · Chương {chapter.chapter_number}: {chapter.title}
        </p>
        <p style="max-width:540px;margin:14px auto 0;">
          {reason === 'early_access' ? (
            <>
              Chương này đang trong thời gian đọc sớm kể từ khi đăng.{' '}
              <strong>VIP đọc miễn phí ngay</strong>, độc giả thường đọc miễn phí từ{' '}
              <strong>{freeAt ? formatDateVi(freeAt) : 'sau 3 ngày'}</strong> —
              hoặc mở khóa ngay bằng xu để đọc vĩnh viễn.
            </>
          ) : (
            <>Tác giả khóa chương này bằng xu để có thu nhập từ tác phẩm gốc. Mở khóa một lần, đọc vĩnh viễn chương này.</>
          )}
        </p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin:18px 0 6px;">
          <span class="pill" style="padding:8px 14px;font-size:0.95rem;">
            {reason === 'early_access' ? (
              <>Mở khóa đọc vĩnh viễn: <strong>{priceCoins.toLocaleString('vi-VN')} xu</strong> · VIP đọc ngay, không tốn xu</>
            ) : (
              <>Giá mở khóa: <strong>{priceCoins.toLocaleString('vi-VN')} xu</strong>
              {isVipActive ? <> · VIP giảm 20% còn <strong style="color:var(--accent);">{vipPriceCoins.toLocaleString('vi-VN')} xu</strong></> : <> · VIP giảm 20% còn {vipPriceCoins.toLocaleString('vi-VN')} xu</>}</>
            )}
          </span>
          {user && (
            <span class="pill" style="padding:8px 14px;font-size:0.95rem;">Số dư: <strong>🪙 {balance.toLocaleString('vi-VN')} xu</strong></span>
          )}
        </div>
        {!user ? (
          <p style="margin-top:16px;">
            <a href={`/auth?next=${encodeURIComponent(`/story/${story.slug}/chapter/${chapter.chapter_number}`)}`} class="btn btn-primary">Đăng nhập để mở khóa</a>
          </p>
        ) : enough ? (
          <p style="margin-top:16px;">
            <button type="button" class="btn btn-primary" id="coin-unlock-btn" data-chapter-id={chapter.id} style="cursor:pointer;">
              🪙 Mở khóa chương này — {payPrice.toLocaleString('vi-VN')} xu
            </button>
          </p>
        ) : (
          <p style="margin-top:16px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <a href="/xu" class="btn btn-primary">Nạp xu để mở khóa</a>
            {!isVipActive && <a href="/vip" class="btn">👑 Đăng ký VIP đọc sớm</a>}
          </p>
        )}
        <p class="muted" style="font-size:0.9rem;margin-top:14px;">
          <a href={`/story/${story.slug}`}>← Quay lại trang truyện</a>
        </p>
      </section>
      <script
        dangerouslySetInnerHTML={{
          __html: `
(function(){
  var btn=document.getElementById('coin-unlock-btn');
  if(!btn) return;
  btn.addEventListener('click',function(){
    btn.disabled=true; var old=btn.textContent; btn.textContent='Đang mở khóa…';
    fetch('/api/chapters/'+encodeURIComponent(btn.getAttribute('data-chapter-id'))+'/unlock-coin',{method:'POST',credentials:'same-origin'})
      .then(function(r){return r.json().then(function(d){return {ok:r.ok,d:d};});})
      .then(function(res){
        if(res.ok&&res.d.redirectTo){window.location.href=res.d.redirectTo;return;}
        btn.disabled=false; btn.textContent=old;
        alert((res.d&&res.d.error)||'Không mở khóa được, vui lòng thử lại.');
        if(res.d&&res.d.code==='insufficient') window.location.href='/xu';
      }).catch(function(){btn.disabled=false;btn.textContent=old;alert('Lỗi mạng, vui lòng thử lại.');});
  });
})();
`,
        }}
      />
    </Layout>
  );
};
