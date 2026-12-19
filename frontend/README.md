# Frontend – Đi chợ tiện lợi (Flutter, Android)

Kiến trúc 3 tầng, giao diện theo MVVM (`provider`): `screens/` + `modals/` → `application/` (service) → `data/repositories` → `data/remote/api_client.dart`.
Chi tiết xem `README` gốc của bản sao lưu trong `backup/Frontend/README.md`.

## Chạy trên điện thoại / máy ảo Android

Cần Android Studio (kèm Android SDK) và `flutter doctor` báo Android toolchain ✓.

```bash
cd backend && npm install && npm start          # backend cổng 3001
cd frontend && flutter pub get
adb reverse tcp:3001 tcp:3001                    # điện thoại cắm USB (bật Gỡ lỗi USB)
flutter run --dart-define=API_BASE_URL=http://localhost:3001   # điện thoại thật qua adb reverse
flutter run                                      # máy ảo Android (tự dùng http://10.0.2.2:3001)
flutter build apk --release                      # file: build/app/outputs/flutter-apk/app-release.apk
```

Qua Wi-Fi: ở màn hình đăng nhập bấm dòng "Máy chủ" và nhập `http://<IP máy chạy backend>:3001`.
Tài khoản mẫu: `leader@gmail.com` / `123456`.
