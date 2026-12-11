import 'package:flutter/widgets.dart';

import 'screens/ai_chat_page.dart';

/// Các màn hình của module ai_assistant mở bằng `Navigator.pushNamed(context, route)`.
/// Thêm màn hình mới của module vào đây; core/router/app_routes.dart tự gộp.
final Map<String, WidgetBuilder> aiAssistantRoutes = {
  AiChatPage.route: (_) => const AiChatPage(),
};
