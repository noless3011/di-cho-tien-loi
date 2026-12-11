import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Danh sách mua sắm – người phụ trách: Đỗ Trung Hiếu.
/// TODO(Đỗ Trung Hiếu): thay màn hình giữ chỗ này bằng màn hình thật.
class ShoppingPage extends StatelessWidget {
  const ShoppingPage({super.key});

  static const route = '/shopping';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Danh sách mua sắm', icon: Icons.shopping_cart_outlined, owner: 'Đỗ Trung Hiếu');
  }
}
