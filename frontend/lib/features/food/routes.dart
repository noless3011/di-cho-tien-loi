import 'package:flutter/widgets.dart';

import 'screens/foods_page.dart';

/// Các màn hình của module food mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> foodRoutes = {
  FoodsPage.route: (_) => const FoodsPage(),
};
