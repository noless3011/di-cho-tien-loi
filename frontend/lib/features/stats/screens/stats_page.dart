import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Thống kê – người phụ trách: Phạm Quang Khánh.
/// TODO(Phạm Quang Khánh): thay màn hình giữ chỗ này bằng màn hình thật.
class StatsPage extends StatelessWidget {
  const StatsPage({super.key});

  static const route = '/stats';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Thống kê', icon: Icons.bar_chart_outlined, owner: 'Phạm Quang Khánh');
  }
}
