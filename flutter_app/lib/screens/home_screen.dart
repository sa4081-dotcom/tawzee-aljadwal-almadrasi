import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/school_provider.dart';
import '../widgets/pdf_export_sheet.dart';
import 'classes_screen.dart';
import 'general_teachers_schedule_screen.dart';
import 'manual_pin_screen.dart';
import 'schedule_result_screen.dart';
import 'settings_screen.dart';
import 'subjects_screen.dart';
import 'teachers_screen.dart';

/// الشاشة الرئيسية للتطبيق مع شريط تنقل سفلي
/// تبدأ فارغة تماماً برسالة ترحيبية توجه المستخدم للخطوات الصحيحة
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _currentIndex = 0;

  void _runAutoSchedule() {
    final provider = context.read<SchoolProvider>();
    final result = provider.generateSchedule();
    if (!mounted) return;

    if (result.success) {
      Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => const ScheduleResultScreen()),
      );
    } else {
      showDialog(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('تعذر توزيع الجدول'),
          content: Text(
            result.errorMessage ?? 'يرجى مراجعة البيانات المدخلة.',
            style: const TextStyle(height: 1.5),
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('فهمت'),
            ),
          ],
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final screens = [
      _DashboardTab(
        onNavigateTab: (idx) => setState(() => _currentIndex = idx),
        onAutoSchedule: _runAutoSchedule,
      ),
      const ClassesScreen(),
      const SubjectsScreen(),
      const TeachersScreen(),
    ];

    return Scaffold(
      body: screens[_currentIndex],
      bottomNavigationBar: NavigationBar(
        selectedIndex: _currentIndex,
        onDestinationSelected: (idx) => setState(() => _currentIndex = idx),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard),
            label: 'الرئيسية',
          ),
          NavigationDestination(
            icon: Icon(Icons.meeting_room_outlined),
            selectedIcon: Icon(Icons.meeting_room),
            label: 'الفصول',
          ),
          NavigationDestination(
            icon: Icon(Icons.menu_book_outlined),
            selectedIcon: Icon(Icons.menu_book),
            label: 'المواد',
          ),
          NavigationDestination(
            icon: Icon(Icons.school_outlined),
            selectedIcon: Icon(Icons.school),
            label: 'المعلمون',
          ),
        ],
      ),
    );
  }
}

class _DashboardTab extends StatelessWidget {
  final ValueChanged<int> onNavigateTab;
  final VoidCallback onAutoSchedule;

  const _DashboardTab({
    required this.onNavigateTab,
    required this.onAutoSchedule,
  });

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<SchoolProvider>();
    final isCompletelyEmpty = provider.classes.isEmpty &&
        provider.subjects.isEmpty &&
        provider.teachers.isEmpty;

    return Scaffold(
      appBar: AppBar(
        title: const Text('توزيع الجدول المدرسي'),
        actions: [
          IconButton(
            tooltip: 'الإعدادات والنسخ الاحتياطي',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const SettingsScreen()),
              );
            },
            icon: const Icon(Icons.settings_outlined),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (provider.isInMemoryMode) ...[
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF3C7),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFF59E0B)),
              ),
              child: const Row(
                children: [
                  Icon(Icons.privacy_tip_outlined,
                      size: 18, color: Color(0xFFB45309)),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'أنت في وضع خفي، البيانات لن تحفظ بعد إغلاق الصفحة',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF92400E),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
          ],
          if (isCompletelyEmpty)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  children: [
                    Icon(
                      Icons.calendar_month_outlined,
                      size: 56,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'مرحباً بك في توزيع الجدول المدرسي',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'ابدأ بإضافة الفصول ثم المواد ثم المعلمين',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 15,
                        color: Color(0xFF475569),
                      ),
                    ),
                    const SizedBox(height: 20),
                    FilledButton.icon(
                      onPressed: () => onNavigateTab(1),
                      icon: const Icon(Icons.add),
                      label: const Text('الخطوة 1: إضافة الفصول'),
                    ),
                  ],
                ),
              ),
            )
          else ...[
            // ملخص البيانات المدخلة من المستخدم
            Row(
              children: [
                Expanded(
                  child: _StatCard(
                    title: 'الفصول',
                    count: provider.classes.length,
                    onTap: () => onNavigateTab(1),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _StatCard(
                    title: 'المواد',
                    count: provider.subjects.length,
                    onTap: () => onNavigateTab(2),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _StatCard(
                    title: 'المعلمون',
                    count: provider.teachers.length,
                    onTap: () => onNavigateTab(3),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 20),
          ],

          // خيار السماح بالرياضيات في الحصة السابعة (مقفل افتراضياً)
          Card(
            child: SwitchListTile(
              title: const Text(
                'السماح بالرياضيات في السابعة',
                style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.bold),
              ),
              subtitle: const Text(
                'عند الإيقاف يُمنع التوزيع التلقائي من وضع الرياضيات في الحصة السابعة ما لم تُثبت يدوياً.',
                style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
              ),
              value: provider.allowMathInPeriod7,
              onChanged: (val) => provider.setAllowMathInPeriod7(val),
            ),
          ),
          const SizedBox(height: 10),

          // زر التثبيت اليدوي قبل التوزيع
          SizedBox(
            height: 50,
            child: FilledButton.tonalIcon(
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const ManualPinScreen()),
                );
              },
              icon: const Icon(Icons.lock_outline),
              label: Text(
                provider.pinnedSlots.isEmpty
                    ? 'تثبيت حصص يدوياً قبل التوزيع'
                    : 'تثبيت حصص يدوياً قبل التوزيع (${provider.pinnedSlots.length})',
                style: const TextStyle(
                    fontSize: 15, fontWeight: FontWeight.bold),
              ),
            ),
          ),
          const SizedBox(height: 12),

          // الزر الكبير للتوزيع التلقائي
          SizedBox(
            height: 58,
            child: FilledButton.icon(
              onPressed: onAutoSchedule,
              icon: const Icon(Icons.auto_fix_high, size: 24),
              label: const Text(
                'وزع الجدول تلقائياً',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
              ),
            ),
          ),

          if (provider.currentEntries.isNotEmpty) ...[
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => const ScheduleResultScreen(),
                  ),
                );
              },
              icon: const Icon(Icons.table_chart_outlined),
              label: const Text('عرض الجدول الحالي'),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: () => PdfExportHelper.exportSchoolPdf(context),
              icon: const Icon(Icons.picture_as_pdf_outlined),
              label: const Text('تصدير جدول المدرسة PDF'),
            ),
            const SizedBox(height: 10),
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
          ],
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => const SettingsScreen(),
                ),
              );
            },
            icon: const Icon(Icons.backup_outlined),
            label: const Text('الإعدادات والنسخ الاحتياطي'),
          ),

          if (provider.savedSchedules.isNotEmpty) ...[
            const SizedBox(height: 24),
            const Text(
              'الجداول المحفوظة',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 10),
            ...provider.savedSchedules.map((saved) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Card(
                  child: ListTile(
                    title: Text(saved.title),
                    subtitle: Text(
                      saved.isPublished ? 'الحالة: منشور' : 'الحالة: مسودة',
                    ),
                    trailing: IconButton(
                      icon: Icon(Icons.delete_outline,
                          color: Colors.red.shade700),
                      onPressed: () => provider.deleteSavedSchedule(saved.id),
                    ),
                    onTap: () {
                      provider.loadSavedSchedule(saved);
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => const ScheduleResultScreen(),
                        ),
                      );
                    },
                  ),
                ),
              );
            }),
          ],
        ],
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  final String title;
  final int count;
  final VoidCallback onTap;

  const _StatCard({
    required this.title,
    required this.count,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 12),
          child: Column(
            children: [
              Text(
                '$count',
                style: TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.bold,
                  color: Theme.of(context).colorScheme.primary,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                title,
                style: const TextStyle(
                  fontSize: 13,
                  color: Color(0xFF475569),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
