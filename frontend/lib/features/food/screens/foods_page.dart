import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Thực phẩm – người phụ trách: Lê Văn Huy.
/// TODO(Lê Văn Huy): thay màn hình giữ chỗ này bằng màn hình thật.
class FoodsPage extends StatelessWidget {
  const FoodsPage({super.key});

  static const route = '/foods';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Thực phẩm', icon: Icons.inventory_2_outlined, owner: 'Lê Văn Huy');
  }
}
