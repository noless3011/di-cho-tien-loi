import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/l10n/app_strings.dart';
import '../../../core/storage/settings_store.dart';
import '../../../core/widgets/feedback.dart';
import 'profile_page.dart';

/// Cài đặt: ngôn ngữ, giao diện, thông báo, địa chỉ máy chủ, phiên bản.
class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key});

  static const route = '/settings';
  static const appVersion = '1.0.0';

  Future<void> _editServer(BuildContext context, SettingsStore settings) async {
    final ctrl = TextEditingController(text: settings.baseUrl);
    final url = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(ctx.tr('settings.server')),
        content: TextField(
          controller: ctrl,
          keyboardType: TextInputType.url,
          decoration: InputDecoration(hintText: SettingsStore.defaultBaseUrl, helperText: ctx.tr('settings.serverHint')),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(ctx.tr('cancel'))),
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(88, 40)),
            onPressed: () => Navigator.pop(ctx, ctrl.text),
            child: Text(ctx.tr('save')),
          ),
        ],
      ),
    );
    if (url == null) return;
    if (url.trim().isNotEmpty && !RegExp(r'^https?://').hasMatch(url.trim())) {
      if (context.mounted) showSnack(context, 'Địa chỉ phải bắt đầu bằng http:// hoặc https://', error: true);
      return;
    }
    await settings.setBaseUrl(url);
  }

  @override
  Widget build(BuildContext context) {
    final settings = context.watch<SettingsStore>();
    final theme = Theme.of(context);
    Widget header(String text) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 8),
          child: Text(text, style: theme.textTheme.labelLarge?.copyWith(color: theme.colorScheme.primary, fontWeight: FontWeight.w700)),
        );

    return Scaffold(
      appBar: AppBar(title: Text(context.tr('settings.title'))),
      body: ListView(
        children: [
          header(context.tr('settings.account')),
          ListTile(
            leading: const Icon(Icons.person_outline),
            title: Text(context.tr('profile.title')),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.pushNamed(context, ProfilePage.route),
          ),
          header(context.tr('settings.app')),
          ListTile(
            leading: const Icon(Icons.language),
            title: Text(context.tr('settings.language')),
            trailing: SegmentedButton<String>(
              showSelectedIcon: false,
              segments: const [ButtonSegment(value: 'vi', label: Text('VI')), ButtonSegment(value: 'en', label: Text('EN'))],
              selected: {settings.locale.languageCode},
              onSelectionChanged: (s) => settings.setLanguage(s.first),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.palette_outlined),
            title: Text(context.tr('settings.theme')),
            trailing: DropdownButton<ThemeMode>(
              value: settings.themeMode,
              underline: const SizedBox.shrink(),
              items: [
                DropdownMenuItem(value: ThemeMode.light, child: Text(context.tr('settings.themeLight'))),
                DropdownMenuItem(value: ThemeMode.dark, child: Text(context.tr('settings.themeDark'))),
                DropdownMenuItem(value: ThemeMode.system, child: Text(context.tr('settings.themeSystem'))),
              ],
              onChanged: (m) => m == null ? null : settings.setThemeMode(m),
            ),
          ),
          SwitchListTile(
            secondary: const Icon(Icons.notifications_outlined),
            title: Text(context.tr('settings.notifications')),
            subtitle: Text(context.tr('settings.notificationsSub')),
            value: settings.notificationsEnabled,
            onChanged: settings.setNotificationsEnabled,
          ),
          ListTile(
            leading: const Icon(Icons.dns_outlined),
            title: Text(context.tr('settings.server')),
            subtitle: Text(settings.baseUrl),
            onTap: () => _editServer(context, settings),
          ),
          ListTile(
            leading: const Icon(Icons.info_outline),
            title: Text(context.tr('settings.version')),
            trailing: const Text(appVersion),
          ),
        ],
      ),
    );
  }
}
