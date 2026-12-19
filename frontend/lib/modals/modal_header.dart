import 'package:flutter/material.dart';
import 'package:lucide_flutter/lucide_flutter.dart';
import '../utils/app_colors.dart';

class ModalHeader extends StatefulWidget {
  final String title;
  final IconData? icon;
  final String? subtitle;
  const ModalHeader({super.key, required this.title, this.icon, this.subtitle});

  @override
  State<ModalHeader> createState() => _ModalHeaderState();
}

class _ModalHeaderState extends State<ModalHeader> {
  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Center(
          child: Container(
            width: 48,
            height: 4,
            decoration: BoxDecoration(
              color: AppColor.gray200,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  widget.title,
                  style: TextStyle(
                    color: AppColor.gray800,
                    fontSize: 24,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),

                if (widget.icon != null && widget.subtitle != null)
                  Row(
                    children: [
                      Icon(widget.icon, color: AppColor.primary, size: 16),
                      const SizedBox(width: 4),
                      Text(
                        widget.subtitle!,
                        style: const TextStyle(
                          color: AppColor.gray600,
                          fontSize: 12,
                          fontWeight: FontWeight.w400,
                        ),
                      ),
                    ],
                  ),
              ],
            ),
            IconButton(
              icon: const Icon(
                LucideIcons.x,
                color: AppColor.gray600,
                size: 24,
              ),
              onPressed: () => Navigator.pop(context),
            ),
          ],
        ),
        const Divider(height: 33, thickness: 1, color: AppColor.gray200),
      ],
    );
  }
}
