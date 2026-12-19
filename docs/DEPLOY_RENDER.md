# Triển khai backend lên Render (miễn phí, dùng thử 1 tuần)

Render không kéo được từ GitLab nội bộ của nhóm, nên cần một bản sao trên GitHub (kho riêng tư vẫn được) hoặc GitLab.com.
Đĩa của Render miễn phí bị xóa mỗi lần khởi động lại, vì vậy dùng thêm Postgres miễn phí để giữ dữ liệu.

1. **Postgres miễn phí (Neon):** tạo project tại neon.tech, sao chép *connection string* (dạng `postgresql://...?sslmode=require`).
2. **Đẩy mã lên GitHub:** tạo kho mới, `git remote add github <url>` rồi `git push github <nhánh>`.
3. **Render:** New + → *Blueprint* → chọn kho (Render đọc `render.yaml`). Khi được hỏi, nhập:
   - `DATABASE_URL` = chuỗi kết nối Neon
   - `AI_API_KEY` = khóa DeepSeek
4. Chờ build xong, mở `https://<tên>.onrender.com/health` phải thấy `"code":"00000"`.
5. **Mã OTP** (đăng ký, quên mật khẩu): chưa cấu hình SMTP nên mã được in ra *Logs* của dịch vụ trên Render.
   Muốn gửi email thật, thêm `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
6. Dịch vụ miễn phí ngủ sau ~15 phút không có truy cập; lần gọi đầu tiên sau đó mất khoảng 50 giây.
   Mở trang `/health` trước khi demo để đánh thức.

## Ứng dụng di động

```bash
cd frontend
flutter build apk --release --dart-define=API_BASE_URL=https://<tên>.onrender.com
# file: build/app/outputs/flutter-apk/app-release.apk
```

Hoặc cài bản đã build rồi nhập địa chỉ máy chủ ở màn hình đăng nhập (dòng "Máy chủ").
Ảnh người dùng tải lên nằm trên đĩa tạm của Render nên sẽ mất khi dịch vụ khởi động lại (ảnh thực phẩm mặc định thì được tạo lại).
