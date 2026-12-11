import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';

import 'core/l10n/app_strings.dart';
import 'core/layout/main_layout.dart';
import 'core/router/app_routes.dart';
import 'core/session/session.dart';
import 'core/storage/settings_store.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/screens/login_page.dart';

final navigatorKey = GlobalKey<NavigatorState>();

class App extends StatelessWidget {
  const App({super.key});

  @override
  Widget build(BuildContext context) {
    final settings = context.watch<SettingsStore>();
    return MaterialApp(
      navigatorKey: navigatorKey,
      title: 'Đi chợ tiện lợi',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      themeMode: settings.themeMode,
      locale: settings.locale,
      supportedLocales: AppStrings.supported,
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      routes: appRoutes,
      home: const _AuthGate(),
    );
  }
}

/// Chưa đăng nhập -> màn hình đăng nhập; đã đăng nhập -> khung chính.
class _AuthGate extends StatefulWidget {
  const _AuthGate();

  @override
  State<_AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<_AuthGate> {
  SessionStatus? _last;

  @override
  Widget build(BuildContext context) {
    final status = context.watch<Session>().status;
    if (_last != null && _last != status) {
      // Đăng nhập/đăng xuất: đóng mọi màn hình đang mở phía trên.
      WidgetsBinding.instance.addPostFrameCallback((_) => navigatorKey.currentState?.popUntil((r) => r.isFirst));
    }
    _last = status;
    return switch (status) {
      SessionStatus.unknown => const Scaffold(body: Center(child: CircularProgressIndicator())),
      SessionStatus.signedOut => const LoginPage(),
      SessionStatus.signedIn => const MainLayout(),
    };
  }
}
