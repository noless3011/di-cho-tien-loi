import 'package:flutter/widgets.dart';

import '../../features/admin/routes.dart';
import '../../features/ai_assistant/routes.dart';
import '../../features/food/routes.dart';
import '../../features/fridge/routes.dart';
import '../../features/group/routes.dart';
import '../../features/home/routes.dart';
import '../../features/meal/routes.dart';
import '../../features/notifications/routes.dart';
import '../../features/profile/routes.dart';
import '../../features/recipe/routes.dart';
import '../../features/shopping/routes.dart';
import '../../features/stats/routes.dart';
import '../../features/suggestion/routes.dart';

/// Gộp route của mọi module. Mỗi module tự khai báo trong `lib/features/{module}/routes.dart`,
/// không cần sửa file này (trừ khi thêm module mới).
/// Mở màn hình: `Navigator.pushNamed(context, FoodsPage.route)`.
final Map<String, WidgetBuilder> appRoutes = {
  ...homeRoutes,
  ...profileRoutes,
  ...groupRoutes,
  ...shoppingRoutes,
  ...foodRoutes,
  ...fridgeRoutes,
  ...notificationsRoutes,
  ...recipeRoutes,
  ...mealRoutes,
  ...suggestionRoutes,
  ...statsRoutes,
  ...adminRoutes,
  ...aiAssistantRoutes,
};
