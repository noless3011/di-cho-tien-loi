import 'package:flutter/widgets.dart';

import 'screens/admin_page.dart';

/// Các màn hình của module admin mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> adminRoutes = {
  AdminPage.route: (_) => const AdminPage(),
};
