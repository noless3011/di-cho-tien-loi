import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Thông báo – người phụ trách: Lê Văn Huy.
/// TODO(Lê Văn Huy): thay màn hình giữ chỗ này bằng màn hình thật.
class NotificationsPage extends StatelessWidget {
  const NotificationsPage({super.key});

  static const route = '/notifications';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Thông báo', icon: Icons.notifications_outlined, owner: 'Lê Văn Huy');
  }
}
