import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ACCOUNT_ID = 'e2791a6250da21eeb192cef487854851';
const D1_DB_ID = '53fa8673-2e51-4166-9572-ad624f297b48';
const CDN_BASE = 'https://cdn.thegioimoiomninovel.id.vn';

const APPLY = process.argv.includes('--apply');

function getWranglerOAuthToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  const cfgPath = path.join(process.env.APPDATA || '', 'xdg.config', '.wrangler', 'config', 'default.toml');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  const match = raw.match(/oauth_token\s*=\s*"([^"]+)"/);
  if (!match) throw new Error('Wrangler OAuth token not found.');
  return match[1];
}

async function d1Query(token, sql, params = []) {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${D1_DB_ID}/query`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, params }),
    }
  );
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(`D1 query failed: ${JSON.stringify(json.errors || json).slice(0, 300)}`);
  }
  return json.result?.[0]?.results || [];
}

function countMatches(text, regex) {
  const m = text.match(regex);
  return m ? m.length : 0;
}

function detectAudience(title, summary, sampleText) {
  const meta = `${title} ${summary}`.toLowerCase();
  const full = `${title}\n${summary}\n${sampleText}`.toLowerCase();

  let maleScore = 0;
  let femaleScore = 0;

  // Explicit Male MC signals in title/summary
  if (/(đam mỹ|nam tần|nam chủ|truyện nam|chàng rể|ở rể|chiến thần|long vương|thần y trở lại|phế thái tử|tiểu thư sinh|thiếu gia bị bỏ rơi|hậu cung của ta|ta có .* thê|sư nương|cẩu tại|ta ở|tông môn của ta|công pháp của ta|tên trộm|đế bá|thánh vương|nhất niệm vĩnh hằng|bách luyện thành thần|ngã dục phong thiên|vũ động càn khôn|già thiên|đấu phá|thôn phệ tinh không|mục thần ký|vạn cổ|vô thượng|tiên võ đế tôn|ma hoàng|hải tặc|hokage|tam quốc|bắc tống|huyện lệnh|chúa tể|khai cục|chứng đạo|chấn chỉnh thế giới)/iu.test(meta)) {
    maleScore += 12;
  }

  // Explicit Female MC signals in title/summary
  if (/(nữ chính|nữ phụ|nữ cường|cô vợ|gả cho|bị ép gả|gả kim thoa|thiên kim|tiểu thư|hoàng hậu|thái hậu|phi tần|cung đấu|trạch đấu|bụng bầu|mang thai|chị dâu|mẹ kế|chú à|cưng chiều tôi|bên anh|vị ngọt trái cấm|huỷ hôn|hủy hôn|từ hôn|con gái tiểu quan|bách hợp|ngôn tình|nữ thầy|trầm mê trong đêm|tình cũ|ranh giới nhập nhèm|freud của anh ấy|thư ly hôn|ly hôn sau cơn mưa|chiếc ghế thừa trong hôn thư|kết cục của kẻ qua đường|sư phụ ngày ngày cầu xin ta đừng phá cảnh|gia phả bên kia|người chọn đường cho chính mình)/iu.test(meta)) {
    femaleScore += 12;
  }

  // Đam Mỹ is male-male romance (MC is male); Bách hợp is female-female
  if (/(đam mỹ|công x thụ|niên hạ công|bá đạo công|nhược thụ|cường công|nam phụ cực phẩm)/iu.test(full)) {
    maleScore += 8;
  }
  if (/(bách hợp|nữ x nữ)/iu.test(full)) {
    femaleScore += 12;
  }

  // Chapter text pronoun / MC perspective frequency
  const sampleLow = sampleText.toLowerCase();
  const femalePronouns = countMatches(sampleLow, /(?<![\p{L}\p{N}])(nàng|cô ấy|cô nàng|thiếp|muội ấy|tỷ ấy)(?![\p{L}\p{N}])/gu);
  const malePronouns = countMatches(sampleLow, /(?<![\p{L}\p{N}])(hắn|gã|y|chàng|tiểu tử|thiếu niên|lão tử|tại hạ)(?![\p{L}\p{N}])/gu);

  if (femalePronouns > malePronouns * 1.4 && femalePronouns >= 6) {
    femaleScore += 6;
  } else if (malePronouns > femalePronouns * 1.4 && malePronouns >= 6) {
    maleScore += 6;
  } else {
    femaleScore += Math.min(3, femalePronouns / 10);
    maleScore += Math.min(3, malePronouns / 10);
  }

  // First-person female vs male hints
  if (/(em|thiếp|bổn cung|bản tiểu thư).{0,25}(chàng|hoàng thượng|vương gia|tổng tài|phu quân|chú ấy)/iu.test(sampleLow)) {
    femaleScore += 4;
  }
  if (/(ta|lão tử|bổn thiếu gia|bổn tọa|bổn tôn).{0,25}(nàng|sư muội|tiểu thư|nương tử)/iu.test(sampleLow)) {
    maleScore += 4;
  }

  return femaleScore > maleScore ? 'female' : 'male';
}

const CATEGORY_RULES = [
  { id: 'cat-stcv-bach-hop', weight: 14, re: /(bách hợp|nữ x nữ)/iu },
  { id: 'cat-bl-gl', weight: 14, re: /(đam mỹ|công x thụ|cường công|niên hạ công|song nam chủ|minh nhật tinh trình)/iu },
  { id: 'cat-apocalypse', weight: 11, re: /(mạt thế|tang thi|zombie|tận thế|biến dị thế giới|hạt nhân|thiên tai)/iu },
  { id: 'cat-litrpg', weight: 11, re: /(hệ thống|đánh dấu|sign in|cộng điểm|bảng thuộc tính|nhiệm vụ hệ thống|nạp tiền|rút thưởng|mười liên rút|cửa hàng ở dị giới|tăng thiên phú)/iu },
  { id: 'cat-esports', weight: 11, re: /(võng du|toàn dân trò chơi|game thực tế ảo|esports|liên minh huyền thoại|làm trò chơi|video cg)/iu },
  { id: 'cat-historical', weight: 11, re: /(tam quốc|đại minh|đại đường|bắc tống|nhà thanh|nhà hán|chiến quốc|lịch sử quân sự|huyện lệnh|tấu chương|bắn tỉa lạc về|tiết độ sứ)/iu },
  { id: 'cat-quick-transmigration', weight: 10, re: /(xuyên sách|xuyên nhanh|nữ phụ|nam phụ|xuyên thành|kết cục của kẻ qua đường|chiếc ghế thừa trong hôn thư)/iu },
  { id: 'cat-stcv-linh-di', weight: 10, re: /(linh dị|mao sơn|tróc quỷ|bắt ma|quỷ dị|ma ám|cương thi|phong thủy|thầy phong thuỷ|quỷ làm vui)/iu },
  { id: 'cat-mystery', weight: 10, re: /(trinh thám|phá án|cảnh sát hình sự|pháp y|thám tử|freud của anh ấy)/iu },
  { id: 'cat-stcv-showbiz', weight: 10, re: /(showbiz|giới giải trí|minh tinh|ảnh đế|ảnh hậu|ca sĩ|diễn viên|idol|đóng phim|tinh trình)/iu },
  { id: 'cat-ceo-showbiz', weight: 10, re: /(hào môn|tổng tài|tập đoàn|lục thiếu|hoắc thiếu|cố thiếu|ẩn hôn|hủy hôn|huỷ hôn|cô vợ bỏ trốn|chú à cưng chiều)/iu },
  { id: 'cat-youth-school', weight: 10, re: /(thanh xuân vườn trường|học đường|đại học|cấp ba|thanh mai trúc mã|ly hôn sau cơn mưa)/iu },
  { id: 'cat-farming-food', weight: 10, re: /(điền văn|làm ruộng|nông gia|mưu sinh|thập niên 70|thập niên 80|bao cấp|ẩm thực|nấu ăn)/iu },
  { id: 'cat-ancient-romance', weight: 10, re: /(cổ đại|vương gia|hoàng thượng|quyền thần|gả cho|bị ép gả|cung đấu|trạch đấu|tiểu quan kinh thành|gả kim thoa|thời phong kiến)/iu },
  { id: 'cat-fantasy-romance', weight: 10, re: /(huyền huyễn ngôn tình|tu tiên ngôn tình|tiên hiệp kỳ duyên|thần ẩn)/iu },
  { id: 'cat-comedy', weight: 9, re: /(hiện đại ngôn tình|vị ngọt trái cấm|trầm mê trong đêm dài|ranh giới nhập nhèm|tình cũ|theo quân|đại viện|quân nhân|gia phả bên kia|thư ly hôn|người chọn đường cho chính mình|tiếng gõ sau tường gạch)/iu },
  { id: 'cat-scifi', weight: 9, re: /(tinh tế|cơ giáp|hạm đội|liên bang|khoa huyễn|thôn phệ tinh không)/iu },
  { id: 'cat-xianxia', weight: 9, re: /(tiên hiệp|tu tiên|trúc cơ|kim đan|nguyên anh|hóa thần|độ kiếp|linh khí|luyện đan|đan thần|tiên đế|tiên triều|tiên võ|nhất niệm vĩnh hằng|côn luân|ma hoàng|già thiên|bách luyện thành thần|ngã dục phong thiên|vĩnh hằng thánh vương|trường sinh lộ hành)/iu },
  { id: 'cat-wuxia', weight: 9, re: /(kiếm hiệp|giang hồ|võ lâm|nội công|kiếm pháp|thiếu lâm|võ đang|minh chủ|tiêu cục)/iu },
  { id: 'cat-fanfic', weight: 10, re: /(đồng nhân|hokage|naruto|one piece|hải tặc|harry potter|marvel|conan|pokemon|kimetsu)/iu },
  { id: 'cat-stcv-di-nang', weight: 9, re: /(dị năng|thức tỉnh|siêu năng lực|linh khí khôi phục|danh sách cộng điểm)/iu },
  { id: 'cat-urban', weight: 8, re: /(đô thị|thần y|y thần|bác sĩ|luật sư|chủ tịch|doanh nhân|chàng rể|chiến thần|tuyến hỏa xa)/iu },
  { id: 'cat-fantasy', weight: 7, re: /(huyền huyễn|đấu khí|đấu đế|ma pháp|dị giới|đại lục|tông môn|võ hồn|thánh tử|đế bá|chí tôn|long hoàng|sát thần|chư thiên|vũ động càn khôn|chúa tể|mục thần ký|linh vũ thiên hạ|ngạo thế cửu trọng thiên)/iu },
];

function detectCategory(title, summary, sampleText, audience, availableCatIds) {
  const meta = `${title} ${summary}`;
  const full = `${title}\n${summary}\n${sampleText.slice(0, 4000)}`;
  const scores = new Map();

  for (const rule of CATEGORY_RULES) {
    if (!availableCatIds.has(rule.id)) continue;
    const metaHits = countMatches(meta, new RegExp(rule.re.source, 'giu'));
    const fullHits = countMatches(full, new RegExp(rule.re.source, 'giu'));
    let s = metaHits * rule.weight * 2.5 + Math.min(fullHits, 6) * (rule.weight * 0.55);
    if (s > 0) scores.set(rule.id, s);
  }

  if (audience === 'female') {
    if (scores.has('cat-urban') && !scores.has('cat-comedy')) {
      scores.set('cat-comedy', (scores.get('cat-urban') || 0) + 4);
    }
    if (scores.has('cat-historical') && /(gả|phi|hậu|vương gia|quyền thần)/iu.test(full)) {
      scores.set('cat-ancient-romance', (scores.get('cat-historical') || 0) + 6);
    }
  } else {
    for (const femCat of ['cat-comedy', 'cat-ancient-romance', 'cat-fantasy-romance', 'cat-romance']) {
      if (scores.has(femCat)) scores.set(femCat, scores.get(femCat) * 0.35);
    }
  }

  let bestId = audience === 'female' ? 'cat-comedy' : 'cat-fantasy';
  let bestScore = -1;
  for (const [id, sc] of scores) {
    if (sc > bestScore) {
      bestScore = sc;
      bestId = id;
    }
  }
  return availableCatIds.has(bestId) ? bestId : 'cat-fantasy';
}

const TAG_RULES = [
  { slug: 'he-thong', re: /(hệ thống|đánh dấu|cộng điểm|bảng thuộc tính|nhiệm vụ hệ thống|rút thưởng)/iu },
  { slug: 'xuyen-khong', re: /(xuyên không|xuyên qua|xuyên việt|xuyên tới|lạc về thời)/iu },
  { slug: 'trong-sinh', re: /(trọng sinh|sống lại|trùng sinh|kiếp trước|đời trước)/iu },
  { slug: 'tien-hiep', re: /(tiên hiệp|tu tiên|trúc cơ|kim đan|nguyên anh|độ kiếp|luyện đan)/iu },
  { slug: 'dong-phuong-huyen-huyen', re: /(huyền huyễn|đấu khí|võ hồn|tông môn|đại lục|chí tôn|đế bá)/iu },
  { slug: 'do-thi-sinh-hoat', re: /(đô thị|thành phố|bệnh viện|công ty|tập đoàn|chàng rể|chiến thần)/iu },
  { slug: 'mat-the-nguy-co', re: /(mạt thế|tang thi|zombie|tận thế|biến dị)/iu },
  { slug: 'di-nang', re: /(dị năng|thức tỉnh|siêu năng lực|linh khí khôi phục)/iu },
  { slug: 'chu-thien-van-gioi', re: /(chư thiên|vạn giới|đa vũ trụ|vô hạn lưu)/iu },
  { slug: 'xuyen-sach', re: /(xuyên sách|xuyên vào|nữ phụ|nam phụ|nguyên tác)/iu },
  { slug: 'hao-mon-the-gia', re: /(hào môn|tổng tài|lục thiếu|hoắc thiếu|cố thiếu|thiên kim|tập đoàn)/iu },
  { slug: 'ngot-sung', re: /(ngọt sủng|cưng chiều|sủng|ấm áp|yêu chiều)/iu },
  { slug: 'nu-cuong', femaleOnly: true, re: /(nữ cường|tự cường|mạnh mẽ|độc lập|vả mặt)/iu },
  { slug: 'sang-van', re: /(vả mặt|vô địch|bá đạo|nghiền ép|cực phẩm|tối cường|mạnh nhất)/iu },
  { slug: 'co-dai', re: /(cổ đại|vương gia|hoàng thượng|triều đình|hoàng cung|phong kiến|huyện lệnh)/iu },
  { slug: 'dien-van', re: /(điền văn|làm ruộng|nông gia|mưu sinh|làm giàu|thập niên)/iu },
  { slug: 'lam-giau', re: /(làm giàu|kinh doanh|kiếm tiền|cửa hàng|buôn bán|tỷ phú)/iu },
  { slug: 'thanh-xuan-vuon-truong', re: /(thanh xuân|vườn trường|học đường|đại học|cấp ba)/iu },
  { slug: 'xay-dung-the-luc', re: /(xây dựng thế lực|lĩnh chủ|tông chủ|tiên triều|lập quốc|tuyển đệ tử)/iu },
  { slug: 'linh-di', re: /(linh dị|mao sơn|tróc quỷ|bắt ma|quỷ dị|phong thủy)/iu },
  { slug: 'vo-dich', re: /(vô địch|mười liên rút|tối cường|bất bại|đứng đầu)/iu },
  { slug: 'cau-dao', re: /(lặng lẽ tu luyện|cẩu đạo|ẩn nhẫn|giấu nghề|ẩn cư)/iu },
  { slug: 'dam-my', re: /(đam mỹ|song nam chủ|công x thụ)/iu },
  { slug: 'bach-hop', re: /(bách hợp|nữ x nữ)/iu },
  { slug: 'lich-su-quan-su', re: /(tam quốc|quân sự|chiến tranh|đại minh|đại đường|bắc tống|nhà thanh|nhà hán|huyện lệnh|tiết độ sứ)/iu },
  { slug: 'hu-nghi-vong-du', re: /(võng du|trò chơi|game|thực tế ảo)/iu },
  { slug: 'the-gioi-tuong-lai', re: /(tinh tế|cơ giáp|hạm đội|thế giới tương lai|vũ trụ tinh không)/iu },
];

function detectTags(title, summary, sampleText, audience, catSlug, tagsBySlug) {
  const full = `${title}\n${summary}\n${sampleText.slice(0, 4500)}`;
  const chosen = [];
  const seen = new Set();

  const addTag = (slug) => {
    const t = tagsBySlug.get(slug);
    if (t && !seen.has(t.id)) {
      seen.add(t.id);
      chosen.push(t);
    }
  };

  addTag(audience === 'female' ? 'goc-nhin-nu' : 'goc-nhin-nam');

  if (catSlug && tagsBySlug.has(catSlug)) {
    addTag(catSlug);
  }

  const scored = [];
  for (const rule of TAG_RULES) {
    if (rule.femaleOnly && audience !== 'female') continue;
    if (!tagsBySlug.has(rule.slug)) continue;
    const hits =
      countMatches(`${title} ${summary}`, new RegExp(rule.re.source, 'giu')) * 3 +
      Math.min(5, countMatches(full, new RegExp(rule.re.source, 'giu')));
    if (hits > 0) scored.push({ slug: rule.slug, hits });
  }
  scored.sort((a, b) => b.hits - a.hits);

  for (const item of scored) {
    if (chosen.length >= 6) break;
    addTag(item.slug);
  }

  return chosen;
}

async function main() {
  const token = getWranglerOAuthToken();
  const [stories, categories, tags] = await Promise.all([
    d1Query(
      token,
      `SELECT s.id, s.slug, s.title, s.summary, s.audience, s.category_id, s.work_type, s.chapter_count,
              COALESCE(p.name, u.display_name) AS author_name
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       ORDER BY s.created_at DESC;`
    ),
    d1Query(token, 'SELECT id, slug, name FROM categories ORDER BY sort_order ASC;'),
    d1Query(token, 'SELECT id, slug, name, tag_type FROM tags WHERE canonical_tag_id IS NULL;'),
  ]);

  const catById = new Map(categories.map((c) => [c.id, c]));
  const availableCatIds = new Set(categories.map((c) => c.id));
  const tagsBySlug = new Map(tags.map((t) => [t.slug, t]));

  console.log(`Loaded ${stories.length} stories, ${categories.length} categories, ${tags.length} tags.`);

  const sampleMap = new Map();
  let idx = 0;
  async function worker() {
    while (idx < stories.length) {
      const s = stories[idx++];
      try {
        const res = await fetch(`${CDN_BASE}/packs/${s.id}/p50-0.json.gz`);
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          const raw =
            buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b
              ? zlib.gunzipSync(buf).toString('utf8')
              : buf.toString('utf8');
          const json = JSON.parse(raw);
          const chaps = (json.chapters || []).slice(0, 4);
          sampleMap.set(s.id, chaps.map((c) => `${c.title || ''}\n${c.md || ''}`).join('\n'));
          continue;
        }
      } catch {}
      sampleMap.set(s.id, '');
    }
  }
  await Promise.all(Array.from({ length: 10 }, worker));

  const updates = [];
  for (const s of stories) {
    const sample = sampleMap.get(s.id) || '';
    const nextAudience = detectAudience(s.title, s.summary || '', sample);
    const nextCatId = detectCategory(s.title, s.summary || '', sample, nextAudience, availableCatIds);
    const nextCat = catById.get(nextCatId);
    const nextTags = detectTags(s.title, s.summary || '', sample, nextAudience, nextCat?.slug, tagsBySlug);

    updates.push({
      story: s,
      nextAudience,
      nextCatId,
      nextCatName: nextCat?.name || nextCatId,
      nextTags,
    });
  }

  let changedAud = 0;
  let changedCat = 0;
  for (const u of updates) {
    const audDiff = u.story.audience !== u.nextAudience;
    const catDiff = u.story.category_id !== u.nextCatId;
    if (audDiff) changedAud++;
    if (catDiff) changedCat++;
    const tagStr = u.nextTags.map((t) => t.name).join(', ');
    const prevCatName = catById.get(u.story.category_id)?.name || u.story.category_id;
    console.log(
      `${audDiff || catDiff ? '[CHANGE]' : '[TAGS]  '} "${u.story.title}" | ${u.story.audience}->${u.nextAudience} | ${prevCatName}->${u.nextCatName} | Tags: ${tagStr}`
    );
  }
  console.log(`\nSummary: ${updates.length} stories analyzed (${changedAud} audience changes, ${changedCat} category changes).`);

  if (!APPLY) {
    console.log('\nDry-run complete. Run with --apply to write changes to remote D1.');
    return;
  }

  console.log('\nApplying updates to remote D1...');
  for (const u of updates) {
    await d1Query(
      token,
      `UPDATE stories SET audience = ?, category_id = ?, updated_at = datetime('now') WHERE id = ?;`,
      [u.nextAudience, u.nextCatId, u.story.id]
    );
    await d1Query(token, 'DELETE FROM story_tags WHERE story_id = ?;', [u.story.id]);
    for (const t of u.nextTags) {
      await d1Query(token, 'INSERT OR IGNORE INTO story_tags (story_id, tag_id) VALUES (?, ?);', [
        u.story.id,
        t.id,
      ]);
    }
    const tagsText = u.nextTags.map((t) => t.name).join(' ');
    await d1Query(token, 'DELETE FROM stories_fts WHERE story_id = ?;', [u.story.id]);
    await d1Query(
      token,
      'INSERT INTO stories_fts (story_id, title, summary, author_name, tags_text) VALUES (?, ?, ?, ?, ?);',
      [u.story.id, u.story.title, u.story.summary || '', u.story.author_name || '', tagsText]
    );
  }

  await d1Query(
    token,
    `UPDATE tags SET usage_count = (SELECT COUNT(*) FROM story_tags st WHERE st.tag_id = tags.id);`
  );

  console.log(`Done! Updated ${updates.length} stories, story_tags, tag usage counts, and stories_fts.`);
}

main().catch((err) => {
  console.error('ERROR:', err);
  process.exit(1);
});
