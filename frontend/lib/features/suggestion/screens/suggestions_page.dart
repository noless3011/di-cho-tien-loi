import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Gợi ý món ăn – người phụ trách: Nguyễn Minh Dũng.
/// TODO(Nguyễn Minh Dũng): thay màn hình giữ chỗ này bằng màn hình thật.
class SuggestionsPage extends StatelessWidget {
  const SuggestionsPage({super.key});

  static const route = '/suggestions';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Gợi ý món ăn', icon: Icons.lightbulb_outline, owner: 'Nguyễn Minh Dũng');
  }
}
