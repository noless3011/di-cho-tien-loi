import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:lucide_flutter/lucide_flutter.dart';
import '../../application/session_service.dart';
import '../../application/shopping_service.dart';
import '../../data/models/shopping.dart';
import '../group_page.dart';
import '../shared/base_view_model.dart';
import '../shared/widgets.dart';
import '../../utils/app_colors.dart';
import '../../utils/date_time_utils.dart';
import '../../modals/shopping_session_modal.dart';
import '../../widgets/add_fab.dart';
import '../../widgets/badge_widget.dart';
import '../../widgets/buttons/icon_button_widget.dart';
import '../../widgets/buttons/outline_button.dart';
import '../../widgets/empty_state_widget.dart';
import '../../widgets/filter_item.dart';
import '../../widgets/info_row.dart';
import 'shopping_session_detail_page.dart';

class ShoppingSessionListViewModel extends BaseViewModel {
  ShoppingSessionListViewModel(this._shopping);
  final ShoppingService _shopping;

  List<ShoppingSession> sessions = [];

  /// null = tất cả, false = đang mua, true = đã hoàn thành
  bool? done;
  bool mine = false;
  String query = '';
  int _page = 1;
  bool hasMore = false;

  List<ShoppingSession> get visible {
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return sessions;
    return sessions
        .where((l) =>
            l.name.toLowerCase().contains(q) ||
            (l.note?.toLowerCase().contains(q) ?? false) ||
            (l.assignedTo?.name.toLowerCase().contains(q) ?? false))
        .toList();
  }

  Future<void> load() => runLoad(() async {
    _page = 1;
    final r = await _shopping.sessions(done: done, assignedToMe: mine);
    sessions = r.items;
    hasMore = r.hasMore;
  });

  Future<void> loadMore() async {
    if (!hasMore || loading) return;
    final r = await _shopping.sessions(done: done, assignedToMe: mine, page: ++_page);
    sessions = [...sessions, ...r.items];
    hasMore = r.hasMore;
    notifyListeners();
  }

  void setDone(bool? v) {
    done = v;
    load();
  }

  void toggleMine() {
    mine = !mine;
    load();
  }

  void setQuery(String q) {
    query = q;
    notifyListeners();
  }

  /// "Mua lại": tạo danh sách mới với cùng người mua và các món của danh sách cũ.
  Future<int> duplicate(ShoppingSession s) => runSave(() async {
    final created = await _shopping.createSession(
      name: '${s.name} (mua lại)',
      assignToUsername: s.assignedTo?.username,
      note: s.note,
    );
    final items = s.shoppingItems.map((i) => (foodName: i.food.name, quantity: i.quantity)).toList();
    if (items.isNotEmpty) await _shopping.addItem(created.id, items);
    return created.id;
  });
}

/// UC03 - danh sách mua sắm của nhóm.
class ShoppingSessionListPage extends StatelessWidget {
  const ShoppingSessionListPage({super.key});

  @override
  Widget build(BuildContext context) => ChangeNotifierProvider(
    create: (c) => ShoppingSessionListViewModel(c.read<ShoppingService>())..load(),
    child: const _ShoppingSessionView(),
  );
}

class _ShoppingSessionView extends StatelessWidget {
  const _ShoppingSessionView();

  Future<void> _create(BuildContext context, ShoppingSessionListViewModel vm) async {
    final id = await showModalBottomSheet<int>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AppColor.gray50,
      builder: (_) => const ShoppingSessionModal(),
    );
    if (id != null && context.mounted) {
      await pushPage(context, ShoppingSessionDetailPage(sessionId: id, openAddItems: true));
      vm.load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final vm = context.watch<ShoppingSessionListViewModel>();
    final session = context.watch<SessionService>();

    if (!session.hasGroup) {
      return Scaffold(
        backgroundColor: AppColor.transparent,
        body: NeedGroupView(onCreateGroup: () => pushPage(context, const GroupPage())),
      );
    }
    return Scaffold(
      backgroundColor: AppColor.transparent,
      extendBody: true,
      floatingActionButton: session.isLeader
          ? AddFab(tooltip: 'Tạo danh sách mua sắm', onTap: () => _create(context, vm))
          : null,
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          onRefresh: vm.load,
          child: NotificationListener<ScrollNotification>(
            onNotification: (n) {
              if (n.metrics.extentAfter < 300) vm.loadMore();
              return false;
            },
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(bottom: 160),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SizedBox(height: 16),
                  _buildHeader(vm),
                  const SizedBox(height: 16),
                  _buildSearchField(vm),
                  const SizedBox(height: 8),
                  _buildFilterBar(vm),
                  const SizedBox(height: 16),
                  _buildSection(context, vm, session),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildHeader(ShoppingSessionListViewModel vm) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          const Text(
            'Quản lý mua sắm',
            style: TextStyle(color: AppColor.primary, fontSize: 24, fontWeight: FontWeight.w700),
          ),
          IconButtonWidget(icon: LucideIcons.refreshCw, onTap: vm.load),
        ],
      ),
    );
  }

  Widget _buildSearchField(ShoppingSessionListViewModel vm) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: TextField(
        decoration: InputDecoration(
          contentPadding: const EdgeInsets.all(8),
          hintText: 'Tìm danh sách, người mua, ghi chú...',
          hintStyle: const TextStyle(color: AppColor.gray400, fontSize: 16),
          prefixIcon: const Icon(LucideIcons.search, color: AppColor.gray600, size: 16),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: AppColor.gray200),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: AppColor.primary),
          ),
          filled: true,
          fillColor: AppColor.gray50,
        ),
        style: const TextStyle(color: AppColor.gray800, fontSize: 16, fontWeight: FontWeight.w500),
        onChanged: vm.setQuery,
      ),
    );
  }

  Widget _buildFilterBar(ShoppingSessionListViewModel vm) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        children: [
          FilterItem(label: 'Tất cả', isSelected: vm.done == null, onSelected: () => vm.setDone(null)),
          const SizedBox(width: 8),
          FilterItem(label: 'Đang mua', isSelected: vm.done == false, onSelected: () => vm.setDone(false)),
          const SizedBox(width: 8),
          FilterItem(label: 'Hoàn thành', isSelected: vm.done == true, onSelected: () => vm.setDone(true)),
          const SizedBox(width: 8),
          FilterItem(label: 'Giao cho tôi', isSelected: vm.mine, onSelected: vm.toggleMine),
        ],
      ),
    );
  }

  Widget _buildSection(BuildContext context, ShoppingSessionListViewModel vm, SessionService session) {
    final lists = vm.visible;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        children: [
          if (vm.loadError != null)
            ErrorView(message: vm.loadError!, onRetry: vm.load)
          else if (lists.isEmpty && vm.loading)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
          else if (lists.isEmpty)
            const EmptyStateWidget(message: 'Không có danh sách mua sắm nào phù hợp.')
          else
            for (final s in lists) ...[
              _buildCard(context, vm, session, s),
              const SizedBox(height: 16),
            ],
        ],
      ),
    );
  }

  Widget _buildCard(
    BuildContext context,
    ShoppingSessionListViewModel vm,
    SessionService session,
    ShoppingSession s,
  ) {
    final status = s.done ? ShoppingStatus.bought : ShoppingStatus.pending;
    final progress = s.totalItems == 0 ? 0.0 : (s.purchasedItemsCount / s.totalItems).clamp(0.0, 1.0);
    final isMine = s.assignedTo?.id == session.user?.id;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColor.gray50,
        border: Border.all(color: isMine && !s.done ? AppColor.primary : AppColor.gray200),
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(color: AppColor.gray400.withValues(alpha: 0.2), blurRadius: 4, offset: const Offset(0, 4)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.name,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: AppColor.gray800, fontSize: 18, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Tạo lúc ${DateTimeUtils.formatDateTime(s.createdAt)}',
                      style: const TextStyle(color: AppColor.gray600, fontSize: 12),
                    ),
                  ],
                ),
              ),
              BadgeWidget(
                label: s.done ? 'Hoàn thành' : status.label,
                badgeColor: status.badgeColor,
                labelColor: status.labelColor,
              ),
            ],
          ),
          const Divider(height: 17, color: AppColor.gray200, thickness: 1),
          InfoRow(
            label: 'Người mua',
            value: s.assignedTo == null ? 'Chưa giao' : '${s.assignedTo!.name}${isMine ? ' (bạn)' : ''}',
          ),
          const SizedBox(height: 8),
          InfoRow(label: 'Tiến độ', value: '${s.purchasedItemsCount}/${s.totalItems} món'),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: progress,
              minHeight: 8,
              backgroundColor: AppColor.gray200,
              color: AppColor.primary,
            ),
          ),
          if (s.note?.isNotEmpty == true) ...[
            const SizedBox(height: 8),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: AppColor.amber50,
                border: Border.all(color: AppColor.amber200),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                children: [
                  const Icon(LucideIcons.filePenLine, color: AppColor.gray600, size: 16),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      s.note!,
                      style: const TextStyle(color: AppColor.gray800, fontSize: 14, fontStyle: FontStyle.italic),
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 12),
          Row(
            children: [
              if (session.isLeader && s.done) ...[
                Expanded(
                  child: OutlineButton(
                    onPressed: () async {
                      final id = await runAction(context, () => vm.duplicate(s), success: 'Đã tạo danh sách mua lại');
                      if (id != null && context.mounted) {
                        await pushPage(context, ShoppingSessionDetailPage(sessionId: id));
                        vm.load();
                      }
                    },
                    backgroundColor: AppColor.amber50,
                    label: 'Mua lại',
                    labelColor: AppColor.amber500,
                    icon: LucideIcons.copyPlus,
                  ),
                ),
                const SizedBox(width: 8),
              ],
              Expanded(
                child: OutlineButton(
                  onPressed: () async {
                    await pushPage(context, ShoppingSessionDetailPage(sessionId: s.id, session: s));
                    vm.load();
                  },
                  label: 'Xem chi tiết',
                  icon: LucideIcons.arrowRight,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
