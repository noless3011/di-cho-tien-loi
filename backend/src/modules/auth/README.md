# backend/src/modules/auth

UC01 – Xác thực tài khoản.

**Người phụ trách:** Nguyễn Quang Thịnh  
**Kiểm thử chéo:** Phạm Quang Khánh


## Nội dung

- POST user/ (Register)
- POST user/login/
- POST user/logout/
- POST user/refresh-token/
- POST user/send-verification-code/
- POST user/verify-email/
- Quên mật khẩu (mở rộng)


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
