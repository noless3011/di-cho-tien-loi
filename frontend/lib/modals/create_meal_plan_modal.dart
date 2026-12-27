import 'dart:async';

import 'package:di_cho_tien_loi/widgets/filter_item.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:lucide_flutter/lucide_flutter.dart';
import '../application/meal_service.dart';
import '../data/models/meal_recipe.dart';
import '../data/remote/api_client.dart';
import '../screens/shared/base_view_model.dart';
import '../screens/shared/pickers.dart';
import '../screens/shared/widgets.dart';
import '../utils/app_colors.dart';
import '../utils/date_time_utils.dart';
import '../widgets/buttons/primary_button.dart';
import '../widgets/buttons/outline_button.dart';
import '../widgets/empty_state_widget.dart';
import 'modal_header.dart';

class CreateMealPlanModalViewModel extends BaseViewModel {
  CreateMealPlanModalViewModel(this._meals);
  final MealService _meals;

  List<Recipe> recipes = [];
  String query = '';
  int _page = 1;
  bool hasMore = false;
  bool _loadingMore = false;

  Future<void> load() => runLoad(() async {
    final q = query;
    final r = await _meals.recipes(q: q);
    if (q != query) return; // người dùng đã gõ từ khóa mới hơn
    recipes = r.items;
    _page = 1;
    hasMore = r.hasMore;
  });

  Future<void> search(String q) {
    query = q.trim();
    return load();
  }

  Future<void> loadMore() async {
    if (!hasMore || loading || _loadingMore) return;
    _loadingMore = true;
    final q = query;
    try {
      final r = await _meals.recipes(q: q, page: _page + 1);
      if (q != query) return;
      recipes = [...recipes, ...r.items];
      _page++;
      hasMore = r.hasMore;
      notifyListeners();
    } on ApiException {
      // Giữ danh sách đang có; cuộn lại sẽ tải tiếp.
    } finally {
      _loadingMore = false;
    }
  }

  Future<MealPlan> createMealPlan({
    required Recipe recipe,
    required DateTime date,
    required MealPeriod period,
  }) => runSave(
    () => _meals.createMealPlan(recipe: recipe, date: date, period: period),
  );

  Future<MealPlan> updateMealPlan(
    MealPlan plan, {
    Recipe? recipe,
    required DateTime date,
    required MealPeriod period,
  }) => runSave(
    () => _meals.updateMealPlan(plan, recipe: recipe, date: date, period: period),
  );
}

/// Thêm bữa ăn (chọn bữa và món theo công thức), hoặc sửa ngày, bữa, món của kế hoạch [existing].
class CreateMealPlanModal extends StatelessWidget {
  const CreateMealPlanModal({super.key, required this.date, this.existing});
  final DateTime date;
  final MealPlan? existing;

  @override
  Widget build(BuildContext context) => ChangeNotifierProvider(
    create: (c) => CreateMealPlanModalViewModel(c.read<MealService>())..load(),
    child: _MealPlanForm(date: date, existing: existing),
  );
}

class _MealPlanForm extends StatefulWidget {
  const _MealPlanForm({required this.date, this.existing});
  final DateTime date;
  final MealPlan? existing;
  @override
  State<_MealPlanForm> createState() => _MealPlanFormState();
}

class _MealPlanFormState extends State<_MealPlanForm> {
  final _form = GlobalKey<FormState>();
  late DateTime _date = widget.date;
  late MealPeriod _mealPeriod =
      widget.existing?.mealPeriod ?? MealPeriod.breakfast;

  /// Món vừa chọn; khi sửa mà chưa chọn lại thì giữ món của kế hoạch.
  Recipe? _recipe;
  int? get _selectedId => _recipe?.id ?? widget.existing?.recipeId;
  String? get _selectedName => _recipe?.name ?? widget.existing?.name;
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  Future<void> _submit() async {
    final existing = widget.existing;
    if (existing == null && _recipe == null) {
      return showMessage(context, 'Hãy chọn một món ăn từ danh sách công thức', error: true);
    }

    final vm = context.read<CreateMealPlanModalViewModel>();
    try {
      if (existing != null) {
        await vm.updateMealPlan(
          existing,
          recipe: _recipe,
          date: _date,
          period: _mealPeriod,
        );
      } else {
        await vm.createMealPlan(
          recipe: _recipe!,
          date: _date,
          period: _mealPeriod,
        );
      }
      if (!mounted) return;
      showMessage(
        context,
        existing != null
            ? 'Đã cập nhật kế hoạch bữa ăn'
            : 'Đã thêm vào kế hoạch. Có thể kiểm tra nguyên liệu từ lịch bữa ăn.',
      );
      Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.code == '00005') {
        Navigator.pop(context);
      } else {
        showMessage(
          context,
          e.message,
          error: true,
          retry: e.network ? _submit : null,
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final vm = context.watch<CreateMealPlanModalViewModel>();
    return Container(
      padding: const EdgeInsets.all(16),
      child: Form(
        key: _form,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            ModalHeader(
              title: widget.existing == null
                  ? 'Lên lịch bữa ăn'
                  : 'Sửa kế hoạch bữa ăn',
              icon: LucideIcons.calendar,
              subtitle: DateTimeUtils.formatWeekdayWithDate(_date),
            ),
            if (widget.existing != null) ...[
              DateField(
                label: 'Ngày',
                value: _date,
                onChanged: (d) => setState(() => _date = d),
              ),
              const SizedBox(height: 16),
            ],
            _buildMealPeriodSelector(),
            const SizedBox(height: 16),
            Expanded(child: _buildRecipeSection(vm)),
            const SizedBox(height: 16),
            PrimaryButton(
              saving: vm.saving,
              onPressed: _submit,
              label: widget.existing == null
                  ? 'Tạo kế hoạch bữa ăn'
                  : 'Lưu thay đổi',
            ),
            const SizedBox(height: 8),
            const Text(
              'Lập lịch bữa ăn không đồng nghĩa với việc mua nguyên liệu. Hãy kiểm tra nguyên liệu trong tủ lạnh và danh sách mua sắm.',
              style: TextStyle(
                color: AppColor.gray600,
                fontSize: 12,
                fontWeight: FontWeight.w400,
                fontStyle: FontStyle.italic,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  Widget _buildMealPeriodSelector() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Chọn bữa ăn',
          style: TextStyle(
            color: AppColor.gray600,
            fontSize: 16,
            fontWeight: FontWeight.w400,
          ),
        ),
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: AppColor.gray50,
            border: Border.all(color: AppColor.gray200),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              Expanded(
                child: FilterItem(
                  label: 'Bữa sáng',
                  backgroundColor: AppColor.transparent,
                  borderColor: AppColor.transparent,
                  isSelected: _mealPeriod == MealPeriod.breakfast,
                  onSelected: () {
                    setState(() => _mealPeriod = MealPeriod.breakfast);
                  },
                ),
              ),
              const SizedBox(width: 4),
              Expanded(
                child: FilterItem(
                  label: 'Bữa trưa',
                  backgroundColor: AppColor.transparent,
                  borderColor: AppColor.transparent,
                  isSelected: _mealPeriod == MealPeriod.lunch,
                  onSelected: () {
                    setState(() => _mealPeriod = MealPeriod.lunch);
                  },
                ),
              ),
              const SizedBox(width: 4),
              Expanded(
                child: FilterItem(
                  label: 'Bữa tối',
                  backgroundColor: AppColor.transparent,
                  borderColor: AppColor.transparent,
                  isSelected: _mealPeriod == MealPeriod.dinner,
                  onSelected: () {
                    setState(() => _mealPeriod = MealPeriod.dinner);
                  },
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildRecipeSection(CreateMealPlanModalViewModel vm) {
    final List<Recipe> recipes = vm.recipes;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          _selectedName == null ? 'Chọn món ăn' : 'Đã chọn: $_selectedName',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(
            color: AppColor.gray600,
            fontSize: 16,
            fontWeight: FontWeight.w400,
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          decoration: const InputDecoration(
            isDense: true,
            prefixIcon: Icon(Icons.search),
            hintText: 'Tìm công thức',
          ),
          onChanged: (v) {
            _debounce?.cancel();
            _debounce = Timer(
              const Duration(milliseconds: 400),
              () => vm.search(v),
            );
          },
        ),
        const SizedBox(height: 8),
        if (vm.loading)
          const Center(child: CircularProgressIndicator())
        else if (vm.loadError != null)
          Column(
            children: [
              Text(
                'Không tải được công thức. ${vm.loadError}',
                style: const TextStyle(color: AppColor.red500),
              ),
              const SizedBox(height: 8),
              OutlineButton(onPressed: vm.load, label: 'Thử lại'),
            ],
          )
        else if (recipes.isEmpty)
          EmptyStateWidget(
            message: vm.query.isEmpty
                ? 'Chưa có công thức nào. Hãy tạo công thức trước.'
                : 'Không tìm thấy công thức phù hợp.',
          )
        else
          Expanded(
            child: NotificationListener<ScrollNotification>(
              onNotification: (n) {
                if (n.metrics.pixels > n.metrics.maxScrollExtent - 200) {
                  vm.loadMore();
                }
                return false;
              },
              child: ListView.separated(
                padding: EdgeInsets.zero,
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                separatorBuilder: (context, index) => const SizedBox(height: 8),
                itemCount: recipes.length,
                itemBuilder: (context, index) {
                  final recipe = recipes[index];
                  return _buildRecipeCard(recipe);
                },
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildRecipeCard(Recipe recipe) {
    final isSelected = _selectedId == recipe.id;
    return GestureDetector(
      onTap: () {
        setState(() {
          _recipe = recipe;
        });
      },
      child: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: AppColor.gray50,
          border: isSelected
              ? Border.all(color: AppColor.primary)
              : Border.all(color: AppColor.gray200),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Expanded(child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  recipe.name,
                  style: const TextStyle(
                    color: AppColor.gray800,
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  recipe.description,
                  style: const TextStyle(
                    color: AppColor.gray600,
                    fontSize: 12,
                    fontWeight: FontWeight.w400,
                    fontStyle: FontStyle.italic,
                  ),
                ),
              ],
            )),
            const SizedBox(width: 8),
            Icon(
              isSelected ? LucideIcons.circleCheck : LucideIcons.circle,
              color: isSelected ? AppColor.primary : AppColor.gray400,
              size: 24,
            ),
          ],
        ),
      ),
    );
  }
}
