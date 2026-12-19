import 'package:flutter/material.dart';
import 'package:lucide_flutter/lucide_flutter.dart';
import '../utils/app_colors.dart';

/// Nút thêm nổi phía trên thanh điều hướng (dùng chung cho các trang chính).
class AddFab extends StatelessWidget {
  const AddFab({super.key, required this.onTap, this.icon = LucideIcons.filePlusCorner, this.tooltip});
  final VoidCallback onTap;
  final IconData icon;
  final String? tooltip;

  @override
  Widget build(BuildContext context) {
    final button = GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 76),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColor.primary,
          borderRadius: BorderRadius.circular(12),
          boxShadow: [
            BoxShadow(color: AppColor.gray400.withValues(alpha: 0.4), blurRadius: 6, offset: const Offset(0, 4)),
          ],
        ),
        child: Icon(icon, color: AppColor.white, size: 24),
      ),
    );
    return tooltip == null ? button : Tooltip(message: tooltip!, child: button);
  }
}
