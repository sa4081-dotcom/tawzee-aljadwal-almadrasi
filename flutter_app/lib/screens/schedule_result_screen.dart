import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/school_class.dart';
import '../providers/school_provider.dart';
import '../widgets/pdf_export_sheet.dart';
import '../widgets/timetable_grid_widget.dart';
import 'general_teachers_schedule_screen.dart';
import 'manual_pin_screen.dart';

/// شاشة عرض نتيجة التوزيع التلقائي:
/// - تبويب جدول كل فصل (الأعمدة: الأحد - الخميس، الصفوف: الحصص)
/// - تبويب جدول كل معلم للأسبوع كامل
/// - أزرار: إعادة التوزيع، نشر الجدول، حفظ كمسودة
class ScheduleResultScreen extends StatefulWidget {
  const ScheduleResultScreen({super.key});

  @override
  State<ScheduleResultScreen> createState() => _ScheduleResultScreenState();
}

class _ScheduleResultScreenState extends State<ScheduleResultScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  String? _selectedClassId;
  String? _selectedTeacherId;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  void _redistribute() {
    final provider = context.read<SchoolProvider>();
    final result = provider.generateSchedule();
    if (!mounted) return;

    if (result.success) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تمت إعادة توزيع الجدول بنجاح.')),
      );
    } else {
      showDialog(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('تعذر إعادة التوزيع'),
          content: Text(result.errorMessage ?? 'حدث خطأ أثناء التوزيع.'),
          actions: [
            FilledButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('حسناً'),
            ),
          ],
        ),
      );
    }
  }

  Future<void> _saveSchedule({required bool publish}) async {
    final provider = context.read<SchoolProvider>();
    await provider.saveCurrentSchedule(publish: publish);
    if (!mounted) return;

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          publish ? 'تم نشر الجدول وحفظه بنجاح.' : 'تم حفظ الجدول كمسودة.',
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<SchoolProvider>();
    final classes = provider.classes;
    final teachers = provider.teachers;

    if (classes.isNotEmpty &&
        (_selectedClassId == null ||
            !classes.any((c) => c.id == _selectedClassId))) {
      _selectedClassId = classes.first.id;
    }
    if (teachers.isNotEmpty &&
        (_selectedTeacherId == null ||
            !teachers.any((t) => t.id == _selectedTeacherId))) {
      _selectedTeacherId = teachers.first.id;
    }

    final selectedClass =
        _selectedClassId != null ? provider.findClass(_selectedClassId!) : null;
    final selectedTeacher = _selectedTeacherId != null
        ? provider.findTeacher(_selectedTeacherId!)
        : null;

    return Scaffold(
      appBar: AppBar(
        title: const Text('الجدول المدرسي'),
        actions: [
          IconButton(
            tooltip: 'تثبيت حصص يدوياً',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => const ManualPinScreen(),
                ),
              );
            },
            icon: const Icon(Icons.lock_outline),
          ),
          IconButton(
            tooltip: 'الجدول العام للمعلمين',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => const GeneralTeachersScheduleScreen(),
                ),
              );
            },
            icon: const Icon(Icons.grid_on_outlined),
          ),
          IconButton(
            tooltip: 'تصدير جدول المدرسة PDF',
            onPressed: () => PdfExportHelper.exportSchoolPdf(context),
            icon: const Icon(Icons.picture_as_pdf_outlined),
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'جدول الفصول'),
            Tab(text: 'جدول المعلمين'),
          ],
        ),
      ),
      body: Column(
        children: [
          if (provider.lastWarnings.isNotEmpty)
            Container(
              width: double.infinity,
              color: const Color(0xFFFEF3C7),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: Text(
                provider.lastWarnings.join('\n'),
                style: const TextStyle(color: Color(0xFF92400E), fontSize: 13),
              ),
            ),
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                // تبويب جدول الفصول
                _buildClassTab(provider, selectedClass),
                // تبويب جدول المعلمين
                _buildTeacherTab(provider, selectedTeacher),
              ],
            ),
          ),
          // شريط أزرار الإجراءات: التثبيت، خيار السابعة، إعادة التوزيع، حفظ كمسودة، نشر الجدول
          SafeArea(
            top: false,
            child: Container(
              padding: const EdgeInsets.fromLTRB(12, 6, 12, 12),
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(top: BorderSide(color: Color(0xFFE2E8F0))),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Row(
                          children: [
                            Switch.adaptive(
                              value: provider.allowMathInPeriod7,
                              onChanged: (v) =>
                                  provider.setAllowMathInPeriod7(v),
                            ),
                            const Expanded(
                              child: Text(
                                'السماح بالرياضيات في السابعة',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      TextButton.icon(
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => const ManualPinScreen(),
                            ),
                          );
                        },
                        icon: const Icon(Icons.lock_outline, size: 17),
                        label: Text(
                          provider.pinnedSlots.isEmpty
                              ? 'تثبيت يدوي'
                              : 'المثبتة (${provider.pinnedSlots.length})',
                          style: const TextStyle(fontSize: 12.5),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _redistribute,
                      icon: const Icon(Icons.refresh, size: 18),
                      label: const Text('إعادة التوزيع'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => _saveSchedule(publish: false),
                      icon: const Icon(Icons.save_outlined, size: 18),
                      label: const Text('حفظ كمسودة'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: () => _saveSchedule(publish: true),
                      icon: const Icon(Icons.publish, size: 18),
                      label: const Text('نشر الجدول'),
                    ),
                  ),
                ],
              ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildClassTab(SchoolProvider provider, dynamic selectedClass) {
    if (provider.classes.isEmpty) {
      return const Center(child: Text('لا توجد فصول لعرض جداولها.'));
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        DropdownButtonFormField<String>(
          value: _selectedClassId,
          decoration: const InputDecoration(labelText: 'اختر الفصل'),
          items: provider.classes
              .map((c) => DropdownMenuItem(
                    value: c.id,
                    child: Text('${c.name} (${c.stage})'),
                  ))
              .toList(),
          onChanged: (val) => setState(() => _selectedClassId = val),
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: () => PdfExportHelper.exportSchoolPdf(context),
          icon: const Icon(Icons.picture_as_pdf_outlined),
          label: const Text('تصدير جدول المدرسة PDF'),
        ),
        const SizedBox(height: 16),
        TimetableGridWidget(
          entries: provider.currentEntries,
          selectedClass: selectedClass,
          allClasses: provider.classes,
          allSubjects: provider.subjects,
          allTeachers: provider.teachers,
          pinnedSlots: provider.pinnedSlots,
        ),
      ],
    );
  }

  Widget _buildTeacherTab(SchoolProvider provider, dynamic selectedTeacher) {
    if (provider.teachers.isEmpty) {
      return const Center(child: Text('لا يوجد معلمون لعرض جداولهم.'));
    }

    // حساب توزيع الحصص اليومي للمعلم المحدد للتأكد من التوازن
    final teacherEntries = provider.currentEntries
        .where((e) => e.teacherId == _selectedTeacherId)
        .toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        DropdownButtonFormField<String>(
          value: _selectedTeacherId,
          decoration: const InputDecoration(labelText: 'اختر المعلم'),
          items: provider.teachers
              .map((t) => DropdownMenuItem(
                    value: t.id,
                    child: Text('${t.name} - ${t.specialty}'),
                  ))
              .toList(),
          onChanged: (val) => setState(() => _selectedTeacherId = val),
        ),
        const SizedBox(height: 12),
        if (selectedTeacher != null) ...[
          OutlinedButton.icon(
            onPressed: () =>
                PdfExportHelper.exportTeacherPdf(context, selectedTeacher),
            icon: const Icon(Icons.picture_as_pdf_outlined),
            label: const Text('تصدير جدول المعلم PDF'),
          ),
          const SizedBox(height: 8),
        ],
        OutlinedButton.icon(
          onPressed: () {
            Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => const GeneralTeachersScheduleScreen(),
              ),
            );
          },
          icon: const Icon(Icons.grid_on_outlined),
          label: const Text('الجدول العام للمعلمين'),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 12,
          runSpacing: 6,
          children: List.generate(5, (d) {
            final count =
                teacherEntries.where((e) => e.dayIndex == d).length;
            return Text(
              '${SchoolClass.weekDays[d]}: $count حصة',
              style: const TextStyle(fontSize: 13, color: Color(0xFF475569)),
            );
          }),
        ),
        const SizedBox(height: 16),
        TimetableGridWidget(
          entries: provider.currentEntries,
          selectedTeacher: selectedTeacher,
          allClasses: provider.classes,
          allSubjects: provider.subjects,
          allTeachers: provider.teachers,
          pinnedSlots: provider.pinnedSlots,
        ),
      ],
    );
  }
}
