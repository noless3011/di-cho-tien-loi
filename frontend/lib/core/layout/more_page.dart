import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../features/admin/screens/admin_page.dart';
import '../../features/ai_assistant/screens/ai_chat_page.dart';
import '../../features/food/screens/foods_page.dart';
import '../../features/group/screens/group_page.dart';
import '../../features/notifications/screens/notifications_page.dart';
import '../../features/profile/screens/profile_page.dart';
import '../../features/profile/screens/settings_page.dart';
import '../../features/recipe/screens/recipes_page.dart';
import '../../features/stats/screens/stats_page.dart';
import '../../features/suggestion/screens/suggestions_page.dart';
import '../l10n/app_strings.dart';
import '../session/session.dart';
import '../widgets/feedback.dart';
import '../widgets/user_avatar.dart';

/// Tab "Thêm": hồ sơ và lối vào các module không nằm ở thanh điều hướng.
class MorePage extends StatelessWidget {
  const MorePage({super.key});

  @override
  Widget build(BuildContext context) {
    final user = context.watch<Session>().user;
    final theme = Theme.of(context);

    Widget item(IconData icon, String key, String route) => ListTile(
          leading: Icon(icon),
          title: Text(context.tr(key)),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.pushNamed(context, route),
        );

    return Scaffold(
      appBar: AppBar(title: Text(context.tr('nav.more'))),
      body: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            child: Card(
              clipBehavior: Clip.antiAlias,
              child: ListTile(
                contentPadding: const EdgeInsets.all(12),
                leading: UserAvatar(name: user?.name ?? '', imageUrl: user?.imageUrl, radius: 26),
                title: Text(user?.name ?? '', style: theme.textTheme.titleMedium),
                subtitle: Text(user == null ? '' : '@${user.username ?? ''} · ${user.email}', overflow: TextOverflow.ellipsis),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.pushNamed(context, ProfilePage.route),
              ),
            ),
          ),
          item(Icons.groups_outlined, 'more.group', GroupPage.route),
          item(Icons.inventory_2_outlined, 'more.foods', FoodsPage.route),
          item(Icons.menu_book_outlined, 'more.recipes', RecipesPage.route),
          item(Icons.lightbulb_outline, 'more.suggestions', SuggestionsPage.route),
          item(Icons.bar_chart_outlined, 'more.stats', StatsPage.route),
          item(Icons.notifications_outlined, 'more.notifications', NotificationsPage.route),
          item(Icons.auto_awesome_outlined, 'more.ai', AiChatPage.route),
          if (user?.isSystemAdmin ?? false) item(Icons.admin_panel_settings_outlined, 'more.admin', AdminPage.route),
          const Divider(height: 24),
          item(Icons.settings_outlined, 'more.settings', SettingsPage.route),
          ListTile(
            leading: Icon(Icons.logout, color: theme.colorScheme.error),
            title: Text(context.tr('more.logout'), style: TextStyle(color: theme.colorScheme.error)),
            onTap: () async {
              final ok = await showConfirmDialog(context, title: context.tr('more.logout'), message: context.tr('more.logoutConfirm'), danger: true);
              if (ok && context.mounted) await context.read<Session>().signOut();
            },
          ),
        ],
      ),
    );
  }
}
