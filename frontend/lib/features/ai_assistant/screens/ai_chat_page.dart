import 'package:flutter/material.dart';

import '../../../core/widgets/placeholder_page.dart';

/// Trợ lý AI – người phụ trách: Phạm Quang Khánh.
/// TODO(Phạm Quang Khánh): thay màn hình giữ chỗ này bằng màn hình thật.
class AiChatPage extends StatelessWidget {
  const AiChatPage({super.key});

  static const route = '/ai';

  @override
  Widget build(BuildContext context) {
    return const PlaceholderPage(title: 'Trợ lý AI', icon: Icons.auto_awesome_outlined, owner: 'Phạm Quang Khánh');
  }
}
