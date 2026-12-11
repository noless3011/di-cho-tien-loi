import 'package:flutter/widgets.dart';

import 'screens/meal_page.dart';

/// Các màn hình của module meal mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> mealRoutes = {
  MealPage.route: (_) => const MealPage(),
};
