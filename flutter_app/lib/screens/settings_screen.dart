import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../providers/school_provider.dart';
import '../services/backup_service.dart';

/// شاشة الإعدادات والنسخ الاحتياطي:
/// - تعديل بيانات المدرسة والترويسة دون المساس بأي بيانات
/// - تصدير نسخة احتياطية كاملة (ملف JSON + نسخ للحافظة)
/// - استيراد نسخة احتياطية مع التحقق المسبق وحفظ نسخة أمان تلقائية
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  late TextEditingController _schoolCtrl;
  late TextEditingController _deptCtrl;
  late TextEditingController _principalCtrl;
  bool _busy = false;
  List<File> _localBackups = [];

  @override
  void initState() {
    super.initState();
    final provider = context.read<SchoolProvider>();
    _schoolCtrl = TextEditingController(text: provider.schoolName);
    _deptCtrl = TextEditingController(text: provider.educationDept);
    _principalCtrl = TextEditingController(text: provider.principalName);
    _refreshLocalBackups();
  }

  @override
  void dispose() {
    _schoolCtrl.dispose();
    _deptCtrl.dispose();
    _principalCtrl.dispose();
    super.dispose();
  }

  Future<void> _refreshLocalBackups() async {
    try {
      final list = await BackupService.listLocalBackups();
      if (mounted) {
        setState(() => _localBackups = list);
      }
    } catch (_) {
      // تجاهل أخطاء الفحص
    }
  }

  Future<void> _saveSchoolSettings() async {
    final provider = context.read<SchoolProvider>();
    await provider.setSchoolName(_schoolCtrl.text);
    await provider.setEducationDept(_deptCtrl.text);
    await provider.setPrincipalName(_principalCtrl.text);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('تم حفظ بيانات المدرسة بنجاح.')),
    );
  }

  Future<void> _exportBackup() async {
    setState(() => _busy = true);
    try {
      final provider = context.read<SchoolProvider>();
      final jsonStr = provider.exportBackupJson();
      final savedPath = await BackupService.saveBackupFile(jsonStr);
      await _refreshLocalBackups();
      if (!mounted) return;

      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('تم تصدير النسخة الاحتياطية'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'تم حفظ كافة بيانات المدرسة (${provider.classes.length} فصل، ${provider.subjects.length} مادة، ${provider.teachers.length} معلم، ${provider.savedSchedules.length} جدول محفوظ) في الملف:',
                style: const TextStyle(height: 1.5),
              ),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: SelectableText(
                  savedPath,
                  style: const TextStyle(fontSize: 12),
                ),
              ),
            ],
          ),
          actions: [
            OutlinedButton.icon(
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: jsonStr));
                if (ctx.mounted) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    const SnackBar(
                      content: Text('تم نسخ نص النسخة الاحتياطية إلى الحافظة.'),
                    ),
                  );
                }
              },
              icon: const Icon(Icons.copy, size: 18),
              label: const Text('نسخ النص الاحتياطي'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('إغلاق'),
            ),
          ],
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('تعذر تصدير النسخة الاحتياطية: $e')),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showImportDialog() async {
    await _refreshLocalBackups();
    if (!mounted) return;

    final textCtrl = TextEditingController();
    final pathCtrl = TextEditingController();
    String? errorMsg;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          Future<void> processJsonAndConfirm(String rawJson) async {
            try {
              final parsed = BackupService.parseAndValidateBackup(rawJson);
              if (!ctx.mounted) return;

              final confirm = await showDialog<bool>(
                context: ctx,
                builder: (cCtx) => AlertDialog(
                  title: const Text('تأكيد استيراد النسخة الاحتياطية'),
                  content: Text(
                    'سيتم استعادة البيانات التالية:\n'
                    '• الفصول: ${parsed.classes.length}\n'
                    '• المواد: ${parsed.subjects.length}\n'
                    '• المعلمون: ${parsed.teachers.length}\n'
                    '• الجداول المحفوظة: ${parsed.savedSchedules.length}\n\n'
                    'سيتم حفظ نسخة احتياطية أمان تلقائياً من بياناتك الحالية قبل الاستيراد.',
                    style: const TextStyle(height: 1.6),
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(cCtx, false),
                      child: const Text('إلغاء'),
                    ),
                    FilledButton(
                      onPressed: () => Navigator.pop(cCtx, true),
                      child: const Text('تأكيد الاستيراد'),
                    ),
                  ],
                ),
              );

              if (confirm != true || !ctx.mounted) return;

              final provider = context.read<SchoolProvider>();
              await provider.restoreFromBackup(parsed);
              await _refreshLocalBackups();

              if (mounted) {
                _schoolCtrl.text = provider.schoolName;
                _deptCtrl.text = provider.educationDept;
                _principalCtrl.text = provider.principalName;
              }

              if (ctx.mounted) Navigator.pop(ctx);
              if (mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(
                    content: Text('تم استيراد النسخة الاحتياطية بنجاح.'),
                  ),
                );
              }
            } catch (e) {
              setDialogState(() {
                errorMsg = e is FormatException
                    ? e.message
                    : 'تعذر قراءة النسخة الاحتياطية: $e';
              });
            }
          }

          return AlertDialog(
            title: const Text('استيراد نسخة احتياطية'),
            content: SizedBox(
              width: 420,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (errorMsg != null) ...[
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFEE2E2),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          errorMsg!,
                          style: const TextStyle(
                            color: Color(0xFF991B1B),
                            fontSize: 12.5,
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                    ],
                    if (_localBackups.isNotEmpty) ...[
                      const Text(
                        'النسخ الاحتياطية المحفوظة على الجهاز:',
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 6),
                      ..._localBackups.take(5).map((file) {
                        final name = file.path.split(Platform.pathSeparator).last;
                        return Card(
                          margin: const EdgeInsets.only(bottom: 6),
                          child: ListTile(
                            dense: true,
                            leading: const Icon(Icons.restore_page_outlined),
                            title: Text(
                              name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 12.5),
                            ),
                            trailing: TextButton(
                              onPressed: () async {
                                final raw = await file.readAsString();
                                await processJsonAndConfirm(raw);
                              },
                              child: const Text('استيراد'),
                            ),
                          ),
                        );
                      }),
                      const Divider(height: 20),
                    ],
                    const Text(
                      'أو أدخل مسار ملف النسخة الاحتياطية (.json):',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: pathCtrl,
                            decoration: const InputDecoration(
                              hintText: '/storage/.../backup.json',
                              isDense: true,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        OutlinedButton(
                          onPressed: () async {
                            final path = pathCtrl.text.trim();
                            if (path.isEmpty) return;
                            final file = File(path);
                            if (!await file.exists()) {
                              setDialogState(() {
                                errorMsg = 'الملف غير موجود في المسار المحدد.';
                              });
                              return;
                            }
                            final raw = await file.readAsString();
                            await processJsonAndConfirm(raw);
                          },
                          child: const Text('قراءة'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'أو الصق نص النسخة الاحتياطية (JSON):',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                          ),
                        ),
                        TextButton.icon(
                          onPressed: () async {
                            final data = await Clipboard.getData('text/plain');
                            if (data?.text != null) {
                              textCtrl.text = data!.text!;
                            }
                          },
                          icon: const Icon(Icons.paste, size: 16),
                          label: const Text('لصق'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    TextField(
                      controller: textCtrl,
                      maxLines: 5,
                      decoration: const InputDecoration(
                        hintText: '{ "classes": [...], "subjects": [...] }',
                      ),
                    ),
                  ],
                ),
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('إغلاق'),
              ),
              FilledButton(
                onPressed: () async {
                  if (textCtrl.text.trim().isEmpty) {
                    setDialogState(() {
                      errorMsg =
                          'اختر ملفاً محفوظاً أو الصق نص النسخة الاحتياطية أولاً.';
                    });
                    return;
                  }
                  await processJsonAndConfirm(textCtrl.text);
                },
                child: const Text('استيراد النص'),
              ),
            ],
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<SchoolProvider>();

    return Scaffold(
      appBar: AppBar(title: const Text('الإعدادات والنسخ الاحتياطي')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'النسخ الاحتياطي والاستعادة',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'البيانات المحفوظة حالياً: ${provider.classes.length} فصل · ${provider.subjects.length} مادة · ${provider.teachers.length} معلم · ${provider.savedSchedules.length} جدول محفوظ',
                    style: const TextStyle(
                      fontSize: 13,
                      color: Color(0xFF475569),
                    ),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    onPressed: _busy ? null : _exportBackup,
                    icon: const Icon(Icons.backup_outlined),
                    label: const Text('تصدير نسخة احتياطية'),
                  ),
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    onPressed: _busy ? null : _showImportDialog,
                    icon: const Icon(Icons.restore_outlined),
                    label: const Text('استيراد نسخة احتياطية'),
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
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'بيانات المدرسة والترويسة الرسمية',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _schoolCtrl,
                    decoration: const InputDecoration(
                      labelText: 'اسم المدرسة',
                      hintText: 'يظهر في تقارير الـ PDF والجدول العام',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _deptCtrl,
                    decoration: const InputDecoration(
                      labelText: 'إدارة التعليم',
                      hintText: 'يظهر في الجدول العام للمعلمين',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _principalCtrl,
                    decoration: const InputDecoration(
                      labelText: 'اسم قائد المدرسة',
                      hintText: 'يظهر أسفل الجدول العام عند التوقيع',
                    ),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.tonalIcon(
                    onPressed: _saveSchoolSettings,
                    icon: const Icon(Icons.save_outlined),
                    label: const Text('حفظ بيانات المدرسة'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
