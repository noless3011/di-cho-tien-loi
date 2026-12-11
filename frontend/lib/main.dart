import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';

import 'app.dart';
import 'core/network/api_client.dart';
import 'core/session/session.dart';
import 'core/storage/settings_store.dart';
import 'core/storage/token_store.dart';
import 'features/auth/data/auth_repository.dart';
import 'features/profile/data/profile_repository.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('vi');

  final settings = await SettingsStore.load();
  final tokens = TokenStore();
  final api = ApiClient(settings, tokens);
  final session = Session(api, tokens);
  session.restore();

  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: settings),
        ChangeNotifierProvider.value(value: session),
        // Module khác tạo repository từ ApiClient: context.read<ApiClient>()
        // rồi đăng ký thêm Provider ở đây, ví dụ: Provider(create: (c) => FoodRepository(c.read<ApiClient>())),
        Provider.value(value: api),
        Provider.value(value: tokens),
        Provider(create: (_) => AuthRepository(api)),
        Provider(create: (_) => ProfileRepository(api, tokens)),
      ],
      child: const App(),
    ),
  );
}
