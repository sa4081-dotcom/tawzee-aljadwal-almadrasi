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
/// مع حماية كاملة (try/catch) وبديل تخزين مؤقت في الذاكرة (In-Memory) عند حظر التخزين في الوضع الخفي
class SchoolProvider extends ChangeNotifier {
  static const String _classesBoxName = 'classes_box';
  static const String _subjectsBoxName = 'subjects_box';
  static const String _teachersBoxName = 'teachers_box';
  static const String _schedulesBoxName = 'schedules_box';
  static const String _settingsBoxName = 'settings_box';

  Box<SchoolClass>? _classesBox;
  Box<Subject>? _subjectsBox;
  Box<Teacher>? _teachersBox;
  Box<SavedSchedule>? _schedulesBox;
  Box<String>? _settingsBox;

  // نسخة في الذاكرة تعمل تلقائياً كبديل آمن عند حظر Hive / IndexedDB
  final Map<String, SchoolClass> _memClasses = {};
  final Map<String, Subject> _memSubjects = {};
  final Map<String, Teacher> _memTeachers = {};
  final Map<String, SavedSchedule> _memSchedules = {};
  final Map<String, String> _memSettings = {};

  bool _isInMemoryMode = false;
  bool get isInMemoryMode => _isInMemoryMode;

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

  List<SchoolClass> get classes => _memClasses.values.toList();
  List<Subject> get subjects => _memSubjects.values.toList();
  List<Teacher> get teachers => _memTeachers.values.toList();
  List<SavedSchedule> get savedSchedules {
    final list = _memSchedules.values.toList();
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

  /// تهيئة صناديق Hive وفتحها بأمان مع ترحيل تلقائي آمن للبيانات القديمة دون حذف أي سجل
  /// وفي حال حظر التخزين يتم التحويل مباشرة إلى التخزين المؤقت في الذاكرة In-Memory
  Future<void> init({bool hiveAvailable = true}) async {
    if (_isInitialized) return;

    if (!hiveAvailable) {
      _isInMemoryMode = true;
      _isInitialized = true;
      notifyListeners();
      return;
    }

    try {
      _classesBox = await Hive.openBox<SchoolClass>(_classesBoxName)
          .timeout(const Duration(seconds: 4));
      _subjectsBox = await Hive.openBox<Subject>(_subjectsBoxName)
          .timeout(const Duration(seconds: 4));
      _teachersBox = await Hive.openBox<Teacher>(_teachersBoxName)
          .timeout(const Duration(seconds: 4));
      _schedulesBox = await Hive.openBox<SavedSchedule>(_schedulesBoxName)
          .timeout(const Duration(seconds: 4));
      _settingsBox = await Hive.openBox<String>(_settingsBoxName)
          .timeout(const Duration(seconds: 4));

      // تحميل البيانات الموجودة في الذاكرة أولاً للحفاظ التام عليها
      _classesBox!.toMap().forEach((k, v) {
        _memClasses[k.toString()] = v;
      });
      _subjectsBox!.toMap().forEach((k, v) {
        _memSubjects[k.toString()] = v;
      });
      _teachersBox!.toMap().forEach((k, v) {
        _memTeachers[k.toString()] = v;
      });
      _schedulesBox!.toMap().forEach((k, v) {
        _memSchedules[k.toString()] = v;
      });
      _settingsBox!.toMap().forEach((k, v) {
        _memSettings[k.toString()] = v;
      });

      // ترحيل أي سجل معلم قديم (subjectIds + classIds) إلى الشكل الحديث تلقائياً في مكانه
      final teacherEntries = Map<dynamic, Teacher>.from(_teachersBox!.toMap());
      for (final entry in teacherEntries.entries) {
        if (entry.value.migratedFromLegacy) {
          final updatedTeacher = entry.value.copyWith(migratedFromLegacy: false);
          _memTeachers[entry.key.toString()] = updatedTeacher;
          try {
            await _teachersBox!.put(entry.key, updatedTeacher);
          } catch (_) {
            _isInMemoryMode = true;
          }
        }
      }

      await _putSetting(
        'schema_version',
        BackupService.currentSchemaVersion.toString(),
      );
    } catch (_) {
      _isInMemoryMode = true;
      _classesBox = null;
      _subjectsBox = null;
      _teachersBox = null;
      _schedulesBox = null;
      _settingsBox = null;
    }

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

  Future<void> _putClass(SchoolClass cls) async {
    _memClasses[cls.id] = cls;
    if (_isInMemoryMode || _classesBox == null) return;
    try {
      await _classesBox!.put(cls.id, cls);
    } catch (_) {
      _isInMemoryMode = true;
    }
  }

  Future<void> _deleteClassKey(String id) async {
    _memClasses.remove(id);
    if (_isInMemoryMode || _classesBox == null) return;
    try {
      await _classesBox!.delete(id);
    } catch (_) {
      _isInMemoryMode = true;
    }
  }

  Future<void> _putSubject(Subject subj) async {
    _memSubjects[subj.id] = subj;
    if (_isInMemoryMode || _subjectsBox == null) return;
    try {
      await _subjectsBox!.put(subj.id, subj);
    } catch (_) {
      _isInMemoryMode = true;
    }
  }

  Future<void> _deleteSubjectKey(String id) async {
    _memSubjects.remove(id);
    if (_isInMemoryMode || _subjectsBox == null) return;
    try {
      await _subjectsBox!.delete(id);
    } catch (_) {
      _isInMemoryMode = true;
    }
  }

  Future<void> _putTeacher(Teacher teacher) async {
    _memTeachers[teacher.id] = teacher;
    if (_isInMemoryMode || _teachersBox == null) return;
    try {
      await _teachersBox!.put(teacher.id, teacher);
    } catch (_) {
      _isInMemoryMode = true;
    }
  }

  Future<void> _deleteTeacherKey(String id) async {
    _memTeachers.remove(id);
    if (_isInMemoryMode || _teachersBox == null) return;
    try {
      await _teachersBox!.delete(id);
    } catch (_) {
      _isInMemoryMode = true;
    }
  }

  Future<void> _putSchedule(SavedSchedule saved) async {
    _memSchedules[saved.id] = saved;
    if (_isInMemoryMode || _schedulesBox == null) return;
    try {
      await _schedulesBox!.put(saved.id, saved);
    } catch (_) {
      _isInMemoryMode = true;
    }
  }

  Future<void> _deleteScheduleKey(String id) async {
    _memSchedules.remove(id);
    if (_isInMemoryMode || _schedulesBox == null) return;
    try {
      await _schedulesBox!.delete(id);
    } catch (_) {
      _isInMemoryMode = true;
    }
  }

  Future<void> _putSetting(String key, String value) async {
    _memSettings[key] = value;
    if (_isInMemoryMode || _settingsBox == null) return;
    try {
      await _settingsBox!.put(key, value);
    } catch (_) {
      _isInMemoryMode = true;
    }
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
    await _putClass(cls);
    notifyListeners();
  }

  Future<void> updateClass(SchoolClass updated) async {
    await _putClass(updated);
    notifyListeners();
  }

  Future<void> deleteClass(String classId) async {
    await _deleteClassKey(classId);

    // تنظيف ارتباطات الفصل من المواد
    for (final subj in subjects) {
      if (subj.periodsPerClass.containsKey(classId)) {
        final nextMap = Map<String, int>.from(subj.periodsPerClass)
          ..remove(classId);
        await _putSubject(subj.copyWith(periodsPerClass: nextMap));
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
        await _putTeacher(teacher.copyWith(assignments: nextAssignments));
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
    await _putSubject(subj);
    notifyListeners();
  }

  Future<void> updateSubject(Subject updated) async {
    await _putSubject(updated);
    notifyListeners();
  }

  Future<void> deleteSubject(String subjectId) async {
    await _deleteSubjectKey(subjectId);

    // إزالة التكليفات المرتبطة بهذه المادة من المعلمين
    for (final teacher in teachers) {
      final hasSubject =
          teacher.assignments.any((a) => a.subjectId == subjectId);
      if (hasSubject) {
        final nextAssignments = teacher.assignments
            .where((a) => a.subjectId != subjectId)
            .toList();
        await _putTeacher(teacher.copyWith(assignments: nextAssignments));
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
    await _putTeacher(teacher);
    notifyListeners();
  }

  Future<void> updateTeacher(Teacher updated) async {
    await _putTeacher(updated);
    notifyListeners();
  }

  Future<void> deleteTeacher(String teacherId) async {
    await _deleteTeacherKey(teacherId);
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
    await _putTeacher(teacher.copyWith(blockedSlots: next.toList()));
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

    await _putTeacher(teacher.copyWith(blockedSlots: next.toList()));
    notifyListeners();
  }

  Future<void> clearTeacherBlocks(String teacherId) async {
    final teacher = findTeacher(teacherId);
    if (teacher == null) return;
    await _putTeacher(teacher.copyWith(blockedSlots: const []));
    notifyListeners();
  }

  // ======================== التثبيت اليدوي وخيار السابعة ========================

  List<PinnedSlot> get pinnedSlots {
    final raw = _memSettings['pinned_slots_v1'];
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
    await _putSetting('pinned_slots_v1', encoded);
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
      _memSettings['allow_math_period7_v1'] == 'true';

  Future<void> setAllowMathInPeriod7(bool allow) async {
    await _putSetting('allow_math_period7_v1', allow ? 'true' : 'false');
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
      for (final s in savedSchedules) {
        if (s.isPublished) {
          await _putSchedule(s.copyWith(isPublished: false));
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

    await _putSchedule(saved);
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
    await _deleteScheduleKey(id);
    if (_activeScheduleId == id) {
      _activeScheduleId = null;
    }
    notifyListeners();
  }

  String get schoolName => _memSettings['school_name'] ?? '';

  Future<void> setSchoolName(String name) async {
    await _putSetting('school_name', name.trim());
    notifyListeners();
  }

  String get educationDept => _memSettings['education_dept'] ?? '';

  Future<void> setEducationDept(String dept) async {
    await _putSetting('education_dept', dept.trim());
    notifyListeners();
  }

  String get principalName => _memSettings['principal_name'] ?? '';

  Future<void> setPrincipalName(String name) async {
    await _putSetting('principal_name', name.trim());
    notifyListeners();
  }

  Set<String> get activitySlots {
    final raw = _memSettings['activity_slots'] ?? '';
    if (raw.trim().isEmpty) return <String>{};
    return raw.split('|').where((s) => s.isNotEmpty).toSet();
  }

  Future<void> _saveActivitySlots(Set<String> slots) async {
    await _putSetting('activity_slots', slots.join('|'));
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

    _memClasses.clear();
    _memSubjects.clear();
    _memTeachers.clear();
    _memSchedules.clear();

    if (!_isInMemoryMode) {
      try {
        await _classesBox?.clear();
        await _subjectsBox?.clear();
        await _teachersBox?.clear();
        await _schedulesBox?.clear();
      } catch (_) {
        _isInMemoryMode = true;
      }
    }

    for (final cls in backup.classes) {
      await _putClass(cls);
    }
    for (final subj in backup.subjects) {
      await _putSubject(subj);
    }
    for (final teacher in backup.teachers) {
      await _putTeacher(teacher);
    }
    for (final sch in backup.savedSchedules) {
      await _putSchedule(sch);
    }

    await _putSetting('school_name', backup.schoolName.trim());
    await _putSetting('education_dept', backup.educationDept.trim());
    await _putSetting('principal_name', backup.principalName.trim());
    await _putSetting('activity_slots', backup.activitySlots.join('|'));
    await _savePinnedSlots(backup.pinnedSlots);
    await _putSetting(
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
  SchoolClass? findClass(String id) => _memClasses[id];
  Subject? findSubject(String id) => _memSubjects[id];
  Teacher? findTeacher(String id) => _memTeachers[id];
}
