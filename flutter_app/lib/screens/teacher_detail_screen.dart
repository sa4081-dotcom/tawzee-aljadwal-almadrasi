import 'dart:math';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/school_class.dart';
import '../models/teacher.dart';
import '../providers/school_provider.dart';
import '../widgets/pdf_export_sheet.dart';
import '../widgets/timetable_grid_widget.dart';

/// الصفحة الخاصة بكل معلم:
/// - تعرض تكليفاته (كل مادة وفصولها)
/// - قسم "الحجب - للمنتدبين" لحجب يوم كامل أو حصص محددة
/// - وجدوله الأسبوعي إن وُجد
class TeacherDetailScreen extends StatelessWidget {
  final String teacherId;

  const TeacherDetailScreen({super.key, required this.teacherId});

  int _dayPeriodCount(SchoolProvider provider, int dayIndex) {
    int maxP = 0;
    for (final c in provider.classes) {
      if (dayIndex < c.periodsPerDay.length) {
        maxP = max(maxP, c.periodsPerDay[dayIndex]);
      }
    }
    return maxP > 0 ? maxP : 7;
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<SchoolProvider>();
    final teacher = provider.findTeacher(teacherId);

    if (teacher == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('ملف المعلم')),
        body: const Center(child: Text('تم حذف هذا المعلم.')),
      );
    }

    final teacherEntries = provider.currentEntries
        .where((e) => e.teacherId == teacher.id)
        .toList();

    return Scaffold(
      appBar: AppBar(title: Text(teacher.name)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    teacher.name,
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'التخصص: ${teacher.specialty}',
                    style: const TextStyle(color: Color(0xFF475569)),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'التكليفات (المواد والفصول)',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 12),
                  if (teacher.assignments.isEmpty)
                    const Text('لا توجد تكليفات مسندة.')
                  else
                    ...teacher.assignments.map((assign) {
                      final subj = provider.findSubject(assign.subjectId);
                      final classes = assign.classIds
                          .map((id) => provider.findClass(id))
                          .whereType<SchoolClass>()
                          .toList();

                      return Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFE2E8F0)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Container(
                                  width: 12,
                                  height: 12,
                                  decoration: BoxDecoration(
                                    color: subj != null
                                        ? Color(subj.colorValue)
                                        : const Color(0xFF0F766E),
                                    borderRadius: BorderRadius.circular(3),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  subj?.name ?? 'مادة',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 14,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            if (classes.isEmpty)
                              const Text(
                                'لا توجد فصول محددة لهذه المادة.',
                                style: TextStyle(
                                  fontSize: 12,
                                  color: Color(0xFF64748B),
                                ),
                              )
                            else
                              Wrap(
                                spacing: 8,
                                runSpacing: 6,
                                children: classes
                                    .map((c) => Chip(
                                          label: Text('${c.name} (${c.stage})'),
                                        ))
                                    .toList(),
                              ),
                          ],
                        ),
                      );
                    }),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),

          // قسم الحجب - للمنتدبين
          _buildBlockingCard(context, provider, teacher),

          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'الجدول الأسبوعي للمعلم',
                        style: TextStyle(
                            fontSize: 15, fontWeight: FontWeight.bold),
                      ),
                      Text(
                        '${teacherEntries.length} حصة',
                        style: const TextStyle(color: Color(0xFF475569)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (provider.currentEntries.isEmpty)
                    const Text(
                      'لم يتم توزيع الجدول بعد. اضغط على «وزع الجدول تلقائياً» من الشاشة الرئيسية.',
                      style: TextStyle(color: Color(0xFF64748B)),
                    )
                  else ...[
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: () =>
                            PdfExportHelper.exportTeacherPdf(context, teacher),
                        icon: const Icon(Icons.picture_as_pdf_outlined),
                        label: const Text('تصدير جدول المعلم PDF'),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TimetableGridWidget(
                      entries: provider.currentEntries,
                      selectedTeacher: teacher,
                      allClasses: provider.classes,
                      allSubjects: provider.subjects,
                      allTeachers: provider.teachers,
                      pinnedSlots: provider.pinnedSlots,
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBlockingCard(
    BuildContext context,
    SchoolProvider provider,
    Teacher teacher,
  ) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'الحجب - للمنتدبين',
                        style: TextStyle(
                            fontSize: 15, fontWeight: FontWeight.bold),
                      ),
                      SizedBox(height: 3),
                      Text(
                        'احجب يوماً كاملاً أو حصصاً محددة لمنع وضع أي حصة للمعلم فيها أثناء التوزيع.',
                        style: TextStyle(
                          fontSize: 12,
                          color: Color(0xFF64748B),
                        ),
                      ),
                    ],
                  ),
                ),
                if (teacher.blockedSlots.isNotEmpty)
                  TextButton(
                    onPressed: () => provider.clearTeacherBlocks(teacher.id),
                    child: Text(
                      'إلغاء كل الحجب',
                      style: TextStyle(color: Colors.red.shade700),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            ...List.generate(5, (dayIdx) {
              final dayPCount = _dayPeriodCount(provider, dayIdx);
              final isDayBlocked = teacher.isDayFullyBlocked(dayIdx);

              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: isDayBlocked
                      ? const Color(0xFFE2E8F0)
                      : const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: isDayBlocked
                        ? const Color(0xFF94A3B8)
                        : const Color(0xFFE2E8F0),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          SchoolClass.weekDays[dayIdx],
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 13.5,
                          ),
                        ),
                        FilterChip(
                          label: Text(
                            isDayBlocked ? 'محجوب اليوم كاملاً' : 'حجب اليوم',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w600,
                              color: isDayBlocked
                                  ? const Color(0xFF1E293B)
                                  : const Color(0xFF475569),
                            ),
                          ),
                          selected: isDayBlocked,
                          selectedColor: const Color(0xFFCBD5E1),
                          onSelected: (_) =>
                              provider.toggleTeacherBlockDay(teacher.id, dayIdx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: List.generate(dayPCount, (pIdx) {
                        final blocked = teacher.isSlotBlocked(dayIdx, pIdx);
                        return InkWell(
                          borderRadius: BorderRadius.circular(8),
                          onTap: () => provider.toggleTeacherBlockPeriod(
                            teacher.id,
                            dayIdx,
                            pIdx,
                            dayPeriodCount: dayPCount,
                          ),
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 6,
                            ),
                            decoration: BoxDecoration(
                              color: blocked
                                  ? const Color(0xFFCBD5E1)
                                  : Colors.white,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: blocked
                                    ? const Color(0xFF64748B)
                                    : const Color(0xFFCBD5E1),
                              ),
                            ),
                            child: Text(
                              blocked ? 'ح${pIdx + 1}: محجوب' : 'ح${pIdx + 1}',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight:
                                    blocked ? FontWeight.bold : FontWeight.w500,
                                color: blocked
                                    ? const Color(0xFF1E293B)
                                    : const Color(0xFF334155),
                              ),
                            ),
                          ),
                        );
                      }),
                    ),
                  ],
                ),
              );
            }),
          ],
        ),
      ),
    );
  }
}
