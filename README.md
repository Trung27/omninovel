# OmniNovel — Nền Tảng Tiểu Thuyết Hợp Nhất 5 Trong 1 (Cloudflare Edge)

Hợp nhất tinh hoa từ **Fictioneer + Novel + Novel-Plus + AO3 (OTWArchive) + Kiption** thành một nền tảng duy nhất trên **Cloudflare Workers (SSR Edge) + Cloudflare D1 (SQL + FTS5) + Cloudflare R2 (Object Storage)**.

## Cách thêm nhiều tài khoản Gmail làm Quản trị viên (Admin)

Hệ thống hỗ trợ **2 lớp quản lý Gmail Admin** đồng bộ:
1. **Biến môi trường (`ADMIN_EMAILS`)** trong `.dev.vars` (local) hoặc Cloudflare Dashboard Secrets (production):
   ```env
   ADMIN_EMAILS=gmail1@gmail.com,gmail2@gmail.com,gmail3@gmail.com
   ```
   Bất kỳ Gmail nào nằm trong `ADMIN_EMAILS` khi đăng nhập qua Google OAuth sẽ tự động được nâng lên `super_admin`.
2. **Quản lý trực tiếp trên giao diện `/admin`**:
   Admin hiện tại có thể thêm/gỡ thêm các tài khoản Gmail khác (`admin`, `super_admin`, `moderator`) vào bảng `admin_whitelist` ngay trên web mà không cần deploy lại.

## Chạy thử trên máy cá nhân (Local Dev)

```bash
npm install
npm run db:migrate:local
npm run dev
```

Mở `http://localhost:8787`, bấm **Đăng nhập Gmail** và dùng Gmail đã cấu hình trong `.dev.vars` (mặc định `admin@gmail.com`).

## Triển khai lên Cloudflare (Production)

1. Tạo D1 database và R2 bucket:
   ```bash
   npx wrangler d1 create omninovel-db
   npx wrangler r2 bucket create omninovel-media
   ```
2. Cập nhật `database_id` trong `wrangler.toml`.
3. Nạp bí mật:
   ```bash
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put ADMIN_EMAILS
   ```
4. Chạy migration & deploy:
   ```bash
   npm run db:migrate:remote
   npm run deploy
   ```
