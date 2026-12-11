import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Tủ lạnh – người phụ trách: Lê Văn Huy.
/// TODO(Lê Văn Huy): thay màn hình giữ chỗ này bằng màn hình thật.
class FridgePage extends StatelessWidget {
  const FridgePage({super.key});

  static const route = '/fridge';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Tủ lạnh', icon: Icons.kitchen_outlined, owner: 'Lê Văn Huy');
  }
}
