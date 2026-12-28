-- OmniNovel Initial Seed Data (Categories, Tags, Feature Flags, Demo Story)

INSERT OR IGNORE INTO categories (id, slug, name, description, sort_order) VALUES
  ('cat-fantasy', 'huyen-huyen', 'Huyền Huyễn & Kỳ Ảo', 'Thế giới ma pháp, dị giới, tu tiên và huyền ảo phương Đông/Tây.', 1),
  ('cat-scifi', 'khoa-huyen', 'Khoa Huyễn & Cyberpunk', 'Du hành vũ trụ, AI, tận thế và tương lai.', 2),
  ('cat-romance', 'ngon-tinh', 'Ngôn Tình & Đời Thường', 'Tình cảm lãng mạn, chữa lành, học đường và đô thị.', 3),
  ('cat-fanfic', 'dong-nhan', 'Đồng Nhân (Fanfiction)', 'Sáng tác dựa trên thế giới, nhân vật và fandom yêu thích (chuẩn AO3).', 4),
  ('cat-mystery', 'trinh-tham', 'Trinh Thám & Kinh Dị', 'Phá án, tâm lý, linh dị và sinh tồn.', 5),
  ('cat-litrpg', 'he-thong-litrpg', 'Hệ Thống & LitRPG', 'Thăng cấp, bảng chỉ số, xuyên không và xây dựng thế lực.', 6);

INSERT OR IGNORE INTO tags (id, slug, name, tag_type, usage_count) VALUES
  ('tag-original', 'original-work', 'Nguyên Tác', 'fandom', 1),
  ('tag-slowburn', 'slow-burn', 'Slow Burn', 'freeform', 1),
  ('tag-worldbuilding', 'worldbuilding', 'Xây Dựng Thế Giới', 'genre', 1),
  ('tag-strong-lead', 'nhan-vat-chinh-thong-minh', 'Nhân Vật Chính Thông Minh', 'character', 1),
  ('tag-no-warning', 'khong-canh-bao', 'Không Có Cảnh Báo Nội Dung', 'warning', 1),
  ('tag-system', 'he-thong', 'Hệ Thống', 'genre', 1),
  ('tag-cyberpunk', 'cyberpunk', 'Cyberpunk', 'genre', 1);

INSERT OR IGNORE INTO feature_flags (key, enabled, description) VALUES
  ('tts_reader', 1, 'Bật tính năng đọc truyện bằng giọng nói (Text-to-Speech) trong trình đọc'),
  ('paragraph_comments', 1, 'Bật bình luận theo từng đoạn văn (Novel-Plus)'),
  ('epub_export', 1, 'Cho phép xuất truyện ra định dạng EPUB lưu cache trên Cloudflare R2'),
  ('open_registration', 1, 'Cho phép người dùng mới đăng ký tài khoản tự do'),
  ('author_self_publish', 1, 'Cho phép thành viên tự đăng truyện không cần duyệt trước');

INSERT OR IGNORE INTO admin_whitelist (email, role, note, added_by_email) VALUES
  ('trungykh2017@gmail.com', 'super_admin', 'Quản trị viên chính (chủ sở hữu)', 'system'),
  ('phamanhphuc1vt123@gmail.com', 'super_admin', 'Quản trị viên chính (chủ sở hữu)', 'system');

INSERT OR IGNORE INTO users (id, email, username, display_name, role, is_verified, bio) VALUES
  ('usr-system-admin', 'admin@gmail.com', 'omninovel_admin', 'Quản Trị OmniNovel', 'super_admin', 1, 'Tài khoản quản trị mẫu của hệ thống hợp nhất 5 nền tảng tiểu thuyết.');

INSERT OR IGNORE INTO pseuds (id, user_id, name, bio, is_default) VALUES
  ('psd-admin-1', 'usr-system-admin', 'Mặc Phong', 'Bút danh sáng tác kỳ ảo & khoa huyễn.', 1);

INSERT OR IGNORE INTO stories (
  id, slug, title, summary, author_id, pseud_id, category_id,
  rating, status, language, is_published, is_featured,
  word_count, chapter_count, views, kudos_count, bookmarks_count, follows_count
) VALUES (
  'sty-demo-1',
  'bien-nien-su-thanh-pho-bien-edge',
  'Biên Niên Sử Thành Phố Mây Edge',
  'Giữa giao điểm của năm thế giới tiểu thuyết, một thủ thư trẻ phát hiện ra kho lưu trữ cổ đại có thể kết nối ký ức của hàng triệu độc giả. Truyện mẫu tích hợp đầy đủ tính năng: Tag đa chiều chuẩn AO3, trình đọc tùy biến + TTS chuẩn Fictioneer, và đồng bộ tiến độ đọc theo thời gian thực.',
  'usr-system-admin',
  'psd-admin-1',
  'cat-fantasy',
  'T',
  'ongoing',
  'vi',
  1,
  1,
  410,
  2,
  128,
  24,
  11,
  19
);

INSERT OR IGNORE INTO story_tags (story_id, tag_id) VALUES
  ('sty-demo-1', 'tag-original'),
  ('sty-demo-1', 'tag-worldbuilding'),
  ('sty-demo-1', 'tag-strong-lead'),
  ('sty-demo-1', 'tag-no-warning');

INSERT OR IGNORE INTO chapters (
  id, story_id, chapter_number, title, slug, content_md,
  author_note_top, author_note_bottom, word_count, is_published, views
) VALUES
(
  'chp-demo-1',
  'sty-demo-1',
  1,
  'Chương 1: Cánh Cổng Thư Viện Năm Cõi',
  'chuong-1-canh-cong-thu-vien-nam-coi',
  'Ánh đèn hổ phách hắt xuống những giá sách cao vút tận trần vòm kính. Lâm Phong đặt nhẹ chiếc đèn lồng lên mặt bàn gỗ sồi, nơi năm cuốn bản thảo cổ đang phát sáng với năm sắc màu hoàn toàn khác biệt.

Cuốn thứ nhất mang hoa văn của những thẻ phân loại tinh xảo, liên kết từng mối quan hệ nhân vật như một chòm sao. Cuốn thứ hai lại tỏa ra nhịp điệu dịu êm, tự động điều chỉnh ánh sáng và giọng đọc theo từng nhịp thở của người mở trang.

"Nếu hợp nhất cả năm cuốn lại làm một," người giữ khóa khẽ nói, "ta sẽ có một thư viện không bao giờ sụp đổ dù gió bão ngoài rìa thế giới có lớn đến đâu."

Lâm Phong hít một hơi thật sâu, đặt tay lên ấn ký trung tâm. Từng dòng chữ bắt đầu chảy tràn qua những mạch ánh sáng, hòa quyện thành một bản giao hưởng mới của văn chương.',
  'Chào mừng bạn đến với OmniNovel Đợt 1! Hãy thử nút Nghe TTS, đổi giao diện Đêm/Sepia, và bấm Thả Kudos bên dưới.',
  'Hết chương 1 — tiến độ đọc của bạn đã được tự động đồng bộ!',
  210,
  1,
  86
),
(
  'chp-demo-2',
  'sty-demo-1',
  2,
  'Chương 2: Dòng Chảy Của Những Ký Ức Liên Kết',
  'chuong-2-dong-chay-cua-nhung-ky-uc-lien-ket',
  'Sáng hôm sau, toàn bộ Thành Phố Mây bừng tỉnh trong tiếng chuông báo chương mới. Ở quảng trường trung tâm, bảng xếp hạng pha lê tự động cập nhật từng lượt đọc, từng dấu trang và từng lời khen của độc giả từ khắp mọi nơi.

Những tác giả trẻ không còn phải chia tách tác phẩm của mình ở năm tòa tháp xa xôi nữa. Chỉ cần một lần đặt bút, bản thảo lập tức chạm đến tủ sách của những người đang chờ đợi, kèm theo ảnh bìa sắc nét lưu trữ tại kho mây bất diệt.

"Đây mới chỉ là đợt khởi đầu," Lâm Phong mỉm cười ghi vào sổ nhật ký. "Khi những bình luận bên lề đoạn văn và bộ sưu tập cộng đồng thức giấc, thế giới này sẽ còn sống động hơn gấp bội."',
  'Mẹo: Đăng nhập bằng tài khoản Gmail Admin để mở Studio Tác Giả và thêm các địa chỉ Gmail quản trị khác.',
  'Cảm ơn bạn đã trải nghiệm chương 2!',
  200,
  1,
  42
);

INSERT OR IGNORE INTO stories_fts (story_id, title, summary, author_name, tags_text) VALUES (
  'sty-demo-1',
  'Biên Niên Sử Thành Phố Mây Edge',
  'Giữa giao điểm của năm thế giới tiểu thuyết, một thủ thư trẻ phát hiện ra kho lưu trữ cổ đại có thể kết nối ký ức của hàng triệu độc giả.',
  'Mặc Phong Quản Trị OmniNovel',
  'Nguyên Tác Xây Dựng Thế Giới Nhân Vật Chính Thông Minh Không Có Cảnh Báo Nội Dung'
);
