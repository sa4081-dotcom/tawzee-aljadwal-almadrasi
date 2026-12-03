import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:printing/printing.dart';
import 'package:provider/provider.dart';

import '../models/school_class.dart';
import '../models/teacher.dart';
import '../providers/school_provider.dart';
import '../services/pdf_export_service.dart';

/// نافذة خيارات تصدير جدول المعلم أو جدول المدرسة كـ PDF:
/// - إدخال اسم المدرسة (يُحفظ للاستخدام المستقبلي دون التأثير على أي بيانات)
/// - في حالة جدول المدرسة: اختيار كل الفصول أو فصل واحد
/// - بعد التجهيز: خيارا "حفظ في الجهاز" و"مشاركة"
class PdfExportHelper {
  static Future<void> exportTeacherPdf(
    BuildContext context,
    Teacher teacher,
  ) async {
    final provider = context.read<SchoolProvider>();
    if (provider.currentEntries.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('وزع الجدول أولاً قبل التصدير إلى PDF.'),
        ),
      );
      return;
    }

    final schoolName = await _askSchoolNameIfNeeded(context, provider);
    if (schoolName == null || !context.mounted) return;

    final bytes = await PdfExportService.buildTeacherPdf(
      schoolName: schoolName,
      teacher: teacher,
      entries: provider.currentEntries,
      classes: provider.classes,
      subjects: provider.subjects,
    );

    if (!context.mounted) return;
    await _showSaveOrShareDialog(
      context: context,
      bytes: bytes,
      fileName: 'جدول_المعلم_${teacher.name}.pdf',
      title: 'تم تجهيز جدول المعلم PDF',
    );
  }

  static Future<void> exportSchoolPdf(BuildContext context) async {
    final provider = context.read<SchoolProvider>();
    if (provider.classes.isEmpty || provider.currentEntries.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('وزع الجدول أولاً قبل تصدير جدول المدرسة PDF.'),
        ),
      );
      return;
    }

    final schoolName = await _askSchoolNameIfNeeded(context, provider);
    if (schoolName == null || !context.mounted) return;

    final selectedClasses = await _pickClassesScope(context, provider.classes);
    if (selectedClasses == null ||
        selectedClasses.isEmpty ||
        !context.mounted) {
      return;
    }

    final bytes = await PdfExportService.buildSchoolPdf(
      schoolName: schoolName,
      targetClasses: selectedClasses,
      entries: provider.currentEntries,
      subjects: provider.subjects,
      teachers: provider.teachers,
    );

    if (!context.mounted) return;
    final fileName = selectedClasses.length == 1
        ? 'جدول_فصل_${selectedClasses.first.name}.pdf'
        : 'الجدول_المدرسي_كامل.pdf';

    await _showSaveOrShareDialog(
      context: context,
      bytes: bytes,
      fileName: fileName,
      title: 'تم تجهيز جدول المدرسة PDF',
    );
  }

  static Future<void> exportGeneralTeachersPdf(BuildContext context) async {
    final provider = context.read<SchoolProvider>();
    if (provider.teachers.isEmpty || provider.classes.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('أضف الفصول والمعلمين أولاً قبل تصدير الجدول العام.'),
        ),
      );
      return;
    }

    final confirmed = await _askGeneralHeaderDetails(context, provider);
    if (!confirmed || !context.mounted) return;

    final bytes = await PdfExportService.buildGeneralTeachersPdf(
      schoolName: provider.schoolName,
      educationDept: provider.educationDept,
      principalName: provider.principalName,
      classes: provider.classes,
      subjects: provider.subjects,
      teachers: provider.teachers,
      entries: provider.currentEntries,
      activitySlots: provider.activitySlots,
    );

    if (!context.mounted) return;
    await _showSaveOrShareDialog(
      context: context,
      bytes: bytes,
      fileName: 'الجدول_العام_للمعلمين.pdf',
      title: 'تم تجهيز الجدول العام للمعلمين PDF',
    );
  }

  static Future<bool> _askGeneralHeaderDetails(
    BuildContext context,
    SchoolProvider provider,
  ) async {
    final deptCtrl = TextEditingController(text: provider.educationDept);
    final schoolCtrl = TextEditingController(text: provider.schoolName);
    final principalCtrl = TextEditingController(text: provider.principalName);

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('بيانات ترويسة الجدول العام'),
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
                  hintText: 'يظهر في التذييل عند التوقيع',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('إنشاء PDF - ورقة واحدة'),
          ),
        ],
      ),
    );

    if (ok == true) {
      await provider.setEducationDept(deptCtrl.text);
      await provider.setSchoolName(schoolCtrl.text);
      await provider.setPrincipalName(principalCtrl.text);
      return true;
    }
    return false;
  }

  static Future<String?> _askSchoolNameIfNeeded(
    BuildContext context,
    SchoolProvider provider,
  ) async {
    final controller = TextEditingController(text: provider.schoolName);
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('اسم المدرسة في التقرير'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(
            labelText: 'اسم المدرسة',
            hintText: 'أدخل اسم المدرسة ليظهر أعلى ملف PDF',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, controller.text.trim()),
            child: const Text('متابعة'),
          ),
        ],
      ),
    );
    if (result != null) {
      await provider.setSchoolName(result);
    }
    return result;
  }

  static Future<List<SchoolClass>?> _pickClassesScope(
    BuildContext context,
    List<SchoolClass> classes,
  ) async {
    bool exportAll = true;
    String selectedClassId = classes.first.id;

    return showDialog<List<SchoolClass>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => AlertDialog(
          title: const Text('تصدير جدول المدرسة PDF'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              RadioListTile<bool>(
                contentPadding: EdgeInsets.zero,
                title: const Text('تصدير كل الفصول (جدول المدرسة في صفحة واحدة)'),
                value: true,
                groupValue: exportAll,
                onChanged: (v) => setState(() => exportAll = true),
              ),
              RadioListTile<bool>(
                contentPadding: EdgeInsets.zero,
                title: const Text('تصدير فصل واحد فقط (في صفحة واحدة)'),
                value: false,
                groupValue: exportAll,
                onChanged: (v) => setState(() => exportAll = false),
              ),
              if (!exportAll) ...[
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  value: selectedClassId,
                  decoration: const InputDecoration(labelText: 'اختر الفصل'),
                  items: classes
                      .map((c) => DropdownMenuItem(
                            value: c.id,
                            child: Text('${c.name} (${c.stage})'),
                          ))
                      .toList(),
                  onChanged: (val) {
                    if (val != null) setState(() => selectedClassId = val);
                  },
                ),
              ],
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () {
                if (exportAll) {
                  Navigator.pop(ctx, classes);
                } else {
                  final cls =
                      classes.firstWhere((c) => c.id == selectedClassId);
                  Navigator.pop(ctx, [cls]);
                }
              },
              child: const Text('إنشاء PDF'),
            ),
          ],
        ),
      ),
    );
  }

  static Future<void> _showSaveOrShareDialog({
    required BuildContext context,
    required Uint8List bytes,
    required String fileName,
    required String title,
  }) async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Text('الملف: $fileName\nاختر طريقة التصدير المطلوبة:'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('إغلاق'),
          ),
          OutlinedButton.icon(
            onPressed: () async {
              final savedPath = await PdfExportService.savePdfToDevice(
                bytes: bytes,
                fileName: fileName,
              );
              if (ctx.mounted) Navigator.pop(ctx);
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('تم حفظ الملف في: $savedPath')),
                );
              }
            },
            icon: const Icon(Icons.save_alt),
            label: const Text('حفظ في الجهاز'),
          ),
          FilledButton.icon(
            onPressed: () async {
              Navigator.pop(ctx);
              await Printing.sharePdf(bytes: bytes, filename: fileName);
            },
            icon: const Icon(Icons.share),
            label: const Text('مشاركة'),
          ),
        ],
      ),
    );
  }
}
