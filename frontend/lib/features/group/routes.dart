import 'package:flutter/widgets.dart';

import 'screens/group_page.dart';

/// Các màn hình của module group mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> groupRoutes = {
  GroupPage.route: (_) => const GroupPage(),
};
