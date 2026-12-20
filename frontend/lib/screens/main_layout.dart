import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../application/insight_service.dart';
import '../application/push_service.dart';
import '../application/session_service.dart';
import '../dev/screenshot_harness.dart';
import 'fridge/fridge_page.dart';
import 'meal/meal_plan_page.dart';
import 'notifications_page.dart';
import 'shopping/shopping_session_lists_page.dart';
import 'shared/widgets.dart';
import 'home_page.dart';
import 'setting_page.dart';
import '../utils/app_colors.dart';
import '../widgets/nav_bar.dart';

class MainScreenLayout extends StatefulWidget {
  const MainScreenLayout({super.key, this.initialIndex = 0});
  final int initialIndex;
  @override
  State<MainScreenLayout> createState() => _MainScreenLayoutState();
}

class _MainScreenLayoutState extends State<MainScreenLayout> with WidgetsBindingObserver {
  late int _selectedIndex = widget.initialIndex;
  late final InsightService _insight;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _insight = context.read<InsightService>();
    _insight.arrivals.addListener(_onNewNotifications);
    _insight.groupEvents.addListener(_onGroupEvent);
    _insight.startPolling();
    // Thông báo đẩy: đăng ký thiết bị với backend; nếu ứng dụng được mở từ một thông báo thì chuyển tới hộp thư.
    final push = context.read<PushService>();
    push.registerDevice();
    WidgetsBinding.instance.addPostFrameCallback((_) => push.consumePendingOpen());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _insight.arrivals.removeListener(_onNewNotifications);
    _insight.groupEvents.removeListener(_onGroupEvent);
    _insight.stopPolling();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _insight.checkNow();
  }

  /// Có thay đổi về nhóm (được mời, được/bị thêm-xóa khỏi nhóm): tải lại hồ sơ để menu và các tab phản ánh đúng.
  Future<void> _onGroupEvent() async {
    try {
      await context.read<SessionService>().refreshProfile();
    } catch (_) {
      // Lỗi mạng tạm thời: lần kiểm tra sau sẽ thử lại
    }
  }

  /// Tin mới đến lúc đang mở ứng dụng: hiện thành thông báo hệ thống như bình thường; chỉ khi không hiện được
  /// (web, đã tắt quyền thông báo) mới dùng thanh nhắc nhỏ trong ứng dụng.
  Future<void> _onNewNotifications() async {
    final items = _insight.arrivals.value;
    if (items.isEmpty || !mounted || kShotMode) return;
    _insight.arrivals.value = const [];
    final push = context.read<PushService>();
    var shown = true;
    for (final n in items.take(5)) {
      shown = await push.showLocal(id: n.id, title: n.title, body: n.body) && shown;
    }
    if (shown || !mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text('Bạn có ${items.length} thông báo mới'),
      action: SnackBarAction(label: 'Xem', onPressed: () => pushPage(context, const NotificationsPage())),
    ));
  }

  void onItemTapped(int index) {
    setState(() {
      _selectedIndex = index;
    });
  }

  @override
  Widget build(BuildContext context) {
    // Đổi nhóm (vào/rời/bị xóa) thì dựng lại các tab để chúng tải dữ liệu của nhóm mới.
    final groupId = context.select<SessionService, int?>((s) => s.user?.group?.id);
    return Scaffold(
      backgroundColor: AppColor.emerald50,
      body: Stack(
        children: [
          // Nội dung các trang con lấp đầy màn hình
          KeyedSubtree(
            key: ValueKey(groupId),
            child: IndexedStack(
            index: _selectedIndex,
            children: [
              HomePage(onNavigate: onItemTapped),
              const ShoppingSessionListPage(),
              const FridgePage(),
              const MealPlanPage(),
              const SettingPage(),
            ],
            ),
          ),
          // NavBar đè lên phần dưới của nội dung (overlay)
          Positioned(
            left: 16,
            right: 16,
            bottom: 16,
            child: NavBar(
              currentIndex: _selectedIndex,
              onTap: onItemTapped,
            ),
          ),
        ],
      ),
    );
  }
}
