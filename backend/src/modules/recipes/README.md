# backend/src/modules/recipes

UC07 – Công thức nấu ăn.

**Người phụ trách:** Nguyễn Minh Dũng  
**Kiểm thử chéo:** Lê Văn Huy


## Nội dung

- GET recipe/?foodId
- POST/PUT/DELETE recipe/
- Tìm kiếm, nguyên liệu (mở rộng)


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
