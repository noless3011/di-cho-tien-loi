import 'package:flutter/material.dart';

import '../data/models/user.dart';
import '../utils/app_colors.dart';

/// Thẻ "X mời bạn vào nhóm Y" với hai nút Từ chối / Chấp nhận.
class GroupInviteCard extends StatelessWidget {
  const GroupInviteCard({super.key, required this.invite, required this.onAccept, required this.onDecline, this.busy = false});
  final GroupInvite invite;
  final VoidCallback onAccept;
  final VoidCallback onDecline;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColor.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColor.primary.withValues(alpha: 0.4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            const Icon(Icons.mail_outline, color: AppColor.primary),
            const SizedBox(width: 8),
            const Expanded(child: Text('Lời mời vào nhóm', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16))),
          ]),
          const SizedBox(height: 6),
          Text('${invite.inviterName} mời bạn vào nhóm "${invite.groupName}".'),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: OutlinedButton(onPressed: busy ? null : onDecline, child: const Text('Từ chối'))),
            const SizedBox(width: 10),
            Expanded(child: FilledButton(onPressed: busy ? null : onAccept, child: const Text('Chấp nhận'))),
          ]),
        ],
      ),
    );
  }
}
