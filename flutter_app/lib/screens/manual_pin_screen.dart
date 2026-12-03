import 'dart:math';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/schedule_entry.dart';
import '../models/school_class.dart';
import '../providers/school_provider.dart';

/// شاشة "تثبيت حصص يدوياً قبل التوزيع":
/// - تفتح بجدول فارغ للأيام (الأحد - الخميس) والحصص
/// - عند الضغط على أي خانة يختار المستخدم: الفصل + المادة + المعلم -> تثبيت
/// - تظهر الحصة المثبتة بلون مميز وعلامة 🔒
/// - لا تتغير عند التوزيع الأول أو إعادة التوزيع
/// - زر "إلغاء كل التثبيتات" + إمكانية إلغاء/تعديل أي حصة بالضغط عليها
class ManualPinScreen extends StatefulWidget {
  const ManualPinScreen({super.key});

  @override
  State<ManualPinScreen> createState() => _ManualPinScreenState();
}

class _ManualPinScreenState extends State<ManualPinScreen> {
  String? _filterClassId; // null يعني عرض جميع الفصول

  Future<void> _confirmClearAll(SchoolProvider provider) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('إلغاء كل التثبيتات'),
        content: const Text(
          'هل تريد إلغاء جميع الحصص المثبتة يدوياً؟ لن تتأثر بيانات الفصول أو المواد أو المعلمين.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('تراجع'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('نعم، إلغاء الكل'),
          ),
        ],
      ),
    );

    if (ok == true && mounted) {
      await provider.clearAllPins();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم إلغاء جميع التثبيتات اليدوية.')),
      );
    }
  }

  Future<void> _openCellPicker({
    required SchoolProvider provider,
    required int dayIndex,
    required int periodIndex,
    PinnedSlot? existingPin,
  }) async {
    if (provider.classes.isEmpty ||
        provider.subjects.isEmpty ||
        provider.teachers.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'أضف الفصول والمواد والمعلمين أولاً لتتمكن من تثبيت الحصص.',
          ),
        ),
      );
      return;
    }

    // في وضع "كل الفصول" قد تحتوي الخانة على تثبيتات متعددة لفصول مختلفة
    if (_filterClassId == null && existingPin == null) {
      final pinsAtTime = provider.pinnedSlots
          .where((p) => p.dayIndex == dayIndex && p.periodIndex == periodIndex)
          .toList();
      if (pinsAtTime.isNotEmpty) {
        final action = await showDialog<String>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text(
              '${SchoolClass.weekDays[dayIndex]} - الحصة ${periodIndex + 1}',
            ),
            content: SizedBox(
              width: 360,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'الحصص المثبتة في هذا الوقت:',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 8),
                  ...pinsAtTime.map((pin) {
                    final cls = provider.findClass(pin.classId);
                    final subj = provider.findSubject(pin.subjectId);
                    final teacher = provider.findTeacher(pin.teacherId);
                    return Container(
                      margin: const EdgeInsets.only(bottom: 6),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF3C7),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0xFFF59E0B)),
                      ),
                      child: Row(
                        children: [
                          const Text('🔒 ', style: TextStyle(fontSize: 13)),
                          Expanded(
                            child: Text(
                              '${cls?.name ?? ''} · ${subj?.name ?? ''} (${teacher?.name ?? ''})',
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          IconButton(
                            tooltip: 'إلغاء تثبيت هذه الحصة',
                            visualDensity: VisualDensity.compact,
                            icon: Icon(
                              Icons.delete_outline,
                              size: 18,
                              color: Colors.red.shade700,
                            ),
                            onPressed: () async {
                              await provider.unpinSlot(
                                pin.classId,
                                pin.dayIndex,
                                pin.periodIndex,
                              );
                              if (ctx.mounted) Navigator.pop(ctx, 'refresh');
                            },
                          ),
                        ],
                      ),
                    );
                  }),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('إغلاق'),
              ),
              FilledButton.icon(
                onPressed: () => Navigator.pop(ctx, 'add'),
                icon: const Icon(Icons.add, size: 18),
                label: const Text('تثبيت فصل آخر هنا'),
              ),
            ],
          ),
        );

        if (action != 'add' || !mounted) return;
      }
    }

    // تحديد القيم الابتدائية للحوار
    final availableClassesForSlot = provider.classes
        .where((c) => periodIndex < c.periodsPerDay[dayIndex])
        .toList();

    if (availableClassesForSlot.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'لا يوجد فصل لديه حصة رقم ${periodIndex + 1} يوم ${SchoolClass.weekDays[dayIndex]}.',
          ),
        ),
      );
      return;
    }

    String selectedClassId = existingPin?.classId ??
        (_filterClassId != null &&
                availableClassesForSlot.any((c) => c.id == _filterClassId)
            ? _filterClassId!
            : availableClassesForSlot.first.id);

    String selectedSubjectId = existingPin?.subjectId ??
        _defaultSubjectIdForClass(provider, selectedClassId);
    String selectedTeacherId = existingPin?.teacherId ??
        _defaultTeacherIdFor(provider, selectedSubjectId, selectedClassId);

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          final currentSubjects = provider.subjects.where((s) {
            return s.periodsForClass(selectedClassId) > 0;
          }).toList();
          final subjectsToPick =
              currentSubjects.isNotEmpty ? currentSubjects : provider.subjects;

          if (!subjectsToPick.any((s) => s.id == selectedSubjectId) &&
              subjectsToPick.isNotEmpty) {
            selectedSubjectId = subjectsToPick.first.id;
          }

          final assignedTeachers = provider.teachers
              .where((t) => t.teaches(selectedSubjectId, selectedClassId))
              .toList();
          final teachersToPick = assignedTeachers.isNotEmpty
              ? assignedTeachers
              : provider.teachers;

          if (!teachersToPick.any((t) => t.id == selectedTeacherId) &&
              teachersToPick.isNotEmpty) {
            selectedTeacherId = teachersToPick.first.id;
          }

          final selectedCls = provider.findClass(selectedClassId);
          final selectedSubj = provider.findSubject(selectedSubjectId);
          final selectedTeacher = provider.findTeacher(selectedTeacherId);

          // فحص التحذيرات الفورية للمستخدم داخل الحوار
          final List<String> warnings = [];
          if (selectedTeacher != null) {
            if (!selectedTeacher.teaches(selectedSubjectId, selectedClassId)) {
              warnings.add(
                'المعلم «${selectedTeacher.name}» غير مكلف بتدريس هذه المادة لهذا الفصل.',
              );
            }
            if (selectedTeacher.isSlotBlocked(dayIndex, periodIndex)) {
              warnings.add(
                'المعلم «${selectedTeacher.name}» محجوب في هذا الوقت (حجب المنتدبين).',
              );
            }
            final otherPinSameTime = provider.pinnedSlots.where((p) =>
                p.teacherId == selectedTeacher.id &&
                p.dayIndex == dayIndex &&
                p.periodIndex == periodIndex &&
                p.classId != selectedClassId);
            if (otherPinSameTime.isNotEmpty) {
              final otherClsName = provider
                      .findClass(otherPinSameTime.first.classId)
                      ?.name ??
                  '';
              warnings.add(
                'المعلم مثبت مسبقاً في نفس الحصة لفصل «$otherClsName».',
              );
            }
          }

          if (selectedSubj != null && selectedCls != null) {
            final maxQuota = selectedSubj.periodsForClass(selectedCls.id);
            final currentPinnedCount = provider.pinnedSlots
                .where((p) =>
                    p.classId == selectedCls.id &&
                    p.subjectId == selectedSubj.id &&
                    !(existingPin != null &&
                        p.classId == existingPin.classId &&
                        p.dayIndex == existingPin.dayIndex &&
                        p.periodIndex == existingPin.periodIndex))
                .length;
            if (maxQuota <= 0) {
              warnings.add(
                'مادة «${selectedSubj.name}» نصابها 0 في فصل «${selectedCls.name}».',
              );
            } else if (currentPinnedCount + 1 > maxQuota) {
              warnings.add(
                'تجاوز نصاب المادة: المثبت سيكون ${currentPinnedCount + 1} من أصل $maxQuota حصة.',
              );
            }
          }

          return AlertDialog(
            title: Text(
              '${existingPin != null ? 'تعديل التثبيت' : 'تثبيت حصة'} · ${SchoolClass.weekDays[dayIndex]} ح${periodIndex + 1}',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DropdownButtonFormField<String>(
                    value: selectedClassId,
                    decoration: const InputDecoration(labelText: 'الفصل'),
                    items: availableClassesForSlot
                        .map((c) => DropdownMenuItem(
                              value: c.id,
                              child: Text('${c.name} (${c.stage})'),
                            ))
                        .toList(),
                    onChanged: (val) {
                      if (val == null) return;
                      setDialogState(() {
                        selectedClassId = val;
                        selectedSubjectId =
                            _defaultSubjectIdForClass(provider, val);
                        selectedTeacherId = _defaultTeacherIdFor(
                            provider, selectedSubjectId, val);
                      });
                    },
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: subjectsToPick.any((s) => s.id == selectedSubjectId)
                        ? selectedSubjectId
                        : null,
                    decoration: const InputDecoration(labelText: 'المادة'),
                    items: subjectsToPick.map((s) {
                      final q = s.periodsForClass(selectedClassId);
                      return DropdownMenuItem(
                        value: s.id,
                        child: Text('${s.name} ($q حصص)'),
                      );
                    }).toList(),
                    onChanged: (val) {
                      if (val == null) return;
                      setDialogState(() {
                        selectedSubjectId = val;
                        selectedTeacherId = _defaultTeacherIdFor(
                            provider, val, selectedClassId);
                      });
                    },
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: teachersToPick.any((t) => t.id == selectedTeacherId)
                        ? selectedTeacherId
                        : null,
                    decoration: const InputDecoration(labelText: 'المعلم'),
                    items: teachersToPick.map((t) {
                      final blocked = t.isSlotBlocked(dayIndex, periodIndex);
                      return DropdownMenuItem(
                        value: t.id,
                        child: Text(
                          blocked ? '${t.name} (محجوب)' : t.name,
                        ),
                      );
                    }).toList(),
                    onChanged: (val) {
                      if (val == null) return;
                      setDialogState(() => selectedTeacherId = val);
                    },
                  ),
                  if (warnings.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF2F2),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0xFFFCA5A5)),
                      ),
                      child: Text(
                        warnings.join('\n'),
                        style: const TextStyle(
                          fontSize: 12,
                          color: Color(0xFF991B1B),
                          height: 1.4,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            actions: [
              if (existingPin != null)
                TextButton.icon(
                  onPressed: () async {
                    await provider.unpinSlot(
                      existingPin.classId,
                      existingPin.dayIndex,
                      existingPin.periodIndex,
                    );
                    if (ctx.mounted) Navigator.pop(ctx);
                  },
                  icon: Icon(Icons.lock_open, size: 18, color: Colors.red.shade700),
                  label: Text(
                    'إلغاء التثبيت',
                    style: TextStyle(color: Colors.red.shade700),
                  ),
                ),
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('إلغاء'),
              ),
              FilledButton.icon(
                onPressed: (selectedClassId.isEmpty ||
                        selectedSubjectId.isEmpty ||
                        selectedTeacherId.isEmpty)
                    ? null
                    : () async {
                        if (existingPin != null &&
                            existingPin.classId != selectedClassId) {
                          await provider.unpinSlot(
                            existingPin.classId,
                            existingPin.dayIndex,
                            existingPin.periodIndex,
                          );
                        }
                        await provider.pinSlot(
                          PinnedSlot(
                            classId: selectedClassId,
                            dayIndex: dayIndex,
                            periodIndex: periodIndex,
                            subjectId: selectedSubjectId,
                            teacherId: selectedTeacherId,
                          ),
                        );
                        if (ctx.mounted) Navigator.pop(ctx);
                      },
                icon: const Icon(Icons.lock, size: 17),
                label: const Text('تثبيت'),
              ),
            ],
          );
        },
      ),
    );
  }

  String _defaultSubjectIdForClass(SchoolProvider provider, String classId) {
    final matching = provider.subjects
        .where((s) => s.periodsForClass(classId) > 0)
        .toList();
    if (matching.isNotEmpty) return matching.first.id;
    return provider.subjects.isNotEmpty ? provider.subjects.first.id : '';
  }

  String _defaultTeacherIdFor(
    SchoolProvider provider,
    String subjectId,
    String classId,
  ) {
    final assigned = provider.teachers
        .where((t) => t.teaches(subjectId, classId))
        .toList();
    if (assigned.isNotEmpty) return assigned.first.id;
    return provider.teachers.isNotEmpty ? provider.teachers.first.id : '';
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<SchoolProvider>();
    final classes = provider.classes;
    final pins = provider.pinnedSlots;

    if (_filterClassId != null &&
        !classes.any((c) => c.id == _filterClassId)) {
      _filterClassId = null;
    }

    final selectedFilterClass =
        _filterClassId != null ? provider.findClass(_filterClassId!) : null;

    int maxPeriods = 0;
    if (selectedFilterClass != null) {
      maxPeriods = selectedFilterClass.periodsPerDay.isEmpty
          ? 0
          : selectedFilterClass.periodsPerDay.reduce(max);
    } else {
      for (final c in classes) {
        if (c.periodsPerDay.isNotEmpty) {
          maxPeriods = max(maxPeriods, c.periodsPerDay.reduce(max));
        }
      }
      for (final p in pins) {
        maxPeriods = max(maxPeriods, p.periodIndex + 1);
      }
      if (maxPeriods == 0 && classes.isEmpty) {
        maxPeriods = 7;
      }
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('تثبيت حصص يدوياً قبل التوزيع'),
        actions: [
          if (pins.isNotEmpty)
            IconButton(
              tooltip: 'إلغاء كل التثبيتات',
              onPressed: () => _confirmClearAll(provider),
              icon: Icon(Icons.delete_sweep_outlined, color: Colors.red.shade700),
            ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.lock_clock_outlined,
                          color: Color(0xFFB45309)),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'اضغط على أي خانة فارغة في الجدول لاختيار الفصل والمادة والمعلم وتثبيتها قبل التوزيع. المثبت يحمل علامة 🔒 ولا يتغير عند التوزيع أو إعادة التوزيع.',
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: Color(0xFF475569),
                            height: 1.5,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String?>(
                          value: _filterClassId,
                          decoration: const InputDecoration(
                            labelText: 'نطاق العرض',
                            isDense: true,
                          ),
                          items: [
                            const DropdownMenuItem<String?>(
                              value: null,
                              child: Text('كل الفصول (شبكة عامة)'),
                            ),
                            ...classes.map((c) => DropdownMenuItem<String?>(
                                  value: c.id,
                                  child: Text('${c.name} (${c.stage})'),
                                )),
                          ],
                          onChanged: (val) =>
                              setState(() => _filterClassId = val),
                        ),
                      ),
                      if (pins.isNotEmpty) ...[
                        const SizedBox(width: 10),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.red.shade700,
                            side: BorderSide(color: Colors.red.shade300),
                          ),
                          onPressed: () => _confirmClearAll(provider),
                          icon: const Icon(Icons.clear_all, size: 18),
                          label: const Text('إلغاء كل التثبيتات'),
                        ),
                      ],
                    ],
                  ),
                  if (pins.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Text(
                      'عدد الحصص المثبتة حالياً: ${pins.length} حصة 🔒',
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.bold,
                        color: Color(0xFFB45309),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          if (maxPeriods == 0)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Text(
                  'لا توجد حصص محددة في الفصول لعرض الشبكة.',
                  textAlign: TextAlign.center,
                ),
              ),
            )
          else
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minWidth: 680),
                    child: Table(
                      border: TableBorder.all(
                        color: const Color(0xFFE2E8F0),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      defaultVerticalAlignment:
                          TableCellVerticalAlignment.middle,
                      columnWidths: const {
                        0: FixedColumnWidth(84),
                        1: FlexColumnWidth(),
                        2: FlexColumnWidth(),
                        3: FlexColumnWidth(),
                        4: FlexColumnWidth(),
                        5: FlexColumnWidth(),
                      },
                      children: [
                        TableRow(
                          decoration:
                              const BoxDecoration(color: Color(0xFFF1F5F9)),
                          children: [
                            const Padding(
                              padding: EdgeInsets.symmetric(
                                  vertical: 12, horizontal: 8),
                              child: Text(
                                'الحصة',
                                textAlign: TextAlign.center,
                                style: TextStyle(fontWeight: FontWeight.bold),
                              ),
                            ),
                            ...List.generate(5, (dayIdx) {
                              return Padding(
                                padding: const EdgeInsets.symmetric(
                                    vertical: 10, horizontal: 6),
                                child: Text(
                                  SchoolClass.weekDays[dayIdx],
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(
                                      fontWeight: FontWeight.bold),
                                ),
                              );
                            }),
                          ],
                        ),
                        ...List.generate(maxPeriods, (periodIdx) {
                          return TableRow(
                            children: [
                              Container(
                                color: const Color(0xFFF8FAFC),
                                padding: const EdgeInsets.symmetric(
                                    vertical: 14, horizontal: 6),
                                child: Text(
                                  'الحصة ${periodIdx + 1}',
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                              ...List.generate(5, (dayIdx) {
                                if (selectedFilterClass != null &&
                                    periodIdx >=
                                        selectedFilterClass
                                            .periodsPerDay[dayIdx]) {
                                  return Container(
                                    height: 76,
                                    color: const Color(0xFFF8FAFC),
                                    alignment: Alignment.center,
                                    child: const Text(
                                      '—',
                                      style:
                                          TextStyle(color: Color(0xFFCBD5E1)),
                                    ),
                                  );
                                }

                                if (selectedFilterClass != null) {
                                  final matches = pins.where((p) =>
                                      p.classId == selectedFilterClass.id &&
                                      p.dayIndex == dayIdx &&
                                      p.periodIndex == periodIdx);
                                  final pin =
                                      matches.isEmpty ? null : matches.first;

                                  if (pin == null) {
                                    return InkWell(
                                      onTap: () => _openCellPicker(
                                        provider: provider,
                                        dayIndex: dayIdx,
                                        periodIndex: periodIdx,
                                      ),
                                      child: Container(
                                        height: 76,
                                        alignment: Alignment.center,
                                        child: const Text(
                                          '+ تثبيت',
                                          style: TextStyle(
                                            fontSize: 11.5,
                                            color: Color(0xFF94A3B8),
                                          ),
                                        ),
                                      ),
                                    );
                                  }

                                  final subj =
                                      provider.findSubject(pin.subjectId);
                                  final teacher =
                                      provider.findTeacher(pin.teacherId);

                                  return InkWell(
                                    onTap: () => _openCellPicker(
                                      provider: provider,
                                      dayIndex: dayIdx,
                                      periodIndex: periodIdx,
                                      existingPin: pin,
                                    ),
                                    child: Container(
                                      height: 76,
                                      padding: const EdgeInsets.all(6),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFFEF3C7),
                                        border: Border.all(
                                          color: const Color(0xFFF59E0B),
                                          width: 1.2,
                                        ),
                                      ),
                                      child: Column(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Text(
                                            '🔒 ${subj?.name ?? 'مادة'}',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            textAlign: TextAlign.center,
                                            style: const TextStyle(
                                              fontWeight: FontWeight.bold,
                                              fontSize: 11.5,
                                              color: Color(0xFF92400E),
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(
                                            teacher?.name ?? '',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            textAlign: TextAlign.center,
                                            style: const TextStyle(
                                              fontSize: 10.5,
                                              color: Color(0xFF78350F),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  );
                                }

                                // وضع "كل الفصول"
                                final cellPins = pins
                                    .where((p) =>
                                        p.dayIndex == dayIdx &&
                                        p.periodIndex == periodIdx)
                                    .toList();

                                if (cellPins.isEmpty) {
                                  return InkWell(
                                    onTap: () => _openCellPicker(
                                      provider: provider,
                                      dayIndex: dayIdx,
                                      periodIndex: periodIdx,
                                    ),
                                    child: Container(
                                      height: 76,
                                      alignment: Alignment.center,
                                      child: const Text(
                                        'فارغ',
                                        style: TextStyle(
                                          fontSize: 11,
                                          color: Color(0xFF94A3B8),
                                        ),
                                      ),
                                    ),
                                  );
                                }

                                final firstPin = cellPins.first;
                                final firstCls =
                                    provider.findClass(firstPin.classId);
                                final firstSubj =
                                    provider.findSubject(firstPin.subjectId);

                                return InkWell(
                                  onTap: () => _openCellPicker(
                                    provider: provider,
                                    dayIndex: dayIdx,
                                    periodIndex: periodIdx,
                                  ),
                                  child: Container(
                                    height: 76,
                                    padding: const EdgeInsets.all(5),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFFEF3C7),
                                      border: Border.all(
                                        color: const Color(0xFFF59E0B),
                                        width: 1.2,
                                      ),
                                    ),
                                    child: Column(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Text(
                                          '🔒 ${firstCls?.name ?? ''}',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          textAlign: TextAlign.center,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.bold,
                                            fontSize: 11,
                                            color: Color(0xFF92400E),
                                          ),
                                        ),
                                        Text(
                                          firstSubj?.name ?? '',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          textAlign: TextAlign.center,
                                          style: const TextStyle(
                                            fontSize: 10.5,
                                            color: Color(0xFF78350F),
                                          ),
                                        ),
                                        if (cellPins.length > 1)
                                          Text(
                                            '+${cellPins.length - 1} أخرى',
                                            style: const TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.bold,
                                              color: Color(0xFFB45309),
                                            ),
                                          ),
                                      ],
                                    ),
                                  ),
                                );
                              }),
                            ],
                          );
                        }),
                      ],
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
