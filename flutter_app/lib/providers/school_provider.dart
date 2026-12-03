import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:hive_flutter/hive_flutter.dart';

import '../models/schedule_entry.dart';
import '../models/school_class.dart';
import '../models/subject.dart';
import '../models/teacher.dart';
import '../services/backup_service.dart';
import '../services/scheduler.dart';

/// مزود الحالة الرئيسي للتطبيق باستخدام Provider + Hive
/// لا يحتوي على أي بيانات تجريبية؛ يبدأ فارغاً تماماً ويقرأ من التخزين المحلي
class SchoolProvider extends ChangeNotifier {
  static const String _classesBoxName = 'classes_box';
  static const String _subjectsBoxName = 'subjects_box';
  static const String _teachersBoxName = 'teachers_box';
  static const String _schedulesBoxName = 'schedules_box';
  static const String _settingsBoxName = 'settings_box';

  late Box<SchoolClass> _classesBox;
  late Box<Subject> _subjectsBox;
  late Box<Teacher> _teachersBox;
  late Box<SavedSchedule> _schedulesBox;
  late Box<String> _settingsBox;

  bool _isInitialized = false;
  bool get isInitialized => _isInitialized;

  List<ScheduleEntry> _currentEntries = [];
  List<ScheduleEntry> get currentEntries => _currentEntries;

  String? _lastError;
  String? get lastError => _lastError;

  List<String> _lastWarnings = [];
  List<String> get lastWarnings => _lastWarnings;

  String? _activeScheduleId;
  String? get activeScheduleId => _activeScheduleId;

  List<SchoolClass> get classes => _classesBox.values.toList();
  List<Subject> get subjects => _subjectsBox.values.toList();
  List<Teacher> get teachers => _teachersBox.values.toList();
  List<SavedSchedule> get savedSchedules {
    final list = _schedulesBox.values.toList();
    list.sort((a, b) => b.createdAt.compareTo(a.createdAt));
    return list;
  }

  SavedSchedule? get publishedSchedule {
    try {
      return savedSchedules.firstWhere((s) => s.isPublished);
    } catch (_) {
      return null;
    }
  }

  /// تهيئة صناديق Hive وفتحها مع ترحيل تلقائي آمن للبيانات القديمة دون حذف أي سجل
  Future<void> init() async {
    if (_isInitialized) return;
    _classesBox = await Hive.openBox<SchoolClass>(_classesBoxName);
    _subjectsBox = await Hive.openBox<Subject>(_subjectsBoxName);
    _teachersBox = await Hive.openBox<Teacher>(_teachersBoxName);
    _schedulesBox = await Hive.openBox<SavedSchedule>(_schedulesBoxName);
    _settingsBox = await Hive.openBox<String>(_settingsBoxName);

    // ترحيل أي سجل معلم قديم (subjectIds + classIds) إلى الشكل الحديث تلقائياً في مكانه
    final teacherEntries = _teachersBox.toMap();
    for (final entry in teacherEntries.entries) {
      if (entry.value.migratedFromLegacy) {
        await _teachersBox.put(
          entry.key,
          entry.value.copyWith(migratedFromLegacy: false),
        );
      }
    }

    await _settingsBox.put(
      'schema_version',
      BackupService.currentSchemaVersion.toString(),
    );

    // إذا كان هناك جدول منشور مسبقاً، عرضه كجدول نشط مبدئي
    final pub = publishedSchedule;
    if (pub != null) {
      _currentEntries = List<ScheduleEntry>.from(pub.entries);
      _activeScheduleId = pub.id;
    } else if (savedSchedules.isNotEmpty) {
      final latest = savedSchedules.first;
      _currentEntries = List<ScheduleEntry>.from(latest.entries);
      _activeScheduleId = latest.id;
    }

    _isInitialized = true;
    notifyListeners();
  }

  String _generateId() =>
      DateTime.now().microsecondsSinceEpoch.toString();

  // ======================== إدارة الفصول ========================

  Future<void> addClass({
    required String name,
    required String stage,
    required List<int> periodsPerDay,
  }) async {
    final cls = SchoolClass(
      id: _generateId(),
      name: name.trim(),
      stage: stage.trim(),
      periodsPerDay: periodsPerDay,
    );
    await _classesBox.put(cls.id, cls);
    notifyListeners();
  }

  Future<void> updateClass(SchoolClass updated) async {
    await _classesBox.put(updated.id, updated);
    notifyListeners();
  }

  Future<void> deleteClass(String classId) async {
    await _classesBox.delete(classId);

    // تنظيف ارتباطات الفصل من المواد
    for (final subj in subjects) {
      if (subj.periodsPerClass.containsKey(classId)) {
        final nextMap = Map<String, int>.from(subj.periodsPerClass)
          ..remove(classId);
        await _subjectsBox.put(
          subj.id,
          subj.copyWith(periodsPerClass: nextMap),
        );
      }
    }

    // تنظيف ارتباطات الفصل من تكليفات المعلمين
    for (final teacher in teachers) {
      final hasClass =
          teacher.assignments.any((a) => a.classIds.contains(classId));
      if (hasClass) {
        final nextAssignments = teacher.assignments
            .map((a) => a.copyWith(
                  classIds: List<String>.from(a.classIds)..remove(classId),
                ))
            .toList();
        await _teachersBox.put(
          teacher.id,
          teacher.copyWith(assignments: nextAssignments),
        );
      }
    }

    // تنظيف الحصص المثبتة المرتبطة بهذا الفصل عند حذف الفصل صراحةً
    final nextPins =
        pinnedSlots.where((p) => p.classId != classId).toList();
    if (nextPins.length != pinnedSlots.length) {
      await _savePinnedSlots(nextPins);
    }

    notifyListeners();
  }

  // ======================== إدارة المواد ========================

  Future<void> addSubject({
    required String name,
    required int colorValue,
    required Map<String, int> periodsPerClass,
  }) async {
    final subj = Subject(
      id: _generateId(),
      name: name.trim(),
      colorValue: colorValue,
      periodsPerClass: periodsPerClass,
    );
    await _subjectsBox.put(subj.id, subj);
    notifyListeners();
  }

  Future<void> updateSubject(Subject updated) async {
    await _subjectsBox.put(updated.id, updated);
    notifyListeners();
  }

  Future<void> deleteSubject(String subjectId) async {
    await _subjectsBox.delete(subjectId);

    // إزالة التكليفات المرتبطة بهذه المادة من المعلمين
    for (final teacher in teachers) {
      final hasSubject =
          teacher.assignments.any((a) => a.subjectId == subjectId);
      if (hasSubject) {
        final nextAssignments = teacher.assignments
            .where((a) => a.subjectId != subjectId)
            .toList();
        await _teachersBox.put(
          teacher.id,
          teacher.copyWith(assignments: nextAssignments),
        );
      }
    }

    final nextPins =
        pinnedSlots.where((p) => p.subjectId != subjectId).toList();
    if (nextPins.length != pinnedSlots.length) {
      await _savePinnedSlots(nextPins);
    }

    notifyListeners();
  }

  // ======================== إدارة المعلمين والحجب ========================

  Future<void> addTeacher({
    required String name,
    required String specialty,
    required List<TeacherAssignment> assignments,
  }) async {
    final teacher = Teacher(
      id: _generateId(),
      name: name.trim(),
      specialty: specialty.trim(),
      assignments: assignments,
    );
    await _teachersBox.put(teacher.id, teacher);
    notifyListeners();
  }

  Future<void> updateTeacher(Teacher updated) async {
    await _teachersBox.put(updated.id, updated);
    notifyListeners();
  }

  Future<void> deleteTeacher(String teacherId) async {
    await _teachersBox.delete(teacherId);
    final nextPins =
        pinnedSlots.where((p) => p.teacherId != teacherId).toList();
    if (nextPins.length != pinnedSlots.length) {
      await _savePinnedSlots(nextPins);
    }
    notifyListeners();
  }

  /// تبديل حجب يوم كامل للمعلم المنتدب ('day:d')
  Future<void> toggleTeacherBlockDay(String teacherId, int dayIndex) async {
    final teacher = findTeacher(teacherId);
    if (teacher == null) return;
    final dayKey = 'day:$dayIndex';
    final next = Set<String>.from(teacher.blockedSlots);
    if (next.contains(dayKey)) {
      next.remove(dayKey);
      next.removeWhere((s) => s.startsWith('$dayIndex-'));
    } else {
      next.add(dayKey);
      next.removeWhere((s) => s.startsWith('$dayIndex-'));
    }
    await _teachersBox.put(
      teacher.id,
      teacher.copyWith(blockedSlots: next.toList()),
    );
    notifyListeners();
  }

  /// تبديل حجب حصة محددة للمعلم المنتدب ('d-p')
  Future<void> toggleTeacherBlockPeriod(
    String teacherId,
    int dayIndex,
    int periodIndex, {
    int dayPeriodCount = 7,
  }) async {
    final teacher = findTeacher(teacherId);
    if (teacher == null) return;
    final next = Set<String>.from(teacher.blockedSlots);
    final dayKey = 'day:$dayIndex';
    final slotKey = '$dayIndex-$periodIndex';

    if (next.contains(dayKey)) {
      // إذا كان اليوم محجوباً بالكامل وفك حصة واحدة: حوّل الحجب إلى باقي الحصص فقط
      next.remove(dayKey);
      for (int p = 0; p < dayPeriodCount; p++) {
        if (p != periodIndex) {
          next.add('$dayIndex-$p');
        }
      }
    } else if (next.contains(slotKey)) {
      next.remove(slotKey);
    } else {
      next.add(slotKey);
    }

    await _teachersBox.put(
      teacher.id,
      teacher.copyWith(blockedSlots: next.toList()),
    );
    notifyListeners();
  }

  Future<void> clearTeacherBlocks(String teacherId) async {
    final teacher = findTeacher(teacherId);
    if (teacher == null) return;
    await _teachersBox.put(
      teacher.id,
      teacher.copyWith(blockedSlots: const []),
    );
    notifyListeners();
  }

  // ======================== التثبيت اليدوي وخيار السابعة ========================

  List<PinnedSlot> get pinnedSlots {
    final raw = _settingsBox.get('pinned_slots_v1');
    if (raw == null || raw.trim().isEmpty) return const [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List) return const [];
      return decoded
          .whereType<Map>()
          .map((m) => PinnedSlot.fromJson(Map<String, dynamic>.from(m)))
          .where((p) =>
              p.classId.isNotEmpty &&
              p.subjectId.isNotEmpty &&
              p.teacherId.isNotEmpty)
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<void> _savePinnedSlots(List<PinnedSlot> pins) async {
    final encoded = jsonEncode(pins.map((p) => p.toJson()).toList());
    await _settingsBox.put('pinned_slots_v1', encoded);
  }

  bool isPinnedSlot(String classId, int dayIndex, int periodIndex) {
    return pinnedSlots.any((p) =>
        p.classId == classId &&
        p.dayIndex == dayIndex &&
        p.periodIndex == periodIndex);
  }

  Future<void> pinSlot(PinnedSlot slot) async {
    final next = pinnedSlots
        .where((p) => !(p.classId == slot.classId &&
            p.dayIndex == slot.dayIndex &&
            p.periodIndex == slot.periodIndex))
        .toList()
      ..add(slot);
    await _savePinnedSlots(next);
    notifyListeners();
  }

  Future<void> unpinSlot(String classId, int dayIndex, int periodIndex) async {
    final next = pinnedSlots
        .where((p) => !(p.classId == classId &&
            p.dayIndex == dayIndex &&
            p.periodIndex == periodIndex))
        .toList();
    await _savePinnedSlots(next);
    notifyListeners();
  }

  Future<void> clearAllPins() async {
    await _savePinnedSlots(const []);
    notifyListeners();
  }

  bool get allowMathInPeriod7 =>
      _settingsBox.get('allow_math_period7_v1') == 'true';

  Future<void> setAllowMathInPeriod7(bool allow) async {
    await _settingsBox.put('allow_math_period7_v1', allow ? 'true' : 'false');
    notifyListeners();
  }

  // ======================== محرك التوزيع والحفظ ========================

  ScheduleGenerationResult generateSchedule() {
    final result = ScheduleEngine.generate(
      classes: classes,
      subjects: subjects,
      teachers: teachers,
      pinnedSlots: pinnedSlots,
      allowMathInPeriod7: allowMathInPeriod7,
    );

    if (result.success) {
      _currentEntries = result.entries;
      _lastError = null;
      _lastWarnings = result.warnings;
      _activeScheduleId = null;
    } else {
      _lastError = result.errorMessage;
      _lastWarnings = [];
    }

    notifyListeners();
    return result;
  }

  Future<SavedSchedule> saveCurrentSchedule({
    required bool publish,
    String? customTitle,
  }) async {
    if (publish) {
      // إلغاء حالة النشر عن أي جدول سابق بحيث يكون هناك جدول منشور واحد
      for (final s in savedSchedules) {
        if (s.isPublished) {
          await _schedulesBox.put(s.id, s.copyWith(isPublished: false));
        }
      }
    }

    final id = _generateId();
    final now = DateTime.now();
    final defaultTitle = publish
        ? 'الجدول المنشور (${now.year}/${now.month}/${now.day})'
        : 'مسودة جدول (${now.hour}:${now.minute.toString().padLeft(2, '0')})';

    final saved = SavedSchedule(
      id: id,
      title: customTitle?.trim().isNotEmpty == true
          ? customTitle!.trim()
          : defaultTitle,
      createdAt: now,
      isPublished: publish,
      entries: List<ScheduleEntry>.from(_currentEntries),
    );

    await _schedulesBox.put(saved.id, saved);
    _activeScheduleId = saved.id;
    notifyListeners();
    return saved;
  }

  void loadSavedSchedule(SavedSchedule schedule) {
    _currentEntries = List<ScheduleEntry>.from(schedule.entries);
    _activeScheduleId = schedule.id;
    _lastError = null;
    _lastWarnings = [];
    notifyListeners();
  }

  Future<void> deleteSavedSchedule(String id) async {
    await _schedulesBox.delete(id);
    if (_activeScheduleId == id) {
      _activeScheduleId = null;
    }
    notifyListeners();
  }

  // اسم المدرسة وإدارة التعليم وقائد المدرسة وحصص النشاط (في settings_box بدون المساس بأي بيانات أخرى)
  String get schoolName => _settingsBox.get('school_name') ?? '';

  Future<void> setSchoolName(String name) async {
    await _settingsBox.put('school_name', name.trim());
    notifyListeners();
  }

  String get educationDept => _settingsBox.get('education_dept') ?? '';

  Future<void> setEducationDept(String dept) async {
    await _settingsBox.put('education_dept', dept.trim());
    notifyListeners();
  }

  String get principalName => _settingsBox.get('principal_name') ?? '';

  Future<void> setPrincipalName(String name) async {
    await _settingsBox.put('principal_name', name.trim());
    notifyListeners();
  }

  Set<String> get activitySlots {
    final raw = _settingsBox.get('activity_slots') ?? '';
    if (raw.trim().isEmpty) return <String>{};
    return raw.split('|').where((s) => s.isNotEmpty).toSet();
  }

  Future<void> _saveActivitySlots(Set<String> slots) async {
    await _settingsBox.put('activity_slots', slots.join('|'));
    notifyListeners();
  }

  Future<void> togglePeriodActivity(int dayIndex, int periodIndex) async {
    final key = '$dayIndex-$periodIndex';
    final next = Set<String>.from(activitySlots);
    if (next.contains(key)) {
      next.remove(key);
    } else {
      next.add(key);
    }
    await _saveActivitySlots(next);
  }

  Future<void> toggleTeacherCellActivity(
    String teacherId,
    int dayIndex,
    int periodIndex,
  ) async {
    final key = 't:$teacherId:$dayIndex-$periodIndex';
    final next = Set<String>.from(activitySlots);
    if (next.contains(key)) {
      next.remove(key);
    } else {
      next.add(key);
    }
    await _saveActivitySlots(next);
  }

  bool isActivityCell({
    required int dayIndex,
    required int periodIndex,
    String? teacherId,
    Subject? subject,
  }) {
    if (subject != null && subject.name.contains('نشاط')) {
      return true;
    }
    final slots = activitySlots;
    if (slots.contains('$dayIndex-$periodIndex')) {
      return true;
    }
    if (teacherId != null && slots.contains('t:$teacherId:$dayIndex-$periodIndex')) {
      return true;
    }
    return false;
  }

  // ======================== النسخ الاحتياطي والاستعادة ========================

  /// تصدير كافة بيانات المدرسة الحالية إلى JSON بدون أي تعديل على التخزين
  String exportBackupJson() {
    return BackupService.encodeBackupJson(
      classes: classes,
      subjects: subjects,
      teachers: teachers,
      savedSchedules: savedSchedules,
      schoolName: schoolName,
      educationDept: educationDept,
      principalName: principalName,
      activitySlots: activitySlots,
      pinnedSlots: pinnedSlots,
      allowMathInPeriod7: allowMathInPeriod7,
    );
  }

  /// استيراد نسخة احتياطية مصادق عليها، مع حفظ نسخة أمان تلقائية للبيانات الحالية قبل الاستبدال
  Future<void> restoreFromBackup(ParsedSchoolBackup backup) async {
    if (classes.isNotEmpty ||
        subjects.isNotEmpty ||
        teachers.isNotEmpty ||
        savedSchedules.isNotEmpty) {
      try {
        await BackupService.saveBackupFile(exportBackupJson());
      } catch (_) {
        // المتابعة حتى لو تعذر حفظ نسخة الأمان المسبقة
      }
    }

    await _classesBox.clear();
    for (final cls in backup.classes) {
      await _classesBox.put(cls.id, cls);
    }

    await _subjectsBox.clear();
    for (final subj in backup.subjects) {
      await _subjectsBox.put(subj.id, subj);
    }

    await _teachersBox.clear();
    for (final teacher in backup.teachers) {
      await _teachersBox.put(teacher.id, teacher);
    }

    await _schedulesBox.clear();
    for (final sch in backup.savedSchedules) {
      await _schedulesBox.put(sch.id, sch);
    }

    await _settingsBox.put('school_name', backup.schoolName.trim());
    await _settingsBox.put('education_dept', backup.educationDept.trim());
    await _settingsBox.put('principal_name', backup.principalName.trim());
    await _settingsBox.put(
      'activity_slots',
      backup.activitySlots.join('|'),
    );
    await _savePinnedSlots(backup.pinnedSlots);
    await _settingsBox.put(
      'allow_math_period7_v1',
      backup.allowMathInPeriod7 ? 'true' : 'false',
    );

    final pub = publishedSchedule;
    if (pub != null) {
      _currentEntries = List<ScheduleEntry>.from(pub.entries);
      _activeScheduleId = pub.id;
    } else if (savedSchedules.isNotEmpty) {
      final latest = savedSchedules.first;
      _currentEntries = List<ScheduleEntry>.from(latest.entries);
      _activeScheduleId = latest.id;
    } else {
      _currentEntries = [];
      _activeScheduleId = null;
    }

    _lastError = null;
    _lastWarnings = [];
    notifyListeners();
  }

  // دوال مساعدة للبحث بالمعرف
  SchoolClass? findClass(String id) => _classesBox.get(id);
  Subject? findSubject(String id) => _subjectsBox.get(id);
  Teacher? findTeacher(String id) => _teachersBox.get(id);
}
