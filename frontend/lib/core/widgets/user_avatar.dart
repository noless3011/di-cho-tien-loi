import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../network/api_client.dart';

/// Ảnh đại diện tròn; không có ảnh thì hiện chữ cái đầu của tên.
class UserAvatar extends StatelessWidget {
  const UserAvatar({super.key, required this.name, this.imageUrl, this.radius = 22});

  final String name;
  final String? imageUrl;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final url = context.read<ApiClient>().resolveUrl(imageUrl);
    final initials = name.trim().isEmpty ? '?' : name.trim().split(RegExp(r'\s+')).last.characters.first.toUpperCase();
    return CircleAvatar(
      radius: radius,
      backgroundColor: scheme.primary.withValues(alpha: 0.15),
      foregroundImage: url == null ? null : NetworkImage(url),
      child: Text(initials, style: TextStyle(fontSize: radius * 0.8, fontWeight: FontWeight.w700, color: scheme.primary)),
    );
  }
}
