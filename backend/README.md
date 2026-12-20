# Backend – Đi chợ tiện lợi

Node.js 20+ · Express 5 · PostgreSQL. Mọi API nằm dưới `http://localhost:3001/it4788/`.

## Chạy

```bash
cd backend
npm install
npm run dev        # tự khởi động lại khi sửa code
npm test           # kiểm thử tự động trên CSDL tạm
npm run reset-db   # xóa CSDL cục bộ và tạo lại dữ liệu mẫu
```

**Không cần cài PostgreSQL:** mặc định dùng PGlite (PostgreSQL nhúng, lưu ở `backend/data/pgdata`). Muốn dùng PostgreSQL server
thì sao chép `.env.example` thành `.env` và đặt `DATABASE_URL`.

Lần chạy đầu tự chạy migration và tạo **tài khoản mẫu** (mật khẩu `123456`): `admin@gmail.com` (quản trị hệ thống),
`leader@gmail.com`, `member@gmail.com`, `con@gmail.com`, `test1@gmail.com`, `test2@gmail.com`.

**Mã xác minh email** in ra cửa sổ console của backend khi chưa cấu hình SMTP trong `.env`.

**Postman:** import `docs/postman/di-cho-tien-loi.postman_collection.json`, chạy "Login (leader)" trước, token tự được lưu.

## Cấu trúc

```
src/
  server.js        khởi động: mở CSDL -> migration -> seed -> lắng nghe
  app.js           Express app, CORS, xử lý lỗi, gắn các module dưới /it4788
  core/            phần dùng chung (xem core/README.md)
  modules/<tên>/   routes.js (tự nạp) + service.js + validators.js
db/
  migrations/      0xx_*.sql, chạy theo thứ tự, mỗi người một dải số
  seeds/           0xx_*.js, dữ liệu mẫu
test/              *.test.js (node:test), helpers.js khởi động server trên CSDL tạm
```

Hướng dẫn thêm module: **`src/core/README.md`**.

## API đã có

| Module | API |
|---|---|
| auth (UC01) | `POST user/` · `POST user/login/` · `POST user/logout/` · `POST user/refresh-token/` · `POST user/send-verification-code/` · `POST user/verify-email/` · mở rộng: `POST user/send-password-reset-code/`, `POST user/verify-password-reset-code/`, `POST user/reset-password/` |
| users (UC12) | `GET user/` · `PUT user/` (multipart, trường `image`) · `POST user/change-password/` · `DELETE user/` |

Phản hồi luôn có dạng `{ "code": "00047", "message": "...", "data": { ... } }`. Đăng nhập trả về
`data.accessToken` (15 phút), `data.refreshToken` (30 ngày, dùng một lần) và `data.user`.
Hết hạn access token → mã `00011`, ứng dụng gọi `user/refresh-token/` để lấy cặp token mới.

## Thông báo đẩy (FCM)

`notify()` ghi thông báo vào hộp thư rồi, **sau khi giao dịch COMMIT** và chỉ với thông báo mới (không trùng `dedupe_key`), đẩy tới mọi thiết bị của người nhận qua Firebase Cloud Messaging (`src/lib/push.js`).
Không cấu hình thì không đẩy, ứng dụng vẫn nhận thông báo qua hộp thư + polling.

- Local: `FIREBASE_SERVICE_ACCOUNT_FILE=<đường dẫn khóa service account, đặt ngoài repo>` trong `.env`.
- Render: dán nội dung JSON (hoặc base64) của khóa vào biến `FIREBASE_SERVICE_ACCOUNT`.
- `PUSH_PROVIDER=log` chỉ in ra console (dùng khi kiểm thử, xem `test/push.test.js`).
- API: `POST notification/device` `{ token, platform }` đăng ký thiết bị; `DELETE notification/device` `{ token }` hủy khi đăng xuất. Mã: 00439, 00440, lỗi 00441.
- Token FCM hết hiệu lực (người dùng gỡ app) bị xóa tự động khi FCM báo lỗi.
- Nhắc hạn chỉ được tạo (và đẩy) trong khung 07:00-21:59 giờ địa phương của người nhận.

## Trợ lý AI

Sao chép `.env.example` thành `.env` rồi chọn một trong hai (không cấu hình thì trợ lý chạy ngoại tuyến, dựa trên luật):

- **Claude**: `AI_API_KEY=<khóa Anthropic>` (mô hình mặc định `claude-opus-5-5`).
- **API theo định dạng OpenAI** (OpenAI, OpenRouter, Groq, Ollama, LM Studio, vLLM...): `AI_PROVIDER=openai`,
  `AI_API_KEY=<khóa>`, `AI_MODEL=<mô hình có hỗ trợ tool calling>`, và `AI_BASE_URL=<địa chỉ gốc gồm /v1>` nếu không dùng
  api.openai.com (ví dụ Ollama: `http://localhost:11434/v1`). Muốn gửi ảnh cho trợ lý thì mô hình phải đọc được ảnh.
