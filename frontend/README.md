# Frontend – Đi chợ tiện lợi (Flutter)

## Chạy

```bash
cd frontend
flutter pub get
flutter run -d chrome          # web
flutter run                    # Android (máy ảo hoặc điện thoại)
flutter test
```

Cần chạy backend trước (`cd backend && npm run dev`). Địa chỉ API mặc định:

- Web: `http://localhost:3001/it4788`
- Máy ảo Android: `http://10.0.2.2:3001/it4788`
- Điện thoại thật: vào **Thêm → Cài đặt → Máy chủ**, nhập `http://<IP máy chạy backend>:3001/it4788`
  (hoặc build với `--dart-define=API_BASE_URL=...`).

Tài khoản mẫu: `leader@gmail.com` / `123456` (xem `backend/README.md`).

## Cấu trúc

```
lib/
  main.dart                khởi tạo, đăng ký Provider
  app.dart                 MaterialApp, theme, đa ngữ, chuyển giữa Đăng nhập <-> Khung chính
  core/                    Thịnh – dùng chung, cần sửa thì nhắn Thịnh
    network/api_client.dart   ApiClient: get/post/put/delete/multipart, tự gắn & làm mới token, ApiException
    session/session.dart      Session: người dùng hiện tại, đăng nhập/đăng xuất
    storage/                  SettingsStore (ngôn ngữ, giao diện, máy chủ), TokenStore (token bảo mật)
    theme/                    AppColors, AppTheme (sáng/tối)
    l10n/app_strings.dart     context.tr('khoa') – chuỗi vi/en
    widgets/                  AppTextField, AppButton, AsyncView, EmptyView, ErrorView, LoadingView,
                              showSnack, runWithFeedback, showConfirmDialog, UserAvatar, PlaceholderPage
    utils/validators.dart     kiểm tra form (email, mật khẩu, tên, username, mã 6 số)
    layout/                   MainLayout (5 tab), MorePage (menu "Thêm")
    router/app_routes.dart    gộp route của mọi module
    models/user.dart
  features/<module>/       mỗi người làm trong thư mục của mình
    data/                     model + repository gọi API
    screens/                  màn hình (đang là màn hình giữ chỗ)
    widgets/
    routes.dart               route của module
```

## Bắt đầu làm module của bạn

1. Mở `lib/features/<module>/screens/<...>_page.dart`, thay `PlaceholderPage` bằng màn hình thật (giữ nguyên `static const route`).
2. Tạo repository trong `data/`, nhận `ApiClient` qua constructor:

   ```dart
   class FoodRepository {
     FoodRepository(this._api);
     final ApiClient _api;
     Future<List<Food>> list({String? q}) async {
       final res = await _api.get('/food', query: {'q': q});
       return (res.map['foods'] as List).map((e) => Food.fromJson(e as Map<String, dynamic>)).toList();
     }
   }
   ```

3. Đăng ký repository trong `main.dart` (một dòng): `Provider(create: (_) => FoodRepository(api)),`
4. Trong màn hình: `context.read<FoodRepository>()`; tải dữ liệu bằng `AsyncView`, thao tác bằng `runWithFeedback`.
5. Màn hình con: thêm vào `routes.dart` của module, mở bằng `Navigator.pushNamed(context, XxxPage.route)`.
6. Chuỗi hiển thị: thêm khóa vào cả `_vi` và `_en` trong `core/l10n/app_strings.dart` (tiền tố theo module, ví dụ `fridge.title`).
7. Màu: dùng `Theme.of(context).colorScheme` hoặc `AppColors` (đã có màu hạn dùng `fresh/expiring/expired`).

Chưa có API thật thì repository trả dữ liệu giả, khi backend xong chỉ đổi phần thân hàm.
