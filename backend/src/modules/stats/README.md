# backend/src/modules/stats

UC10 – Thống kê mua sắm và tiêu thụ.

**Người phụ trách:** Phạm Quang Khánh  
**Kiểm thử chéo:** Nguyễn Minh Dũng


## Nội dung

- Thống kê theo khoảng thời gian
- Lịch sử biến động kho


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
