import 'package:flutter/foundation.dart' show ValueListenable;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:lucide_flutter/lucide_flutter.dart';
import '../application/account_service.dart';
import '../application/admin_ai_service.dart';
import '../application/insight_service.dart';
import '../application/meal_service.dart';
import '../application/pantry_service.dart';
import '../application/session_service.dart';
import '../application/shopping_service.dart';
import '../data/models/ai.dart';
import '../data/models/common.dart';
import '../data/models/food.dart';
import '../data/models/meal_recipe.dart';
import '../data/models/shopping.dart';
import '../data/models/user.dart';
import '../data/remote/api_client.dart';
import '../utils/app_colors.dart';
import '../utils/date_time_utils.dart';
import '../widgets/badge_widget.dart';
import '../widgets/buttons/icon_button_widget.dart';
import '../widgets/buttons/outline_button.dart';
import '../widgets/buttons/primary_button.dart';
import '../widgets/empty_state_widget.dart';
import '../widgets/group_invite_card.dart';
import '../widgets/stat_card.dart';
import 'ai/ai_chat_page.dart';
import 'ai/ai_conversations_page.dart';
import 'fridge/fridge_item_page.dart';
import 'group_page.dart';
import 'notifications_page.dart';
import 'shared/base_view_model.dart';
import 'shared/format.dart';
import 'shared/widgets.dart';
import 'shopping/shopping_session_detail_page.dart';

class HomeViewModel extends BaseViewModel {
  HomeViewModel(this._pantry, this._meals, this._shopping, this._ai, this._account, this._session, this._groupEvents) {
    _groupEvents.addListener(_onGroupEvent);
  }
  final ValueListenable<int> _groupEvents;

  /// Lời mời vào nhóm đang chờ (chỉ tải khi chưa có nhóm).
  List<GroupInvite> invites = [];

  void _onGroupEvent() => load();

  @override
  void dispose() {
    _groupEvents.removeListener(_onGroupEvent);
    super.dispose();
  }

  Future<void> acceptInvite(GroupInvite i) => runSave(() => _account.acceptInvite(i.id));
  Future<void> declineInvite(GroupInvite i) => runSave(() async {
        await _account.declineInvite(i.id);
        invites = invites.where((x) => x.id != i.id).toList();
      });
  final PantryService _pantry;
  final MealService _meals;
  final ShoppingService _shopping;
  final AiService _ai;
  final AccountService _account;
  final SessionService _session;

  FridgeSummary summary = const FridgeSummary();
  List<FridgeItem> expiring = [];
  List<MealPlan> todayMeals = [];
  List<ShoppingSession> myLists = [];
  List<AiSuggestion> suggestions = [];
  Group? group;

  int get pendingItems => myLists.fold(0, (s, l) => s + (l.totalItems - l.purchasedItemsCount));

  Future<void> load() => runLoad(() async {
    if (!_session.hasGroup) {
      group = null;
      invites = await _account.myInvites().catchError((_) => <GroupInvite>[]);
      return;
    }
    invites = [];
    final today = DateTimeUtils.dateOnly(DateTime.now());
    final results = await Future.wait<Object?>([
      _pantry.fridge(expiringDays: 3),
      _meals.week(today),
      _shopping.sessions(done: false, assignedToMe: true),
      _account.group(),
      if (_session.isLeader) _ai.suggestions().catchError((_) => <AiSuggestion>[]),
    ]);
    final fridge = results[0] as FridgeResult;
    summary = fridge.summary;
    expiring = fridge.items.take(5).toList();
    todayMeals = (results[1] as List<MealPlan>).where((m) => DateTimeUtils.dateOnly(m.date) == today).toList()
      ..sort((a, b) => a.mealPeriod.index.compareTo(b.mealPeriod.index));
    myLists = (results[2] as Paged<ShoppingSession>).items;
    group = results[3] as Group;
    suggestions = results.length > 4 ? results[4] as List<AiSuggestion> : [];
  });

  Future<int> accept(AiSuggestion s) => runSave(() => _ai.acceptSuggestion(s));
  Future<void> dismiss(AiSuggestion s) => runSave(() async {
    await _ai.dismissSuggestion(s);
    suggestions.remove(s);
  });
}

/// Trang chủ: tóm tắt tủ lạnh, bữa ăn hôm nay, nhiệm vụ mua sắm được giao và gợi ý AI.
class HomePage extends StatelessWidget {
  const HomePage({super.key, required this.onNavigate});
  final ValueChanged<int> onNavigate;

  @override
  Widget build(BuildContext context) => ChangeNotifierProvider(
    create: (c) => HomeViewModel(
      c.read<PantryService>(),
      c.read<MealService>(),
      c.read<ShoppingService>(),
      c.read<AiService>(),
      c.read<AccountService>(),
      c.read<SessionService>(),
      c.read<InsightService>().groupEvents,
    )..load(),
    child: _HomeView(onNavigate: onNavigate),
  );
}

class _HomeView extends StatelessWidget {
  const _HomeView({required this.onNavigate});
  final ValueChanged<int> onNavigate;

  @override
  Widget build(BuildContext context) {
    final session = context.watch<SessionService>();
    final vm = context.watch<HomeViewModel>();
    final unread = context.watch<InsightService>().unread;
    final user = session.user;
    return Scaffold(
      backgroundColor: AppColor.transparent,
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          onRefresh: vm.load,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(top: 16, bottom: 110),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _header(context, unread, vm),
                const SizedBox(height: 16),
                _welcome(user),
                const SizedBox(height: 16),
                if (!session.hasGroup) ...[
                  for (final i in vm.invites)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: GroupInviteCard(
                        invite: i,
                        busy: vm.saving,
                        onAccept: () => runAction(context, () => vm.acceptInvite(i), success: 'Bạn đã tham gia nhóm'),
                        onDecline: () => runAction(context, () => vm.declineInvite(i), success: 'Đã từ chối lời mời'),
                      ),
                    ),
                  _noGroupCard(context, vm),
                ] else ...[
                  if (vm.loadError != null)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: ErrorView(message: vm.loadError!, onRetry: vm.load),
                    ),
                  if (vm.summary.expiring + vm.summary.expired > 0) ...[
                    _fridgeAlert(vm),
                    const SizedBox(height: 16),
                  ],
                  if (vm.group != null) ...[
                    _groupCard(context, session, vm.group!),
                    const SizedBox(height: 16),
                  ],
                  _stats(vm),
                  if (vm.suggestions.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    _sectionTitle('Gợi ý từ trợ lý AI'),
                    for (final s in vm.suggestions) _suggestionCard(context, vm, s),
                  ],
                  const SizedBox(height: 16),
                  _sectionTitle('Sắp hết hạn', action: 'Xem tủ lạnh', onAction: () => onNavigate(2)),
                  _listOrEmpty(
                    vm,
                    vm.expiring.isEmpty,
                    'Không có thực phẩm nào sắp hết hạn trong 3 ngày tới.',
                    [for (final i in vm.expiring) _expiringItem(context, vm, i)],
                  ),
                  const SizedBox(height: 16),
                  _sectionTitle('Bữa ăn hôm nay', action: 'Lịch bữa ăn', onAction: () => onNavigate(3)),
                  _listOrEmpty(
                    vm,
                    vm.todayMeals.isEmpty,
                    'Chưa lên kế hoạch cho hôm nay.',
                    [for (final m in vm.todayMeals) _mealItem(m)],
                  ),
                  const SizedBox(height: 16),
                  _sectionTitle('Việc mua sắm của bạn', action: 'Xem tất cả', onAction: () => onNavigate(1)),
                  _listOrEmpty(
                    vm,
                    vm.myLists.isEmpty,
                    'Bạn không được giao danh sách mua sắm nào.',
                    [for (final l in vm.myLists) _listItem(context, vm, l)],
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _header(BuildContext context, int unread, HomeViewModel vm) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Image.asset('assets/images/logo.png', height: 48, fit: BoxFit.contain),
          Row(
            children: [
              IconButtonWidget(
                icon: LucideIcons.botMessageSquare,
                onTap: () => pushPage(context, const AiConversationsPage()),
              ),
              const SizedBox(width: 8),
              Badge(
                isLabelVisible: unread > 0,
                label: Text('$unread'),
                backgroundColor: AppColor.red500,
                offset: const Offset(-2, 2),
                child: IconButtonWidget(
                  icon: LucideIcons.bell,
                  onTap: () async {
                    await pushPage(context, const NotificationsPage());
                    vm.load();
                  },
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _welcome(User? user) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        children: [
          NetImage(user?.imageUrl, size: 48, circle: true, icon: LucideIcons.user),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  DateTimeUtils.formatWeekdayWithDate(DateTime.now()),
                  style: const TextStyle(color: AppColor.gray600, fontSize: 12),
                ),
                const SizedBox(height: 4),
                Text(
                  'Xin chào, ${user?.name ?? ''}',
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: AppColor.gray800, fontSize: 20, fontWeight: FontWeight.w600),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _noGroupCard(BuildContext context, HomeViewModel vm) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColor.gray50,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColor.gray200),
      ),
      child: Column(
        children: [
          const Icon(LucideIcons.users, color: AppColor.primary, size: 40),
          const SizedBox(height: 8),
          const Text(
            'Bạn chưa thuộc nhóm gia đình nào',
            style: TextStyle(color: AppColor.gray800, fontSize: 18, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          const Text(
            'Tạo nhóm để chia sẻ tủ lạnh, danh sách mua sắm và bữa ăn với cả nhà, hoặc nhờ trưởng nhóm mời bạn bằng tên người dùng (bạn cần chấp nhận lời mời).',
            textAlign: TextAlign.center,
            style: TextStyle(color: AppColor.gray600, fontSize: 14),
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: PrimaryButton(
              saving: false,
              label: 'Tạo / xem nhóm',
              icon: LucideIcons.userPlus,
              onPressed: () async {
                await pushPage(context, const GroupPage());
                vm.load();
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _fridgeAlert(HomeViewModel vm) {
    final parts = [
      if (vm.summary.expiring > 0) '${vm.summary.expiring} món sắp hết hạn',
      if (vm.summary.expired > 0) '${vm.summary.expired} món đã hết hạn',
    ];
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColor.amber50,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColor.amber200),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Row(
                  children: [
                    Icon(LucideIcons.alertTriangle, size: 16, color: AppColor.amber500),
                    SizedBox(width: 4),
                    Text(
                      'Lưu ý tủ lạnh',
                      style: TextStyle(color: AppColor.amber500, fontSize: 16, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text('Có ${parts.join(' và ')}.', style: const TextStyle(color: AppColor.gray800, fontSize: 13)),
              ],
            ),
          ),
          const SizedBox(width: 8),
          PrimaryButton(
            saving: false,
            onPressed: () => onNavigate(2),
            backgroundColor: AppColor.amber500,
            label: 'Xem ngay',
            icon: LucideIcons.arrowRight,
          ),
        ],
      ),
    );
  }

  Widget _groupCard(BuildContext context, SessionService session, Group group) {
    final leader = group.members.where((m) => m.isLeader).firstOrNull;
    final shown = group.members.take(5).toList();
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(
        color: AppColor.primary,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [BoxShadow(color: AppColor.gray400.withValues(alpha: 0.2), blurRadius: 4, offset: const Offset(0, 4))],
      ),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
            child: Row(
              children: [
                const Icon(LucideIcons.house, color: AppColor.white, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    group.name,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: AppColor.white, fontSize: 18, fontWeight: FontWeight.w600),
                  ),
                ),
                TextButton(
                  onPressed: () => pushPage(context, const GroupPage()),
                  child: Text(
                    session.isLeader ? 'Quản lý nhóm' : 'Xem nhóm',
                    style: const TextStyle(color: AppColor.white, fontSize: 15, fontWeight: FontWeight.w500),
                  ),
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: AppColor.gray50, borderRadius: BorderRadius.circular(16)),
            child: Column(
              children: [
                Row(
                  children: [
                    SizedBox(
                      height: 36,
                      width: shown.isEmpty ? 0 : (shown.length - 1) * 24.0 + 36,
                      child: Stack(
                        children: [
                          for (var i = 0; i < shown.length; i++)
                            Positioned(
                              left: i * 24.0,
                              child: Container(
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  border: Border.all(color: Colors.white, width: 2),
                                ),
                                child: CircleAvatar(
                                  radius: 16,
                                  backgroundColor: _avatarColor(i),
                                  child: Text(
                                    shown[i].name.isEmpty ? '?' : shown[i].name.split(' ').last[0],
                                    style: const TextStyle(color: AppColor.white, fontWeight: FontWeight.w600),
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    const Spacer(),
                    Text(
                      '${group.members.length} thành viên',
                      style: const TextStyle(color: AppColor.gray600, fontSize: 15),
                    ),
                  ],
                ),
                const Divider(height: 17, color: AppColor.gray200, thickness: 1),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Trưởng nhóm', style: TextStyle(color: AppColor.gray600, fontSize: 15)),
                    Row(
                      children: [
                        const Icon(LucideIcons.crown, color: AppColor.amber500, size: 16),
                        const SizedBox(width: 4),
                        Text(
                          leader?.name ?? '—',
                          style: const TextStyle(color: AppColor.gray800, fontSize: 15, fontWeight: FontWeight.w600),
                        ),
                      ],
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  static Color _avatarColor(int i) =>
      const [AppColor.emerald500, AppColor.amber500, AppColor.blue500, AppColor.red500, AppColor.gray500][i % 5];

  Widget _stats(HomeViewModel vm) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        children: [
          Expanded(
            child: StatCard(
              icon: LucideIcons.shoppingCart,
              backgroundColor: AppColor.emerald100,
              borderColor: AppColor.emerald200,
              value: '${vm.pendingItems} món',
              title: 'Cần mua',
              subtitle: '${vm.myLists.length} danh sách được giao',
              color: AppColor.emerald600,
              onTap: () => onNavigate(1),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: StatCard(
              icon: LucideIcons.cookingPot,
              backgroundColor: AppColor.amber50,
              borderColor: AppColor.amber200,
              value: '${vm.todayMeals.length} món',
              title: 'Hôm nay',
              subtitle: 'Bữa ăn đã lên lịch',
              color: AppColor.amber500,
              onTap: () => onNavigate(3),
            ),
          ),
        ],
      ),
    );
  }

  Widget _sectionTitle(String title, {String? action, VoidCallback? onAction}) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(title, style: const TextStyle(color: AppColor.gray800, fontSize: 20, fontWeight: FontWeight.w600)),
          if (action != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                minimumSize: Size.zero,
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: Text(
                action,
                style: const TextStyle(color: AppColor.primary, fontSize: 15, fontWeight: FontWeight.w500),
              ),
            ),
        ],
      ),
    );
  }

  Widget _listOrEmpty(HomeViewModel vm, bool empty, String message, List<Widget> children) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: vm.loading && empty
          ? const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()))
          : empty
              ? EmptyStateWidget(message: message)
              : Column(
                  children: [
                    for (final c in children) Padding(padding: const EdgeInsets.only(bottom: 8), child: c),
                  ],
                ),
    );
  }

  Widget _tile({required Widget leading, required String title, String? subtitle, Widget? trailing, VoidCallback? onTap}) {
    return Material(
      color: AppColor.gray50,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColor.gray200),
          ),
          child: Row(
            children: [
              leading,
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: AppColor.gray800, fontSize: 16, fontWeight: FontWeight.w600),
                    ),
                    if (subtitle != null)
                      Text(subtitle, style: const TextStyle(color: AppColor.gray500, fontSize: 13)),
                  ],
                ),
              ),
              if (trailing != null) trailing,
            ],
          ),
        ),
      ),
    );
  }

  Widget _expiringItem(BuildContext context, HomeViewModel vm, FridgeItem item) {
    final label = item.daysLeft < 0 ? 'Hết hạn' : (item.daysLeft == 0 ? 'Hôm nay' : 'Còn ${item.daysLeft} ngày');
    return _tile(
      leading: NetImage(item.food.imageUrl, size: 40, icon: foodIcon(item.food.category.name)),
      title: item.food.name,
      subtitle: '${fmtQtyUnit(item.quantity, item.food.unit.name)} · HSD ${DateTimeUtils.formatDate(item.useWithin)}',
      trailing: BadgeWidget(label: label, badgeColor: item.status.badgeColor, labelColor: item.status.labelColor),
      onTap: () async {
        await pushPage(context, FridgeItemPage(fridgeItemId: item.id, fridgeItem: item));
        vm.load();
      },
    );
  }

  Widget _mealItem(MealPlan meal) {
    return _tile(
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(color: meal.mealPeriod.badgeColor, borderRadius: BorderRadius.circular(8)),
        child: Icon(LucideIcons.utensils, size: 22, color: meal.mealPeriod.labelColor),
      ),
      title: meal.name,
      subtitle: 'Nguyên liệu chính: ${meal.food.name}',
      trailing: BadgeWidget(
        label: meal.mealPeriod.label,
        badgeColor: meal.mealPeriod.badgeColor,
        labelColor: meal.mealPeriod.labelColor,
      ),
      onTap: () => onNavigate(3),
    );
  }

  Widget _listItem(BuildContext context, HomeViewModel vm, ShoppingSession l) {
    final left = l.totalItems - l.purchasedItemsCount;
    return _tile(
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(color: AppColor.emerald100, borderRadius: BorderRadius.circular(8)),
        child: const Icon(LucideIcons.shoppingBasket, size: 22, color: AppColor.emerald600),
      ),
      title: l.name,
      subtitle: 'Còn $left/${l.totalItems} món chưa mua',
      trailing: const Icon(LucideIcons.chevronRight, color: AppColor.gray400),
      onTap: () async {
        await pushPage(context, ShoppingSessionDetailPage(sessionId: l.id, session: l));
        vm.load();
      },
    );
  }

  Widget _suggestionCard(BuildContext context, HomeViewModel vm, AiSuggestion s) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColor.blue50,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColor.blue500.withValues(alpha: 0.3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(LucideIcons.sparkles, color: AppColor.blue500, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(s.title, style: const TextStyle(color: AppColor.gray800, fontSize: 15, fontWeight: FontWeight.w500)),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: OutlineButton(
                  onPressed: () => runAction(context, () => vm.dismiss(s)),
                  label: 'Bỏ qua',
                  labelColor: AppColor.gray600,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: PrimaryButton(
                  saving: vm.saving,
                  backgroundColor: AppColor.blue500,
                  label: 'Hỏi trợ lý',
                  onPressed: () async {
                    try {
                      final convId = await vm.accept(s);
                      if (context.mounted) {
                        await pushPage(context, AiChatPage(conversationId: convId));
                        vm.load();
                      }
                    } on ApiException catch (e) {
                      if (context.mounted) showMessage(context, e.message, error: true);
                    }
                  },
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
