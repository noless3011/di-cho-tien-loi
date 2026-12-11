import 'package:flutter/material.dart';

import '../l10n/app_strings.dart';
import 'state_views.dart';

/// Màn hình giữ chỗ cho module chưa làm. Người phụ trách thay bằng màn hình thật trong thư mục module của mình.
class PlaceholderPage extends StatelessWidget {
  const PlaceholderPage({super.key, required this.title, required this.icon, required this.owner, this.showAppBar = true});

  final String title;
  final IconData icon;

  /// Người phụ trách (hiện để cả nhóm biết ai đang làm).
  final String owner;
  final bool showAppBar;

  @override
  Widget build(BuildContext context) {
    final body = EmptyView(icon: icon, title: title, message: '${context.tr('comingSoon')} · $owner');
    return showAppBar ? Scaffold(appBar: AppBar(title: Text(title)), body: body) : SafeArea(child: body);
  }
}
