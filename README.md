# Đi chợ tiện lợi – Nhóm 9 (IT4788, 20261)

Ứng dụng di động đa nền tảng quản lý mua sắm, tủ lạnh, công thức và bữa ăn cho gia đình.

- Ứng dụng: Flutter · Backend: Node.js 20 + Express 5 · CSDL: PostgreSQL · Push: Firebase Cloud Messaging

## Cài đặt và chạy

Cần cài: **Node.js 20+**, **Flutter SDK 3.38+** (kèm Android Studio + Android SDK nếu chạy Android), **Git**.
Không cần cài PostgreSQL: backend dùng PostgreSQL nhúng (PGlite) nếu chưa cấu hình `DATABASE_URL`.

```bash
git clone git@gitlab-ssh.nqtuan0192.me:nhom-9/nhom-9-20261-di-cho-tien-loi.git
cd nhom-9-20261-di-cho-tien-loi
run.bat                      # Windows: mở backend (cửa sổ riêng) + app web
```

Hoặc chạy riêng:

```bash
cd backend  && npm install && npm run dev     # http://localhost:3001/it4788
cd frontend && flutter pub get && flutter run -d chrome
```

Tài khoản mẫu (mật khẩu `123456`): `leader@gmail.com`, `member@gmail.com`, `admin@gmail.com` (quản trị).
Mã xác minh email in ra cửa sổ backend.

Hướng dẫn viết module: **`backend/src/core/README.md`** (backend) và **`frontend/README.md`** (app).

## Phân công

| Thành viên | MSSV | Phụ trách | Danh sách công việc |
|---|---|---|---|
| Nguyễn Quang Thịnh | 20225095 | Trưởng nhóm · Nền tảng, Xác thực (UC01), Tài khoản cá nhân (UC12), Trang chủ, Tích hợp | `docs/tasks/1_Nguyen_Quang_Thinh.pdf` |
| Đỗ Trung Hiếu | 20224979 | Nhóm gia đình (UC02), Danh sách mua sắm (UC03), Thực hiện mua sắm (UC04) | `docs/tasks/2_Do_Trung_Hieu.pdf` |
| Lê Văn Huy | 20225006 | Danh mục thực phẩm, Tủ lạnh (UC05), Nhắc hạn sử dụng & Push notification (UC06) | `docs/tasks/3_Le_Van_Huy.pdf` |
| Nguyễn Minh Dũng | 20224838 | Công thức nấu ăn (UC07), Kế hoạch bữa ăn (UC08), Tìm kiếm & gợi ý món ăn (UC09) | `docs/tasks/4_Nguyen_Minh_Dung.pdf` |
| Phạm Quang Khánh | 20224867 | Thống kê báo cáo (UC10), Quản trị hệ thống (UC11), Trợ lý AI | `docs/tasks/5_Pham_Quang_Khanh.pdf` |

Kiểm thử chéo theo vòng: Thịnh → Hiếu → Huy → Dũng → Khánh → Thịnh.

## Tiến độ

| Giai đoạn | Thời gian | Nội dung |
|---|---|---|
| GĐ1 | Tuần 1 | Khởi tạo nền tảng, thiết kế CSDL của từng module |
| GĐ2 | Tuần 2–3 | Xây dựng API backend theo module |
| GĐ3 | Tuần 3–5 | Xây dựng giao diện Flutter và nối API |
| GĐ4 | Tuần 6 | Tích hợp liên module, tính năng nâng cao |
| GĐ5 | Tuần 7 | Kiểm thử chéo, sửa lỗi, viết báo cáo, demo |

## Cấu trúc thư mục

```
backend/
  src/
    core/                 Thịnh  – cấu hình, CSDL, phản hồi, middleware
    modules/
      auth/  users/       Thịnh  – UC01, UC12
      groups/  shopping/  Hiếu   – UC02, UC03, UC04
      foods/  fridge/  notifications/   Huy – thực phẩm, UC05, UC06
      recipes/  meals/  suggestions/    Dũng – UC07, UC08, UC09
      admin/  stats/  ai/               Khánh – UC11, UC10, Trợ lý AI
  db/migrations/          mỗi người một dải số
  test/
frontend/                 (Thịnh chạy flutter create tại đây ở GĐ1)
  lib/
    core/                 Thịnh
    features/
      auth/ profile/ home/              Thịnh
      group/ shopping/                  Hiếu
      food/ fridge/ notifications/      Huy
      recipe/ meal/ suggestion/         Dũng
      stats/ admin/ ai_assistant/       Khánh
docs/
  tasks/                  file PDF phân công của từng người
  postman/
```

## Quy ước

- Công nghệ: ứng dụng **Flutter** (Dart 3, Provider, Dio); backend **Node.js 20 + Express 5**; CSDL **PostgreSQL**; xác thực **JWT** (access + refresh token); push notification qua **Firebase Cloud Messaging**.
- Đường dẫn gốc của API: **/it4788/**. Mọi phản hồi có dạng **{ code, message, data }**, mã **code** lấy đúng theo tài liệu *docs/20261 - Mo ta API chu de bai tap lon IT4788.docx*. API mở rộng (ngoài đặc tả) dùng mã mới, ghi lại trong README của module.
- Chỉ sửa code trong các thư mục mình phụ trách. Cần thay đổi **core** (backend/src/core, frontend/lib/core) thì nhắn Thịnh.
- Migration đặt trong **backend/db/migrations/**, đánh số theo dải của mỗi người để không trùng: Thịnh 010–019, Hiếu 020–029, Huy 030–039, Dũng 040–049, Khánh 050–059.
- Git (GitLab): không đẩy thẳng lên **main**. Mỗi công việc một nhánh **feature/<module>-<mô-tả-ngắn>**, mở Merge Request và cần người kiểm thử chéo của mình duyệt trước khi gộp.
- Hoàn thành mỗi API: thêm request vào Postman collection chung (**docs/postman/**) và viết ít nhất 1 test trong **backend/test/**.
- Chưa có API thật thì frontend dùng dữ liệu giả (mock) trong repository, khi API xong chỉ cần đổi sang gọi thật.
