import 'package:flutter/material.dart';

import '../../features/fridge/screens/fridge_page.dart';
import '../../features/home/screens/home_page.dart';
import '../../features/meal/screens/meal_page.dart';
import '../../features/shopping/screens/shopping_page.dart';
import '../l10n/app_strings.dart';
import 'more_page.dart';

/// Khung chính sau khi đăng nhập: 5 tab ở thanh điều hướng dưới. Mỗi tab giữ nguyên trạng thái khi chuyển qua lại.
class MainLayout extends StatefulWidget {
  const MainLayout({super.key});

  @override
  State<MainLayout> createState() => _MainLayoutState();
}

class _MainLayoutState extends State<MainLayout> {
  int _index = 0;

  static const _pages = [HomePage(), ShoppingPage(), FridgePage(), MealPage(), MorePage()];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(index: _index, children: _pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: [
          NavigationDestination(icon: const Icon(Icons.home_outlined), selectedIcon: const Icon(Icons.home), label: context.tr('nav.home')),
          NavigationDestination(
            icon: const Icon(Icons.shopping_cart_outlined),
            selectedIcon: const Icon(Icons.shopping_cart),
            label: context.tr('nav.shopping'),
          ),
          NavigationDestination(icon: const Icon(Icons.kitchen_outlined), selectedIcon: const Icon(Icons.kitchen), label: context.tr('nav.fridge')),
          NavigationDestination(
            icon: const Icon(Icons.restaurant_outlined),
            selectedIcon: const Icon(Icons.restaurant),
            label: context.tr('nav.meal'),
          ),
          NavigationDestination(icon: const Icon(Icons.menu), selectedIcon: const Icon(Icons.menu_open), label: context.tr('nav.more')),
        ],
      ),
    );
  }
}
