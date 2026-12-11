import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Lịch bữa ăn – người phụ trách: Nguyễn Minh Dũng.
/// TODO(Nguyễn Minh Dũng): thay màn hình giữ chỗ này bằng màn hình thật.
class MealPage extends StatelessWidget {
  const MealPage({super.key});

  static const route = '/meal';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Lịch bữa ăn', icon: Icons.restaurant_outlined, owner: 'Nguyễn Minh Dũng');
  }
}
