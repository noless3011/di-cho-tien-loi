import 'package:flutter/widgets.dart';

import 'screens/notifications_page.dart';

/// Các màn hình của module notifications mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> notificationsRoutes = {
  NotificationsPage.route: (_) => const NotificationsPage(),
};
