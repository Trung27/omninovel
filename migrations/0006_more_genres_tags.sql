-- Migration 0006: Expand Novel Categories & Rich Vietnamese Genre/Trope Tags

INSERT OR IGNORE INTO categories (id, slug, name, description, sort_order) VALUES
  ('cat-xianxia', 'tien-hiep', 'Tiên Hiệp & Tu Chân', 'Tu luyện trường sinh, độ kiếp phi thăng, tông môn và tiên ma đại chiến.', 7),
  ('cat-wuxia', 'kiem-hiep', 'Kiếm Hiệp & Võ Lâm', 'Giang hồ ân oán, võ học tuyệt kỹ và hiệp khách hành tẩu.', 8),
  ('cat-urban', 'do-thi', 'Đô Thị & Dị Năng', 'Đời sống hiện đại, thương chiến, dị năng thức tỉnh và giải trí.', 9),
  ('cat-historical', 'lich-su-quan-su', 'Lịch Sử & Quân Sự', 'Tranh bá thiên hạ, mưu lược triều đình, xuyên về cổ đại.', 10),
  ('cat-esports', 'vong-du-game', 'Võng Du & Esports', 'Game thực tế ảo, đấu trường chuyên nghiệp và chinh phục phó bản.', 11),
  ('cat-lightnovel', 'light-novel', 'Light Novel & Isekai', 'Chuyển sinh dị giới, học viện ma pháp và phiêu lưu phong cách Nhật.', 12),
  ('cat-apocalypse', 'mat-the-sinh-ton', 'Mạt Thế & Sinh Tồn', 'Thảm họa diệt thế, tang thi, cầu sinh và tiến hóa nhân loại.', 13),
  ('cat-comedy', 'hai-huoc-doi-thuong', 'Hài Hước & Chữa Lành', 'Nhẹ nhàng, dí dỏm, đời thường ấm áp và thư giãn.', 14);

INSERT OR IGNORE INTO tags (id, slug, name, tag_type, usage_count) VALUES
  -- Tiên Hiệp / Huyền Huyễn / Fantasy
  ('tag-tu-tien', 'tu-tien', 'Tu Tiên', 'genre', 12),
  ('tag-pham-nhan-luu', 'pham-nhan-luu', 'Phàm Nhân Lưu', 'genre', 9),
  ('tag-di-gioi', 'di-gioi', 'Dị Giới', 'genre', 11),
  ('tag-xuyen-khong', 'xuyen-khong', 'Xuyên Không', 'genre', 14),
  ('tag-trong-sinh', 'trong-sinh', 'Trọng Sinh', 'genre', 13),
  ('tag-vo-dich-luu', 'vo-dich-luu', 'Vô Địch Lưu', 'genre', 10),
  ('tag-cau-dao', 'cau-dao', 'Cẩu Đạo (Ẩn Nhẫn)', 'freeform', 8),
  ('tag-chu-thien', 'chu-thien-van-gioi', 'Chư Thiên Vạn Giới', 'genre', 7),
  ('tag-hong-hoang', 'hong-hoang', 'Hồng Hoang', 'fandom', 6),
  ('tag-ma-phap', 'ma-phap', 'Ma Pháp', 'genre', 9),
  ('tag-tay-phuong-ky-huyen', 'tay-phuong-ky-huyen', 'Tây Phương Kỳ Huyễn', 'genre', 8),
  ('tag-ngu-thu', 'ngu-thu', 'Ngự Thú', 'genre', 7),
  ('tag-luyen-dan', 'luyen-dan', 'Luyện Đan', 'freeform', 5),
  ('tag-kiem-tu', 'kiem-tu', 'Kiếm Tu', 'character', 8),
  ('tag-ma-dao', 'ma-dao', 'Ma Đạo', 'genre', 6),
  ('tag-xay-dung-the-luc', 'xay-dung-the-luc', 'Xây Dựng Thế Lực', 'genre', 9),

  -- Khoa Huyễn / Mạt Thế / Game / Vô Hạn Lưu
  ('tag-mat-the', 'mat-the', 'Mạt Thế', 'genre', 11),
  ('tag-cau-sinh', 'cau-sinh', 'Cầu Sinh', 'genre', 10),
  ('tag-vo-han-luu', 'vo-han-luu', 'Vô Hạn Lưu', 'genre', 12),
  ('tag-tinh-te', 'tinh-te', 'Tinh Tế (Vũ Trụ)', 'genre', 8),
  ('tag-co-giap', 'co-giap-mecha', 'Cơ Giáp (Mecha)', 'genre', 6),
  ('tag-ai-sci', 'tri-tue-nhan-tao', 'Trí Tuệ Nhân Tạo', 'genre', 7),
  ('tag-vong-du', 'vong-du', 'Võng Du', 'genre', 8),
  ('tag-pho-ban', 'pho-ban', 'Phó Bản', 'freeform', 7),
  ('tag-danh-dau', 'danh-dau', 'Đánh Dấu (Sign-in)', 'freeform', 8),
  ('tag-di-nang', 'di-nang', 'Dị Năng', 'genre', 9),

  -- Đô Thị / Ngôn Tình / Cổ Đại / Đời Thường
  ('tag-hien-dai', 'hien-dai', 'Hiện Đại', 'genre', 11),
  ('tag-hoc-duong', 'hoc-duong', 'Học Đường', 'genre', 10),
  ('tag-thanh-xuan', 'thanh-xuan-vuon-truong', 'Thanh Xuân Vườn Trường', 'genre', 8),
  ('tag-tong-tai', 'tong-tai', 'Tổng Tài', 'character', 7),
  ('tag-hao-mon', 'hao-mon-the-gia', 'Hào Môn Thế Gia', 'genre', 7),
  ('tag-gioi-giai-tri', 'gioi-giai-tri', 'Giới Giải Trí', 'genre', 6),
  ('tag-ngot-sung', 'ngot-sung', 'Ngọt Sủng', 'relationship', 10),
  ('tag-nguoc-tam', 'nguoc-tam', 'Ngược Tâm', 'relationship', 6),
  ('tag-chua-lanh', 'chua-lanh', 'Chữa Lành', 'freeform', 9),
  ('tag-co-dai', 'co-dai', 'Cổ Đại', 'genre', 9),
  ('tag-cung-dau', 'cung-dau', 'Cung Đấu', 'genre', 6),
  ('tag-dien-van', 'dien-van', 'Điền Văn', 'genre', 7),
  ('tag-nu-cuong', 'nu-cuong', 'Nữ Cường', 'character', 9),
  ('tag-sang-van', 'sang-van', 'Sảng Văn', 'freeform', 10),

  -- Kinh Dị / Linh Dị / Tâm Lý / Khác
  ('tag-linh-di', 'linh-di', 'Linh Dị', 'genre', 8),
  ('tag-quy-di', 'quy-di', 'Quỷ Dị (Huyền Bí)', 'genre', 10),
  ('tag-cthulhu', 'khac-to-lo', 'Khắc Tô Lỗ (Cthulhu)', 'genre', 7),
  ('tag-trinh-tham', 'trinh-tham', 'Trinh Thám', 'genre', 8),
  ('tag-muu-tri', 'muu-tri', 'Mưu Trí / Đấu Trí', 'character', 9),
  ('tag-hai-huoc', 'hai-huoc', 'Hài Hước', 'freeform', 10),
  ('tag-hac-am', 'hac-am', 'Hắc Ám', 'warning', 6),
  ('tag-isekai', 'isekai', 'Isekai', 'genre', 11);
