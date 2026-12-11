import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Nhóm gia đình – người phụ trách: Đỗ Trung Hiếu.
/// TODO(Đỗ Trung Hiếu): thay màn hình giữ chỗ này bằng màn hình thật.
class GroupPage extends StatelessWidget {
  const GroupPage({super.key});

  static const route = '/group';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Nhóm gia đình', icon: Icons.groups_outlined, owner: 'Đỗ Trung Hiếu');
  }
}
