import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Công thức nấu ăn – người phụ trách: Nguyễn Minh Dũng.
/// TODO(Nguyễn Minh Dũng): thay màn hình giữ chỗ này bằng màn hình thật.
class RecipesPage extends StatelessWidget {
  const RecipesPage({super.key});

  static const route = '/recipes';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Công thức nấu ăn', icon: Icons.menu_book_outlined, owner: 'Nguyễn Minh Dũng');
  }
}
