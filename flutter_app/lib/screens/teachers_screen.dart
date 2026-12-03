import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/teacher.dart';
import '../providers/school_provider.dart';
import '../widgets/empty_state_widget.dart';
import '../widgets/teacher_form_dialog.dart';
import 'teacher_detail_screen.dart';

/// شاشة إدارة المعلمين
/// تتيح إضافة، تعديل، حذف، البحث، والدخول إلى صفحة كل معلم الخاصة
class TeachersScreen extends StatefulWidget {
  const TeachersScreen({super.key});

  @override
  State<TeachersScreen> createState() => _TeachersScreenState();
}

class _TeachersScreenState extends State<TeachersScreen> {
  String _searchQuery = '';

  Future<void> _openForm({Teacher? existing}) async {
    final provider = context.read<SchoolProvider>();
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => TeacherFormDialog(
        existingTeacher: existing,
        subjects: provider.subjects,
        classes: provider.classes,
      ),
    );
    if (result == null || !mounted) return;

    if (existing == null) {
      await provider.addTeacher(
        name: result['name'] as String,
        specialty: result['specialty'] as String,
        assignments: result['assignments'] as List<TeacherAssignment>,
      );
    } else {
      await provider.updateTeacher(
        existing.copyWith(
          name: result['name'] as String,
          specialty: result['specialty'] as String,
          assignments: result['assignments'] as List<TeacherAssignment>,
        ),
      );
    }
  }

  Future<void> _confirmDelete(Teacher teacher) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('حذف المعلم'),
        content: Text('هل تريد حذف المعلم «${teacher.name}»؟'),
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
      await context.read<SchoolProvider>().deleteTeacher(teacher.id);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<SchoolProvider>();
    final filtered = provider.teachers.where((t) {
      final q = _searchQuery.trim();
      if (q.isEmpty) return true;
      return t.name.contains(q) || t.specialty.contains(q);
    }).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('المعلمون')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openForm(),
        icon: const Icon(Icons.person_add_alt_1),
        label: const Text('إضافة معلم'),
      ),
      body: provider.teachers.isEmpty
          ? EmptyStateWidget(
              icon: Icons.school_outlined,
              title: 'لا يوجد معلمون مسجلون',
              subtitle:
                  'أضف المعلمين وحدد تخصص كل معلم والمواد والفصول المسندة إليه.',
              actionLabel: 'إضافة أول معلم',
              onAction: () => _openForm(),
            )
          : Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                  child: TextField(
                    onChanged: (v) => setState(() => _searchQuery = v),
                    decoration: const InputDecoration(
                      hintText: 'ابحث باسم المعلم أو التخصص...',
                      prefixIcon: Icon(Icons.search),
                    ),
                  ),
                ),
                Expanded(
                  child: filtered.isEmpty
                      ? const Center(
                          child: Text('لا يوجد معلمون مطابقون للبحث.'),
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 88),
                          itemCount: filtered.length,
                          separatorBuilder: (_, __) =>
                              const SizedBox(height: 10),
                          itemBuilder: (context, index) {
                            final teacher = filtered[index];

                            return Card(
                              child: InkWell(
                                borderRadius: BorderRadius.circular(16),
                                onTap: () {
                                  Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (_) => TeacherDetailScreen(
                                        teacherId: teacher.id,
                                      ),
                                    ),
                                  );
                                },
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          CircleAvatar(
                                            backgroundColor: Theme.of(context)
                                                .colorScheme
                                                .primaryContainer,
                                            child: Text(
                                              teacher.name.isNotEmpty
                                                  ? teacher.name[0]
                                                  : 'م',
                                              style: TextStyle(
                                                fontWeight: FontWeight.bold,
                                                color: Theme.of(context)
                                                    .colorScheme
                                                    .primary,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 12),
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  teacher.name,
                                                  style: const TextStyle(
                                                    fontSize: 16,
                                                    fontWeight: FontWeight.bold,
                                                  ),
                                                ),
                                                Text(
                                                  teacher.specialty,
                                                  style: const TextStyle(
                                                    fontSize: 13,
                                                    color: Color(0xFF475569),
                                                  ),
                                                ),
                                                if (teacher.blockedSlots.isNotEmpty)
                                                  Padding(
                                                    padding: const EdgeInsets.only(top: 2),
                                                    child: Text(
                                                      'منتدب · مواضع محجوبة: ${teacher.blockedSlots.length}',
                                                      style: const TextStyle(
                                                        fontSize: 11.5,
                                                        fontWeight: FontWeight.w600,
                                                        color: Color(0xFF64748B),
                                                      ),
                                                    ),
                                                  ),
                                              ],
                                            ),
                                          ),
                                          IconButton(
                                            tooltip: 'تعديل',
                                            icon:
                                                const Icon(Icons.edit_outlined),
                                            onPressed: () =>
                                                _openForm(existing: teacher),
                                          ),
                                          IconButton(
                                            tooltip: 'حذف',
                                            icon: Icon(
                                              Icons.delete_outline,
                                              color: Colors.red.shade700,
                                            ),
                                            onPressed: () =>
                                                _confirmDelete(teacher),
                                          ),
                                        ],
                                      ),
                                      const Divider(height: 18),
                                      if (teacher.assignments.isEmpty)
                                        const Text(
                                          'لا توجد تكليفات مضافة.',
                                          style: TextStyle(
                                            fontSize: 13,
                                            color: Color(0xFF64748B),
                                          ),
                                        )
                                      else
                                        ...teacher.assignments.map((assign) {
                                          final subjName = provider
                                                  .findSubject(assign.subjectId)
                                                  ?.name ??
                                              'مادة';
                                          final clsNames = assign.classIds
                                              .map((cid) =>
                                                  provider.findClass(cid)?.name)
                                              .whereType<String>()
                                              .join('، ');
                                          return Padding(
                                            padding: const EdgeInsets.only(
                                                bottom: 4),
                                            child: Text(
                                              '$subjName: ${clsNames.isEmpty ? 'بدون فصول' : clsNames}',
                                              style: const TextStyle(
                                                fontSize: 13,
                                                color: Color(0xFF334155),
                                              ),
                                            ),
                                          );
                                        }),
                                    ],
                                  ),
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
