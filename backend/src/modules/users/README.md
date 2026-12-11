# backend/src/modules/users

UC12 – Quản lý tài khoản cá nhân.

**Người phụ trách:** Nguyễn Quang Thịnh  
**Kiểm thử chéo:** Phạm Quang Khánh


## Nội dung

- GET user/
- PUT user/ (kèm ảnh)
- POST user/change-password/
- DELETE user/


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
