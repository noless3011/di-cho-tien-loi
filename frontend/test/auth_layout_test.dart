import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:di_cho_tien_loi/screens/auth/auth_layout.dart';

Widget _app() => MaterialApp(
      home: AuthScaffoldLayout(
        title: 'Đăng nhập',
        subtitle: 'Chào mừng',
        child: Column(children: [
          for (var i = 0; i < 3; i++) const TextField(),
          const SizedBox(height: 48, child: Text('NÚT-CUỐI')),
        ]),
      ),
    );

void main() {
  testWidgets('bàn phím mở: không tràn và cuộn tới được nút cuối', (tester) async {
    tester.view.physicalSize = const Size(1080, 2160); // ~360x720 dp
    tester.view.devicePixelRatio = 3;
    tester.view.viewInsets = const FakeViewPadding(bottom: 1140); // bàn phím ~380dp trên màn 720dp
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app());
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    final scroll = find.byType(Scrollable).first;
    await tester.dragUntilVisible(find.text('NÚT-CUỐI'), scroll, const Offset(0, -100));
    expect(find.text('NÚT-CUỐI').hitTestable(), findsOneWidget);
  });

  testWidgets('không có bàn phím: vẫn hiển thị đầy đủ', (tester) async {
    tester.view.physicalSize = const Size(1080, 2160);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app());
    expect(tester.takeException(), isNull);
    expect(find.text('NÚT-CUỐI').hitTestable(), findsOneWidget);
  });
}
