# backend/src/modules/ai

Trợ lý AI: hội thoại, bộ công cụ, xác nhận hành động, SSE.

**Người phụ trách:** Phạm Quang Khánh  
**Kiểm thử chéo:** Nguyễn Minh Dũng


## Nội dung

- Hội thoại
- Gửi tin nhắn (SSE)
- Xác nhận / hủy hành động


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
