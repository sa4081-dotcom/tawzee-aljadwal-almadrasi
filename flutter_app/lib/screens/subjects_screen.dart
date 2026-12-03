import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/subject.dart';
import '../providers/school_provider.dart';
import '../widgets/empty_state_widget.dart';
import '../widgets/subject_form_dialog.dart';

/// شاشة إدارة المواد الدراسية
/// تتيح تحديد اسم المادة ولونها وعدد حصصها لكل فصل على حدة
class SubjectsScreen extends StatefulWidget {
  const SubjectsScreen({super.key});

  @override
  State<SubjectsScreen> createState() => _SubjectsScreenState();
}

class _SubjectsScreenState extends State<SubjectsScreen> {
  String _searchQuery = '';

  Future<void> _openForm({Subject? existing}) async {
    final provider = context.read<SchoolProvider>();
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => SubjectFormDialog(
        existingSubject: existing,
        classes: provider.classes,
      ),
    );
    if (result == null || !mounted) return;

    if (existing == null) {
      await provider.addSubject(
        name: result['name'] as String,
        colorValue: result['colorValue'] as int,
        periodsPerClass: result['periodsPerClass'] as Map<String, int>,
      );
    } else {
      await provider.updateSubject(
        existing.copyWith(
          name: result['name'] as String,
          colorValue: result['colorValue'] as int,
          periodsPerClass: result['periodsPerClass'] as Map<String, int>,
        ),
      );
    }
  }

  Future<void> _confirmDelete(Subject subj) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('حذف المادة'),
        content: Text('هل تريد حذف مادة «${subj.name}»؟'),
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
      await context.read<SchoolProvider>().deleteSubject(subj.id);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<SchoolProvider>();
    final filtered = provider.subjects.where((s) {
      final q = _searchQuery.trim();
      return q.isEmpty || s.name.contains(q);
    }).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('المواد الدراسية')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openForm(),
        icon: const Icon(Icons.add),
        label: const Text('إضافة مادة'),
      ),
      body: provider.subjects.isEmpty
          ? EmptyStateWidget(
              icon: Icons.menu_book_outlined,
              title: 'لا توجد مواد مسجلة',
              subtitle:
                  'أضف المواد الدراسية واختر لون كل مادة وحدد عدد حصصها لكل فصل على حدة.',
              actionLabel: 'إضافة أول مادة',
              onAction: () => _openForm(),
            )
          : Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                  child: TextField(
                    onChanged: (v) => setState(() => _searchQuery = v),
                    decoration: const InputDecoration(
                      hintText: 'ابحث باسم المادة...',
                      prefixIcon: Icon(Icons.search),
                    ),
                  ),
                ),
                Expanded(
                  child: filtered.isEmpty
                      ? const Center(child: Text('لا توجد مواد مطابقة للبحث.'))
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 88),
                          itemCount: filtered.length,
                          separatorBuilder: (_, __) =>
                              const SizedBox(height: 10),
                          itemBuilder: (context, index) {
                            final subj = filtered[index];
                            final color = Color(subj.colorValue);
                            return Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Container(
                                          width: 18,
                                          height: 18,
                                          decoration: BoxDecoration(
                                            color: color,
                                            borderRadius:
                                                BorderRadius.circular(5),
                                          ),
                                        ),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                subj.name,
                                                style: const TextStyle(
                                                  fontSize: 16,
                                                  fontWeight: FontWeight.bold,
                                                ),
                                              ),
                                              Text(
                                                'إجمالي الحصص الأسبوعية: ${subj.totalPeriods}',
                                                style: const TextStyle(
                                                  fontSize: 12,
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
                                              _openForm(existing: subj),
                                        ),
                                        IconButton(
                                          tooltip: 'حذف',
                                          icon: Icon(Icons.delete_outline,
                                              color: Colors.red.shade700),
                                          onPressed: () => _confirmDelete(subj),
                                        ),
                                      ],
                                    ),
                                    if (provider.classes.isNotEmpty) ...[
                                      const Divider(height: 20),
                                      Wrap(
                                        spacing: 14,
                                        runSpacing: 6,
                                        children: provider.classes.map((cls) {
                                          final cnt =
                                              subj.periodsForClass(cls.id);
                                          return Text(
                                            '${cls.name}: $cnt حصة',
                                            style: const TextStyle(
                                              fontSize: 12,
                                              color: Color(0xFF334155),
                                            ),
                                          );
                                        }).toList(),
                                      ),
                                    ],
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
