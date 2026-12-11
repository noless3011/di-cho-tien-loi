import 'package:flutter/widgets.dart';

import 'screens/stats_page.dart';

/// Các màn hình của module stats mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> statsRoutes = {
  StatsPage.route: (_) => const StatsPage(),
};
