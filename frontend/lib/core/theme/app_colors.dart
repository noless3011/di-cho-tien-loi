import 'package:flutter/material.dart';

/// Bảng màu dùng chung. Không dùng mã màu trực tiếp trong màn hình, hãy lấy từ đây
/// hoặc từ Theme.of(context).colorScheme để giao diện sáng/tối đều đúng.
class AppColors {
  AppColors._();

  // ===== Thương hiệu =====
  static const Color primary = Color(0xFF10B981); // emerald 500
  static const Color primaryDark = Color(0xFF047857); // emerald 700
  static const Color primaryLight = Color(0xFFD1FAE5); // emerald 100
  static const Color secondary = Color(0xFFF59E0B); // amber 500

  // ===== Trạng thái =====
  static const Color success = Color(0xFF10B981);
  static const Color warning = Color(0xFFF59E0B);
  static const Color danger = Color(0xFFEF4444);
  static const Color info = Color(0xFF3B82F6);

  // ===== Nền & chữ (giao diện sáng) =====
  static const Color background = Color(0xFFF3F4F6);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color text = Color(0xFF1F2937);
  static const Color muted = Color(0xFF6B7280);
  static const Color border = Color(0xFFE5E7EB);
  static const Color inputFill = Color(0xFFF9FAFB);

  // ===== Hạn sử dụng (tủ lạnh, nhắc hạn) =====
  static const Color fresh = Color(0xFF2E7D32);
  static const Color freshBg = Color(0xFFE6F4EA);
  static const Color expiring = Color(0xFFEF6C00);
  static const Color expiringBg = Color(0xFFFEF3C7);
  static const Color expired = Color(0xFFC62828);
  static const Color expiredBg = Color(0xFFFEE5E5);
}
