import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Quản trị hệ thống – người phụ trách: Phạm Quang Khánh.
/// TODO(Phạm Quang Khánh): thay màn hình giữ chỗ này bằng màn hình thật.
class AdminPage extends StatelessWidget {
  const AdminPage({super.key});

  static const route = '/admin';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Quản trị hệ thống', icon: Icons.admin_panel_settings_outlined, owner: 'Phạm Quang Khánh');
  }
}
