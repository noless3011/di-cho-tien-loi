import 'package:flutter/widgets.dart';

import 'screens/recipes_page.dart';

/// Các màn hình của module recipe mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> recipeRoutes = {
  RecipesPage.route: (_) => const RecipesPage(),
};
