-- Migration 0015: Divide genres & stories into Truyện Nam (male) and Truyện Nữ (female)

ALTER TABLE categories ADD COLUMN audience_group TEXT NOT NULL DEFAULT 'male';
ALTER TABLE stories ADD COLUMN audience TEXT NOT NULL DEFAULT 'male';

CREATE INDEX IF NOT EXISTS idx_stories_audience ON stories(audience);
CREATE INDEX IF NOT EXISTS idx_categories_audience_group ON categories(audience_group, sort_order);

-- Assign existing female-oriented categories to 'female'
UPDATE categories
SET audience_group = 'female'
WHERE slug IN ('ngon-tinh', 'hai-huoc-doi-thuong');

-- Seed comprehensive Truyện Nữ (Female-oriented) categories
INSERT OR IGNORE INTO categories (id, slug, name, description, sort_order, audience_group) VALUES
  ('cat-ancient-romance', 'co-dai-cung-dau', 'Cổ Đại & Cung Đấu', 'Cung đấu, gia đấu, trạch đấu, vương phi và quyền mưu cổ đại.', 15, 'female'),
  ('cat-ceo-showbiz', 'hao-mon-giai-tri', 'Hào Môn & Giải Trí', 'Tổng tài, hào môn thế gia, cưới trước yêu sau và giới showbiz.', 16, 'female'),
  ('cat-fantasy-romance', 'huyen-huyen-ngon-tinh', 'Huyền Huyễn Ngôn Tình', 'Tiên hiệp ngôn tình, ma cà rồng, dị giới lãng mạn và nữ cường kỳ ảo.', 17, 'female'),
  ('cat-quick-transmigration', 'xuyen-nhanh-trong-sinh', 'Xuyên Nhanh & Xuyên Sách', 'Mau xuyên, trọng sinh báo thù, nữ phụ phản diện và hệ thống nữ chính.', 18, 'female'),
  ('cat-youth-school', 'thanh-xuan-hoc-duong', 'Thanh Xuân & Học Đường', 'Tình đầu trong sáng, vườn trường, thanh mai trúc mã và trưởng thành.', 19, 'female'),
  ('cat-farming-food', 'dien-van-my-thuc', 'Điền Văn & Mỹ Thực', 'Làm giàu, trồng trọt, ẩm thực, niên đại văn và đời thường ấm áp.', 20, 'female'),
  ('cat-bl-gl', 'dam-my-bach-hop', 'Đam Mỹ & Bách Hợp', 'Tình cảm lãng mạn đa sắc, nguyên đam, bách hợp và cứu rỗi.', 21, 'female');

-- Ensure newly inserted categories have audience_group = 'female' even if previously existed
UPDATE categories
SET audience_group = 'female'
WHERE slug IN (
  'ngon-tinh',
  'hai-huoc-doi-thuong',
  'co-dai-cung-dau',
  'hao-mon-giai-tri',
  'huyen-huyen-ngon-tinh',
  'xuyen-nhanh-trong-sinh',
  'thanh-xuan-hoc-duong',
  'dien-van-my-thuc',
  'dam-my-bach-hop'
);

-- Classify existing stories matching female categories or female romance themes
UPDATE stories
SET audience = 'female'
WHERE category_id IN (SELECT id FROM categories WHERE audience_group = 'female')
   OR id = 'sty-68844833-b';
