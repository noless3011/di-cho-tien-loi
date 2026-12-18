import 'package:flutter_test/flutter_test.dart';

import 'package:di_cho_tien_loi/application/meal_service.dart';
import 'package:di_cho_tien_loi/data/models/common.dart';
import 'package:di_cho_tien_loi/data/models/meal_recipe.dart';
import 'package:di_cho_tien_loi/data/repositories/meal_recipe_repository.dart';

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

/// Repository giả: ghi lại tham số để kiểm tra, không gọi mạng.
class FakeRepo implements MealRecipeRepository {
  Map<Symbol, dynamic>? updated;

  @override
  dynamic noSuchMethod(Invocation i) {
    if (i.memberName == #updateRecipe) {
      updated = i.namedArguments;
      return Future.value(recipe());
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

  test('tách nguyên liệu chính khỏi các nguyên liệu khác', () {
    final r = recipe();
    expect(r.mainQuantity, 0.5);
    expect(r.otherIngredients.map((i) => i.food.name), ['Gừng']);
  });
}
