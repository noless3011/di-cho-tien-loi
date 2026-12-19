import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:lucide_flutter/lucide_flutter.dart';
import '../../application/pantry_service.dart';
import '../../application/session_service.dart';
import '../../data/models/food.dart';
import '../../modals/fridge_item_modal.dart';
import '../../utils/app_colors.dart';
import '../../utils/date_time_utils.dart';
import '../group_page.dart';
import '../shared/base_view_model.dart';
import '../shared/format.dart';
import '../shared/widgets.dart';
import '../../widgets/add_fab.dart';
import '../../widgets/badge_widget.dart';
import '../../widgets/buttons/icon_button_widget.dart';
import '../../widgets/buttons/outline_button.dart';
import '../../widgets/empty_state_widget.dart';
import '../../widgets/filter_item.dart';
import '../../widgets/info_row.dart';
import '../../widgets/stat_card.dart';
import 'fridge_item_page.dart';

class FridgeViewModel extends BaseViewModel {
  FridgeViewModel(this._pantry);
  final PantryService _pantry;

  List<FridgeItem> items = [];
  FridgeSummary summary = const FridgeSummary();
  StorageLocation? location;
  bool onlyExpiring = false;
  String query = '';
  int _page = 1;
  int _totalPages = 1;

  bool get hasMore => _page < _totalPages;

  Future<void> load() => runLoad(() async {
    _page = 1;
    final result = await _pantry.fridge(
      query: query,
      location: location,
      expiringDays: onlyExpiring ? 3 : null,
    );
    items = result.items;
    summary = result.summary;
    _totalPages = result.totalPages;
  });

  /// Tải cuộn: 50 mục mỗi lần (NFR08).
  Future<void> loadMore() async {
    if (!hasMore || loading) return;
    final result = await _pantry.fridge(
      query: query,
      location: location,
      expiringDays: onlyExpiring ? 3 : null,
      page: ++_page,
    );
    items = [...items, ...result.items];
    notifyListeners();
  }

  void setLocation(StorageLocation? l) {
    location = l;
    load();
  }

  void setOnlyExpiring(bool v) {
    if (onlyExpiring == v) return;
    onlyExpiring = v;
    load();
  }
}

/// UC05 - Quản lý tủ lạnh: tra cứu tồn kho theo vị trí, cảnh báo hạn dùng, thêm thực phẩm.
class FridgePage extends StatelessWidget {
  const FridgePage({super.key});

  @override
  Widget build(BuildContext context) => ChangeNotifierProvider(
    create: (c) => FridgeViewModel(c.read<PantryService>())..load(),
    child: const _FridgeView(),
  );
}

class _FridgeView extends StatefulWidget {
  const _FridgeView();
  @override
  State<_FridgeView> createState() => _FridgeViewState();
}

class _FridgeViewState extends State<_FridgeView> {
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  Future<void> _add(FridgeViewModel vm) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AppColor.white,
      builder: (_) => const FridgeItemModal(),
    );
    if (saved == true) vm.load();
  }

  @override
  Widget build(BuildContext context) {
    final vm = context.watch<FridgeViewModel>();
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
      floatingActionButton: AddFab(icon: LucideIcons.plus, tooltip: 'Thêm thực phẩm', onTap: () => _add(vm)),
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
                  _buildStatsCardSection(vm),
                  const SizedBox(height: 16),
                  _buildFridgeListSection(vm),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildHeader(FridgeViewModel vm) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          const Text(
            'Quản lý tủ lạnh',
            style: TextStyle(color: AppColor.primary, fontSize: 24, fontWeight: FontWeight.w700),
          ),
          IconButtonWidget(icon: LucideIcons.refreshCw, onTap: vm.load),
        ],
      ),
    );
  }

  Widget _buildSearchField(FridgeViewModel vm) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: TextField(
        decoration: InputDecoration(
          contentPadding: const EdgeInsets.all(8),
          hintText: 'Tìm thực phẩm trong tủ...',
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
        onChanged: (query) {
          _debounce?.cancel();
          _debounce = Timer(const Duration(milliseconds: 400), () {
            vm.query = query;
            vm.load();
          });
        },
      ),
    );
  }

  Widget _buildFilterBar(FridgeViewModel vm) {
    Widget item(String label, StorageLocation? loc) => Padding(
      padding: const EdgeInsets.only(right: 8),
      child: FilterItem(label: label, isSelected: vm.location == loc, onSelected: () => vm.setLocation(loc)),
    );
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        children: [
          item('Tất cả', null),
          for (final l in StorageLocation.values) item(l.label, l),
        ],
      ),
    );
  }

  Widget _buildStatsCardSection(FridgeViewModel vm) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        children: [
          Expanded(
            child: StatCard(
              icon: LucideIcons.calendarClock,
              backgroundColor: vm.onlyExpiring ? AppColor.amber100 : AppColor.amber50,
              borderColor: vm.onlyExpiring ? AppColor.amber500 : AppColor.amber200,
              value: '${vm.summary.expiring} món',
              title: 'Sắp hết hạn',
              subtitle: vm.onlyExpiring ? 'Đang lọc · chạm để bỏ' : 'Chạm để lọc',
              color: AppColor.amber500,
              onTap: () => vm.setOnlyExpiring(!vm.onlyExpiring),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: StatCard(
              icon: LucideIcons.calendarX2,
              backgroundColor: AppColor.red50,
              borderColor: AppColor.red200,
              value: '${vm.summary.expired} món',
              title: 'Đã hết hạn',
              subtitle: 'Vui lòng loại bỏ ngay',
              color: AppColor.red500,
              onTap: () => vm.setOnlyExpiring(true),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFridgeListSection(FridgeViewModel vm) {
    final items = vm.items;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                vm.onlyExpiring ? 'Cần dùng sớm' : 'Danh sách thực phẩm',
                style: const TextStyle(color: AppColor.gray800, fontSize: 20, fontWeight: FontWeight.w600),
              ),
              Text(
                '${items.length}/${vm.summary.total} món',
                style: const TextStyle(color: AppColor.gray600, fontSize: 16, fontWeight: FontWeight.w500),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (vm.loadError != null)
            ErrorView(message: vm.loadError!, onRetry: vm.load)
          else if (items.isEmpty && vm.loading)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
          else if (items.isEmpty)
            const EmptyStateWidget(message: 'Không có thực phẩm nào phù hợp.')
          else
            for (final item in items) ...[
              _buildFridgeItemCard(vm, item),
              const SizedBox(height: 16),
            ],
        ],
      ),
    );
  }

  Widget _buildFridgeItemCard(FridgeViewModel vm, FridgeItem item) {
    final int activeCount = switch (item.status) {
      FridgeItemStatus.expired => 1,
      FridgeItemStatus.expiring => 2,
      FridgeItemStatus.fresh => 3,
    };
    final freshness = item.daysLeft < 0
        ? 'Quá hạn ${-item.daysLeft} ngày'
        : item.daysLeft == 0
            ? 'Hết hạn hôm nay'
            : 'Còn ${item.daysLeft} ngày';
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColor.gray50,
        border: Border.all(color: AppColor.gray200),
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
              NetImage(item.food.imageUrl, size: 44, icon: foodIcon(item.food.category.name)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item.food.name,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: AppColor.gray800, fontSize: 18, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      item.note?.isNotEmpty == true ? item.note! : item.food.category.name,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: AppColor.gray600, fontSize: 12),
                    ),
                  ],
                ),
              ),
              BadgeWidget(
                icon: item.location.icon,
                label: item.location.label,
                badgeColor: item.location == StorageLocation.freezer ? AppColor.blue50 : AppColor.green50,
                labelColor: item.location == StorageLocation.freezer ? AppColor.blue500 : AppColor.green500,
              ),
            ],
          ),
          const Divider(height: 17, thickness: 1, color: AppColor.gray200),
          InfoRow(label: 'Định lượng', value: fmtQtyUnit(item.quantity, item.food.unit.name)),
          const SizedBox(height: 8),
          InfoRow(label: 'Hạn sử dụng', value: DateTimeUtils.formatDate(item.useWithin)),
          const SizedBox(height: 8),
          InfoRow(label: 'Độ tươi', value: freshness),
          const SizedBox(height: 8),
          Row(
            children: List.generate(3, (index) {
              final bool isActive = index < activeCount;
              return Expanded(
                child: Container(
                  height: 8,
                  margin: EdgeInsets.only(right: index < 2 ? 4.0 : 0.0),
                  decoration: BoxDecoration(
                    color: isActive ? item.status.labelColor : AppColor.gray200,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              );
            }),
          ),
          const Divider(height: 17, thickness: 1, color: AppColor.gray200),
          OutlineButton(
            onPressed: () async {
              await pushPage(context, FridgeItemPage(fridgeItemId: item.id, fridgeItem: item));
              vm.load();
            },
            label: 'Xem chi tiết',
            icon: LucideIcons.arrowRight,
          ),
        ],
      ),
    );
  }
}
