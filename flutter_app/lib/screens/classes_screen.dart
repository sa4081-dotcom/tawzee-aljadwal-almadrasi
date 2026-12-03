import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/school_class.dart';
import '../providers/school_provider.dart';
import '../widgets/class_form_dialog.dart';
import '../widgets/empty_state_widget.dart';

/// شاشة إدارة الفصول الدراسية
/// تتيح إضافة، تعديل، حذف، والبحث عن الفصول مع تحديد عدد حصص كل يوم من الأحد للخميس
class ClassesScreen extends StatefulWidget {
  const ClassesScreen({super.key});

  @override
  State<ClassesScreen> createState() => _ClassesScreenState();
}

class _ClassesScreenState extends State<ClassesScreen> {
  String _searchQuery = '';

  Future<void> _openForm({SchoolClass? existing}) async {
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => ClassFormDialog(existingClass: existing),
    );
    if (result == null || !mounted) return;

    final provider = context.read<SchoolProvider>();
    if (existing == null) {
      await provider.addClass(
        name: result['name'] as String,
        stage: result['stage'] as String,
        periodsPerDay: result['periodsPerDay'] as List<int>,
      );
    } else {
      await provider.updateClass(
        existing.copyWith(
          name: result['name'] as String,
          stage: result['stage'] as String,
          periodsPerDay: result['periodsPerDay'] as List<int>,
        ),
      );
    }
  }

  Future<void> _confirmDelete(SchoolClass cls) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('حذف الفصل'),
        content: Text('هل تريد حذف الفصل «${cls.name}» وجميع ارتباطاته؟'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('حذف'),
          ),
        ],
      ),
    );
    if (ok == true && mounted) {
      await context.read<SchoolProvider>().deleteClass(cls.id);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<SchoolProvider>();
    final filtered = provider.classes.where((c) {
      final q = _searchQuery.trim();
      if (q.isEmpty) return true;
      return c.name.contains(q) || c.stage.contains(q);
    }).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('الفصول الدراسية')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openForm(),
        icon: const Icon(Icons.add),
        label: const Text('إضافة فصل'),
      ),
      body: provider.classes.isEmpty
          ? EmptyStateWidget(
              icon: Icons.meeting_room_outlined,
              title: 'لا توجد فصول مسجلة',
              subtitle:
                  'أضف الفصول وحدد عدد الحصص لكل يوم من الأحد إلى الخميس بشكل مستقل.',
              actionLabel: 'إضافة أول فصل',
              onAction: () => _openForm(),
            )
          : Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                  child: TextField(
                    onChanged: (v) => setState(() => _searchQuery = v),
                    decoration: const InputDecoration(
                      hintText: 'ابحث باسم الفصل أو المرحلة...',
                      prefixIcon: Icon(Icons.search),
                    ),
                  ),
                ),
                Expanded(
                  child: filtered.isEmpty
                      ? const Center(child: Text('لا توجد نتائج مطابقة للبحث.'))
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 88),
                          itemCount: filtered.length,
                          separatorBuilder: (_, __) =>
                              const SizedBox(height: 10),
                          itemBuilder: (context, index) {
                            final cls = filtered[index];
                            return Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                cls.name,
                                                style: const TextStyle(
                                                  fontSize: 16,
                                                  fontWeight: FontWeight.bold,
                                                ),
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                '${cls.stage} · الإجمالي: ${cls.totalWeeklyPeriods} حصة أسبوعياً',
                                                style: const TextStyle(
                                                  fontSize: 13,
                                                  color: Color(0xFF475569),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        IconButton(
                                          tooltip: 'تعديل',
                                          icon: const Icon(Icons.edit_outlined),
                                          onPressed: () =>
                                              _openForm(existing: cls),
                                        ),
                                        IconButton(
                                          tooltip: 'حذف',
                                          icon: Icon(Icons.delete_outline,
                                              color: Colors.red.shade700),
                                          onPressed: () => _confirmDelete(cls),
                                        ),
                                      ],
                                    ),
                                    const Divider(height: 20),
                                    Wrap(
                                      spacing: 12,
                                      runSpacing: 6,
                                      children: List.generate(5, (d) {
                                        return Text(
                                          '${SchoolClass.weekDays[d]}: ${cls.periodsPerDay[d]}',
                                          style: const TextStyle(
                                            fontSize: 12,
                                            color: Color(0xFF334155),
                                          ),
                                        );
                                      }),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                ),
              ],
            ),
    );
  }
}
