import 'package:flutter/widgets.dart';

import 'screens/profile_page.dart';
import 'screens/settings_page.dart';

final Map<String, WidgetBuilder> profileRoutes = {
  ProfilePage.route: (_) => const ProfilePage(),
  SettingsPage.route: (_) => const SettingsPage(),
};
