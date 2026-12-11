# backend/src/modules/foods

Danh mục thực phẩm của nhóm; bảng categories, units, foods.

**Người phụ trách:** Lê Văn Huy  
**Kiểm thử chéo:** Đỗ Trung Hiếu


## Nội dung

- GET food/unit/
- GET food/category/
- GET/POST/PUT/DELETE food/
- Tìm kiếm, lọc (mở rộng)


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
