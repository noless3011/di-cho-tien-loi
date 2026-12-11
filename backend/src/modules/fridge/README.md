# backend/src/modules/fridge

UC05 – Tủ lạnh, biến động kho. Export addFromPurchase(), recordMovement(), listAvailable().

**Người phụ trách:** Lê Văn Huy  
**Kiểm thử chéo:** Đỗ Trung Hiếu


## Nội dung

- GET/POST/PUT/DELETE fridge/
- GET fridge/:foodName/
- Dùng / bỏ một phần (mở rộng)


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
