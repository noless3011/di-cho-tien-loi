import 'package:di_cho_tien_loi/core/network/api_client.dart';
import 'package:di_cho_tien_loi/core/session/session.dart';
import 'package:di_cho_tien_loi/core/storage/settings_store.dart';
import 'package:di_cho_tien_loi/core/storage/token_store.dart';
import 'package:di_cho_tien_loi/core/theme/app_theme.dart';
import 'package:di_cho_tien_loi/core/utils/validators.dart';
import 'package:di_cho_tien_loi/features/auth/data/auth_repository.dart';
import 'package:di_cho_tien_loi/features/auth/screens/login_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  group('Validators', () {
    test('email', () {
      expect(Validators.email(''), isNotNull);
      expect(Validators.email('abc'), isNotNull);
      expect(Validators.email('a@b.com'), isNull);
    });
    test('mật khẩu 6–20 ký tự', () {
      expect(Validators.password('12345'), isNotNull);
      expect(Validators.password('123456'), isNull);
      expect(Validators.password('x' * 21), isNotNull);
    });
    test('họ tên 4–29 ký tự', () {
      expect(Validators.name('abc'), isNotNull);
      expect(Validators.name('Nguyễn An'), isNull);
    });
    test('username không bắt buộc', () {
      expect(Validators.usernameOptional(''), isNull);
      expect(Validators.usernameOptional('ab'), isNotNull);
      expect(Validators.usernameOptional('thinh_nq'), isNull);
      expect(Validators.usernameOptional('có dấu cách'), isNotNull);
    });
    test('mã 6 số', () {
      expect(Validators.otp('12345'), isNotNull);
      expect(Validators.otp('123456'), isNull);
    });
  });

  testWidgets('màn hình đăng nhập báo lỗi khi bỏ trống', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final settings = await SettingsStore.load();
    final tokens = TokenStore();
    final api = ApiClient(settings, tokens);

    await tester.pumpWidget(MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: settings),
        ChangeNotifierProvider.value(value: Session(api, tokens)),
        Provider.value(value: api),
        Provider(create: (_) => AuthRepository(api)),
      ],
      child: MaterialApp(
        theme: AppTheme.light(),
        locale: const Locale('vi'),
        supportedLocales: const [Locale('vi'), Locale('en')],
        localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
        home: const LoginPage(),
      ),
    ));
    await tester.pumpAndSettle();

    expect(find.text('Chào mừng trở lại'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Đăng nhập'));
    await tester.pumpAndSettle();
    expect(find.text('Vui lòng nhập email'), findsOneWidget);
    expect(find.text('Vui lòng nhập mật khẩu'), findsOneWidget);
  });
}
