# backend/src/modules/meals

UC08 – Kế hoạch bữa ăn, kiểm tra nguyên liệu.

**Người phụ trách:** Nguyễn Minh Dũng  
**Kiểm thử chéo:** Lê Văn Huy


## Nội dung

- GET meal/?date
- POST/PUT/DELETE meal/
- Lấy theo tuần, kiểm tra nguyên liệu (mở rộng)


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
