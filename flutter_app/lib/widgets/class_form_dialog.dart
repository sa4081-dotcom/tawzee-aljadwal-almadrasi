import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/school_class.dart';

/// نافذة إضافة أو تعديل فصل دراسي
/// تتيح للمستخدم إدخال عدد الحصص لكل يوم من الأحد إلى الخميس بشكل مستقل
class ClassFormDialog extends StatefulWidget {
  final SchoolClass? existingClass;

  const ClassFormDialog({super.key, this.existingClass});

  @override
  State<ClassFormDialog> createState() => _ClassFormDialogState();
}

class _ClassFormDialogState extends State<ClassFormDialog> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late final TextEditingController _stageController;
  late final List<TextEditingController> _dayControllers;

  @override
  void initState() {
    super.initState();
    final existing = widget.existingClass;
    _nameController = TextEditingController(text: existing?.name ?? '');
    _stageController = TextEditingController(text: existing?.stage ?? '');
    _dayControllers = List.generate(5, (i) {
      final val = existing != null && i < existing.periodsPerDay.length
          ? existing.periodsPerDay[i].toString()
          : '';
      return TextEditingController(text: val);
    });
  }

  @override
  void dispose() {
    _nameController.dispose();
    _stageController.dispose();
    for (final c in _dayControllers) {
      c.dispose();
    }
    super.dispose();
  }

  void _submit() {
    if (!_formKey.currentState!.validate()) return;
    final periods = _dayControllers
        .map((c) => int.tryParse(c.text.trim()) ?? 0)
        .toList();

    Navigator.of(context).pop({
      'name': _nameController.text.trim(),
      'stage': _stageController.text.trim(),
      'periodsPerDay': periods,
    });
  }

  @override
  Widget build(BuildContext context) {
    final isEdit = widget.existingClass != null;
    return AlertDialog(
      title: Text(isEdit ? 'تعديل بيانات الفصل' : 'إضافة فصل جديد'),
      content: SizedBox(
        width: double.maxFinite,
        child: Form(
          key: _formKey,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextFormField(
                  controller: _nameController,
                  decoration: const InputDecoration(
                    labelText: 'اسم الفصل',
                    hintText: 'مثال: أول أ',
                  ),
                  validator: (v) => (v == null || v.trim().isEmpty)
                      ? 'أدخل اسم الفصل'
                      : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _stageController,
                  decoration: const InputDecoration(
                    labelText: 'المرحلة الدراسية',
                    hintText: 'مثال: المرحلة الابتدائية / الصف الأول',
                  ),
                  validator: (v) => (v == null || v.trim().isEmpty)
                      ? 'أدخل المرحلة الدراسية'
                      : null,
                ),
                const SizedBox(height: 16),
                Text(
                  'عدد الحصص لكل يوم (الأحد - الخميس)',
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
                const SizedBox(height: 8),
                ...List.generate(5, (i) {
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Row(
                      children: [
                        SizedBox(
                          width: 90,
                          child: Text(
                            SchoolClass.weekDays[i],
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                        ),
                        Expanded(
                          child: TextFormField(
                            controller: _dayControllers[i],
                            keyboardType: TextInputType.number,
                            inputFormatters: [
                              FilteringTextInputFormatter.digitsOnly,
                            ],
                            decoration: const InputDecoration(
                              hintText: 'عدد الحصص',
                              isDense: true,
                            ),
                            validator: (v) {
                              if (v == null || v.trim().isEmpty) {
                                return 'أدخل العدد';
                              }
                              final n = int.tryParse(v.trim());
                              if (n == null || n < 0) {
                                return 'رقم غير صالح';
                              }
                              return null;
                            },
                          ),
                        ),
                      ],
                    ),
                  );
                }),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('إلغاء'),
        ),
        FilledButton(
          onPressed: _submit,
          child: Text(isEdit ? 'حفظ التعديل' : 'إضافة الفصل'),
        ),
      ],
    );
  }
}
