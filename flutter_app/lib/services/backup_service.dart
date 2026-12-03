import 'dart:convert';
import 'dart:io';

import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';

import '../models/schedule_entry.dart';
import '../models/school_class.dart';
import '../models/subject.dart';
import '../models/teacher.dart';

class ParsedSchoolBackup {
  final List<SchoolClass> classes;
  final List<Subject> subjects;
  final List<Teacher> teachers;
  final List<SavedSchedule> savedSchedules;
  final String schoolName;
  final String educationDept;
  final String principalName;
  final Set<String> activitySlots;
  final List<PinnedSlot> pinnedSlots;
  final bool allowMathInPeriod7;
  final String? exportedAt;

  ParsedSchoolBackup({
    required this.classes,
    required this.subjects,
    required this.teachers,
    required this.savedSchedules,
    required this.schoolName,
    required this.educationDept,
    required this.principalName,
    required this.activitySlots,
    this.pinnedSlots = const [],
    this.allowMathInPeriod7 = false,
    this.exportedAt,
  });
}

/// خدمة تصدير واستيراد النسخ الاحتياطية الكاملة لبيانات المدرسة (JSON)
/// تحافظ على الفصول والمواد والمعلمين والجداول المحفوظة والإعدادات دون أي فقدان
class BackupService {
  static const int currentSchemaVersion = 3;

  /// تحويل جميع بيانات المدرسة إلى نص JSON منسق
  static String encodeBackupJson({
    required List<SchoolClass> classes,
    required List<Subject> subjects,
    required List<Teacher> teachers,
    required List<SavedSchedule> savedSchedules,
    required String schoolName,
    required String educationDept,
    required String principalName,
    required Set<String> activitySlots,
    List<PinnedSlot> pinnedSlots = const [],
    bool allowMathInPeriod7 = false,
  }) {
    final payload = {
      'app': 'school_timetable',
      'schemaVersion': currentSchemaVersion,
      'exportedAt': DateTime.now().toIso8601String(),
      'classes': classes
          .map((c) => {
                'id': c.id,
                'name': c.name,
                'stage': c.stage,
                'periodsPerDay': c.periodsPerDay,
              })
          .toList(),
      'subjects': subjects
          .map((s) => {
                'id': s.id,
                'name': s.name,
                'colorValue': s.colorValue,
                'color': _intColorToHex(s.colorValue),
                'periodsPerClass': s.periodsPerClass,
              })
          .toList(),
      'teachers': teachers.map((t) => t.toJson()).toList(),
      'savedSchedules': savedSchedules
          .map((sch) => {
                'id': sch.id,
                'title': sch.title,
                'createdAt': sch.createdAt.toIso8601String(),
                'isPublished': sch.isPublished,
                'entries': sch.entries
                    .map((e) => {
                          'classId': e.classId,
                          'dayIndex': e.dayIndex,
                          'periodIndex': e.periodIndex,
                          'subjectId': e.subjectId,
                          'teacherId': e.teacherId,
                        })
                    .toList(),
              })
          .toList(),
      'pinnedSlots': pinnedSlots.map((p) => p.toJson()).toList(),
      'settings': {
        'schoolName': schoolName,
        'educationDept': educationDept,
        'principalName': principalName,
        'activitySlots': activitySlots.toList(),
        'allowMathInPeriod7': allowMathInPeriod7,
      },
    };

    return const JsonEncoder.withIndent('  ').convert(payload);
  }

  /// تحليل والتحقق الصارم من ملف النسخة الاحتياطية قبل الكتابة فوق أي بيانات
  static ParsedSchoolBackup parseAndValidateBackup(String rawJson) {
    final dynamic decoded;
    try {
      decoded = jsonDecode(rawJson.trim());
    } catch (_) {
      throw const FormatException(
        'ملف النسخة الاحتياطية غير صالح (صيغة JSON غير صحيحة).',
      );
    }

    if (decoded is! Map) {
      throw const FormatException('بنية ملف النسخة الاحتياطية غير صحيحة.');
    }

    final root = Map<String, dynamic>.from(decoded);
    if (root['classes'] is! List ||
        root['subjects'] is! List ||
        root['teachers'] is! List) {
      throw const FormatException(
        'الملف لا يحتوي على بيانات فصول ومواد ومعلمين صالحة.',
      );
    }

    final classes = <SchoolClass>[];
    for (final item in (root['classes'] as List)) {
      if (item is! Map) continue;
      final m = Map<String, dynamic>.from(item);
      final id = (m['id'] ?? '').toString().trim();
      final name = (m['name'] ?? '').toString().trim();
      if (id.isEmpty || name.isEmpty) continue;
      final rawPeriods = m['periodsPerDay'] is List
          ? (m['periodsPerDay'] as List)
              .map((v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0)
              .toList()
          : <int>[0, 0, 0, 0, 0];
      while (rawPeriods.length < 5) {
        rawPeriods.add(0);
      }
      classes.add(
        SchoolClass(
          id: id,
          name: name,
          stage: (m['stage'] ?? '').toString(),
          periodsPerDay: rawPeriods.take(5).toList(),
        ),
      );
    }

    final subjects = <Subject>[];
    for (final item in (root['subjects'] as List)) {
      if (item is! Map) continue;
      final m = Map<String, dynamic>.from(item);
      final id = (m['id'] ?? '').toString().trim();
      final name = (m['name'] ?? '').toString().trim();
      if (id.isEmpty || name.isEmpty) continue;
      final colorValue = _parseColorValue(m['colorValue'], m['color']);
      final rawMap = m['periodsPerClass'];
      final periodsPerClass = <String, int>{};
      if (rawMap is Map) {
        rawMap.forEach((k, v) {
          final count = v is num ? v.toInt() : int.tryParse('$v') ?? 0;
          periodsPerClass[k.toString()] = count;
        });
      }
      subjects.add(
        Subject(
          id: id,
          name: name,
          colorValue: colorValue,
          periodsPerClass: periodsPerClass,
        ),
      );
    }

    final teachers = <Teacher>[];
    for (final item in (root['teachers'] as List)) {
      if (item is! Map) continue;
      final m = Map<String, dynamic>.from(item);
      final teacher = Teacher.fromJson(m);
      if (teacher.id.isEmpty || teacher.name.isEmpty) continue;
      teachers.add(teacher);
    }

    final savedSchedules = <SavedSchedule>[];
    final rawSchedules = root['savedSchedules'];
    if (rawSchedules is List) {
      for (final item in rawSchedules) {
        if (item is! Map) continue;
        final m = Map<String, dynamic>.from(item);
        final id = (m['id'] ?? '').toString().trim();
        if (id.isEmpty) continue;

        DateTime createdAt = DateTime.now();
        final rawDate = m['createdAt'];
        if (rawDate is int) {
          createdAt = DateTime.fromMillisecondsSinceEpoch(rawDate);
        } else if (rawDate is String) {
          createdAt = DateTime.tryParse(rawDate) ?? DateTime.now();
        }

        final entries = <ScheduleEntry>[];
        if (m['entries'] is List) {
          for (final eItem in (m['entries'] as List)) {
            if (eItem is! Map) continue;
            final em = Map<String, dynamic>.from(eItem);
            entries.add(
              ScheduleEntry(
                classId: (em['classId'] ?? '').toString(),
                dayIndex: em['dayIndex'] is num
                    ? (em['dayIndex'] as num).toInt()
                    : int.tryParse('${em['dayIndex']}') ?? 0,
                periodIndex: em['periodIndex'] is num
                    ? (em['periodIndex'] as num).toInt()
                    : int.tryParse('${em['periodIndex']}') ?? 0,
                subjectId: (em['subjectId'] ?? '').toString(),
                teacherId: (em['teacherId'] ?? '').toString(),
              ),
            );
          }
        }

        savedSchedules.add(
          SavedSchedule(
            id: id,
            title: (m['title'] ?? 'جدول مستورد').toString(),
            createdAt: createdAt,
            isPublished: m['isPublished'] == true,
            entries: entries,
          ),
        );
      }
    }

    final settingsMap = root['settings'] is Map
        ? Map<String, dynamic>.from(root['settings'] as Map)
        : <String, dynamic>{};

    final rawActivity = settingsMap['activitySlots'];
    final activitySlots = <String>{};
    if (rawActivity is List) {
      for (final slot in rawActivity) {
        final str = slot.toString().trim();
        if (str.isNotEmpty) activitySlots.add(str);
      }
    }

    final pinnedSlots = <PinnedSlot>[];
    final rawPinned = root['pinnedSlots'];
    if (rawPinned is List) {
      for (final item in rawPinned) {
        if (item is! Map) continue;
        final pin = PinnedSlot.fromJson(Map<String, dynamic>.from(item));
        if (pin.classId.isNotEmpty &&
            pin.subjectId.isNotEmpty &&
            pin.teacherId.isNotEmpty) {
          pinnedSlots.add(pin);
        }
      }
    }

    return ParsedSchoolBackup(
      classes: classes,
      subjects: subjects,
      teachers: teachers,
      savedSchedules: savedSchedules,
      schoolName: (settingsMap['schoolName'] ?? '').toString(),
      educationDept: (settingsMap['educationDept'] ?? '').toString(),
      principalName: (settingsMap['principalName'] ?? '').toString(),
      activitySlots: activitySlots,
      pinnedSlots: pinnedSlots,
      allowMathInPeriod7: settingsMap['allowMathInPeriod7'] == true,
      exportedAt: root['exportedAt']?.toString(),
    );
  }

  /// حفظ ملف النسخة الاحتياطية في مجلد النسخ الاحتياطية + التنزيلات إن أمكن
  static Future<String> saveBackupFile(String jsonContent) async {
    final stamp = DateFormat('yyyy-MM-dd_HH-mm-ss').format(DateTime.now());
    final fileName = 'نسخة_احتياطية_الجدول_المدرسي_$stamp.json';

    final docsDir = await getApplicationDocumentsDirectory();
    final backupDir = Directory('${docsDir.path}/school_backups');
    if (!await backupDir.exists()) {
      await backupDir.create(recursive: true);
    }
    final primaryFile = File('${backupDir.path}/$fileName');
    await primaryFile.writeAsString(jsonContent, flush: true);

    try {
      final downloadsDir = await getDownloadsDirectory();
      if (downloadsDir != null) {
        final dlFile = File('${downloadsDir.path}/$fileName');
        await dlFile.writeAsString(jsonContent, flush: true);
        return dlFile.path;
      }
    } catch (_) {
      // المتابعة بمسار مستندات التطبيق إذا تعذر مجلد التنزيلات
    }

    return primaryFile.path;
  }

  /// قائمة بملفات النسخ الاحتياطية المحفوظة محلياً مرتبة من الأحدث للأقدم
  static Future<List<File>> listLocalBackups() async {
    final files = <File>[];
    final seenPaths = <String>{};

    Future<void> scanDir(Directory? dir) async {
      if (dir == null || !await dir.exists()) return;
      await for (final entity in dir.list()) {
        if (entity is File && entity.path.toLowerCase().endsWith('.json')) {
          if (seenPaths.add(entity.path)) {
            files.add(entity);
          }
        }
      }
    }

    final docsDir = await getApplicationDocumentsDirectory();
    await scanDir(Directory('${docsDir.path}/school_backups'));

    try {
      final downloadsDir = await getDownloadsDirectory();
      if (downloadsDir != null && await downloadsDir.exists()) {
        await for (final entity in downloadsDir.list()) {
          if (entity is File &&
              entity.path.toLowerCase().endsWith('.json') &&
              entity.path.contains('الجدول_المدرسي')) {
            if (seenPaths.add(entity.path)) {
              files.add(entity);
            }
          }
        }
      }
    } catch (_) {
      // تجاهل أخطاء أذونات مجلد التنزيلات إن وجدت
    }

    files.sort(
      (a, b) => b.lastModifiedSync().compareTo(a.lastModifiedSync()),
    );
    return files;
  }

  static String _intColorToHex(int colorValue) {
    final rgb = colorValue & 0x00FFFFFF;
    return '#${rgb.toRadixString(16).padLeft(6, '0').toUpperCase()}';
  }

  static int _parseColorValue(dynamic colorValue, dynamic colorHex) {
    if (colorValue is num) {
      return colorValue.toInt();
    }
    if (colorHex is String && colorHex.trim().isNotEmpty) {
      final cleaned = colorHex.trim().replaceFirst('#', '');
      if (cleaned.length == 6) {
        final parsed = int.tryParse('FF$cleaned', radix: 16);
        if (parsed != null) return parsed;
      } else if (cleaned.length == 8) {
        final parsed = int.tryParse(cleaned, radix: 16);
        if (parsed != null) return parsed;
      }
    }
    return 0xFF0F766E;
  }
}
