import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../application/account_service.dart';
import '../application/insight_service.dart';
import '../data/models/misc.dart';
import '../data/models/user.dart';
import 'fridge/fridge_item_page.dart';
import '../utils/app_colors.dart';
import '../utils/date_time_utils.dart';
import 'shared/base_view_model.dart';
import 'shared/widgets.dart';

class NotificationsViewModel extends BaseViewModel {
  NotificationsViewModel(this._insight, this._account);
  final InsightService _insight;
  final AccountService _account;

  /// Lời mời vào nhóm còn chờ xử lý (để chỉ hiện nút Chấp nhận / Từ chối cho lời mời còn hiệu lực).
  Set<int> pendingInviteIds = {};

  List<AppNotification> items = [];
  int _page = 1;
  bool hasMore = false;

  Future<void> load() => runLoad(() async {
        _page = 1;
        final r = await _insight.notifications();
        items = r.items;
        hasMore = r.hasMore;
        pendingInviteIds = (await _account.myInvites().catchError((_) => <GroupInvite>[])).map((i) => i.id).toSet();
      });

  Future<void> acceptInvite(int inviteId) => runSave(() async {
        await _account.acceptInvite(inviteId);
        pendingInviteIds = {};
      });

  Future<void> declineInvite(int inviteId) => runSave(() async {
        await _account.declineInvite(inviteId);
        pendingInviteIds = pendingInviteIds.where((i) => i != inviteId).toSet();
      });

  Future<void> loadMore() async {
    if (!hasMore || loading) return;
    final r = await _insight.notifications(page: ++_page);
    items = [...items, ...r.items];
    hasMore = r.hasMore;
    notifyListeners();
  }

  Future<void> markAllRead() => runSave(() async {
        await _insight.markAllRead();
        await load();
      });

  Future<void> open(AppNotification n) => _insight.markRead(n);
}

/// UC06 - hộp thư nhắc hạn sử dụng. Chạm vào thông báo => kiểm tra quyền & mở chi tiết thực phẩm.
class NotificationsPage extends StatelessWidget {
  const NotificationsPage({super.key});

  @override
  Widget build(BuildContext context) => ChangeNotifierProvider(create: (c) => NotificationsViewModel(c.read<InsightService>(), c.read<AccountService>())..load(), child: const _View());
}

class _View extends StatelessWidget {
  const _View();

  @override
  Widget build(BuildContext context) {
    final vm = context.watch<NotificationsViewModel>();
    return Scaffold(
      appBar: AppBar(title: const Text('Thông báo'), actions: [
        TextButton(onPressed: vm.items.any((n) => !n.read) ? () => runAction(context, vm.markAllRead) : null, child: const Text('Đọc tất cả')),
      ]),
      body: AsyncBody(
        loading: vm.loading,
        error: vm.loadError,
        isEmpty: vm.items.isEmpty,
        onRetry: vm.load,
        emptyIcon: Icons.notifications_none,
        emptyText: 'Chưa có thông báo. Ứng dụng sẽ nhắc trước khi thực phẩm hết hạn 3 ngày.',
        child: NotificationListener<ScrollNotification>(
          onNotification: (n) {
            if (n.metrics.pixels > n.metrics.maxScrollExtent - 200) vm.loadMore();
            return false;
          },
          child: ListView.builder(
            itemCount: vm.items.length,
            itemBuilder: (_, i) {
              final n = vm.items[i];
              final inviteId = n.inviteId;
              if (inviteId != null) return _inviteTile(context, vm, n, inviteId);
              final expired = n.type == 'food_expired';
              return Container(
                color: n.read ? null : AppColor.primary.withValues(alpha: 0.05),
                child: ListTile(
                  leading: n.type.startsWith('group')
                      ? const Icon(Icons.group_outlined, color: AppColor.primary)
                      : Icon(expired ? Icons.report_gmailerrorred : Icons.timer_outlined, color: expired ? AppColor.danger : AppColor.warning),
                  title: Text(n.title, style: TextStyle(fontWeight: n.read ? FontWeight.normal : FontWeight.bold)),
                  subtitle: Text('${n.body}\n${DateTimeUtils.relativeTime(n.createdAt)}'),
                  isThreeLine: true,
                  onTap: () async {
                    await vm.open(n);
                    final id = n.fridgeItemId;
                    if (id != null && context.mounted) await pushPage(context, FridgeItemPage(fridgeItemId: id));
                    vm.load();
                  },
                ),
              );
            },
          ),
        ),
      ),
    );
  }

  /// Thông báo lời mời vào nhóm: còn hiệu lực thì hiện nút Chấp nhận / Từ chối.
  Widget _inviteTile(BuildContext context, NotificationsViewModel vm, AppNotification n, int inviteId) {
    final pending = vm.pendingInviteIds.contains(inviteId);
    return Container(
      color: n.read ? null : AppColor.primary.withValues(alpha: 0.05),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ListTile(
            leading: const Icon(Icons.mail_outline, color: AppColor.primary),
            title: Text(n.title, style: TextStyle(fontWeight: n.read ? FontWeight.normal : FontWeight.bold)),
            subtitle: Text('${n.body}\n${pending ? DateTimeUtils.relativeTime(n.createdAt) : 'Lời mời đã được xử lý hoặc hết hạn'}'),
            isThreeLine: true,
            onTap: () => vm.open(n),
          ),
          if (pending)
            Padding(
              padding: const EdgeInsets.fromLTRB(72, 0, 16, 12),
              child: Row(children: [
                OutlinedButton(
                  onPressed: vm.saving ? null : () => runAction(context, () async { await vm.declineInvite(inviteId); await vm.open(n); }, success: 'Đã từ chối lời mời'),
                  child: const Text('Từ chối'),
                ),
                const SizedBox(width: 10),
                FilledButton(
                  onPressed: vm.saving ? null : () => runAction(context, () async { await vm.open(n); await vm.acceptInvite(inviteId); }, success: 'Bạn đã tham gia nhóm'),
                  child: const Text('Chấp nhận'),
                ),
              ]),
            ),
        ],
      ),
    );
  }
}
