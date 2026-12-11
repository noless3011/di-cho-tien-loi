# backend/src/modules/admin

UC11 – Quản trị hệ thống: tài khoản, danh mục, đơn vị, nhật ký.

**Người phụ trách:** Phạm Quang Khánh  
**Kiểm thử chéo:** Nguyễn Minh Dũng


## Nội dung

- GET/POST/PUT/DELETE admin/category/
- GET/POST/PUT/DELETE admin/unit/
- GET admin/logs/
- Quản lý tài khoản (mở rộng)


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
