import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/school_class.dart';
import '../models/subject.dart';

/// نافذة إضافة أو تعديل مادة دراسية
/// تتيح اختيار لون المادة وتحديد عدد الحصص لكل فصل مسجل على حدة
class SubjectFormDialog extends StatefulWidget {
  final Subject? existingSubject;
  final List<SchoolClass> classes;

  const SubjectFormDialog({
    super.key,
    this.existingSubject,
    required this.classes,
  });

  @override
  State<SubjectFormDialog> createState() => _SubjectFormDialogState();
}

class _SubjectFormDialogState extends State<SubjectFormDialog> {
  static const List<int> _palette = [
    0xFF0F766E,
    0xFF0369A1,
    0xFF1D4ED8,
    0xFF6D28D9,
    0xFFBE185D,
    0xFFB91C1C,
    0xFFC2410C,
    0xFFB45309,
    0xFF15803D,
    0xFF4338CA,
  ];

  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late int _selectedColor;
  late final Map<String, TextEditingController> _classPeriodControllers;

  @override
  void initState() {
    super.initState();
    final existing = widget.existingSubject;
    _nameController = TextEditingController(text: existing?.name ?? '');
    _selectedColor = existing?.colorValue ?? _palette.first;
    _classPeriodControllers = {
      for (final cls in widget.classes)
        cls.id: TextEditingController(
          text: existing != null && existing.periodsPerClass.containsKey(cls.id)
              ? existing.periodsPerClass[cls.id].toString()
              : '',
        ),
    };
  }

  @override
  void dispose() {
    _nameController.dispose();
    for (final c in _classPeriodControllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _submit() {
    if (!_formKey.currentState!.validate()) return;
    final Map<String, int> periodsPerClass = {};
    _classPeriodControllers.forEach((classId, controller) {
      final parsed = int.tryParse(controller.text.trim());
      if (parsed != null && parsed >= 0) {
        periodsPerClass[classId] = parsed;
      }
    });

    Navigator.of(context).pop({
      'name': _nameController.text.trim(),
      'colorValue': _selectedColor,
      'periodsPerClass': periodsPerClass,
    });
  }

  @override
  Widget build(BuildContext context) {
    final isEdit = widget.existingSubject != null;
    return AlertDialog(
      title: Text(isEdit ? 'تعديل المادة' : 'إضافة مادة جديدة'),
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
                    labelText: 'اسم المادة',
                    hintText: 'مثال: الرياضيات',
                  ),
                  validator: (v) => (v == null || v.trim().isEmpty)
                      ? 'أدخل اسم المادة'
                      : null,
                ),
                const SizedBox(height: 16),
                Text(
                  'لون المادة',
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: _palette.map((colorVal) {
                    final isSelected = _selectedColor == colorVal;
                    return InkWell(
                      onTap: () => setState(() => _selectedColor = colorVal),
                      borderRadius: BorderRadius.circular(20),
                      child: Container(
                        width: 34,
                        height: 34,
                        decoration: BoxDecoration(
                          color: Color(colorVal),
                          shape: BoxShape.circle,
                          border: isSelected
                              ? Border.all(color: Colors.black, width: 2.5)
                              : null,
                        ),
                        child: isSelected
                            ? const Icon(Icons.check,
                                color: Colors.white, size: 18)
                            : null,
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 16),
                Text(
                  'عدد الحصص الأسبوعية لكل فصل',
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
                const SizedBox(height: 8),
                if (widget.classes.isEmpty)
                  const Text(
                    'لم تتم إضافة فصول بعد. يمكنك إضافة الفصول ثم تعديل حصص هذه المادة لاحقاً.',
                    style: TextStyle(color: Color(0xFF64748B), fontSize: 13),
                  )
                else
                  ...widget.classes.map((cls) {
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${cls.name} (${cls.stage})',
                              style:
                                  const TextStyle(fontWeight: FontWeight.w600),
                            ),
                          ),
                          const SizedBox(width: 12),
                          SizedBox(
                            width: 110,
                            child: TextFormField(
                              controller: _classPeriodControllers[cls.id],
                              keyboardType: TextInputType.number,
                              inputFormatters: [
                                FilteringTextInputFormatter.digitsOnly,
                              ],
                              decoration: const InputDecoration(
                                hintText: '0',
                                isDense: true,
                                suffixText: 'حصة',
                              ),
                              validator: (v) {
                                if (v == null || v.trim().isEmpty) {
                                  return null; // يعتبر 0 إذا ترك فارغاً
                                }
                                final n = int.tryParse(v.trim());
                                if (n == null || n < 0) return 'غير صالح';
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
          child: Text(isEdit ? 'حفظ التعديل' : 'إضافة المادة'),
        ),
      ],
    );
  }
}
