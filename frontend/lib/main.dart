// import 'package:flutter/material.dart';
// import 'package:flutter_localizations/flutter_localizations.dart';
// import 'package:intl/date_symbol_data_local.dart';
// import 'package:provider/provider.dart';

// import 'application/session_service.dart';
// import 'bootstrap/app_dependencies.dart';
// import 'screens/auth/login_page.dart';
// import 'screens/main_layout.dart';
// import 'utils/theme.dart';

// void main() async {
//   WidgetsFlutterBinding.ensureInitialized();
//   await initializeDateFormatting('vi');
//   final providers = await createDependencies();
//   runApp(MultiProvider(providers: providers, child: PantrioApp()));
// }

// class PantrioApp extends StatelessWidget {
//   const PantrioApp({super.key});

//   @override
//   Widget build(BuildContext context) {
//     return MaterialApp(
//       title: 'Đi chợ tiện lợi',
//       debugShowCheckedModeBanner: false,
//       theme: AppTheme.light(),
//       locale: const Locale('vi'),
//       supportedLocales: const [Locale('vi'), Locale('en')],
//       localizationsDelegates: const [
//         GlobalMaterialLocalizations.delegate,
//         GlobalWidgetsLocalizations.delegate,
//         GlobalCupertinoLocalizations.delegate,
//       ],
//       home: const RootGate(),
//     );
//   }
// }

// /// Chọn màn hình gốc theo trạng thái phiên.
// class RootGate extends StatefulWidget {
//   const RootGate({super.key});
//   @override
//   State<RootGate> createState() => _RootGateState();
// }

// class _RootGateState extends State<RootGate> {
//   @override
//   void initState() {
//     super.initState();
//     _restoreSession();
//   }

//   void _restoreSession() {
//     WidgetsBinding.instance.addPostFrameCallback((_) async {
//       // Đợi hoàn tất frame hiện tại trước khi SessionService notifyListeners().
//       await Future<void>.delayed(Duration.zero);
//       if (!mounted) return;
//       await context.read<SessionService>().restore();
//     });
//   }

//   @override
//   Widget build(BuildContext context) {
//     final status = context.watch<SessionService>().status;
//     return switch (status) {
//       SessionStatus.unknown => const Scaffold(
//         body: Center(child: CircularProgressIndicator()),
//       ),
//       SessionStatus.loggedOut => const LoginPage(),
//       SessionStatus.loggedIn => const MainScreenLayout(),
//     };
//   }
// }
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';
import 'package:provider/single_child_widget.dart';

import 'application/push_service.dart';
import 'application/session_service.dart';
import 'bootstrap/app_dependencies.dart';
import 'dev/screenshot_harness.dart';
import 'screens/auth/login_page.dart';
import 'screens/main_layout.dart';
import 'utils/theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  
  // 1. Chạy ngay một màn hình chờ đơn giản để tránh tình trạng màn hình đen
  runApp(
    const MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        body: Center(child: CircularProgressIndicator()),
      ),
    ),
  );

  // 2. Khởi tạo các dependencies ngầm ở background
  _initApp();
}

Future<void> _initApp() async {
  await initializeDateFormatting('vi', null); // Nên truyền null ở tham số thứ 2 cho an toàn
  
  // Ép kiểu tường minh để MultiProvider không bị crash
  final List<SingleChildWidget> providers = await createDependencies();
  
  // 3. Khởi chạy ứng dụng thật đè lên màn hình chờ
  runApp(
    MultiProvider(
      providers: providers, 
      child: const PantrioApp(),
    )
  );
}

class PantrioApp extends StatelessWidget {
  const PantrioApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Pantrio',
      debugShowCheckedModeBanner: false,
      navigatorKey: kShotMode ? shotNavigatorKey : appNavigatorKey,
      theme: AppTheme.light(),
      locale: const Locale('vi'),
      supportedLocales: const [Locale('vi'), Locale('en')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      builder: (context, child) => PhoneFrame(child: child!),
      home: const RootGate(),
    );
  }
}

/// Trên web: nếu cửa sổ rộng (desktop) thì hiển thị app trong khung tỉ lệ điện thoại (9:19.5) ở giữa màn hình.
/// Ở chế độ giả lập điện thoại của DevTools (cửa sổ hẹp) app chiếm toàn bộ màn hình như trên máy thật.
class PhoneFrame extends StatelessWidget {
  const PhoneFrame({super.key, required this.child});
  final Widget child;

  static const double _aspect = 9 / 19.5;
  static const double _maxWidth = 430;

  @override
  Widget build(BuildContext context) {
    final mq = MediaQuery.of(context);
    final size = mq.size;
    if (size.width <= 600 || size.width / size.height <= _aspect + 0.05) return child;

    final height = size.height - 32;
    final width = (height * _aspect).clamp(320.0, _maxWidth);
    final frameHeight = width / _aspect > height ? height : width / _aspect;
    return ColoredBox(
      color: const Color(0xFF1F2328),
      child: Center(
        child: Container(
          width: width,
          height: frameHeight,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(28),
            boxShadow: const [BoxShadow(color: Colors.black54, blurRadius: 24)],
          ),
          clipBehavior: Clip.antiAlias,
          child: MediaQuery(
            data: mq.copyWith(size: Size(width, frameHeight), padding: EdgeInsets.zero, viewPadding: EdgeInsets.zero),
            child: child,
          ),
        ),
      ),
    );
  }
}

class RootGate extends StatefulWidget {
  const RootGate({super.key});
  @override
  State<RootGate> createState() => _RootGateState();
}

class _RootGateState extends State<RootGate> {
  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  final Shot? _shot = currentShot();

  void _restoreSession() {
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      final session = context.read<SessionService>();
      if (_shot != null) {
        await _prepareShot(session, _shot);
        return;
      }
      session.restore();
    });
  }

  /// Chế độ chụp màn hình: đăng nhập tài khoản mẫu rồi mở màn hình cần chụp.
  Future<void> _prepareShot(SessionService session, Shot shot) async {
    if (shot.login != null) {
      await session.login(shot.login!, '123456');
    } else {
      await session.logout();
    }
    final open = shot.open;
    if (open == null) return;
    await Future<void>.delayed(const Duration(milliseconds: 1200));
    final ctx = shotNavigatorKey.currentContext;
    if (ctx != null && ctx.mounted) await open(ctx);
  }

  @override
  Widget build(BuildContext context) {
    final status = context.watch<SessionService>().status;
    return switch (status) {
      SessionStatus.unknown => const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      ),
      SessionStatus.loggedOut => const LoginPage(),
      SessionStatus.loggedIn => MainScreenLayout(initialIndex: _shot?.tab ?? 0),
    };
  }
}