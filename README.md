# 🎵 MusicRoom — Nghe nhạc YouTube cùng bạn bè

Ứng dụng web cho phép tạo phòng nghe nhạc YouTube chung, vote skip bài, chat thời gian thực.

**100% Serverless** — Chạy hoàn toàn trên **Vercel** (frontend) + **Google Sheets** (database) + **Google Apps Script** (backend API).

---

## 🏗️ Kiến trúc

```
┌─────────────┐    HTTP Polling     ┌──────────────────┐     Read/Write     ┌──────────────┐
│  Browser     │ ◄────────────────► │  Google Apps      │ ◄────────────────► │ Google Sheets │
│  (Vercel)    │    (mỗi 2.5s)      │  Script Web App   │                    │ (Database)    │
└──────┬───────┘                    └──────────────────┘                    └──────────────┘
       │
       │  /api/search
       ▼
┌─────────────┐
│ Vercel       │
│ Serverless   │  (youtube-sr)
│ Function     │
└─────────────┘
```

## ✨ Tính năng

- 🎶 Phát nhạc YouTube đồng bộ cho tất cả thành viên
- 🔍 Tìm kiếm bài hát theo tên hoặc dán link YouTube
- ⏭️ Vote skip — bỏ phiếu để qua bài (cần >50% thành viên)
- 💬 Chat thời gian thực trong phòng
- 👥 Quản lý phòng với mã phòng 6 ký tự
- 🎨 Giao diện Glassmorphism premium
- 📊 Dữ liệu lưu trữ trực quan trên Google Sheets

---

## 🚀 Hướng dẫn triển khai (Deploy)

### Bước 1: Cài đặt Google Apps Script (Backend API)

1. Mở Google Sheets của bạn:
   - [https://docs.google.com/spreadsheets/d/14WqRko53_vpVGZdRuW1e7-VienyjjvuA4GsG9rFL52Q/edit](https://docs.google.com/spreadsheets/d/14WqRko53_vpVGZdRuW1e7-VienyjjvuA4GsG9rFL52Q/edit)

2. Vào menu **Tiện ích mở rộng** → **Apps Script** (Extensions → Apps Script)

3. Xóa toàn bộ nội dung mặc định trong trình soạn thảo

4. Copy và dán toàn bộ nội dung file `google-apps-script.js` (file này nằm trong thư mục artifacts của dự án, hoặc xem phần **Mã nguồn Apps Script** bên dưới)

5. Nhấn **Lưu** (Ctrl+S), đặt tên project: `MusicRoom Backend`

6. Nhấn **Triển khai** → **Triển khai mới** (Deploy → New deployment):
   - Chọn loại: **Ứng dụng web** (Web app)
   - Mô tả: `MusicRoom API v1`
   - Thực thi với tư cách: **Tôi** (Me)
   - Ai có quyền truy cập: **Bất kỳ ai** (Anyone)
   - Nhấn **Triển khai** (Deploy)

7. **Cấp quyền**: Khi được hỏi, nhấn **Xem lại quyền** → chọn tài khoản Google → **Nâng cao** → **Đi tới MusicRoom Backend (không an toàn)** → **Cho phép**

8. **SAO CHÉP URL Web App** — URL có dạng:
   ```
   https://script.google.com/macros/s/AKfycbw.../exec
   ```

### Bước 2: Cấu hình URL trong ứng dụng

Mở file `public/app.js`, tìm dòng 6 và thay thế URL:

```javascript
// DÁN ĐƯỜNG DẪN WEB APP GOOGLE APPS SCRIPT CỦA BẠN VÀO ĐÂY:
const GAS_API_URL = "https://script.google.com/macros/s/YOUR_SCRIPT_ID/exec";
```

Thay `YOUR_SCRIPT_ID` bằng URL bạn vừa sao chép ở Bước 1.

### Bước 3: Đẩy code lên GitHub

```bash
# Nếu chưa có repo trên GitHub, tạo repo mới tên "youtube-music-room"
# Sau đó chạy các lệnh sau:

cd youtube-music-room

git add -A
git commit -m "feat: migrate to serverless (Vercel + Google Sheets)"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/youtube-music-room.git
git push -u origin main
```

### Bước 4: Deploy lên Vercel

1. Truy cập [https://vercel.com](https://vercel.com) và đăng nhập bằng GitHub

2. Nhấn **Add New → Project**

3. Chọn repository `youtube-music-room` từ danh sách

4. Cấu hình:
   - **Framework Preset**: Other
   - **Build Command**: _(để trống)_
   - **Output Directory**: `public`

5. Nhấn **Deploy** — Vercel sẽ tự động build và deploy!

6. Sau khi deploy thành công, bạn sẽ nhận được URL dạng:
   ```
   https://youtube-music-room-xxx.vercel.app
   ```

### Bước 5: Kiểm tra

1. Mở URL Vercel trên trình duyệt
2. Nhập tên → Tạo phòng mới
3. Mở Google Sheets — bạn sẽ thấy các sheet `Rooms`, `Users`, `Queue`, `Chat`, `Votes` được tạo tự động!

---

## 📊 Cấu trúc dữ liệu Google Sheets

Ứng dụng sẽ tự động tạo 5 sheet khi có người dùng đầu tiên:

### Sheet: `Rooms`
| Cột | Mô tả |
|-----|-------|
| RoomCode | Mã phòng 6 ký tự |
| HostId | ID của chủ phòng |
| CurrentIndex | Vị trí bài hát đang phát |
| PlaybackState | `playing` / `paused` |
| PlaybackTime | Thời gian phát (giây) |
| LastSyncTime | Timestamp đồng bộ cuối |
| CreatedAt | Thời điểm tạo phòng |

### Sheet: `Users`
| Cột | Mô tả |
|-----|-------|
| RoomCode | Mã phòng |
| UserId | ID người dùng |
| Username | Tên hiển thị |
| LastActive | Timestamp heartbeat cuối |

### Sheet: `Queue`
| Cột | Mô tả |
|-----|-------|
| RoomCode | Mã phòng |
| SongId | ID bài hát (uuid) |
| VideoId | YouTube Video ID |
| Title | Tên bài hát |
| AddedBy | Người thêm |
| Position | Vị trí trong hàng đợi |

### Sheet: `Chat`
| Cột | Mô tả |
|-----|-------|
| RoomCode | Mã phòng |
| Type | `user` / `system` |
| Username | Tên người gửi |
| Message | Nội dung tin nhắn |
| Timestamp | Thời điểm gửi |

### Sheet: `Votes`
| Cột | Mô tả |
|-----|-------|
| RoomCode | Mã phòng |
| UserId | ID người vote |
| Username | Tên người vote |

---

## 📁 Cấu trúc thư mục

```
youtube-music-room/
├── api/
│   └── search.js          # Vercel Serverless Function (tìm kiếm YouTube)
├── public/
│   ├── index.html          # Giao diện chính
│   ├── app.js              # Client-side logic (HTTP polling → Google Sheets)
│   └── style.css           # Glassmorphism UI
├── package.json            # Dependencies (chỉ youtube-sr)
├── vercel.json             # Cấu hình routing Vercel
└── README.md
```

---

## 🔧 Cập nhật Google Apps Script

Khi bạn chỉnh sửa code trong Apps Script:

1. Vào **Triển khai** → **Quản lý triển khai** (Manage deployments)
2. Nhấn biểu tượng ✏️ (chỉnh sửa) ở deployment hiện tại
3. Chọn **Phiên bản**: **Triển khai mới** (New version)
4. Nhấn **Triển khai** (Deploy)

> ⚠️ **Lưu ý**: URL Web App **không thay đổi** khi cập nhật version.

---

## ❓ Xử lý lỗi thường gặp

| Lỗi | Nguyên nhân | Giải pháp |
|-----|-------------|-----------|
| "Không thể kết nối đến Google Sheets" | URL Apps Script sai | Kiểm tra lại URL ở `app.js` dòng 6 |
| CORS error | Apps Script chưa deploy đúng | Deploy lại với quyền "Anyone" |
| Sheets không tạo tự động | Chưa cấp quyền cho Apps Script | Chạy lại bước cấp quyền |
| Tìm kiếm không hoạt động | Vercel chưa deploy hoặc thiếu dependency | Kiểm tra `package.json` có `youtube-sr` |

---

## 📄 License

MIT License — Sử dụng tự do cho mục đích cá nhân và thương mại.
