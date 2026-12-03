import 'dart:math';

import '../models/schedule_entry.dart';
import '../models/school_class.dart';
import '../models/subject.dart';
import '../models/teacher.dart';

/// نتيجة عملية التوزيع التلقائي للجدول
class ScheduleGenerationResult {
  final bool success;
  final List<ScheduleEntry> entries;
  final String? errorMessage;
  final List<String> warnings;

  const ScheduleGenerationResult({
    required this.success,
    this.entries = const [],
    this.errorMessage,
    this.warnings = const [],
  });
}

class _SlotTarget {
  final String classId;
  final int dayIndex;
  final int periodIndex;

  const _SlotTarget(this.classId, this.dayIndex, this.periodIndex);
}

class _CandidateMove {
  final String subjectId;
  final String teacherId;
  final double score;

  const _CandidateMove(this.subjectId, this.teacherId, this.score);
}

class _MutableCell {
  final String classId;
  final int dayIndex;
  final int periodIndex;
  String subjectId;
  String teacherId;
  final bool isPinned;

  _MutableCell({
    required this.classId,
    required this.dayIndex,
    required this.periodIndex,
    required this.subjectId,
    required this.teacherId,
    required this.isPinned,
  });
}

class _EvalResult {
  final int hard;
  final int soft;
  final List<_SlotTarget> badPositions;

  const _EvalResult(this.hard, this.soft, this.badPositions);
}

class _PassConfig {
  final int maxConsec;
  final bool allowConsecSubj;
  final bool noRepeat;
  final List<String> warnings;

  const _PassConfig({
    required this.maxConsec,
    required this.allowConsecSubj,
    required this.noRepeat,
    this.warnings = const [],
  });
}

/// محرك توزيع الجدول المدرسي الصارم (هجين: التبديل الموضعي المحكوم + التتبع العكسي بالتحقق المبكر)
/// يلتزم بجميع القواعد:
/// 1. منع تعارض المعلم في نفس الحصة واليوم عبر الفصول
/// 2. احترام التثبيت اليدوي قبل التوزيع 100% وعدم تغييره
/// 3. احترام الحجب للمعلمين المنتدبين (يوم كامل أو حصص محددة) 100%
/// 4. التزام تام بربط المادة بالفصول في تكليفات كل معلم
/// 5. نشر حصص المعلم من أول اليوم لآخره وبنظام حصة شغال وحصة مرتاح وتجنب 3 متتالية
/// 6. توزيع نصاب المعلم بالتساوي على أيام الأسبوع المتاحة له
/// 7. منع تكرار (نفس المعلم + نفس الفصل + نفس رقم الحصة) في أيام مختلفة
/// 8. توزيع الحصة السابعة بالعدل بين المعلمين، ومنع الرياضيات من السابعة افتراضياً ما لم يُسمح بذلك
class ScheduleEngine {
  static const int _maxBacktrackSteps = 40000;

  static bool isMathSubject(Subject? subject) {
    if (subject == null) return false;
    final clean =
        subject.name.replaceAll(RegExp(r'[\u064B-\u065F\u0670]'), '').trim();
    return clean.contains('رياضيات');
  }

  static int _maxPeriodsWithConsecutive(List<bool> openFlags, int maxConsec) {
    int total = 0;
    int run = 0;
    for (int i = 0; i <= openFlags.length; i++) {
      final open = i < openFlags.length && openFlags[i];
      if (open) {
        run++;
      } else if (run > 0) {
        if (maxConsec <= 1) {
          total += (run + 1) ~/ 2;
        } else {
          total += run - (run ~/ (maxConsec + 1));
        }
        run = 0;
      }
    }
    return total;
  }

  static bool _canAttemptPass({
    required List<SchoolClass> classes,
    required List<Subject> subjects,
    required List<Teacher> teachers,
    required Map<String, Map<String, List<Teacher>>> eligibleMap,
    required bool allowMathInPeriod7,
    required int maxTeacherConsecutive,
    required bool noRepeatTeacherClassPeriod,
  }) {
    for (final teacher in teachers) {
      if (noRepeatTeacherClassPeriod) {
        for (final cls in classes) {
          int mandatoryInCls = 0;
          bool onlyMathInCls = true;
          for (final subj in subjects) {
            final c = subj.periodsForClass(cls.id);
            if (c <= 0) continue;
            final elig = eligibleMap[cls.id]?[subj.id] ?? const [];
            if (elig.length == 1 && elig.first.id == teacher.id) {
              mandatoryInCls += c;
              if (!isMathSubject(subj)) onlyMathInCls = false;
            }
          }
          if (mandatoryInCls > 0) {
            final maxClsPeriod = cls.periodsPerDay.isEmpty
                ? 0
                : cls.periodsPerDay.reduce(max);
            final usablePeriodIndices =
                (!allowMathInPeriod7 && onlyMathInCls && maxClsPeriod >= 7)
                    ? 6
                    : maxClsPeriod;
            if (mandatoryInCls > usablePeriodIndices) {
              return false;
            }
          }
        }
      }

      int mandatoryTotal = 0;
      bool onlyMathMandatory = true;
      final Set<String> mandatoryClassIds = {};
      for (final cls in classes) {
        for (final subj in subjects) {
          final c = subj.periodsForClass(cls.id);
          if (c <= 0) continue;
          final elig = eligibleMap[cls.id]?[subj.id] ?? const [];
          if (elig.length == 1 && elig.first.id == teacher.id) {
            mandatoryTotal += c;
            mandatoryClassIds.add(cls.id);
            if (!isMathSubject(subj)) onlyMathMandatory = false;
          }
        }
      }

      if (mandatoryTotal > 0) {
        int maxCap = 0;
        for (int d = 0; d < 5; d++) {
          int dayMax = 0;
          for (final cls in classes) {
            if (mandatoryClassIds.contains(cls.id)) {
              dayMax = max(dayMax, cls.periodsPerDay[d]);
            }
          }
          if (dayMax <= 0) continue;
          final openFlags = <bool>[];
          for (int p = 0; p < dayMax; p++) {
            final blocked = teacher.isSlotBlocked(d, p);
            final forbiddenMath7 =
                !allowMathInPeriod7 && onlyMathMandatory && p >= 6;
            openFlags.add(!blocked && !forbiddenMath7);
          }
          maxCap += _maxPeriodsWithConsecutive(openFlags, maxTeacherConsecutive);
        }
        if (mandatoryTotal > maxCap) {
          return false;
        }
      }
    }

    return true;
  }

  static ScheduleGenerationResult generate({
    required List<SchoolClass> classes,
    required List<Subject> subjects,
    required List<Teacher> teachers,
    List<PinnedSlot> pinnedSlots = const [],
    bool allowMathInPeriod7 = false,
  }) {
    // 1. التحقق الأساسي من وجود البيانات
    if (classes.isEmpty) {
      return const ScheduleGenerationResult(
        success: false,
        errorMessage: 'لا توجد فصول مسجلة. ابدأ بإضافة الفصول أولاً.',
      );
    }
    if (subjects.isEmpty) {
      return const ScheduleGenerationResult(
        success: false,
        errorMessage:
            'لا توجد مواد مسجلة. أضف المواد الدراسية وحدد حصصها لكل فصل.',
      );
    }
    if (teachers.isEmpty) {
      return const ScheduleGenerationResult(
        success: false,
        errorMessage:
            'لا يوجد معلمون مسجلون. أضف المعلمين وأسند لهم المواد والفصول.',
      );
    }

    final classMap = {for (final c in classes) c.id: c};
    final subjectMap = {for (final s in subjects) s.id: s};
    final teacherMap = {for (final t in teachers) t.id: t};

    // 2. التحقق من صحة وتعارض الحصص المثبتة يدوياً قبل بدء التوزيع
    final Set<String> pinnedCellKeys = {};
    final Map<String, String> pinnedTeacherTimeClass = {};
    final Map<String, Map<String, int>> pinnedCountPerClassSubj = {};

    for (final pin in pinnedSlots) {
      final cls = classMap[pin.classId];
      final subj = subjectMap[pin.subjectId];
      final teacher = teacherMap[pin.teacherId];

      if (cls == null || subj == null || teacher == null) {
        return const ScheduleGenerationResult(
          success: false,
          errorMessage:
              'توجد حصة مثبتة يدوياً تشير إلى فصل أو مادة أو معلم محذوف. راجع شاشة التثبيت اليدوي.',
        );
      }

      if (pin.dayIndex < 0 ||
          pin.dayIndex >= 5 ||
          pin.periodIndex < 0 ||
          pin.periodIndex >= cls.periodsPerDay[pin.dayIndex]) {
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'الحصة المثبتة في فصل «${cls.name}» (${SchoolClass.weekDays[pin.dayIndex]} - الحصة ${pin.periodIndex + 1}) خارج عدد حصص اليوم المحددة لهذا الفصل.',
        );
      }

      if (!teacher.teaches(subj.id, cls.id)) {
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'تعارض في التثبيت اليدوي: المعلم «${teacher.name}» غير مكلف بتدريس مادة «${subj.name}» في فصل «${cls.name}».',
        );
      }

      if (teacher.isSlotBlocked(pin.dayIndex, pin.periodIndex)) {
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'تعارض في التثبيت اليدوي: المعلم «${teacher.name}» محجوب يوم ${SchoolClass.weekDays[pin.dayIndex]} الحصة ${pin.periodIndex + 1} (قسم الحجب للمنتدبين).',
        );
      }

      final cellKey = '${pin.classId}|${pin.dayIndex}|${pin.periodIndex}';
      if (!pinnedCellKeys.add(cellKey)) {
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'تعارض في التثبيت اليدوي: توجد أكثر من حصة مثبتة في نفس الخانة لفصل «${cls.name}» يوم ${SchoolClass.weekDays[pin.dayIndex]} الحصة ${pin.periodIndex + 1}.',
        );
      }

      final tTimeKey = '${pin.teacherId}|${pin.dayIndex}|${pin.periodIndex}';
      if (pinnedTeacherTimeClass.containsKey(tTimeKey)) {
        final otherCls = classMap[pinnedTeacherTimeClass[tTimeKey]]?.name ?? '';
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'تعارض معلم في التثبيت اليدوي: المعلم «${teacher.name}» مثبت في فصلين مختلفين («$otherCls» و«${cls.name}») يوم ${SchoolClass.weekDays[pin.dayIndex]} الحصة ${pin.periodIndex + 1}.',
        );
      }
      pinnedTeacherTimeClass[tTimeKey] = pin.classId;

      final clsMap = pinnedCountPerClassSubj.putIfAbsent(cls.id, () => {});
      clsMap[subj.id] = (clsMap[subj.id] ?? 0) + 1;
      final maxAllowed = subj.periodsForClass(cls.id);
      if (clsMap[subj.id]! > maxAllowed) {
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'تجاوز نصاب المادة في التثبيت اليدوي: تم تثبيت ${clsMap[subj.id]} حصة لمادة «${subj.name}» في فصل «${cls.name}» بينما نصابها المحدد $maxAllowed حصة.',
        );
      }
    }

    // 3. التحقق من تطابق حصص المواد مع حصص الفصول لكل فصل
    for (final cls in classes) {
      final classWeekly = cls.totalWeeklyPeriods;
      if (classWeekly <= 0) {
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'الفصل «${cls.name}» لا يحتوي على أي حصص محددة خلال أيام الأسبوع.',
        );
      }

      int assignedSum = 0;
      for (final subj in subjects) {
        final count = subj.periodsForClass(cls.id);
        if (count < 0) {
          return ScheduleGenerationResult(
            success: false,
            errorMessage:
                'عدد حصص مادة «${subj.name}» في فصل «${cls.name}» لا يمكن أن يكون سالباً.',
          );
        }
        if (count > classWeekly) {
          return ScheduleGenerationResult(
            success: false,
            errorMessage:
                'مادة «${subj.name}» عدد حصصها في فصل «${cls.name}» ($count حصة) أكبر من إجمالي حصص الفصل ($classWeekly حصة).',
          );
        }
        assignedSum += count;
      }

      if (assignedSum > classWeekly) {
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'مجموع حصص المواد في فصل «${cls.name}» ($assignedSum حصة) أكبر من عدد حصص الفصل الأسبوعية ($classWeekly حصة).',
        );
      }
      if (assignedSum < classWeekly) {
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'مجموع حصص المواد في فصل «${cls.name}» ($assignedSum حصة) أقل من عدد حصص الفصل الأسبوعية ($classWeekly حصة). يجب أن يتطابق المجموع لتوزيع كل الحصص بدقة.',
        );
      }
    }

    // 4. التحقق من وجود معلم مكلف بتدريس كل (مادة + فصل) مطلوب حسب التكليفات
    final Map<String, Map<String, List<Teacher>>> eligibleMap = {};
    for (final cls in classes) {
      eligibleMap[cls.id] = {};
      for (final subj in subjects) {
        final requiredPeriods = subj.periodsForClass(cls.id);
        if (requiredPeriods <= 0) continue;

        final eligible =
            teachers.where((t) => t.teaches(subj.id, cls.id)).toList();

        if (eligible.isEmpty) {
          return ScheduleGenerationResult(
            success: false,
            errorMessage:
                'لا يوجد معلم مكلف بتدريس مادة «${subj.name}» في فصل «${cls.name}».',
          );
        }
        eligibleMap[cls.id]![subj.id] = eligible;
      }
    }

    // 5. فحص طاقة كل معلم الأسبوعية المتاحة (مع خصم أوقات الحجب للمنتدبين)
    for (final teacher in teachers) {
      final teacherClasses = teacher.allClassIds;
      final Set<String> availableTimeSlots = {};
      for (final cls in classes) {
        if (!teacherClasses.contains(cls.id)) continue;
        for (int day = 0; day < 5; day++) {
          final dayCount = cls.periodsPerDay[day];
          for (int p = 0; p < dayCount; p++) {
            if (!teacher.isSlotBlocked(day, p)) {
              availableTimeSlots.add('$day-$p');
            }
          }
        }
      }

      int mandatoryPeriods = 0;
      for (final cls in classes) {
        for (final subj in subjects) {
          final count = subj.periodsForClass(cls.id);
          if (count <= 0) continue;
          final eligible = eligibleMap[cls.id]?[subj.id] ?? [];
          if (eligible.length == 1 && eligible.first.id == teacher.id) {
            mandatoryPeriods += count;
          }
        }
      }

      if (mandatoryPeriods > availableTimeSlots.length) {
        return ScheduleGenerationResult(
          success: false,
          errorMessage:
              'المعلم «${teacher.name}» عنده حصص مطلوبة ($mandatoryPeriods حصة) أكثر من طاقته المتاحة بعد احتساب الحجب (${availableTimeSlots.length} حصة).',
        );
      }
    }

    // 6. فحص التزاحم اللحظي في كل (يوم، حصة) مع استبعاد المعلمين المحجوبين
    final int maxPeriodCount = classes.fold<int>(
      0,
      (m, c) =>
          max(m, c.periodsPerDay.isEmpty ? 0 : c.periodsPerDay.reduce(max)),
    );

    for (int day = 0; day < 5; day++) {
      for (int p = 0; p < maxPeriodCount; p++) {
        final activeClasses =
            classes.where((c) => p < c.periodsPerDay[day]).toList();
        if (activeClasses.isEmpty) continue;

        final activeClassIds = activeClasses.map((c) => c.id).toSet();
        final availableTeachersAtSlot = teachers
            .where((t) =>
                !t.isSlotBlocked(day, p) &&
                t.assignments.any(
                    (a) => a.classIds.any((cid) => activeClassIds.contains(cid))))
            .length;

        if (activeClasses.length > availableTeachersAtSlot) {
          return ScheduleGenerationResult(
            success: false,
            errorMessage:
                'في يوم ${SchoolClass.weekDays[day]} الحصة ${p + 1} يوجد ${activeClasses.length} فصول نشطة مقابل $availableTeachersAtSlot معلم متاح غير محجوب فقط، مما يسبب تعارضاً حتمياً.',
          );
        }
      }
    }

    // 7. حساب الحمل الأسبوعي وعدد الأيام المتاحة لكل معلم لموازنة الأيام
    final Map<String, double> expectedTeacherWeeklyLoad = {
      for (final t in teachers) t.id: 0.0,
    };
    final Map<String, int> teacherUnblockedDaysCount = {
      for (final t in teachers) t.id: 0,
    };

    for (final t in teachers) {
      int openDays = 0;
      for (int d = 0; d < 5; d++) {
        if (!t.isDayFullyBlocked(d)) {
          final hasClassOpen = classes.any((c) =>
              t.allClassIds.contains(c.id) &&
              List.generate(c.periodsPerDay[d], (p) => p)
                  .any((p) => !t.isSlotBlocked(d, p)));
          if (hasClassOpen) openDays++;
        }
      }
      teacherUnblockedDaysCount[t.id] = max(1, openDays);
    }

    for (final cls in classes) {
      for (final subj in subjects) {
        final count = subj.periodsForClass(cls.id);
        if (count <= 0) continue;
        final eligible = eligibleMap[cls.id]![subj.id]!;
        final share = count / eligible.length;
        for (final t in eligible) {
          expectedTeacherWeeklyLoad[t.id] =
              (expectedTeacherWeeklyLoad[t.id] ?? 0) + share;
        }
      }
    }

    // بناء قائمة الخانات غير المثبتة فقط
    final List<_SlotTarget> remainingSlots = [];
    for (final cls in classes) {
      for (int day = 0; day < 5; day++) {
        for (int p = 0; p < cls.periodsPerDay[day]; p++) {
          if (!pinnedCellKeys.contains('${cls.id}|$day|$p')) {
            remainingSlots.add(_SlotTarget(cls.id, day, p));
          }
        }
      }
    }

    const passes = [
      _PassConfig(
        maxConsec: 1,
        allowConsecSubj: false,
        noRepeat: true,
      ),
      _PassConfig(
        maxConsec: 2,
        allowConsecSubj: false,
        noRepeat: true,
      ),
      _PassConfig(
        maxConsec: 2,
        allowConsecSubj: true,
        noRepeat: true,
        warnings: [
          'تم توزيع الجدول مع السماح بتكرار بعض المواد لنفس الفصل لاستيفاء كافة القيود دون تعارض.',
        ],
      ),
      _PassConfig(
        maxConsec: 3,
        allowConsecSubj: true,
        noRepeat: false,
        warnings: [
          'نظراً لضيق الخانات المتاحة بعد الحجب أو التثبيت، اضطر المحرك لتخفيف قيد التتالي أو تكرار رقم الحصة في بعض الفصول لتفادي التعارض.',
        ],
      ),
    ];

    // المرحلة 1: التبديل الموضعي المحكوم السريع (Swap-Repair + Optimization)
    for (final pass in passes) {
      if (!_canAttemptPass(
        classes: classes,
        subjects: subjects,
        teachers: teachers,
        eligibleMap: eligibleMap,
        allowMathInPeriod7: allowMathInPeriod7,
        maxTeacherConsecutive: pass.maxConsec,
        noRepeatTeacherClassPeriod: pass.noRepeat,
      )) {
        continue;
      }

      final swapRes = _solveWithLocalSearch(
        classes: classes,
        subjects: subjects,
        subjectMap: subjectMap,
        teachers: teachers,
        eligibleMap: eligibleMap,
        pinnedSlots: pinnedSlots,
        pinnedCellKeys: pinnedCellKeys,
        expectedTeacherWeeklyLoad: expectedTeacherWeeklyLoad,
        teacherUnblockedDaysCount: teacherUnblockedDaysCount,
        allowMathInPeriod7: allowMathInPeriod7,
        maxTeacherConsecutive: pass.maxConsec,
        allowConsecutiveSubject: pass.allowConsecSubj,
        noRepeatTeacherClassPeriod: pass.noRepeat,
      );
      if (swapRes != null) {
        return ScheduleGenerationResult(
          success: true,
          entries: swapRes,
          warnings: pass.warnings,
        );
      }
    }

    // المرحلة 2: محرك التتبع العكسي بالتحقق المبكر للحالات المترابطة جداً
    for (final pass in passes) {
      if (!_canAttemptPass(
        classes: classes,
        subjects: subjects,
        teachers: teachers,
        eligibleMap: eligibleMap,
        allowMathInPeriod7: allowMathInPeriod7,
        maxTeacherConsecutive: pass.maxConsec,
        noRepeatTeacherClassPeriod: pass.noRepeat,
      )) {
        continue;
      }

      final res = _solve(
        classes: classes,
        subjects: subjects,
        subjectMap: subjectMap,
        teachers: teachers,
        eligibleMap: eligibleMap,
        expectedTeacherWeeklyLoad: expectedTeacherWeeklyLoad,
        teacherUnblockedDaysCount: teacherUnblockedDaysCount,
        pinnedSlots: pinnedSlots,
        remainingSlots: remainingSlots,
        allowMathInPeriod7: allowMathInPeriod7,
        maxTeacherConsecutive: pass.maxConsec,
        allowConsecutiveSubject: pass.allowConsecSubj,
        noRepeatTeacherClassPeriod: pass.noRepeat,
      );
      if (res != null) {
        return ScheduleGenerationResult(
          success: true,
          entries: res,
          warnings: pass.warnings,
        );
      }
    }

    return ScheduleGenerationResult(
      success: false,
      errorMessage: _diagnoseFailure(
        classes: classes,
        subjects: subjects,
        teachers: teachers,
        eligibleMap: eligibleMap,
        allowMathInPeriod7: allowMathInPeriod7,
      ),
    );
  }

  static List<ScheduleEntry>? _solveWithLocalSearch({
    required List<SchoolClass> classes,
    required List<Subject> subjects,
    required Map<String, Subject> subjectMap,
    required List<Teacher> teachers,
    required Map<String, Map<String, List<Teacher>>> eligibleMap,
    required List<PinnedSlot> pinnedSlots,
    required Set<String> pinnedCellKeys,
    required Map<String, double> expectedTeacherWeeklyLoad,
    required Map<String, int> teacherUnblockedDaysCount,
    required bool allowMathInPeriod7,
    required int maxTeacherConsecutive,
    required bool allowConsecutiveSubject,
    required bool noRepeatTeacherClassPeriod,
  }) {
    final teacherMap = {for (final t in teachers) t.id: t};
    final int maxPeriodsAcrossSchool = classes.fold<int>(
      1,
      (m, c) =>
          max(m, c.periodsPerDay.isEmpty ? 1 : c.periodsPerDay.reduce(max)),
    );
    final double halfDay = maxPeriodsAcrossSchool / 2.0;

    final teachersEligibleForP7 = teachers.where((t) {
      final tClasses = t.allClassIds;
      return classes.any((c) =>
          tClasses.contains(c.id) &&
          List.generate(5, (d) => d).any(
              (d) => c.periodsPerDay[d] >= 7 && !t.isSlotBlocked(d, 6)));
    }).toList();

    final rand = Random(133791);

    for (int attempt = 0; attempt < 4; attempt++) {
      final Map<String, List<List<_MutableCell>>> classGrids = {};
      final Map<String, List<_SlotTarget>> freePositionsByClass = {};

      for (final cls in classes) {
        final Map<String, int> remSubj = {};
        for (final s in subjects) {
          final cnt = s.periodsForClass(cls.id);
          if (cnt > 0) remSubj[s.id] = cnt;
        }

        final grid = List.generate(
          5,
          (d) => List.generate(
            cls.periodsPerDay[d],
            (p) => _MutableCell(
              classId: cls.id,
              dayIndex: d,
              periodIndex: p,
              subjectId: '',
              teacherId: '',
              isPinned: false,
            ),
          ),
        );

        for (final pin in pinnedSlots) {
          if (pin.classId != cls.id) continue;
          grid[pin.dayIndex][pin.periodIndex] = _MutableCell(
            classId: cls.id,
            dayIndex: pin.dayIndex,
            periodIndex: pin.periodIndex,
            subjectId: pin.subjectId,
            teacherId: pin.teacherId,
            isPinned: true,
          );
          remSubj[pin.subjectId] = (remSubj[pin.subjectId] ?? 0) - 1;
        }

        final pool = <MapEntry<String, String>>[];
        for (final e in remSubj.entries) {
          if (e.value <= 0) continue;
          final elig = eligibleMap[cls.id]![e.key]!;
          final defaultT = elig[(attempt + pool.length) % elig.length];
          for (int k = 0; k < e.value; k++) {
            final chosen = (elig.length > 1 && attempt > 0)
                ? elig[(k + attempt) % elig.length]
                : defaultT;
            pool.add(MapEntry(e.key, chosen.id));
          }
        }
        pool.shuffle(rand);

        final freePos = <_SlotTarget>[];
        int pIdx = 0;
        for (int d = 0; d < 5; d++) {
          for (int p = 0; p < cls.periodsPerDay[d]; p++) {
            if (pinnedCellKeys.contains('${cls.id}|$d|$p')) continue;
            final item = pool[pIdx++];
            grid[d][p] = _MutableCell(
              classId: cls.id,
              dayIndex: d,
              periodIndex: p,
              subjectId: item.key,
              teacherId: item.value,
              isPinned: false,
            );
            freePos.add(_SlotTarget(cls.id, d, p));
          }
        }

        classGrids[cls.id] = grid;
        freePositionsByClass[cls.id] = freePos;
      }

      _EvalResult evaluate() {
        int hard = 0;
        int soft = 0;
        final badPositions = <_SlotTarget>[];

        final Map<String, Map<String, List<_MutableCell>>> timeTeacherCells =
            {};
        final Map<String, List<List<_MutableCell>>> teacherDayCells = {
          for (final t in teachers) t.id: List.generate(5, (_) => []),
        };
        final Map<String, int> teacherP7 = {for (final t in teachers) t.id: 0};
        final Map<String, Map<String, Map<int, List<_MutableCell>>>> tcpCells =
            {for (final t in teachers) t.id: {}};

        for (final cls in classes) {
          final grid = classGrids[cls.id]!;
          final Map<String, Set<String>> distinctTeachersPerSubj = {};

          for (int d = 0; d < 5; d++) {
            final Map<String, int> subjDayCount = {};
            final row = grid[d];
            for (int p = 0; p < row.length; p++) {
              final cell = row[p];
              final subj = subjectMap[cell.subjectId];
              final teacher = teacherMap[cell.teacherId]!;

              if (teacher.isSlotBlocked(d, p)) {
                hard += 10000;
                if (!cell.isPinned) badPositions.add(_SlotTarget(cls.id, d, p));
              }

              if (isMathSubject(subj) && p >= 6) {
                if (!allowMathInPeriod7 && !cell.isPinned) {
                  hard += 10000;
                  badPositions.add(_SlotTarget(cls.id, d, p));
                } else if (allowMathInPeriod7 && !cell.isPinned) {
                  soft += 500;
                }
              }

              final tk = '$d-$p';
              final tMap = timeTeacherCells.putIfAbsent(tk, () => {});
              final tArr = tMap.putIfAbsent(cell.teacherId, () => []);
              tArr.add(cell);
              if (tArr.length > 1) {
                hard += 10000;
                for (final x in tArr) {
                  if (!x.isPinned) {
                    badPositions
                        .add(_SlotTarget(x.classId, x.dayIndex, x.periodIndex));
                  }
                }
              }

              final tClsMap =
                  tcpCells[cell.teacherId]!.putIfAbsent(cls.id, () => {});
              final pArr = tClsMap.putIfAbsent(p, () => []);
              pArr.add(cell);
              if (pArr.length > 1) {
                if (noRepeatTeacherClassPeriod) {
                  hard += 2500;
                  for (final x in pArr) {
                    if (!x.isPinned) {
                      badPositions.add(
                          _SlotTarget(x.classId, x.dayIndex, x.periodIndex));
                    }
                  }
                } else {
                  soft += 1500;
                }
              }

              teacherDayCells[cell.teacherId]![d].add(cell);
              if (p >= 6) {
                teacherP7[cell.teacherId] =
                    (teacherP7[cell.teacherId] ?? 0) + 1;
              }

              if (p > 0 && row[p - 1].subjectId == cell.subjectId) {
                if (!allowConsecutiveSubject) {
                  hard += 700;
                  if (!cell.isPinned) {
                    badPositions.add(_SlotTarget(cls.id, d, p));
                  }
                  if (!row[p - 1].isPinned) {
                    badPositions.add(_SlotTarget(cls.id, d, p - 1));
                  }
                } else {
                  soft += 120;
                }
              }

              subjDayCount[cell.subjectId] =
                  (subjDayCount[cell.subjectId] ?? 0) + 1;
              if (subjDayCount[cell.subjectId]! > 1) {
                soft += 35;
              }

              distinctTeachersPerSubj
                  .putIfAbsent(cell.subjectId, () => {})
                  .add(cell.teacherId);
            }
          }

          for (final tSet in distinctTeachersPerSubj.values) {
            if (tSet.length > 1) soft += (tSet.length - 1) * 15;
          }
        }

        for (final t in teachers) {
          final openDays = teacherUnblockedDaysCount[t.id] ?? 5;
          final target = (expectedTeacherWeeklyLoad[t.id] ?? 0) / openDays;

          for (int d = 0; d < 5; d++) {
            final ps = teacherDayCells[t.id]![d];
            final load = ps.length;
            if (!t.isDayFullyBlocked(d)) {
              final diff = load - target;
              soft += (diff * diff * 45).round();
            }
            if (load == 0) continue;
            ps.sort((a, b) => a.periodIndex.compareTo(b.periodIndex));

            int early = 0;
            int late = 0;
            for (final item in ps) {
              if (item.periodIndex < halfDay) {
                early++;
              } else {
                late++;
              }
            }
            if (load >= 2) {
              soft += (early - late).abs() * 28;
            }

            int runStart = 0;
            for (int i = 1; i <= ps.length; i++) {
              if (i < ps.length &&
                  ps[i].periodIndex == ps[i - 1].periodIndex + 1) {
                continue;
              }
              final run = i - runStart;
              if (run > maxTeacherConsecutive) {
                hard += (run - maxTeacherConsecutive) * 1800;
                for (int r = runStart; r < i; r++) {
                  if (!ps[r].isPinned) {
                    badPositions.add(_SlotTarget(
                      ps[r].classId,
                      ps[r].dayIndex,
                      ps[r].periodIndex,
                    ));
                  }
                }
              } else if (run == 2) {
                soft += 45;
              }
              runStart = i;
            }
          }
        }

        if (teachersEligibleForP7.length > 1) {
          int minP7 = 1 << 30;
          int maxP7 = 0;
          for (final t in teachersEligibleForP7) {
            final c = teacherP7[t.id] ?? 0;
            if (c < minP7) minP7 = c;
            if (c > maxP7) maxP7 = c;
            soft += c * c * 40;
          }
          soft += (maxP7 - minP7) * 180;
        }

        return _EvalResult(hard, soft, badPositions);
      }

      List<ScheduleEntry> snapshot() {
        final result = <ScheduleEntry>[];
        for (final cls in classes) {
          final grid = classGrids[cls.id]!;
          for (int d = 0; d < 5; d++) {
            for (int p = 0; p < cls.periodsPerDay[d]; p++) {
              final cell = grid[d][p];
              result.add(ScheduleEntry(
                classId: cls.id,
                dayIndex: d,
                periodIndex: p,
                subjectId: cell.subjectId,
                teacherId: cell.teacherId,
              ));
            }
          }
        }
        return result;
      }

      var current = evaluate();
      int bestHard = current.hard;
      int bestSoft = current.soft;
      List<ScheduleEntry>? bestSnapshot = bestHard == 0 ? snapshot() : null;
      int polishAfterZero = 0;

      final multiTeacherSlots = <_SlotTarget>[];
      for (final cls in classes) {
        for (final pos in freePositionsByClass[cls.id]!) {
          final cell = classGrids[cls.id]![pos.dayIndex][pos.periodIndex];
          if ((eligibleMap[cls.id]![cell.subjectId]?.length ?? 0) > 1) {
            multiTeacherSlots.add(pos);
          }
        }
      }

      final activeClasses = classes
          .where((c) => freePositionsByClass[c.id]!.length >= 2)
          .toList();
      if (activeClasses.isEmpty) {
        if (bestSnapshot != null) return bestSnapshot;
        continue;
      }

      const int totalIterations = 9000;
      for (int iter = 0; iter < totalIterations; iter++) {
        if (bestHard == 0) {
          polishAfterZero++;
          if (polishAfterZero >= 1200) break;
        }

        final temp = max(1.0, 120.0 * (1.0 - iter / totalIterations));

        if (multiTeacherSlots.isNotEmpty && rand.nextDouble() < 0.1) {
          final target =
              multiTeacherSlots[rand.nextInt(multiTeacherSlots.length)];
          final cell = classGrids[target.classId]![target.dayIndex]
              [target.periodIndex];
          final elig = eligibleMap[target.classId]![cell.subjectId]!;
          final oldTeacher = cell.teacherId;
          final cand = elig[rand.nextInt(elig.length)].id;
          if (cand != oldTeacher) {
            cell.teacherId = cand;
            final nextEval = evaluate();
            final delta = (nextEval.hard - current.hard) * 50 +
                (nextEval.soft - current.soft);
            if (delta <= 0 ||
                (nextEval.hard <= current.hard &&
                    rand.nextDouble() < exp(-delta / temp))) {
              current = nextEval;
              if (current.hard == 0 &&
                  (bestHard > 0 || current.soft < bestSoft)) {
                bestHard = 0;
                bestSoft = current.soft;
                bestSnapshot = snapshot();
              }
            } else {
              cell.teacherId = oldTeacher;
            }
          }
          continue;
        }

        String clsId;
        int d1;
        int p1;

        if (current.badPositions.isNotEmpty && rand.nextDouble() < 0.8) {
          final bp =
              current.badPositions[rand.nextInt(current.badPositions.length)];
          if (freePositionsByClass[bp.classId]!.length < 2) continue;
          clsId = bp.classId;
          d1 = bp.dayIndex;
          p1 = bp.periodIndex;
        } else {
          final cls = activeClasses[rand.nextInt(activeClasses.length)];
          clsId = cls.id;
          final freePos = freePositionsByClass[clsId]!;
          final pos1 = freePos[rand.nextInt(freePos.length)];
          d1 = pos1.dayIndex;
          p1 = pos1.periodIndex;
        }

        final freePos = freePositionsByClass[clsId]!;
        var pos2 = freePos[rand.nextInt(freePos.length)];
        if (pos2.dayIndex == d1 && pos2.periodIndex == p1) {
          final nextIdx = (freePos.indexOf(pos2) + 1) % freePos.length;
          pos2 = freePos[nextIdx];
          if (pos2.dayIndex == d1 && pos2.periodIndex == p1) continue;
        }

        final grid = classGrids[clsId]!;
        final cell1 = grid[d1][p1];
        final cell2 = grid[pos2.dayIndex][pos2.periodIndex];
        if (cell1.isPinned || cell2.isPinned) continue;

        final tmpSubj = cell1.subjectId;
        final tmpTeach = cell1.teacherId;
        cell1.subjectId = cell2.subjectId;
        cell1.teacherId = cell2.teacherId;
        cell2.subjectId = tmpSubj;
        cell2.teacherId = tmpTeach;

        final nextEval = evaluate();
        final delta =
            (nextEval.hard - current.hard) * 50 + (nextEval.soft - current.soft);

        if (delta <= 0 ||
            (nextEval.hard <= current.hard + 700 &&
                rand.nextDouble() < exp(-delta / temp))) {
          current = nextEval;
          if (current.hard == 0 && (bestHard > 0 || current.soft < bestSoft)) {
            bestHard = 0;
            bestSoft = current.soft;
            bestSnapshot = snapshot();
          }
        } else {
          cell2.subjectId = cell1.subjectId;
          cell2.teacherId = cell1.teacherId;
          cell1.subjectId = tmpSubj;
          cell1.teacherId = tmpTeach;
        }
      }

      if (bestSnapshot != null) {
        return bestSnapshot;
      }
    }

    return null;
  }

  static int _consecutiveRunLength(Set<int> dayPeriods, int candidatePeriod) {
    int count = 1;
    int p = candidatePeriod - 1;
    while (dayPeriods.contains(p)) {
      count++;
      p--;
    }
    p = candidatePeriod + 1;
    while (dayPeriods.contains(p)) {
      count++;
      p++;
    }
    return count;
  }

  static List<ScheduleEntry>? _solve({
    required List<SchoolClass> classes,
    required List<Subject> subjects,
    required Map<String, Subject> subjectMap,
    required List<Teacher> teachers,
    required Map<String, Map<String, List<Teacher>>> eligibleMap,
    required Map<String, double> expectedTeacherWeeklyLoad,
    required Map<String, int> teacherUnblockedDaysCount,
    required List<PinnedSlot> pinnedSlots,
    required List<_SlotTarget> remainingSlots,
    required bool allowMathInPeriod7,
    required int maxTeacherConsecutive,
    required bool allowConsecutiveSubject,
    required bool noRepeatTeacherClassPeriod,
  }) {
    final Map<String, Map<String, int>> remaining = {};
    for (final cls in classes) {
      remaining[cls.id] = {};
      for (final subj in subjects) {
        final count = subj.periodsForClass(cls.id);
        if (count > 0) {
          remaining[cls.id]![subj.id] = count;
        }
      }
    }

    final Map<String, Map<int, Map<int, ScheduleEntry?>>> grid = {};
    for (final cls in classes) {
      grid[cls.id] = {};
      for (int d = 0; d < 5; d++) {
        grid[cls.id]![d] = {};
        for (int p = 0; p < cls.periodsPerDay[d]; p++) {
          grid[cls.id]![d]![p] = null;
        }
      }
    }

    final Map<String, Set<String>> teacherBusyAtTime = {};
    final Map<String, List<int>> teacherDailyLoad = {
      for (final t in teachers) t.id: List<int>.filled(5, 0),
    };
    final Map<String, List<Set<int>>> teacherDayPeriods = {
      for (final t in teachers) t.id: List.generate(5, (_) => <int>{}),
    };
    final Map<String, Map<String, Map<int, int>>> teacherClassPeriodCount = {
      for (final t in teachers) t.id: {},
    };
    final Map<String, int> teacherPeriod7Count = {
      for (final t in teachers) t.id: 0,
    };
    final Map<String, List<Map<String, int>>> classDaySubjectCount = {
      for (final cls in classes)
        cls.id: List.generate(5, (_) => <String, int>{}),
    };
    final Map<String, Map<String, String>> preferredTeacher = {
      for (final cls in classes) cls.id: {},
    };

    for (final pin in pinnedSlots) {
      final entry = ScheduleEntry(
        classId: pin.classId,
        dayIndex: pin.dayIndex,
        periodIndex: pin.periodIndex,
        subjectId: pin.subjectId,
        teacherId: pin.teacherId,
      );
      grid[pin.classId]![pin.dayIndex]![pin.periodIndex] = entry;
      remaining[pin.classId]![pin.subjectId] =
          (remaining[pin.classId]![pin.subjectId] ?? 0) - 1;

      final timeKey = '${pin.dayIndex}-${pin.periodIndex}';
      teacherBusyAtTime.putIfAbsent(timeKey, () => <String>{}).add(pin.teacherId);
      teacherDailyLoad[pin.teacherId]![pin.dayIndex]++;
      teacherDayPeriods[pin.teacherId]![pin.dayIndex].add(pin.periodIndex);
      final clsPeriodMap =
          teacherClassPeriodCount[pin.teacherId]!.putIfAbsent(pin.classId, () => {});
      clsPeriodMap[pin.periodIndex] = (clsPeriodMap[pin.periodIndex] ?? 0) + 1;
      if (pin.periodIndex >= 6) {
        teacherPeriod7Count[pin.teacherId] =
            (teacherPeriod7Count[pin.teacherId] ?? 0) + 1;
      }
      classDaySubjectCount[pin.classId]![pin.dayIndex][pin.subjectId] =
          (classDaySubjectCount[pin.classId]![pin.dayIndex][pin.subjectId] ?? 0) +
              1;
      preferredTeacher[pin.classId]![pin.subjectId] = pin.teacherId;
    }

    final int maxPeriodsAcrossSchool = classes.fold<int>(
      1,
      (m, c) =>
          max(m, c.periodsPerDay.isEmpty ? 1 : c.periodsPerDay.reduce(max)),
    );

    int steps = 0;
    final List<_SlotTarget> unassigned = List<_SlotTarget>.from(remainingSlots);

    List<_CandidateMove> getCandidates(_SlotTarget slot) {
      final clsRem = remaining[slot.classId]!;
      final timeKey = '${slot.dayIndex}-${slot.periodIndex}';
      final busyTeachers = teacherBusyAtTime[timeKey] ?? const <String>{};

      final prevEntry = slot.periodIndex > 0
          ? grid[slot.classId]![slot.dayIndex]![slot.periodIndex - 1]
          : null;
      final nextEntry =
          grid[slot.classId]![slot.dayIndex]![slot.periodIndex + 1];

      final moves = <_CandidateMove>[];

      for (final entry in clsRem.entries) {
        if (entry.value <= 0) continue;
        final subjId = entry.key;
        final subj = subjectMap[subjId];

        final isMath = isMathSubject(subj);
        if (!allowMathInPeriod7 && isMath && slot.periodIndex >= 6) {
          continue;
        }

        if (!allowConsecutiveSubject) {
          if (prevEntry != null && prevEntry.subjectId == subjId) continue;
          if (nextEntry != null && nextEntry.subjectId == subjId) continue;
        }

        final eligible = eligibleMap[slot.classId]![subjId] ?? const [];
        for (final teacher in eligible) {
          if (busyTeachers.contains(teacher.id)) continue;
          if (teacher.isSlotBlocked(slot.dayIndex, slot.periodIndex)) continue;

          final usedPeriodCount = teacherClassPeriodCount[teacher.id]![slot.classId]
                  ?[slot.periodIndex] ??
              0;
          if (noRepeatTeacherClassPeriod && usedPeriodCount > 0) {
            continue;
          }

          final dayPeriods = teacherDayPeriods[teacher.id]![slot.dayIndex];
          final consecLen = _consecutiveRunLength(dayPeriods, slot.periodIndex);
          if (consecLen > maxTeacherConsecutive) {
            continue;
          }

          double score = 0;

          final currentDayLoad = teacherDailyLoad[teacher.id]![slot.dayIndex];
          final openDays = teacherUnblockedDaysCount[teacher.id] ?? 5;
          final targetPerDay =
              (expectedTeacherWeeklyLoad[teacher.id] ?? 0) / openDays;
          score += (currentDayLoad - targetPerDay) * 28.0;
          score += currentDayLoad * 10.0;
          if (currentDayLoad >= targetPerDay.ceil() && targetPerDay > 0) {
            score += 75.0;
          }

          if (consecLen == 2) {
            score += 140.0;
          } else if (consecLen >= 3) {
            score += 900.0;
          }
          if ((dayPeriods.contains(slot.periodIndex - 2) &&
                  !dayPeriods.contains(slot.periodIndex - 1)) ||
              (dayPeriods.contains(slot.periodIndex + 2) &&
                  !dayPeriods.contains(slot.periodIndex + 1))) {
            score -= 18.0;
          }
          final halfDay = maxPeriodsAcrossSchool / 2.0;
          final earlyCount = dayPeriods.where((p) => p < halfDay).length;
          final lateCount = dayPeriods.where((p) => p >= halfDay).length;
          if (slot.periodIndex < halfDay && earlyCount > lateCount) {
            score += (earlyCount - lateCount) * 20.0;
          } else if (slot.periodIndex >= halfDay && lateCount > earlyCount) {
            score += (lateCount - earlyCount) * 20.0;
          }

          if (slot.periodIndex >= 6) {
            final p7Count = teacherPeriod7Count[teacher.id] ?? 0;
            score += p7Count * 240.0;
            if (allowMathInPeriod7 && isMath) {
              score += 800.0;
            }
          }

          if (usedPeriodCount > 0) {
            score += usedPeriodCount * 5000.0;
          }

          final subjTodayCount =
              classDaySubjectCount[slot.classId]![slot.dayIndex][subjId] ?? 0;
          score += subjTodayCount * 28.0;
          if (prevEntry != null && prevEntry.subjectId == subjId) {
            score += 70.0;
          }
          if (nextEntry != null && nextEntry.subjectId == subjId) {
            score += 70.0;
          }

          final pref = preferredTeacher[slot.classId]![subjId];
          if (pref != null && pref != teacher.id) {
            score += 6.0;
          }

          score -= entry.value * 1.5;

          moves.add(_CandidateMove(subjId, teacher.id, score));
        }
      }

      moves.sort((a, b) => a.score.compareTo(b.score));
      return moves;
    }

    bool backtrack() {
      if (unassigned.isEmpty) {
        return true;
      }
      steps++;
      if (steps > _maxBacktrackSteps) {
        return false;
      }

      int bestIdx = -1;
      List<_CandidateMove>? bestMoves;
      final Map<String, Map<String, int>> legalSlotsPerClassSubj = {};

      for (int i = 0; i < unassigned.length; i++) {
        final u = unassigned[i];
        final candidates = getCandidates(u);
        if (candidates.isEmpty) {
          return false;
        }
        final clsCounts = legalSlotsPerClassSubj.putIfAbsent(u.classId, () => {});
        final seenSubj = <String>{};
        for (final m in candidates) {
          if (seenSubj.add(m.subjectId)) {
            clsCounts[m.subjectId] = (clsCounts[m.subjectId] ?? 0) + 1;
          }
        }
        if (bestMoves == null || candidates.length < bestMoves.length) {
          bestMoves = candidates;
          bestIdx = i;
        }
      }

      for (final cls in classes) {
        final clsRem = remaining[cls.id]!;
        final clsAvail = legalSlotsPerClassSubj[cls.id];
        for (final entry in clsRem.entries) {
          if (entry.value > 0 && (clsAvail?[entry.key] ?? 0) < entry.value) {
            return false;
          }
        }
      }

      final slot = unassigned.removeAt(bestIdx);
      final timeKey = '${slot.dayIndex}-${slot.periodIndex}';
      final busySet = teacherBusyAtTime.putIfAbsent(timeKey, () => <String>{});

      for (final move in bestMoves!) {
        final hadPref =
            preferredTeacher[slot.classId]!.containsKey(move.subjectId);
        final prevPref = preferredTeacher[slot.classId]![move.subjectId];

        final entry = ScheduleEntry(
          classId: slot.classId,
          dayIndex: slot.dayIndex,
          periodIndex: slot.periodIndex,
          subjectId: move.subjectId,
          teacherId: move.teacherId,
        );

        grid[slot.classId]![slot.dayIndex]![slot.periodIndex] = entry;
        remaining[slot.classId]![move.subjectId] =
            remaining[slot.classId]![move.subjectId]! - 1;
        busySet.add(move.teacherId);
        teacherDailyLoad[move.teacherId]![slot.dayIndex]++;
        teacherDayPeriods[move.teacherId]![slot.dayIndex].add(slot.periodIndex);
        final clsPMap = teacherClassPeriodCount[move.teacherId]!
            .putIfAbsent(slot.classId, () => {});
        clsPMap[slot.periodIndex] = (clsPMap[slot.periodIndex] ?? 0) + 1;
        if (slot.periodIndex >= 6) {
          teacherPeriod7Count[move.teacherId] =
              (teacherPeriod7Count[move.teacherId] ?? 0) + 1;
        }
        classDaySubjectCount[slot.classId]![slot.dayIndex][move.subjectId] =
            (classDaySubjectCount[slot.classId]![slot.dayIndex][move.subjectId] ??
                    0) +
                1;
        if (!hadPref) {
          preferredTeacher[slot.classId]![move.subjectId] = move.teacherId;
        }

        if (backtrack()) {
          return true;
        }

        grid[slot.classId]![slot.dayIndex]![slot.periodIndex] = null;
        remaining[slot.classId]![move.subjectId] =
            remaining[slot.classId]![move.subjectId]! + 1;
        busySet.remove(move.teacherId);
        teacherDailyLoad[move.teacherId]![slot.dayIndex]--;
        teacherDayPeriods[move.teacherId]![slot.dayIndex]
            .remove(slot.periodIndex);
        clsPMap[slot.periodIndex] = (clsPMap[slot.periodIndex] ?? 1) - 1;
        if (slot.periodIndex >= 6) {
          teacherPeriod7Count[move.teacherId] =
              (teacherPeriod7Count[move.teacherId] ?? 1) - 1;
        }
        classDaySubjectCount[slot.classId]![slot.dayIndex][move.subjectId] =
            classDaySubjectCount[slot.classId]![slot.dayIndex]
                    [move.subjectId]! -
                1;
        if (!hadPref) {
          preferredTeacher[slot.classId]!.remove(move.subjectId);
        } else if (prevPref != null) {
          preferredTeacher[slot.classId]![move.subjectId] = prevPref;
        }
      }

      unassigned.insert(bestIdx, slot);
      return false;
    }

    final ok = backtrack();
    if (!ok) return null;

    final result = <ScheduleEntry>[];
    for (final cls in classes) {
      for (int d = 0; d < 5; d++) {
        for (int p = 0; p < cls.periodsPerDay[d]; p++) {
          final e = grid[cls.id]![d]![p];
          if (e != null) {
            result.add(e);
          }
        }
      }
    }
    return result;
  }

  static String _diagnoseFailure({
    required List<SchoolClass> classes,
    required List<Subject> subjects,
    required List<Teacher> teachers,
    required Map<String, Map<String, List<Teacher>>> eligibleMap,
    required bool allowMathInPeriod7,
  }) {
    if (!allowMathInPeriod7) {
      final hasPeriod7 =
          classes.any((c) => c.periodsPerDay.any((count) => count >= 7));
      final hasMath = subjects.any(isMathSubject);
      if (hasPeriod7 && hasMath) {
        return 'تعذر إكمال التوزيع بدون تعارض مع منع الرياضيات من الحصة السابعة وبقية القيود (الحجب والتثبيت وعدم تكرار رقم الحصة للفصل). يمكنك تفعيل خيار «السماح بالرياضيات في السابعة» أو مراجعة التثبيت والحجب.';
      }
    }

    for (final teacher in teachers) {
      final teacherClasses = teacher.allClassIds;
      int exclusivePeriods = 0;
      for (final cls in classes) {
        if (!teacherClasses.contains(cls.id)) continue;
        for (final subj in subjects) {
          if (!teacher.teaches(subj.id, cls.id)) continue;
          final c = subj.periodsForClass(cls.id);
          if (c <= 0) continue;
          final elig = eligibleMap[cls.id]?[subj.id] ?? [];
          if (elig.length == 1 && elig.first.id == teacher.id) {
            exclusivePeriods += c;
          }
        }
      }
      final maxTeacherSlots = <String>{};
      for (final cls in classes) {
        if (!teacherClasses.contains(cls.id)) continue;
        for (int d = 0; d < 5; d++) {
          for (int p = 0; p < cls.periodsPerDay[d]; p++) {
            if (!teacher.isSlotBlocked(d, p)) {
              maxTeacherSlots.add('$d-$p');
            }
          }
        }
      }
      if (exclusivePeriods > 0 && exclusivePeriods > maxTeacherSlots.length) {
        return 'المعلم «${teacher.name}» عنده $exclusivePeriods حصة إلزامية مقابل ${maxTeacherSlots.length} خانة متاحة بعد الحجب.';
      }
    }

    return 'تعذر إيجاد توزيع خالٍ من التعارضات بالقيود الحالية (التثبيت، الحجب، عدم تكرار رقم الحصة للفصل). راجع التثبيت اليدوي أو حجب المنتدبين أو أضف معلمين مؤهلين.';
  }
}
