import 'package:flutter/material.dart';

import '../l10n/app_strings.dart';
import '../network/api_client.dart';

/// Đang tải.
class LoadingView extends StatelessWidget {
  const LoadingView({super.key, this.message});
  final String? message;

  @override
  Widget build(BuildContext context) => Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            if (message != null) ...[const SizedBox(height: 12), Text(message!)],
          ],
        ),
      );
}

/// Danh sách rỗng: biểu tượng + tiêu đề + mô tả + nút hành động (tùy chọn).
class EmptyView extends StatelessWidget {
  const EmptyView({super.key, required this.icon, required this.title, this.message, this.actionLabel, this.onAction});

  final IconData icon;
  final String title;
  final String? message;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(color: theme.colorScheme.primary.withValues(alpha: 0.1), shape: BoxShape.circle),
              child: Icon(icon, size: 40, color: theme.colorScheme.primary),
            ),
            const SizedBox(height: 16),
            Text(title, style: theme.textTheme.titleMedium, textAlign: TextAlign.center),
            if (message != null) ...[
              const SizedBox(height: 6),
              Text(message!, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant), textAlign: TextAlign.center),
            ],
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 20),
              FilledButton(onPressed: onAction, style: FilledButton.styleFrom(minimumSize: const Size(160, 44)), child: Text(actionLabel!)),
            ],
          ],
        ),
      ),
    );
  }
}

/// Lỗi tải dữ liệu, có nút thử lại.
class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.error, this.onRetry});

  final Object error;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final network = error is ApiException && (error as ApiException).network;
    return EmptyView(
      icon: network ? Icons.wifi_off_rounded : Icons.error_outline_rounded,
      title: context.tr('error'),
      message: error is ApiException ? (error as ApiException).message : error.toString(),
      actionLabel: onRetry == null ? null : context.tr('retry'),
      onAction: onRetry,
    );
  }
}

/// Tải dữ liệu bất đồng bộ và tự hiện trạng thái đang tải / lỗi / có dữ liệu. Kéo xuống để tải lại.
/// ```dart
/// AsyncView<List<Food>>(
///   load: () => context.read<FoodRepository>().list(),
///   builder: (context, foods, reload) => ListView(...),
/// )
/// ```
class AsyncView<T> extends StatefulWidget {
  const AsyncView({super.key, required this.load, required this.builder});

  final Future<T> Function() load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;

  @override
  State<AsyncView<T>> createState() => _AsyncViewState<T>();
}

class _AsyncViewState<T> extends State<AsyncView<T>> {
  T? _data;
  Object? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  Future<void> _reload() async {
    setState(() {
      _loading = _data == null;
      _error = null;
    });
    try {
      final d = await widget.load();
      if (mounted) setState(() => _data = d);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingView();
    if (_error != null && _data == null) return ErrorView(error: _error!, onRetry: _reload);
    return RefreshIndicator(onRefresh: _reload, child: widget.builder(context, _data as T, _reload));
  }
}
