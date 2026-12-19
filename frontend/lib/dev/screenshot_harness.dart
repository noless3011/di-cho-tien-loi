// Chế độ chụp màn hình tự động (chỉ dùng khi phát triển / làm báo cáo).
// Bật bằng: flutter build web --dart-define=SHOT_MODE=true
// Mở: http://host/?shot=<tên>  -> ứng dụng tự đăng nhập tài khoản mẫu và mở đúng màn hình.
// Khi tắt (mặc định), mọi mã ở đây không được dùng tới.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../application/account_service.dart';
import '../application/meal_service.dart';
import '../application/session_service.dart';
import '../screens/auth/auth_view_model.dart';
import '../application/pantry_service.dart';
import '../application/shopping_service.dart';
import '../modals/create_meal_plan_modal.dart';
import '../modals/fridge_item_modal.dart';
import '../modals/shopping_session_modal.dart';
import '../screens/admin_page.dart';
import '../screens/ai/ai_chat_page.dart';
import '../screens/ai/ai_conversations_page.dart';
import '../screens/auth/register_page.dart';
import '../screens/auth/reset_password_page.dart';
import '../screens/auth/verify_page.dart';
import '../screens/foods_page.dart';
import '../screens/fridge/fridge_item_page.dart';
import '../screens/group_page.dart';
import '../screens/meal/ingredients_page.dart';
import '../screens/notifications_page.dart';
import '../screens/profile_page.dart';
import '../screens/recipe/recipe_detail_page.dart';
import '../screens/recipe/recipe_form_page.dart';
import '../screens/recipe/recipes_page.dart';
import '../screens/recipe/suggestions_page.dart';
import '../screens/shopping/purchase_page.dart';
import '../screens/shopping/shopping_session_detail_page.dart';
import '../screens/stats_page.dart';
import '../utils/app_colors.dart';
import '../utils/date_time_utils.dart';

const bool kShotMode = bool.fromEnvironment('SHOT_MODE');
final GlobalKey<NavigatorState> shotNavigatorKey = GlobalKey<NavigatorState>();

class Shot {
  const Shot({this.login, this.tab = 0, this.open});

  /// Email tài khoản mẫu để tự đăng nhập (null = giữ trạng thái chưa đăng nhập).
  final String? login;

  /// Tab của thanh điều hướng: 0 trang chủ, 1 mua sắm, 2 tủ lạnh, 3 bữa ăn, 4 thêm.
  final int tab;

  /// Mở thêm một trang/hộp thoại sau khi giao diện chính đã sẵn sàng.
  final Future<void> Function(BuildContext context)? open;
}

const _leader = 'leader@gmail.com';
const _member = 'member@gmail.com';
const _admin = 'admin@gmail.com';

Future<void> _push(BuildContext c, Widget page) => Navigator.of(c).push(MaterialPageRoute(builder: (_) => page));

/// Trang đăng ký / xác minh dùng chung AuthViewModel do trang đăng nhập cung cấp.
Widget _withAuth(BuildContext c, Widget page) => ChangeNotifierProvider(
  create: (_) => AuthViewModel(c.read<SessionService>(), c.read<AccountService>()),
  child: page,
);

Future<void> _sheet(BuildContext c, Widget child, {Color bg = AppColor.white, double? maxHeight}) => showModalBottomSheet<void>(
  context: c,
  isScrollControlled: true,
  useSafeArea: true,
  backgroundColor: bg,
  constraints: maxHeight == null ? null : BoxConstraints(maxHeight: MediaQuery.of(c).size.height * maxHeight),
  builder: (_) => child,
);

final Map<String, Shot> shots = {
  // ----- UC01: xác thực -----
  'login': const Shot(),
  'register': Shot(open: (c) => _push(c, _withAuth(c, const RegisterPage()))),
  'verify': Shot(open: (c) => _push(c, _withAuth(c, const VerifyPage(email: 'ban.moi@gmail.com', confirmToken: 'demo')))),
  'reset_password': Shot(open: (c) => _push(c, const ResetPasswordPage())),
  // ----- Trang chủ -----
  'home': const Shot(login: _leader),
  'home_member': const Shot(login: _member),
  // ----- UC03/UC04: mua sắm -----
  'shopping_lists': const Shot(login: _leader, tab: 1),
  'shopping_create': Shot(login: _leader, tab: 1, open: (c) => _sheet(c, const ShoppingSessionModal(), bg: AppColor.gray50)),
  'shopping_detail': Shot(login: _leader, tab: 1, open: (c) => _push(c, const ShoppingSessionDetailPage(sessionId: 1))),
  'shopping_purchase': Shot(
    login: _member,
    tab: 1,
    open: (c) async {
      final list = await c.read<ShoppingService>().session(1);
      if (c.mounted) await _push(c, PurchasePage(list: list));
    },
  ),
  // ----- UC05/UC06: tủ lạnh, nhắc hạn -----
  'fridge': const Shot(login: _leader, tab: 2),
  'fridge_add': Shot(login: _leader, tab: 2, open: (c) => _sheet(c, const FridgeItemModal())),
  'fridge_item': Shot(login: _leader, tab: 2, open: (c) => _push(c, const FridgeItemPage(fridgeItemId: 1))),
  'fridge_edit': Shot(
    login: _leader,
    tab: 2,
    open: (c) async {
      final item = await c.read<PantryService>().fridgeItem(1);
      if (c.mounted) await _sheet(c, FridgeItemModal(item: item));
    },
  ),
  'notifications': Shot(login: _leader, open: (c) => _push(c, const NotificationsPage())),
  // ----- UC07/UC08/UC09: công thức, bữa ăn, gợi ý -----
  'meal_plan': const Shot(login: _leader, tab: 3),
  'meal_create': Shot(
    login: _leader,
    tab: 3,
    open: (c) => _sheet(c, CreateMealPlanModal(date: DateTimeUtils.dateOnly(DateTime.now())), maxHeight: 0.8),
  ),
  'meal_ingredients': Shot(login: _leader, tab: 3, open: (c) => _push(c, IngredientsPage(day: DateTimeUtils.dateOnly(DateTime.now())))),
  'recipes': Shot(login: _leader, tab: 4, open: (c) => _push(c, const RecipesPage())),
  'recipe_detail': Shot(login: _leader, tab: 4, open: (c) => _push(c, const RecipeDetailPage(recipeId: 1))),
  'recipe_form': Shot(
    login: _leader,
    tab: 4,
    open: (c) async {
      final r = await c.read<MealService>().recipe(1);
      if (c.mounted) await _push(c, RecipeFormPage(recipe: r));
    },
  ),
  'suggestions': Shot(login: _leader, tab: 4, open: (c) => _push(c, const SuggestionsPage())),
  'foods': Shot(login: _leader, tab: 4, open: (c) => _push(c, const FoodsPage())),
  // ----- UC10: thống kê -----
  'stats': Shot(login: _leader, tab: 4, open: (c) => _push(c, const StatsPage())),
  'stats_events': Shot(
    login: _leader,
    tab: 4,
    open: (c) {
      final now = DateTimeUtils.dateOnly(DateTime.now());
      return _push(c, EventsPage(from: now.subtract(const Duration(days: 30)), to: now));
    },
  ),
  // ----- UC02: nhóm gia đình -----
  'group': Shot(login: _leader, tab: 4, open: (c) => _push(c, const GroupPage())),
  // ----- UC12: tài khoản cá nhân -----
  'settings': const Shot(login: _leader, tab: 4),
  'profile': Shot(login: _leader, tab: 4, open: (c) => _push(c, const ProfilePage())),
  // ----- Trợ lý AI -----
  'ai_conversations': Shot(login: _leader, open: (c) => _push(c, const AiConversationsPage())),
  'ai_chat': Shot(login: _leader, open: (c) => _push(c, const AiChatPage(conversationId: 1))),
  // ----- UC11: quản trị -----
  'admin': Shot(login: _admin, tab: 4, open: (c) => _push(c, const AdminPage())),
};

Shot? currentShot() {
  if (!kShotMode) return null;
  return shots[Uri.base.queryParameters['shot']];
}
