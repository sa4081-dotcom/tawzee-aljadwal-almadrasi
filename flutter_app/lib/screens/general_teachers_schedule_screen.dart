import 'dart:math';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/schedule_entry.dart';
import '../models/school_class.dart';
import '../models/subject.dart';
import '../providers/school_provider.dart';
import '../widgets/pdf_export_sheet.dart';

/// شاشة "الجدول العام للمعلمين" الرسمية:
/// - الترويسة: المملكة العربية السعودية، وزارة التعليم، إدارة التعليم، اسم المدرسة، والعنوان
/// - العمود الأيمن: المعلمون مرتبين حسب ترتيب إدخالهم (الاسم فقط بدون مواد)
/// - الأيام الأحد إلى الخميس مقسمة ديناميكياً حسب حصص كل يوم (1، 2، 3... من اليمين لليسار)
/// - داخل كل خلية: رقم الفصل فقط (1، 2، 3...)، أو "نشاط"، أو فراغ مظلل رمادي خفيف
/// - أسفل الجدول: مفتاح الأرقام (رقم الفصل = اسم الفصل) + التذييل الرسمي والاعتماد
class GeneralTeachersScheduleScreen extends StatelessWidget {
  const GeneralTeachersScheduleScreen({super.key});

  Future<void> _showHeaderDialog(
    BuildContext context,
    SchoolProvider provider,
  ) async {
    final deptCtrl = TextEditingController(text: provider.educationDept);
    final schoolCtrl = TextEditingController(text: provider.schoolName);
    final principalCtrl = TextEditingController(text: provider.principalName);

    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تعديل بيانات الترويسة والتذييل'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: deptCtrl,
                decoration: const InputDecoration(
                  labelText: 'إدارة التعليم',
                  hintText: 'مثال: إدارة التعليم بمنطقة الرياض',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: schoolCtrl,
                decoration: const InputDecoration(
                  labelText: 'اسم المدرسة',
                  hintText: 'أدخل اسم المدرسة',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: principalCtrl,
                decoration: const InputDecoration(
                  labelText: 'اسم قائد المدرسة (اختياري)',
                  hintText: 'يظهر أسفل الورقة عند التوقيع',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () async {
              await provider.setEducationDept(deptCtrl.text);
              await provider.setSchoolName(schoolCtrl.text);
              await provider.setPrincipalName(principalCtrl.text);
              if (ctx.mounted) Navigator.pop(ctx);
            },
            child: const Text('حفظ'),
          ),
        ],
      ),
    );
  }

  Future<void> _showActivityPicker(
    BuildContext context,
    SchoolProvider provider,
    List<int> dayPeriods,
  ) async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => Consumer<SchoolProvider>(
        builder: (ctx, liveProvider, _) => AlertDialog(
          title: const Text('تحديد حصص النشاط'),
          content: SizedBox(
            width: 340,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'اختر الحصص التي تظهر كـ «نشاط» في الجدول العام (كما يتم التعرف تلقائياً على أي مادة اسمها «نشاط»):',
                    style: TextStyle(fontSize: 12.5, color: Color(0xFF475569)),
                  ),
                  const SizedBox(height: 12),
                  ...List.generate(5, (dIdx) {
                    final count = dayPeriods[dIdx];
                    if (count == 0) return const SizedBox.shrink();
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            SchoolClass.weekDays[dIdx],
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 13,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: List.generate(count, (pIdx) {
                              final selected = liveProvider.activitySlots
                                  .contains('$dIdx-$pIdx');
                              return FilterChip(
                                label: Text('ح${pIdx + 1}'),
                                selected: selected,
                                onSelected: (_) =>
                                    liveProvider.togglePeriodActivity(dIdx, pIdx),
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
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('تم'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<SchoolProvider>();
    final classes = provider.classes;
    final teachers = provider.teachers;
    final subjects = provider.subjects;
    final entries = provider.currentEntries;

    // ترقيم الفصول بالتسلسل حسب ترتيب إدخالها (1، 2، 3...)
    final classNumberMap = <String, int>{
      for (int i = 0; i < classes.length; i++) classes[i].id: i + 1,
    };
    final subjectMap = <String, Subject>{
      for (final s in subjects) s.id: s,
    };

    // حساب عدد الحصص لكل يوم ديناميكياً من الفصول المدخلة
    final dayPeriods = List<int>.filled(5, 0);
    for (int d = 0; d < 5; d++) {
      int m = 0;
      for (final c in classes) {
        if (d < c.periodsPerDay.length) {
          m = max(m, c.periodsPerDay[d]);
        }
      }
      for (final e in entries.where((e) => e.dayIndex == d)) {
        m = max(m, e.periodIndex + 1);
      }
      dayPeriods[d] = m;
    }
    final totalPeriodCols = dayPeriods.fold<int>(0, (a, b) => a + b);

    return Scaffold(
      appBar: AppBar(
        title: const Text('الجدول العام للمعلمين'),
        actions: [
          IconButton(
            tooltip: 'تعديل الترويسة',
            onPressed: () => _showHeaderDialog(context, provider),
            icon: const Icon(Icons.edit_note),
          ),
          if (totalPeriodCols > 0)
            IconButton(
              tooltip: 'تحديد حصة النشاط',
              onPressed: () =>
                  _showActivityPicker(context, provider, dayPeriods),
              icon: const Icon(Icons.stars_outlined),
            ),
        ],
      ),
      body: Column(
        children: [
          // شريط الإجراءات أعلى الشاشة
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            decoration: const BoxDecoration(
              color: Colors.white,
              border: Border(bottom: BorderSide(color: Color(0xFFE2E8F0))),
            ),
            child: Wrap(
              spacing: 10,
              runSpacing: 8,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                FilledButton.icon(
                  onPressed: () =>
                      PdfExportHelper.exportGeneralTeachersPdf(context),
                  icon: const Icon(Icons.picture_as_pdf_outlined, size: 18),
                  label: const Text('تصدير PDF - ورقة واحدة'),
                ),
                Wrap(
                  spacing: 8,
                  children: [
                    if (totalPeriodCols > 0)
                      OutlinedButton.icon(
                        onPressed: () =>
                            _showActivityPicker(context, provider, dayPeriods),
                        icon: const Icon(Icons.stars_outlined, size: 17),
                        label: const Text('حصة النشاط'),
                      ),
                    OutlinedButton.icon(
                      onPressed: () => _showHeaderDialog(context, provider),
                      icon: const Icon(Icons.edit_outlined, size: 17),
                      label: const Text('بيانات المدرسة'),
                    ),
                  ],
                ),
              ],
            ),
          ),

          Expanded(
            child: (classes.isEmpty || teachers.isEmpty || totalPeriodCols == 0)
                ? const Center(
                    child: Padding(
                      padding: EdgeInsets.all(24),
                      child: Text(
                        'أضف الفصول والمعلمين ووزع الجدول لعرض الجدول العام للمعلمين.',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 15, color: Color(0xFF64748B)),
                      ),
                    ),
                  )
                : SingleChildScrollView(
                    padding: const EdgeInsets.all(14),
                    child: Card(
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                        side: const BorderSide(color: Color(0xFF94A3B8)),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            // 1. الترويسة الرسمية
                            _buildOfficialHeader(provider),
                            const SizedBox(height: 12),

                            // 2. شبكة الجدول العام للمعلمين
                            SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: _buildOfficialGrid(
                                context: context,
                                provider: provider,
                                dayPeriods: dayPeriods,
                                classNumberMap: classNumberMap,
                                subjectMap: subjectMap,
                                entries: entries,
                              ),
                            ),
                            const SizedBox(height: 14),

                            // 3. مفتاح أرقام الفصول أسفل الجدول
                            _buildLegendTable(classes),
                            const SizedBox(height: 16),

                            // 4. التذييل والاعتماد وتوقيع قائد المدرسة
                            _buildOfficialFooter(provider),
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

  Widget _buildOfficialHeader(SchoolProvider provider) {
    return Container(
      padding: const EdgeInsets.only(bottom: 10),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: Color(0xFF334155), width: 1.2)),
      ),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 16,
        runSpacing: 10,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'المملكة العربية السعودية',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12.5),
              ),
              const Text(
                'وزارة التعليم',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12.5),
              ),
              Text(
                provider.educationDept.isNotEmpty
                    ? 'إدارة التعليم: ${provider.educationDept}'
                    : 'إدارة التعليم',
                style: const TextStyle(fontSize: 12),
              ),
              Text(
                provider.schoolName.isNotEmpty
                    ? 'المدرسة: ${provider.schoolName}'
                    : 'المدرسة: ......................',
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 12,
                ),
              ),
            ],
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xFFF1F5F9),
              border: Border.all(color: const Color(0xFF334155)),
              borderRadius: BorderRadius.circular(6),
            ),
            child: const Text(
              'الجدول العام للمعلمين - نسخة',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: Color(0xFF0F172A),
              ),
            ),
          ),
          Text(
            'اضغط على أي خانة لتعيينها «نشاط»',
            style: TextStyle(fontSize: 11.5, color: Colors.grey.shade700),
          ),
        ],
      ),
    );
  }

  Widget _buildOfficialGrid({
    required BuildContext context,
    required SchoolProvider provider,
    required List<int> dayPeriods,
    required Map<String, int> classNumberMap,
    required Map<String, Subject> subjectMap,
    required List<ScheduleEntry> entries,
  }) {
    const double teacherColW = 148;
    const double cellW = 34;
    const double daysHdrH = 30;
    const double periodsHdrH = 26;
    const double rowH = 34;

    const borderDark = Color(0xFF334155);
    const borderLight = Color(0xFF94A3B8);

    return Container(
      decoration: BoxDecoration(
        border: Border.all(color: borderDark, width: 1.2),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // صف الرأس: العمود الأيمن "المعلم" + الأيام + الحصص 1..N
          Row(
            children: [
              Container(
                width: teacherColW,
                height: daysHdrH + periodsHdrH,
                decoration: const BoxDecoration(
                  color: Color(0xFFE2E8F0),
                  border: Border(
                    left: BorderSide(color: borderDark, width: 1.2),
                    bottom: BorderSide(color: borderDark, width: 1.2),
                  ),
                ),
                alignment: Alignment.center,
                child: const Text(
                  'المعلم',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                ),
              ),
              ...List.generate(5, (dIdx) {
                final pCount = dayPeriods[dIdx];
                if (pCount == 0) return const SizedBox.shrink();
                final isLastDay = dIdx == 4;

                return Column(
                  children: [
                    Container(
                      width: pCount * cellW,
                      height: daysHdrH,
                      decoration: BoxDecoration(
                        color: const Color(0xFFE2E8F0),
                        border: Border(
                          left: isLastDay
                              ? BorderSide.none
                              : const BorderSide(color: borderDark, width: 1.2),
                          bottom: const BorderSide(color: borderLight, width: 0.8),
                        ),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        SchoolClass.weekDays[dIdx],
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 12.5,
                        ),
                      ),
                    ),
                    Row(
                      children: List.generate(pCount, (pIdx) {
                        final isEndOfDay = pIdx == pCount - 1;
                        return Container(
                          width: cellW,
                          height: periodsHdrH,
                          decoration: BoxDecoration(
                            color: const Color(0xFFF1F5F9),
                            border: Border(
                              left: (isLastDay && isEndOfDay)
                                  ? BorderSide.none
                                  : BorderSide(
                                      color: isEndOfDay ? borderDark : borderLight,
                                      width: isEndOfDay ? 1.2 : 0.7,
                                    ),
                              bottom: const BorderSide(
                                color: borderDark,
                                width: 1.2,
                              ),
                            ),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            '${pIdx + 1}',
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 11.5,
                            ),
                          ),
                        );
                      }),
                    ),
                  ],
                );
              }),
            ],
          ),

          // صفوف المعلمين مرتبين بنفس ترتيب إدخالهم
          ...List.generate(provider.teachers.length, (tIdx) {
            final teacher = provider.teachers[tIdx];
            final isLastTeacher = tIdx == provider.teachers.length - 1;
            final teacherEntries =
                entries.where((e) => e.teacherId == teacher.id).toList();

            return Row(
              children: [
                Container(
                  width: teacherColW,
                  height: rowH,
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF8FAFC),
                    border: Border(
                      left: const BorderSide(color: borderDark, width: 1.2),
                      bottom: isLastTeacher
                          ? BorderSide.none
                          : const BorderSide(color: borderLight, width: 0.7),
                    ),
                  ),
                  alignment: Alignment.centerRight,
                  child: Text(
                    teacher.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 12.5,
                    ),
                  ),
                ),
                ...List.generate(5, (dIdx) {
                  final pCount = dayPeriods[dIdx];
                  if (pCount == 0) return const SizedBox.shrink();
                  final isLastDay = dIdx == 4;

                  return Row(
                    children: List.generate(pCount, (pIdx) {
                      final isEndOfDay = pIdx == pCount - 1;
                      final matches = teacherEntries.where(
                        (e) => e.dayIndex == dIdx && e.periodIndex == pIdx,
                      );
                      final entry = matches.isEmpty ? null : matches.first;
                      final subj =
                          entry != null ? subjectMap[entry.subjectId] : null;
                      final isAct = provider.isActivityCell(
                        dayIndex: dIdx,
                        periodIndex: pIdx,
                        teacherId: teacher.id,
                        subject: subj,
                      );
                      final int? clsNum =
                          entry != null ? classNumberMap[entry.classId] : null;

                      Color bg;
                      String label = '';
                      TextStyle style = const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                        color: Color(0xFF0F172A),
                      );

                      if (isAct) {
                        bg = const Color(0xFFFEF9C3);
                        label = 'نشاط';
                        style = const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 9.5,
                          color: Color(0xFF713F12),
                        );
                      } else if (clsNum != null) {
                        bg = Colors.white;
                        label = '$clsNum';
                      } else {
                        bg = const Color(0xFFE5E7EB);
                      }

                      return InkWell(
                        onTap: () => provider.toggleTeacherCellActivity(
                          teacher.id,
                          dIdx,
                          pIdx,
                        ),
                        child: Container(
                          width: cellW,
                          height: rowH,
                          decoration: BoxDecoration(
                            color: bg,
                            border: Border(
                              left: (isLastDay && isEndOfDay)
                                  ? BorderSide.none
                                  : BorderSide(
                                      color: isEndOfDay ? borderDark : borderLight,
                                      width: isEndOfDay ? 1.2 : 0.7,
                                    ),
                              bottom: isLastTeacher
                                  ? BorderSide.none
                                  : const BorderSide(
                                      color: borderLight,
                                      width: 0.7,
                                    ),
                            ),
                          ),
                          alignment: Alignment.center,
                          child: label.isEmpty
                              ? null
                              : FittedBox(
                                  fit: BoxFit.scaleDown,
                                  child: Text(label, style: style),
                                ),
                        ),
                      );
                    }),
                  );
                }),
              ],
            );
          }),
        ],
      ),
    );
  }

  Widget _buildLegendTable(List<SchoolClass> classes) {
    return Container(
      decoration: BoxDecoration(
        border: Border.all(color: const Color(0xFF334155)),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(vertical: 5),
            color: const Color(0xFFE2E8F0),
            alignment: Alignment.center,
            child: const Text(
              'مفتاح أرقام الفصول',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12.5),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(8),
            child: Wrap(
              spacing: 12,
              runSpacing: 6,
              children: List.generate(classes.length, (i) {
                return Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF8FAFC),
                    border: Border.all(color: const Color(0xFFCBD5E1)),
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Text(
                    '${i + 1} = ${classes[i].name}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w600,
                      fontSize: 12,
                    ),
                  ),
                );
              }),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildOfficialFooter(SchoolProvider provider) {
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'تعتمد هذه النسخة ويعمل بها من تاريخه',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
          ),
          Column(
            children: [
              Text(
                provider.principalName.isNotEmpty
                    ? 'قائد المدرسة: ${provider.principalName}'
                    : 'قائد المدرسة',
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 13,
                ),
              ),
              const SizedBox(height: 18),
              const Text(
                'التوقيع: ................................',
                style: TextStyle(fontSize: 12, color: Color(0xFF475569)),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
