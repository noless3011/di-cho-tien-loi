import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:lucide_flutter/lucide_flutter.dart';
import '../../application/meal_service.dart';
import '../../application/session_service.dart';
import '../../data/models/meal_recipe.dart';
import '../group_page.dart';
import '../recipe/recipe_detail_page.dart';
import '../../utils/app_colors.dart';
import '../../utils/date_time_utils.dart';
import '../shared/base_view_model.dart';
import '../shared/widgets.dart';
import '../../widgets/buttons/icon_button_widget.dart';
import '../../widgets/add_fab.dart';
import '../../widgets/empty_state_widget.dart';
import 'ingredients_page.dart';
import '../../modals/create_meal_plan_modal.dart';
import '../../modals/meal_plan_action.dart';

class MealPlanViewModel extends BaseViewModel {
  MealPlanViewModel(this._meals);
  final MealService _meals;

  /// Thứ Hai của tuần đang xem
  DateTime weekStart = _monday(DateTime.now());
  DateTime selectedDate = DateTimeUtils.dateOnly(DateTime.now());
  List<MealPlan> plans = [];

  static DateTime _monday(DateTime d) =>
      DateTimeUtils.dateOnly(d).subtract(Duration(days: d.weekday - 1));

  List<DateTime> get days =>
      List.generate(7, (i) => weekStart.add(Duration(days: i)));
  List<MealPlan> plansOf(DateTime day) => plans
      .where((p) => DateTimeUtils.dateOnly(p.date) == DateTimeUtils.dateOnly(day))
      .toList();

  Future<void> load() =>
      runLoad(() async => plans = await _meals.week(weekStart));

  void select(DateTime d) {
    selectedDate = d;
    notifyListeners();
  }

  void shiftWeek(int delta) {
    weekStart = weekStart.add(Duration(days: 7 * delta));
    selectedDate = weekStart;
    load();
  }

  Future<void> delete(MealPlan p) => runSave(() async {
    await _meals.deleteMealPlan(p);
    plans.remove(p);
  });
}

/// UC08 - Lập kế hoạch bữa ăn: xem lịch theo ngày/tuần; trưởng nhóm thêm/xóa.
class MealPlanPage extends StatelessWidget {
  const MealPlanPage({super.key});

  @override
  Widget build(BuildContext context) => ChangeNotifierProvider(
    create: (c) => MealPlanViewModel(c.read<MealService>())..load(),
    child: const _MealView(),
  );
}

class _MealView extends StatelessWidget {
  const _MealView();

  @override
  Widget build(BuildContext context) {
    final vm = context.watch<MealPlanViewModel>();
    final session = context.watch<SessionService>();
    if (!session.hasGroup) {
      return Scaffold(
        backgroundColor: AppColor.transparent,
        body: NeedGroupView(onCreateGroup: () => pushPage(context, const GroupPage())),
      );
    }
    return Scaffold(
      backgroundColor: AppColor.transparent,
      extendBody: true,
      floatingActionButton: session.isLeader
          ? AddFab(
              tooltip: 'Lên lịch bữa ăn',
              onTap: () => _openPlanModal(context, vm),
            )
          : null,
      body: SafeArea(
        bottom: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.only(bottom: 160),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 16),
              _buildHeader(context, vm),
              const SizedBox(height: 16),
              _buildWeeklyDateSelector(vm),
              const SizedBox(height: 16),
              _buildDailyMealSection(context, vm),
            ],
          ),
        ),
      ),
    );
  }

  /// Mở biểu mẫu thêm bữa ăn vào ngày đang chọn, hoặc sửa kế hoạch [existing].
  Future<void> _openPlanModal(
    BuildContext context,
    MealPlanViewModel vm, {
    MealPlan? existing,
  }) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AppColor.white,
      constraints: BoxConstraints(
        maxHeight: MediaQuery.of(context).size.height * 0.8,
      ),
      builder: (_) => CreateMealPlanModal(
        date: existing?.date ?? vm.selectedDate,
        existing: existing,
      ),
    );
    if (saved == true) vm.load();
  }

  Widget _buildHeader(BuildContext context, MealPlanViewModel vm) {
    final mealPlans = vm.plansOf(vm.selectedDate);
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          const Text(
            'Quản lý bữa ăn',
            style: TextStyle(
              color: AppColor.primary,
              fontSize: 24,
              fontWeight: FontWeight.w700,
            ),
          ),
          IconButtonWidget(
            icon: LucideIcons.listTodo,
            onTap: mealPlans.isEmpty
                ? null
                : () =>
                      pushPage(context, IngredientsPage(day: vm.selectedDate)),
          ),
        ],
      ),
    );
  }

  Widget _buildWeeklyDateSelector(MealPlanViewModel vm) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        children: [
          Row(
            children: [
              IconButtonWidget(
                icon: LucideIcons.chevronLeft,
                onTap: () => vm.shiftWeek(-1),
              ),
              Expanded(
                child: Text(
                  '${DateTimeUtils.formatDate(vm.weekStart)} - ${DateTimeUtils.formatDate(vm.weekStart.add(const Duration(days: 6)))}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: AppColor.gray800,
                    fontSize: 20,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              IconButtonWidget(
                icon: LucideIcons.chevronRight,
                onTap: () => vm.shiftWeek(1),
              ),
            ],
          ),
          const SizedBox(height: 16),
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: vm.days.length,
              crossAxisSpacing: 8,
              mainAxisSpacing: 0,
              childAspectRatio: 0.8,
            ),
            itemCount: vm.days.length,
            itemBuilder: (context, index) {
              final day = vm.days[index];
              final isSelected = day == vm.selectedDate;
              final isToday = day == DateTimeUtils.dateOnly(DateTime.now());
              final hasPlan = vm.plansOf(day).isNotEmpty;
              return GestureDetector(
                onTap: () => vm.select(day),
                child: Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: isSelected
                        ? AppColor.primary
                        : isToday
                        ? AppColor.emerald100
                        : AppColor.gray50,
                    border: Border.all(
                      color: isSelected || isToday
                          ? AppColor.primary
                          : AppColor.gray200,
                    ),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        DateTimeUtils.formatWeekday(day),
                        style: TextStyle(
                          fontSize: 11,
                          color: isSelected ? AppColor.white : AppColor.gray600,
                        ),
                      ),
                      Text(
                        '${day.day}',
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          color: isSelected ? AppColor.white : AppColor.gray800,
                        ),
                      ),
                      if (hasPlan)
                        Container(
                          width: 4,
                          height: 4,
                          decoration: BoxDecoration(
                            color: isSelected
                                ? AppColor.white
                                : AppColor.primary,
                            shape: BoxShape.circle,
                          ),
                        ),
                    ],
                  ),
                ),
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _buildDailyMealSection(BuildContext context, MealPlanViewModel vm) {
    final mealPlans = vm.plansOf(vm.selectedDate);
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        children: [
          for (final period in MealPeriod.values) ...[
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  period.label,
                  style: const TextStyle(
                    color: AppColor.gray800,
                    fontSize: 20,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Text(
                  '${mealPlans.where((meal) => meal.mealPeriod == period).length} món',
                  style: const TextStyle(color: AppColor.gray600, fontSize: 14),
                ),
              ],
            ),
            const SizedBox(height: 8),
            ...mealPlans
                .where((meal) => meal.mealPeriod == period)
                .map(
                  (meal) => _buildMealPlanCard(
                    meal,
                    context.read<SessionService>().isLeader,
                    context,
                    vm,
                  ),
                ),
            if (!mealPlans.any((meal) => meal.mealPeriod == period))
              const EmptyStateWidget(
                message: 'Không có món ăn nào được lập kế hoạch cho bữa này.',
              ),
            const SizedBox(height: 16),
          ],
        ],
      ),
    );
  }

  Widget _buildMealPlanCard(
    MealPlan meal,
    bool isLeader,
    BuildContext context,
    MealPlanViewModel vm,
  ) {
    return GestureDetector(
      onTap: () async {
        final action = await showModalBottomSheet<String>(
          context: context,
          backgroundColor: AppColor.gray50,
          isScrollControlled: true,
          builder: (_) => MealPlanAction(meal: meal, isLeader: isLeader),
        );

        if (!context.mounted) return;

        switch (action) {
          case 'check_ingredients':
            await pushPage(context, IngredientsPage(plan: meal));

          case 'view_recipe':
            if (meal.recipeId != null) {
              await pushPage(
                context,
                RecipeDetailPage(recipeId: meal.recipeId!),
              );
            }

          case 'edit':
            await _openPlanModal(context, vm, existing: meal);

          case 'delete':
            if (await confirmDialog(
                  context,
                  title: 'Xóa bữa ăn',
                  message:
                      'Xóa ${meal.name} khỏi ${meal.mealPeriod.label.toLowerCase()}?',
                ) &&
                context.mounted) {
              await runAction(
                context,
                () => vm.delete(meal),
                success: 'Đã xóa',
              );
            }
        }
      },
      child: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: AppColor.gray50,
          border: Border.all(color: AppColor.gray200),
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(
              color: AppColor.gray400.withValues(alpha: 0.2),
              blurRadius: 4,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: AppColor.amber100,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(
                    LucideIcons.utensils,
                    color: AppColor.amber500,
                    size: 32,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        meal.name,
                        style: const TextStyle(
                          color: AppColor.gray800,
                          fontSize: 20,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      Text(
                        'Nguyên liệu chính: ${meal.food.name}',
                        style: const TextStyle(
                          color: AppColor.gray600,
                          fontSize: 16,
                          fontWeight: FontWeight.w400,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Icon(
                  LucideIcons.moreVertical,
                  color: AppColor.gray600,
                  size: 24,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
