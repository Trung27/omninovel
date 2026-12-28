-- Update welcome news post to clean literary "Thế Giới Mới" announcement (no code or external app references)

UPDATE news_posts
SET
  slug = 'chao-mung-den-voi-the-gioi-moi',
  title = 'Chào mừng bạn đến với Thế Giới Mới — Nơi bước vào thế giới mộng tưởng của bạn',
  body_md = 'Chào mừng các độc giả, tác giả và dịch giả đã ghé thăm **Thế Giới Mới**!

Tại đây, mỗi trang sách là một cánh cổng mở ra những chân trời bất tận — từ Tiên Hiệp kỳ ảo, Khoa Học Kỹ Thuật, Fantasy Giả Tưởng cho đến Hiện Đại Ngôn Tình sâu lắng.

**Những trải nghiệm nổi bật đang chờ đón bạn:**
- **Đọc truyện theo phong cách riêng:** Tự do chuyển đổi giao diện Tiên Hiệp, Khoa Huyễn, Thư Hương hay Sáng, tùy chỉnh cỡ chữ và lắng nghe truyện bằng giọng đọc tiện lợi.
- **Tương tác sống động:** Bình luận theo từng đoạn văn, đánh giá tác phẩm, lưu tủ sách cá nhân và nhận thông báo ngay khi truyện yêu thích ra chương mới.
- **Không gian sáng tác & Convert chuyên biệt:** Đăng tải tác phẩm sáng tác hoặc truyện Convert dễ dàng, xây dựng chuỗi tác phẩm, bộ sưu tập và tham gia các thử thách viết cùng cộng đồng.

Chúc bạn có những giờ phút phiêu lưu thật trọn vẹn tại **Thế Giới Mới**!'
WHERE id = 'news-launch-1';
