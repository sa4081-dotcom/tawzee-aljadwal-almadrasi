import 'dart:math';

import 'package:flutter/material.dart';

import '../models/schedule_entry.dart';
import '../models/school_class.dart';
import '../models/subject.dart';
import '../models/teacher.dart';

/// ودجت شبكة الجدول الأسبوعي (الأعمدة: الأيام من الأحد للخميس، الصفوف: الحصص)
/// يعمل لكل من عرض جدول الفصل أو عرض جدول المعلم
class TimetableGridWidget extends StatelessWidget {
  final List<ScheduleEntry> entries;
  final SchoolClass? selectedClass;
  final Teacher? selectedTeacher;
  final List<SchoolClass> allClasses;
  final List<Subject> allSubjects;
  final List<Teacher> allTeachers;
  final List<PinnedSlot> pinnedSlots;

  const TimetableGridWidget({
    super.key,
    required this.entries,
    this.selectedClass,
    this.selectedTeacher,
    required this.allClasses,
    required this.allSubjects,
    required this.allTeachers,
    this.pinnedSlots = const [],
  });

  @override
  Widget build(BuildContext context) {
    // تحديد عدد الصفوف (أقصى عدد حصص في اليوم)
    int maxPeriods = 0;
    if (selectedClass != null) {
      maxPeriods = selectedClass!.periodsPerDay.isEmpty
          ? 0
          : selectedClass!.periodsPerDay.reduce(max);
    } else if (selectedTeacher != null) {
      for (final cls in allClasses) {
        if (cls.periodsPerDay.isNotEmpty) {
          maxPeriods = max(maxPeriods, cls.periodsPerDay.reduce(max));
        }
      }
      for (final e in entries) {
        maxPeriods = max(maxPeriods, e.periodIndex + 1);
      }
    }

    if (maxPeriods == 0) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text('لا توجد حصص لعرضها في هذا الجدول.'),
        ),
      );
    }

    final subjectMap = {for (final s in allSubjects) s.id: s};
    final teacherMap = {for (final t in allTeachers) t.id: t};
    final classMap = {for (final c in allClasses) c.id: c};

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minWidth: 680),
        child: Table(
          border: TableBorder.all(
            color: const Color(0xFFE2E8F0),
            borderRadius: BorderRadius.circular(12),
          ),
          defaultVerticalAlignment: TableCellVerticalAlignment.middle,
          columnWidths: const {
            0: FixedColumnWidth(84),
            1: FlexColumnWidth(),
            2: FlexColumnWidth(),
            3: FlexColumnWidth(),
            4: FlexColumnWidth(),
            5: FlexColumnWidth(),
          },
          children: [
            // صف الترويسة (الأيام)
            TableRow(
              decoration: const BoxDecoration(color: Color(0xFFF1F5F9)),
              children: [
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12, horizontal: 8),
                  child: Text(
                    'الحصة',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
                ...List.generate(5, (day) {
                  final subtitle = selectedClass != null
                      ? '(${selectedClass!.periodsPerDay[day]} حصص)'
                      : '';
                  return Padding(
                    padding: const EdgeInsets.symmetric(
                        vertical: 10, horizontal: 6),
                    child: Column(
                      children: [
                        Text(
                          SchoolClass.weekDays[day],
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                        if (subtitle.isNotEmpty)
                          Text(
                            subtitle,
                            style: const TextStyle(
                              fontSize: 11,
                              color: Color(0xFF64748B),
                            ),
                          ),
                      ],
                    ),
                  );
                }),
              ],
            ),

            // صفوف الحصص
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
                    // التحقق في جدول الفصل هل هذه الحصة ضمن عدد حصص هذا اليوم
                    if (selectedClass != null &&
                        periodIdx >= selectedClass!.periodsPerDay[dayIdx]) {
                      return Container(
                        height: 68,
                        color: const Color(0xFFF8FAFC),
                        alignment: Alignment.center,
                        child: const Text(
                          '—',
                          style: TextStyle(color: Color(0xFFCBD5E1)),
                        ),
                      );
                    }

                    final match = entries.where((e) {
                      if (e.dayIndex != dayIdx || e.periodIndex != periodIdx) {
                        return false;
                      }
                      if (selectedClass != null) {
                        return e.classId == selectedClass!.id;
                      }
                      if (selectedTeacher != null) {
                        return e.teacherId == selectedTeacher!.id;
                      }
                      return false;
                    }).toList();

                    if (match.isEmpty) {
                      final isTeacherBlocked = selectedTeacher != null &&
                          selectedTeacher!.isSlotBlocked(dayIdx, periodIdx);
                      if (isTeacherBlocked) {
                        return Container(
                          height: 68,
                          color: const Color(0xFFE2E8F0),
                          alignment: Alignment.center,
                          child: const Text(
                            'محجوب',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF475569),
                            ),
                          ),
                        );
                      }
                      return Container(
                        height: 68,
                        alignment: Alignment.center,
                        child: Text(
                          selectedTeacher != null ? 'فراغ' : 'غير موزع',
                          style: const TextStyle(
                            fontSize: 11,
                            color: Color(0xFF94A3B8),
                          ),
                        ),
                      );
                    }

                    final entry = match.first;
                    final subj = subjectMap[entry.subjectId];
                    final teacher = teacherMap[entry.teacherId];
                    final cls = classMap[entry.classId];
                    final isPinned = pinnedSlots.any((p) =>
                        p.classId == entry.classId &&
                        p.dayIndex == entry.dayIndex &&
                        p.periodIndex == entry.periodIndex);

                    final color = subj != null
                        ? Color(subj.colorValue)
                        : const Color(0xFF0F766E);

                    return Container(
                      height: 68,
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(
                        color: isPinned
                            ? const Color(0xFFFEF3C7)
                            : color.withAlpha(26),
                        border: isPinned
                            ? Border.all(
                                color: const Color(0xFFF59E0B),
                                width: 1.2,
                              )
                            : null,
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            isPinned
                                ? '🔒 ${subj?.name ?? 'مادة'}'
                                : (subj?.name ?? 'مادة'),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 12,
                              color: isPinned
                                  ? const Color(0xFF92400E)
                                  : color,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            selectedClass != null
                                ? (teacher?.name ?? '')
                                : (cls?.name ?? ''),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 11,
                              color: isPinned
                                  ? const Color(0xFF78350F)
                                  : const Color(0xFF334155),
                            ),
                          ),
                        ],
                      ),
                    );
                  }),
                ],
              );
            }),
          ],
        ),
      ),
    );
  }
}
