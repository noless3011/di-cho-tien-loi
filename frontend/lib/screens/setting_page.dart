import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:lucide_flutter/lucide_flutter.dart';

import '../application/session_service.dart';
import '../utils/app_colors.dart';
import 'admin_page.dart';
import 'ai/ai_conversations_page.dart';
import 'foods_page.dart';
import 'group_page.dart';
import 'notifications_page.dart';
import 'profile_page.dart';
import 'recipe/recipes_page.dart';
import 'recipe/suggestions_page.dart';
import 'shared/widgets.dart';
import 'stats_page.dart';

/// Tab "Cài đặt": hồ sơ, các chức năng phụ (công thức, thực phẩm, thống kê, nhóm, AI) và đăng xuất.
class SettingPage extends StatelessWidget {
  const SettingPage({super.key});

  @override
  Widget build(BuildContext context) {
    final session = context.watch<SessionService>();
    final user = session.user;
    final groupLabel = session.hasGroup
        ? '${user?.group?.name ?? ''} · ${session.isLeader ? 'Trưởng nhóm' : 'Thành viên'}'
        : 'Chưa có nhóm';

    return Scaffold(
      backgroundColor: AppColor.transparent,
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 120),
          children: [
            const Text(
              'Cài đặt',
              style: TextStyle(color: AppColor.primary, fontSize: 24, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 16),
            _card(
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: () => pushPage(context, const ProfilePage()),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(
                    children: [
                      NetImage(user?.imageUrl, size: 56, circle: true, icon: LucideIcons.user),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              user?.name ?? '',
                              style: const TextStyle(color: AppColor.gray800, fontSize: 18, fontWeight: FontWeight.w600),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              '${user?.email ?? ''}${user?.username != null ? ' · @${user!.username}' : ''}',
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(color: AppColor.gray600, fontSize: 13),
                            ),
                            const SizedBox(height: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: AppColor.emerald50,
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(color: AppColor.emerald200),
                              ),
                              child: Text(groupLabel, style: const TextStyle(color: AppColor.emerald700, fontSize: 12)),
                            ),
                          ],
                        ),
                      ),
                      const Icon(LucideIcons.chevronRight, color: AppColor.gray400),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: 20),
            _sectionLabel('Nấu ăn & thực phẩm'),
            _card(
              child: Column(
                children: [
                  _item(context, LucideIcons.bookOpen, 'Công thức nấu ăn', const RecipesPage(), color: AppColor.emerald500),
                  _divider(),
                  _item(context, LucideIcons.sparkles, 'Gợi ý món từ tủ lạnh', const SuggestionsPage(), color: AppColor.amber500),
                  _divider(),
                  _item(context, LucideIcons.carrot, 'Thực phẩm của nhóm', const FoodsPage(),
                      subtitle: 'Danh mục, đơn vị, ảnh', color: AppColor.green500),
                ],
              ),
            ),
            const SizedBox(height: 20),
            _sectionLabel('Gia đình & báo cáo'),
            _card(
              child: Column(
                children: [
                  _item(context, LucideIcons.users, 'Nhóm gia đình', const GroupPage(), subtitle: groupLabel, color: AppColor.blue500),
                  _divider(),
                  _item(context, LucideIcons.chartColumn, 'Thống kê mua & tiêu thụ', const StatsPage(), color: AppColor.emerald600),
                  _divider(),
                  _item(context, LucideIcons.bell, 'Thông báo', const NotificationsPage(), color: AppColor.red500),
                  _divider(),
                  _item(context, LucideIcons.botMessageSquare, 'Trợ lý AI', const AiConversationsPage(), color: AppColor.blue500),
                ],
              ),
            ),
            const SizedBox(height: 20),
            _sectionLabel('Tài khoản'),
            _card(
              child: Column(
                children: [
                  _item(context, LucideIcons.userCog, 'Hồ sơ cá nhân', const ProfilePage(),
                      subtitle: 'Ảnh, ngôn ngữ, múi giờ, mật khẩu', color: AppColor.gray600),
                  if (session.isSystemAdmin) ...[
                    _divider(),
                    _item(context, LucideIcons.shieldCheck, 'Quản trị hệ thống', const AdminPage(),
                        subtitle: 'Người dùng, danh mục, đơn vị, nhật ký', color: AppColor.amber600),
                  ],
                  _divider(),
                  ListTile(
                    leading: _iconBox(LucideIcons.logOut, AppColor.red500),
                    title: const Text('Đăng xuất', style: TextStyle(color: AppColor.red500, fontWeight: FontWeight.w600)),
                    onTap: () async {
                      if (await confirmDialog(
                        context,
                        title: 'Đăng xuất',
                        message: 'Bạn muốn đăng xuất khỏi thiết bị này?',
                        confirmText: 'Đăng xuất',
                      )) {
                        await session.logout();
                      }
                    },
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _sectionLabel(String text) => Padding(
    padding: const EdgeInsets.only(left: 4, bottom: 8),
    child: Text(text, style: const TextStyle(color: AppColor.gray600, fontSize: 14, fontWeight: FontWeight.w600)),
  );

  Widget _card({required Widget child}) => Container(
    decoration: BoxDecoration(
      color: AppColor.gray50,
      borderRadius: BorderRadius.circular(16),
      border: Border.all(color: AppColor.gray200),
      boxShadow: [BoxShadow(color: AppColor.gray400.withValues(alpha: 0.15), blurRadius: 4, offset: const Offset(0, 3))],
    ),
    child: Material(color: Colors.transparent, child: child),
  );

  Widget _divider() => const Divider(height: 1, indent: 64, color: AppColor.gray200);

  Widget _iconBox(IconData icon, Color color) => Container(
    padding: const EdgeInsets.all(8),
    decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(10)),
    child: Icon(icon, color: color, size: 20),
  );

  Widget _item(BuildContext context, IconData icon, String title, Widget page, {String? subtitle, required Color color}) => ListTile(
    leading: _iconBox(icon, color),
    title: Text(title, style: const TextStyle(color: AppColor.gray800, fontWeight: FontWeight.w500)),
    subtitle: subtitle == null ? null : Text(subtitle, style: const TextStyle(color: AppColor.gray500, fontSize: 13)),
    trailing: const Icon(LucideIcons.chevronRight, color: AppColor.gray400, size: 20),
    onTap: () => pushPage(context, page),
  );
}
