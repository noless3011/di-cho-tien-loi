import 'package:flutter/widgets.dart';

import 'screens/fridge_page.dart';

/// Các màn hình của module fridge mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> fridgeRoutes = {
  FridgePage.route: (_) => const FridgePage(),
};
