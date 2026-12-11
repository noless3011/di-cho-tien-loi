import 'package:flutter/widgets.dart';

import 'screens/suggestions_page.dart';

/// Các màn hình của module suggestion mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> suggestionRoutes = {
  SuggestionsPage.route: (_) => const SuggestionsPage(),
};
