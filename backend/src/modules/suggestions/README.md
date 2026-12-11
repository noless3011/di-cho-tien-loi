# backend/src/modules/suggestions

UC09 – Tìm kiếm và gợi ý món ăn từ thực phẩm sẵn có.

**Người phụ trách:** Nguyễn Minh Dũng  
**Kiểm thử chéo:** Lê Văn Huy


## Nội dung

- Tìm kiếm hợp nhất
- Gợi ý món


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
