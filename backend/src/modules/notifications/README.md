# backend/src/modules/notifications

UC06 – Nhắc hạn sử dụng: job nền, thông báo, push FCM. Export notify().

**Người phụ trách:** Lê Văn Huy  
**Kiểm thử chéo:** Đỗ Trung Hiếu


## Nội dung

- Đăng ký device token
- Danh sách thông báo
- Đánh dấu đã đọc


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
