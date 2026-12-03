import 'package:flutter/material.dart';

import '../models/school_class.dart';
import '../models/subject.dart';
import '../models/teacher.dart';

class _DraftAssignment {
  String? subjectId;
  final Set<String> classIds;

  _DraftAssignment({
    this.subjectId,
    Set<String>? classIds,
  }) : classIds = Set<String>.from(classIds ?? {});
}

/// نافذة إضافة أو تعديل معلم بنظام التكليفات المستقلة:
/// كل تكليف يمثل مادة واحدة فقط + الفصول الخاصة بهذه المادة فقط
class TeacherFormDialog extends StatefulWidget {
  final Teacher? existingTeacher;
  final List<Subject> subjects;
  final List<SchoolClass> classes;

  const TeacherFormDialog({
    super.key,
    this.existingTeacher,
    required this.subjects,
    required this.classes,
  });

  @override
  State<TeacherFormDialog> createState() => _TeacherFormDialogState();
}

class _TeacherFormDialogState extends State<TeacherFormDialog> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late final TextEditingController _specialtyController;
  late final List<_DraftAssignment> _drafts;
  String? _localError;

  @override
  void initState() {
    super.initState();
    final existing = widget.existingTeacher;
    _nameController = TextEditingController(text: existing?.name ?? '');
    _specialtyController =
        TextEditingController(text: existing?.specialty ?? '');
    _drafts = existing != null
        ? existing.assignments
            .map((a) => _DraftAssignment(
                  subjectId: a.subjectId,
                  classIds: a.classIds.toSet(),
                ))
            .toList()
        : [];
  }

  @override
  void dispose() {
    _nameController.dispose();
    _specialtyController.dispose();
    super.dispose();
  }

  String get _addButtonLabel {
    if (_drafts.isEmpty) return 'إضافة مادة';
    if (_drafts.length == 1) return 'إضافة مادة ثانية';
    return 'إضافة مادة أخرى';
  }

  void _addAssignmentCard() {
    setState(() {
      _localError = null;
      _drafts.add(_DraftAssignment());
    });
  }

  void _removeAssignmentCard(int index) {
    setState(() {
      _localError = null;
      _drafts.removeAt(index);
    });
  }

  void _submit() {
    if (!_formKey.currentState!.validate()) return;

    if (_drafts.isEmpty) {
      setState(() {
        _localError = 'اضغط على «إضافة مادة» لتحديد تكليف واحد على الأقل للمعلم.';
      });
      return;
    }

    final resultAssignments = <TeacherAssignment>[];
    for (int i = 0; i < _drafts.length; i++) {
      final draft = _drafts[i];
      if (draft.subjectId == null) {
        setState(() {
          _localError = 'اختر المادة في البطاقة رقم ${i + 1} أو احذفها.';
        });
        return;
      }
      if (draft.classIds.isEmpty) {
        final matching =
            widget.subjects.where((s) => s.id == draft.subjectId);
        final subjName = matching.isNotEmpty ? matching.first.name : 'المحددة';
        setState(() {
          _localError =
              'اختر فصلاً واحداً على الأقل لمادة «$subjName».';
        });
        return;
      }
      resultAssignments.add(
        TeacherAssignment(
          subjectId: draft.subjectId!,
          classIds: draft.classIds.toList(),
        ),
      );
    }

    Navigator.of(context).pop({
      'name': _nameController.text.trim(),
      'specialty': _specialtyController.text.trim(),
      'assignments': resultAssignments,
    });
  }

  @override
  Widget build(BuildContext context) {
    final isEdit = widget.existingTeacher != null;
    final selectedSubjectIdsElsewhere = (int currentIndex) => _drafts
        .asMap()
        .entries
        .where((e) => e.key != currentIndex && e.value.subjectId != null)
        .map((e) => e.value.subjectId!)
        .toSet();

    final hasMoreSubjects = widget.subjects.any(
      (s) => !_drafts.any((d) => d.subjectId == s.id),
    );

    return AlertDialog(
      title: Text(isEdit ? 'تعديل بيانات المعلم' : 'إضافة معلم جديد'),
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
                    labelText: 'اسم المعلم',
                    hintText: 'مثال: أ. محمد الأحمد',
                  ),
                  validator: (v) => (v == null || v.trim().isEmpty)
                      ? 'أدخل اسم المعلم'
                      : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _specialtyController,
                  decoration: const InputDecoration(
                    labelText: 'التخصص',
                    hintText: 'مثال: رياضيات وعلوم',
                  ),
                  validator: (v) => (v == null || v.trim().isEmpty)
                      ? 'أدخل التخصص'
                      : null,
                ),
                const SizedBox(height: 18),
                Text(
                  'تكليفات المعلم (كل مادة بفصولها الخاصة)',
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
                const SizedBox(height: 10),

                if (widget.subjects.isEmpty)
                  const Text(
                    'لا توجد مواد مسجلة بعد. أضف المواد أولاً من شاشة المواد.',
                    style: TextStyle(color: Color(0xFF64748B), fontSize: 13),
                  )
                else ...[
                  // عرض كل تكليف كبطاقة مستقلة تماماً
                  ..._drafts.asMap().entries.map((entry) {
                    final index = entry.key;
                    final draft = entry.value;
                    final usedElsewhere = selectedSubjectIdsElsewhere(index);
                    final availableSubjects = widget.subjects
                        .where((s) => !usedElsewhere.contains(s.id))
                        .toList();
                    final matchingChosen = draft.subjectId == null
                        ? const <Subject>[]
                        : widget.subjects
                            .where((s) => s.id == draft.subjectId);
                    final chosenSubject =
                        matchingChosen.isNotEmpty ? matchingChosen.first : null;

                    return Card(
                      margin: const EdgeInsets.only(bottom: 12),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            // ترويسة البطاقة: اسم المادة + زر حذف هذه المادة فقط
                            Row(
                              children: [
                                if (chosenSubject != null) ...[
                                  Container(
                                    width: 14,
                                    height: 14,
                                    decoration: BoxDecoration(
                                      color: Color(chosenSubject.colorValue),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                ],
                                Expanded(
                                  child: Text(
                                    chosenSubject != null
                                        ? chosenSubject.name
                                        : 'اختر مادة واحدة',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 15,
                                    ),
                                  ),
                                ),
                                IconButton(
                                  tooltip: 'حذف هذه المادة',
                                  onPressed: () => _removeAssignmentCard(index),
                                  icon: Icon(
                                    Icons.delete_outline,
                                    color: Colors.red.shade700,
                                  ),
                                ),
                              ],
                            ),

                            // إذا لم تُختر المادة بعد: إظهار قائمة المواد لاختيار مادة واحدة
                            if (chosenSubject == null) ...[
                              const Divider(height: 16),
                              if (availableSubjects.isEmpty)
                                const Text(
                                  'تمت إضافة جميع المواد المتاحة.',
                                  style: TextStyle(
                                    color: Color(0xFF64748B),
                                    fontSize: 13,
                                  ),
                                )
                              else
                                ...availableSubjects.map((subj) {
                                  return ListTile(
                                    dense: true,
                                    contentPadding: EdgeInsets.zero,
                                    leading: Container(
                                      width: 14,
                                      height: 14,
                                      decoration: BoxDecoration(
                                        color: Color(subj.colorValue),
                                        borderRadius: BorderRadius.circular(4),
                                      ),
                                    ),
                                    title: Text(subj.name),
                                    trailing: const Icon(
                                      Icons.arrow_forward_ios,
                                      size: 14,
                                    ),
                                    onTap: () {
                                      setState(() {
                                        _localError = null;
                                        draft.subjectId = subj.id;
                                      });
                                    },
                                  );
                                }),
                            ] else ...[
                              // بعد اختيار المادة: إظهار قائمة الفصول كاملة كمربعات اختيار لهذه المادة فقط
                              const Divider(height: 16),
                              const Text(
                                'اختر الفصول الخاصة بهذه المادة:',
                                style: TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xFF334155),
                                ),
                              ),
                              const SizedBox(height: 4),
                              if (widget.classes.isEmpty)
                                const Padding(
                                  padding: EdgeInsets.symmetric(vertical: 6),
                                  child: Text(
                                    'لا توجد فصول مسجلة بعد.',
                                    style: TextStyle(
                                      color: Color(0xFF64748B),
                                      fontSize: 13,
                                    ),
                                  ),
                                )
                              else
                                ...widget.classes.map((cls) {
                                  final checked =
                                      draft.classIds.contains(cls.id);
                                  return CheckboxListTile(
                                    dense: true,
                                    contentPadding: EdgeInsets.zero,
                                    controlAffinity:
                                        ListTileControlAffinity.leading,
                                    title: Text('${cls.name} (${cls.stage})'),
                                    value: checked,
                                    onChanged: (val) {
                                      setState(() {
                                        _localError = null;
                                        if (val == true) {
                                          draft.classIds.add(cls.id);
                                        } else {
                                          draft.classIds.remove(cls.id);
                                        }
                                      });
                                    },
                                  );
                                }),
                            ],
                          ],
                        ),
                      ),
                    );
                  }),

                  // زر "إضافة مادة" / "إضافة مادة ثانية"
                  if (hasMoreSubjects)
                    OutlinedButton.icon(
                      onPressed: _addAssignmentCard,
                      icon: const Icon(Icons.add),
                      label: Text(_addButtonLabel),
                    ),
                ],

                if (_localError != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF2F2),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      _localError!,
                      style: TextStyle(
                        color: Colors.red.shade800,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ],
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
          child: Text(isEdit ? 'حفظ التعديل' : 'إضافة المعلم'),
        ),
      ],
    );
  }
}
