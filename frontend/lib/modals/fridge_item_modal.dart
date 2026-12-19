import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:lucide_flutter/lucide_flutter.dart';
import '../application/pantry_service.dart';
import '../application/validation/validators.dart';
import '../data/models/food.dart';
import '../data/remote/api_client.dart';
import '../screens/shared/base_view_model.dart';
import '../screens/shared/pickers.dart';
import '../screens/shared/widgets.dart';
import '../utils/app_colors.dart';
import '../utils/date_time_utils.dart';
import '../widgets/buttons/primary_button.dart';
import '../widgets/custom_text_form_field.dart';
import 'modal_header.dart';

class FridgeItemFormViewModel extends BaseViewModel {
  FridgeItemFormViewModel(this._pantry);
  final PantryService _pantry;

  Future<FridgeItem> add({
    required Food food,
    required double quantity,
    required DateTime expiry,
    required StorageLocation location,
    String? note,
  }) => runSave(
    () => _pantry.addToFridge(
      foodName: food.name,
      quantity: quantity,
      expiry: expiry,
      location: location,
      note: note,
    ),
  );

  Future<void> update(
    FridgeItem item, {
    DateTime? useWithin,
    StorageLocation? location,
    String? note,
  }) => runSave(
    () => _pantry.updateFridgeItem(
      item,
      useWithin: useWithin,
      location: location,
      note: note,
    ),
  );
}

/// Thêm thực phẩm vào tủ lạnh (khi [item] = null) hoặc sửa hạn dùng, vị trí, ghi chú (UC05).
class FridgeItemModal extends StatelessWidget {
  const FridgeItemModal({super.key, this.item});
  final FridgeItem? item;

  @override
  Widget build(BuildContext context) => ChangeNotifierProvider(
    create: (c) => FridgeItemFormViewModel(c.read<PantryService>()),
    child: _FridgeItemForm(item: item),
  );
}

class _FridgeItemForm extends StatefulWidget {
  const _FridgeItemForm({required this.item});
  final FridgeItem? item;
  @override
  State<_FridgeItemForm> createState() => _FridgeItemFormState();
}

class _FridgeItemFormState extends State<_FridgeItemForm> {
  final _form = GlobalKey<FormState>();
  Food? _food;
  late final TextEditingController _foodController = TextEditingController(
    text: widget.item?.food.name ?? '',
  );
  late final TextEditingController _qtyController = TextEditingController();
  late final TextEditingController _dateController = TextEditingController(
    text: widget.item == null ? '' : DateTimeUtils.formatDate(widget.item!.useWithin),
  );
  late final TextEditingController _noteController = TextEditingController(
    text: widget.item?.note ?? '',
  );
  DateTime? _useWithin;
  StorageLocation _selectedLocation = StorageLocation.cool;

  bool get _isAdd => widget.item == null;

  @override
  void initState() {
    super.initState();
    final item = widget.item;
    if (item != null) {
      _food = item.food;
      _useWithin = item.useWithin;
      _selectedLocation = item.location;
    }
  }

  @override
  void dispose() {
    _foodController.dispose();
    _qtyController.dispose();
    _dateController.dispose();
    _noteController.dispose();
    super.dispose();
  }

  Future<void> _pickFood() async {
    final f = await pickFood(context);
    if (f == null) return;
    setState(() {
      _food = f;
      _foodController.text = '${f.name} (${f.unit.name})';
    });
  }

  Future<void> _selectDate() async {
    final now = DateTime.now();
    final pickedDate = await showDatePicker(
      context: context,
      initialDate: _useWithin ?? now.add(const Duration(days: 3)),
      firstDate: DateTime(now.year - 1),
      lastDate: DateTime(now.year + 5),
      builder: (context, child) => Theme(
        data: Theme.of(context).copyWith(
          colorScheme: const ColorScheme.light(primary: AppColor.primary),
        ),
        child: child!,
      ),
    );
    if (pickedDate != null) {
      setState(() {
        _useWithin = pickedDate;
        _dateController.text = DateTimeUtils.formatDate(pickedDate);
      });
    }
  }

  String? _note() {
    final t = _noteController.text.trim();
    return t.isEmpty ? null : t;
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    final vm = context.read<FridgeItemFormViewModel>();
    try {
      if (_isAdd) {
        await vm.add(
          food: _food!,
          quantity: double.parse(_qtyController.text.replaceAll(',', '.')),
          expiry: _useWithin!,
          location: _selectedLocation,
          note: _note(),
        );
        if (!mounted) return;
        showMessage(context, 'Đã thêm ${_food!.name} vào tủ lạnh');
        Navigator.pop(context, true);
        return;
      }
      final item = widget.item!;
      final useWithinChanged = isoDate(_useWithin!) != isoDate(item.useWithin);
      if (!useWithinChanged && _selectedLocation == item.location && _note() == item.note) {
        Navigator.pop(context, false);
        return;
      }
      await vm.update(
        item,
        useWithin: useWithinChanged ? _useWithin : null,
        location: _selectedLocation,
        note: _note(),
      );
      if (!mounted) return;
      showMessage(context, 'Đã cập nhật thông tin thực phẩm trong tủ lạnh');
      Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (!mounted) return;
      final msg = e.code == '00523' ? '${e.message} Vui lòng mở lại mục này.' : e.message;
      showMessage(context, msg, error: true, retry: e.network ? _submit : null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final vm = context.watch<FridgeItemFormViewModel>();
    final item = widget.item;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: _form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ModalHeader(
                title: _isAdd ? 'Thêm vào tủ lạnh' : 'Cập nhật thực phẩm',
                icon: _isAdd ? LucideIcons.refrigerator : LucideIcons.calendarCheck,
                subtitle: _isAdd
                    ? 'Ghi nhận thực phẩm, số lượng và hạn dùng'
                    : item!.purchasedAt != null
                        ? 'Ngày mua: ${DateTimeUtils.formatDate(item.purchasedAt!)}'
                        : '${item.food.name} · ${item.quantity} ${item.food.unit.name}',
              ),
              if (_isAdd) ...[
                CustomTextFormField(
                  labelText: 'Thực phẩm',
                  required: true,
                  hintText: 'Chạm để chọn thực phẩm',
                  controller: _foodController,
                  readOnly: true,
                  onTap: _pickFood,
                  suffixIcon: LucideIcons.search,
                  validator: (_) => _food == null ? 'Hãy chọn thực phẩm' : null,
                ),
                const SizedBox(height: 16),
                CustomTextFormField(
                  labelText: 'Số lượng${_food == null ? '' : ' (${_food!.unit.name})'}',
                  required: true,
                  hintText: 'Ví dụ: 0,5',
                  controller: _qtyController,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]'))],
                  validator: (v) {
                    final q = double.tryParse((v ?? '').replaceAll(',', '.'));
                    if (q == null) return 'Hãy nhập số lượng';
                    if (q <= 0) return 'Số lượng phải lớn hơn 0';
                    return null;
                  },
                ),
                const SizedBox(height: 16),
              ],
              _buildLocationSelector(),
              const SizedBox(height: 16),
              CustomTextFormField(
                labelText: 'Hạn sử dụng',
                required: true,
                hintText: 'DD/MM/YYYY',
                controller: _dateController,
                readOnly: true,
                onTap: _selectDate,
                suffixIcon: LucideIcons.calendar,
                validator: (_) => _useWithin == null ? 'Hãy chọn hạn sử dụng' : null,
              ),
              const SizedBox(height: 16),
              CustomTextFormField(
                labelText: 'Ghi chú (Tùy chọn)',
                hintText: 'Nhập ghi chú',
                controller: _noteController,
                maxLines: 2,
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: PrimaryButton(
                  saving: vm.saving,
                  onPressed: _submit,
                  label: _isAdd ? 'Thêm vào tủ lạnh' : 'Lưu thông tin',
                ),
              ),
              const SizedBox(height: 8),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildLocationSelector() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Row(
          children: [
            Text('Vị trí lưu trữ', style: TextStyle(color: AppColor.gray600, fontSize: 16)),
            SizedBox(width: 4),
            Text('*', style: TextStyle(color: AppColor.red500, fontSize: 16)),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            for (final l in StorageLocation.values) ...[
              if (l != StorageLocation.values.first) const SizedBox(width: 8),
              Expanded(child: _buildLocationCard(l)),
            ],
          ],
        ),
      ],
    );
  }

  Widget _buildLocationCard(StorageLocation location) {
    final isSelected = _selectedLocation == location;
    final color = isSelected ? AppColor.emerald500 : AppColor.gray600;
    return GestureDetector(
      onTap: () => setState(() => _selectedLocation = location),
      child: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: isSelected ? AppColor.emerald50 : AppColor.gray50,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: isSelected ? AppColor.emerald500 : AppColor.gray200),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(location.icon, color: color, size: 24),
            const SizedBox(height: 4),
            Text(location.label, style: TextStyle(color: color, fontSize: 16, fontWeight: FontWeight.w500)),
          ],
        ),
      ),
    );
  }
}
