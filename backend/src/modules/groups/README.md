# backend/src/modules/groups

UC02 – Nhóm gia đình. Export middleware requireGroup / requireGroupAdmin cho các module khác.

**Người phụ trách:** Đỗ Trung Hiếu  
**Kiểm thử chéo:** Nguyễn Quang Thịnh


## Nội dung

- POST user/group/
- POST user/group/add/
- DELETE user/group/
- GET user/group/
- Rời nhóm (mở rộng)


Cấu trúc gợi ý bên trong:

```
routes.js     # khai báo route, được router gốc tự nạp
controller.js # đọc request, gọi service, trả phản hồi
service.js    # nghiệp vụ, truy vấn CSDL (module khác chỉ import file này)
validators.js # kiểm tra dữ liệu đầu vào
```


Xem chi tiết công việc trong `docs/tasks/`.
