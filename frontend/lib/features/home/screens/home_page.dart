import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/l10n/app_strings.dart';
import '../../../core/session/session.dart';
import '../../../core/widgets/user_avatar.dart';
import '../../fridge/screens/fridge_page.dart';
import '../../meal/screens/meal_page.dart';
import '../../notifications/screens/notifications_page.dart';
import '../../shopping/screens/shopping_page.dart';

/// Trang chủ. GĐ4: thay các thẻ lối tắt bằng khối thật do Hiếu (việc được giao), Huy (sắp hết hạn), Dũng (bữa ăn hôm nay) cung cấp.
class HomePage extends StatelessWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context) {
    final user = context.watch<Session>().user;
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Row(
              children: [
                UserAvatar(name: user?.name ?? '', imageUrl: user?.imageUrl, radius: 24),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${context.tr('home.hello')}, ${user?.name ?? ''}', style: theme.textTheme.titleLarge, overflow: TextOverflow.ellipsis),
                      Text(context.tr('home.sub'), style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: context.tr('more.notifications'),
                  icon: const Icon(Icons.notifications_outlined),
                  onPressed: () => Navigator.pushNamed(context, NotificationsPage.route),
                ),
              ],
            ),
            const SizedBox(height: 24),
            _ShortcutCard(
              icon: Icons.shopping_cart_outlined,
              color: Colors.blue,
              title: 'Việc mua sắm được giao cho tôi',
              subtitle: 'Hiếu cung cấp khối này ở GĐ4',
              onTap: () => Navigator.pushNamed(context, ShoppingPage.route),
            ),
            const SizedBox(height: 12),
            _ShortcutCard(
              icon: Icons.warning_amber_rounded,
              color: Colors.orange,
              title: 'Thực phẩm sắp hết hạn',
              subtitle: 'Huy cung cấp khối này ở GĐ4',
              onTap: () => Navigator.pushNamed(context, FridgePage.route),
            ),
            const SizedBox(height: 12),
            _ShortcutCard(
              icon: Icons.restaurant_outlined,
              color: Colors.green,
              title: 'Bữa ăn hôm nay',
              subtitle: 'Dũng cung cấp khối này ở GĐ4',
              onTap: () => Navigator.pushNamed(context, MealPage.route),
            ),
          ],
        ),
      ),
    );
  }
}

class _ShortcutCard extends StatelessWidget {
  const _ShortcutCard({required this.icon, required this.color, required this.title, required this.subtitle, required this.onTap});

  final IconData icon;
  final Color color;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        leading: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
          child: Icon(icon, color: color),
        ),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text(subtitle),
        trailing: const Icon(Icons.chevron_right),
        onTap: onTap,
      ),
    );
  }
}
