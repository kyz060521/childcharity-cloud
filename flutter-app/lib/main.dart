import 'package:material_ui/material_ui.dart';

import 'core/session.dart';
import 'pages/home_page.dart';
import 'pages/login_page.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Session.instance.load();
  runApp(const ChildCharityApp());
}

class ChildCharityApp extends StatelessWidget {
  const ChildCharityApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '公益教育平台',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFFFF8A65)),
        scaffoldBackgroundColor: const Color(0xFFF8F8F8),
      ),
      home: const _Root(),
    );
  }
}

/// 登录态变化时自动切换登录页 / 首页，不需要每个页面各写一遍判断
class _Root extends StatelessWidget {
  const _Root();

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<String?>(
      valueListenable: Session.instance.token,
      builder: (context, token, _) {
        if (token == null || token.isEmpty) return const LoginPage();
        return const HomePage();
      },
    );
  }
}
