import 'package:flutter/widgets.dart';

import 'screens/shopping_page.dart';

/// Các màn hình của module shopping mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> shoppingRoutes = {
  ShoppingPage.route: (_) => const ShoppingPage(),
};
