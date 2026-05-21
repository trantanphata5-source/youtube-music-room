# 🎵 MusicRoom — Nghe Nhạc YouTube Cùng Nhau Thời Gian Thực

Ứng dụng web giúp tạo phòng nghe nhạc trực tuyến từ YouTube. Hỗ trợ tìm kiếm, thêm bài hát vào hàng đợi, biểu quyết qua bài (vote skip), trò chuyện trực tuyến và **đồng bộ hóa thời gian phát nhạc chính xác** giữa các thành viên.

---

## 🚀 Tính Năng Chính

*   **Tạo phòng & Tham gia phòng:** Tạo phòng riêng lập tức hoặc tham gia qua mã phòng.
*   **Đồng bộ phát nhạc thời gian thực:** Đồng bộ chuẩn từng giây trạng thái tạm dừng, phát tiếp và tua nhanh giữa tất cả mọi người trong phòng theo thời gian thực của chủ phòng (Host).
*   **Tìm kiếm & Thêm bài hát:** Nhập từ khóa hoặc dán link YouTube để tự động lấy nhạc.
*   **Vote skip:** Biểu quyết bỏ qua bài hát hiện tại.
*   **Real-time Chat:** Trò chuyện thân thiện với các thành viên khác trong phòng.
*   **Giao diện Glassmorphism cao cấp:** Thiết kế tối màu hiện đại, mượt mà và trực quan.

---

## 💻 Chạy Cục Bộ (Local)

Để chạy thử nghiệm trên máy tính của bạn:

1.  Mở terminal tại thư mục dự án.
2.  Cài đặt các thư viện cần thiết:
    ```bash
    npm install
    ```
3.  Khởi động server phát triển:
    ```bash
    npm run dev
    ```
4.  Mở trình duyệt truy cập: [http://localhost:3000](http://localhost:3000)
5.  *(Khuyên dùng)* Mở thêm một tab ẩn danh để thử nghiệm tính năng tham gia phòng và đồng bộ thời gian phát nhạc.

---

## 📦 Hướng Dẫn Deploy Lên GitHub & Môi Trường Cloud (Vercel + Render)

Vì **Vercel** hoạt động trên mô hình Serverless nên không hỗ trợ WebSocket duy trì liên tục. Do đó chúng ta sẽ deploy mô hình chuyên nghiệp:
*   **Giao diện Frontend (Web tĩnh):** Deploy trên **Vercel** (Cực nhanh, tối ưu SEO).
*   **Server Backend (Socket.io):** Deploy trên **Render** (Miễn phí, hỗ trợ WebSocket 24/7).

### Bước 1: Lưu Code Lên GitHub Cá Nhân
1.  Khởi tạo Git tại thư mục dự án:
    ```bash
    git init
    git branch -M main
    ```
2.  Thêm toàn bộ file vào git (File cấu hình `.gitignore` đã được tạo để bỏ qua thư mục `node_modules` nặng):
    ```bash
    git add .
    git commit -m "feat: complete music room with playback sync & deploy configurations"
    ```
3.  Tạo một repository mới trống trên GitHub của bạn (ví dụ đặt tên là `youtube-music-room`).
4.  Liên kết và đẩy code lên GitHub của bạn (thay URL bằng link của bạn):
    ```bash
    git remote add origin https://github.com/USERNAME/youtube-music-room.git
    git push -u origin main
    ```

---

### Bước 2: Deploy Backend lên Render (Miễn Phí)
1.  Truy cập trang [Render.com](https://render.com) và đăng nhập bằng tài khoản GitHub của bạn.
2.  Tại giao diện Dashboard, chọn **New** ➡️ **Web Service**.
3.  Chọn repository `youtube-music-room` bạn vừa đẩy lên.
4.  Thiết lập thông số cấu hình:
    *   **Name:** `youtube-music-room-backend` (hoặc tên tùy chọn).
    *   **Region:** Chọn khu vực gần Việt Nam nhất (ví dụ: `Singapore` hoặc `Oregon`).
    *   **Build Command:** `npm install`
    *   **Start Command:** `npm start`
    *   **Instance Type:** Chọn gói **Free** (Miễn phí).
5.  Nhấn **Create Web Service**.
6.  Đợi vài phút để Render build xong. Sau khi hoàn tất, bạn sẽ nhận được một đường link URL backend dạng:
    `https://youtube-music-room-backend.onrender.com`

---

### Bước 3: Cập Nhật Cấu Hình Vercel & Deploy Frontend
Để Vercel chuyển hướng yêu cầu Socket.io về Render một cách tự động và bảo mật (tránh lỗi CORS):

1.  Mở file [vercel.json](file:///d:/TRAN%20TAN%20PHAT/2.%20TR%E1%BA%A6N%20T%E1%BA%A4N%20PH%C3%81T%20-%202026/2.%20PH%C3%92NG%20K%E1%BB%B8%20THU%E1%BA%ACT%20&%20AN%20TO%C3%80N-PCVT/9.%20AG-PCVT/youtube-music-room/vercel.json) trong thư mục dự án của bạn.
2.  Thay thế URL Render của bạn vào vị trí `destination` của `/api` và `/socket.io`:
    ```json
    {
      "cleanUrls": true,
      "rewrites": [
        {
          "source": "/api/:path*",
          "destination": "https://youtube-music-room-backend.onrender.com/api/:path*"
        },
        {
          "source": "/socket.io/:path*",
          "destination": "https://youtube-music-room-backend.onrender.com/socket.io/:path*"
        },
        {
          "source": "/:path*",
          "destination": "/public/:path*"
        }
      ]
    }
    ```
3.  Commit và đẩy thay đổi lên GitHub:
    ```bash
    git add vercel.json
    git commit -m "config: update production backend url"
    git push origin main
    ```
4.  Truy cập [Vercel.com](https://vercel.com) và đăng nhập bằng tài khoản GitHub.
5.  Chọn **Add New** ➡️ **Project**.
6.  Import repository `youtube-music-room`.
7.  Tại phần **Configure Project**:
    *   *Không cần chỉnh sửa gì thêm* (Vercel sẽ tự động đọc file `vercel.json` để chạy định tuyến).
8.  Nhấp **Deploy**.
9.  Vercel sẽ cấp cho bạn một đường link giao diện cực kỳ nhanh chóng. Bạn có thể truy cập, chia sẻ link này cho bạn bè tham gia phòng nghe nhạc hoàn toàn trực tuyến! 🎉

---

## 👨‍💻 Sử Dụng Chế Độ Autoclick
Nếu bạn cần tự động bấm duyệt (accept/allow) hoặc chạy tự động, bạn có thể thiết lập các công cụ click tự động nhắm vào vị trí nút bấm trong phòng nghe nhạc để có phản hồi tức thì khi có người tham gia hoặc gửi yêu cầu.
