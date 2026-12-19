import 'package:flutter_test/flutter_test.dart';

import 'package:di_cho_tien_loi/application/meal_service.dart';
import 'package:di_cho_tien_loi/data/models/common.dart';
import 'package:di_cho_tien_loi/data/models/meal_recipe.dart';
import 'package:di_cho_tien_loi/data/repositories/meal_recipe_repository.dart';
import 'package:di_cho_tien_loi/modals/create_meal_plan_modal.dart';

Json foodJson(int id, String name) => {'id': id, 'name': name, 'unit': 'kg'};

Recipe recipe({int id = 1, String html = '<h2>Sơ chế</h2><ol><li><b>Rửa</b> gà</li></ol>'}) => Recipe.fromJson({
      'id': id,
      'name': 'Gà kho $id',
      'description': 'Đậm đà',
      'htmlContent': html,
      'food': foodJson(1, 'Thịt gà'),
      'ingredients': [
        {'food': foodJson(1, 'Thịt gà'), 'quantity': 0.5},
        {'food': foodJson(2, 'Gừng'), 'quantity': null},
      ],
    });

MealPlan plan({int? recipeId = 1}) => MealPlan.fromJson({
      'id': 9,
      'date': '2030-01-05',
      'plannedAt': '2030-01-05T11:00:00Z',
      'mealPeriod': 'tối',
      'food': foodJson(1, 'Thịt gà'),
      'recipe': {'id': recipeId, 'name': 'Gà kho'},
    });

/// Repository giả: ghi lại tham số để kiểm tra, không gọi mạng.
class FakeRepo implements MealRecipeRepository {
  Map<Symbol, dynamic>? updated;
  final List<String> loaded = [];

  @override
  dynamic noSuchMethod(Invocation i) {
    if (i.memberName == #updateRecipe) {
      updated = i.namedArguments;
      return Future.value(recipe());
    }
    if (i.memberName == #updateMealPlan) {
      updated = i.namedArguments;
      return Future.value(plan());
    }
    if (i.memberName == #recipes) {
      final q = i.namedArguments[#q] as String? ?? '';
      final page = i.namedArguments[#page] as int;
      loaded.add('$q#$page');
      // 45 công thức, mỗi trang 20.
      final ids = [for (var n = (page - 1) * 20 + 1; n <= page * 20 && n <= 45; n++) n];
      return Future.value(Paged<Recipe>([for (final id in ids) recipe(id: id)], page: page, totalPages: 3, total: 45));
    }
    return super.noSuchMethod(i);
  }
}

void main() {
  group('Sửa công thức', () {
    Future<Map<Symbol, dynamic>> save(String Function(String old) edit) async {
      final repo = FakeRepo();
      final r = recipe();
      await MealService(repo).saveRecipe(
        existing: r,
        foodName: 'Thịt gà',
        name: 'Tên mới',
        description: r.description,
        instructions: edit(MealService.htmlToText(r.htmlContent)),
        ingredients: const [],
      );
      return repo.updated!;
    }

    test('chỉ đổi tên: không gửi lại HTML nên giữ nguyên định dạng', () async {
      final args = await save((old) => '$old\n');
      expect(args[#name], 'Tên mới');
      expect(args[#html], isNull);
    });

    test('đổi cách làm: gửi HTML mới', () async {
      expect((await save((_) => 'Luộc gà'))[#html], '<p>Luộc gà</p>');
    });
  });

  test('chọn món khi lên lịch: tải thêm khi cuộn, không tải trùng trang, tìm lại từ trang đầu', () async {
    final repo = FakeRepo();
    final vm = CreateMealPlanModalViewModel(MealService(repo));
    await vm.load();
    expect(vm.recipes.length, 20);
    await Future.wait([vm.loadMore(), vm.loadMore()]);
    expect(vm.recipes.length, 40);
    await vm.loadMore();
    await vm.loadMore();
    expect(vm.recipes.map((r) => r.id), List.generate(45, (i) => i + 1));
    await vm.search(' gà ');
    expect(vm.recipes.length, 20);
    expect(repo.loaded, ['#1', '#2', '#3', 'gà#1']);
  });

  test('bữa ăn tạo theo thực phẩm không có công thức để mở', () {
    expect(plan(recipeId: null).recipeId, isNull);
    expect(plan(recipeId: null).name, 'Gà kho');
    expect(plan().recipeId, 1);
  });

  test('sửa kế hoạch chỉ gửi phần thay đổi', () async {
    final repo = FakeRepo();
    final meals = MealService(repo);
    final p = plan();
    await meals.updateMealPlan(p, recipe: recipe(id: 1), date: p.date, period: p.mealPeriod);
    expect(repo.updated, isNull); // không đổi gì
    await meals.updateMealPlan(p, date: DateTime(2030, 1, 6), period: MealPeriod.breakfast);
    expect(repo.updated, {#recipeId: null, #date: '2030-01-06', #period: 'sáng'});
    await meals.updateMealPlan(p, recipe: recipe(id: 2), date: p.date, period: p.mealPeriod);
    expect(repo.updated, {#recipeId: 2, #date: null, #period: null});
  });

  test('tách nguyên liệu chính khỏi các nguyên liệu khác', () {
    final r = recipe();
    expect(r.mainQuantity, 0.5);
    expect(r.otherIngredients.map((i) => i.food.name), ['Gừng']);
  });
}
