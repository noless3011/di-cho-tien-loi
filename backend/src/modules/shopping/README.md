# backend/src/modules/shopping

UC03 – Danh sách mua sắm, UC04 – Thực hiện mua sắm. Export shoppingService.addTasks().

**Người phụ trách:** Đỗ Trung Hiếu  
**Kiểm thử chéo:** Nguyễn Quang Thịnh


## Nội dung

- POST/PUT/DELETE shopping/
- GET/POST/PUT/DELETE shopping/task/
- Đánh dấu đã mua (mở rộng)


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
