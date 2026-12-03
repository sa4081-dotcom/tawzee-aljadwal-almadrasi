import {
  PinnedSlot,
  ScheduleEntry,
  ScheduleGenerationResult,
  SchoolClass,
  Subject,
  Teacher,
  WEEK_DAYS,
  getClassWeeklyTotal,
  getTeacherClassIds,
  isTeacherDayBlocked,
  isTeacherSlotBlocked,
  teacherTeaches,
} from '../types/school';

interface SlotTarget {
  classId: string;
  dayIndex: number;
  periodIndex: number;
}

interface CandidateMove {
  subjectId: string;
  teacherId: string;
  score: number;
}

export interface ScheduleOptions {
  pinnedSlots?: PinnedSlot[];
  allowMathInPeriod7?: boolean;
}

const MAX_BACKTRACK_STEPS = 40000;

export function isMathSubject(subject?: Subject): boolean {
  if (!subject) return false;
  const clean = subject.name.replace(/[\u064B-\u065F\u0670]/g, '').trim();
  return clean.includes('رياضيات');
}

function consecutiveRunLength(
  dayPeriods: Set<number>,
  candidatePeriod: number
): number {
  let count = 1;
  let p = candidatePeriod - 1;
  while (dayPeriods.has(p)) {
    count++;
    p--;
  }
  p = candidatePeriod + 1;
  while (dayPeriods.has(p)) {
    count++;
    p++;
  }
  return count;
}

function maxPeriodsWithConsecutive(
  openFlags: boolean[],
  maxConsec: number
): number {
  let total = 0;
  let run = 0;
  for (let i = 0; i <= openFlags.length; i++) {
    const open = i < openFlags.length && openFlags[i];
    if (open) {
      run++;
    } else if (run > 0) {
      if (maxConsec <= 1) {
        total += Math.ceil(run / 2);
      } else {
        total += run - Math.floor(run / (maxConsec + 1));
      }
      run = 0;
    }
  }
  return total;
}

function canAttemptPass(params: {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  eligibleMap: Record<string, Record<string, Teacher[]>>;
  allowMathInPeriod7: boolean;
  maxTeacherConsecutive: number;
  noRepeatTeacherClassPeriod: boolean;
}): boolean {
  const {
    classes,
    subjects,
    teachers,
    eligibleMap,
    allowMathInPeriod7,
    maxTeacherConsecutive,
    noRepeatTeacherClassPeriod,
  } = params;

  for (const teacher of teachers) {
    if (noRepeatTeacherClassPeriod) {
      for (const cls of classes) {
        let mandatoryInCls = 0;
        let onlyMathInCls = true;
        for (const subj of subjects) {
          const c = subj.periodsPerClass[cls.id] ?? 0;
          if (c <= 0) continue;
          const elig = eligibleMap[cls.id]?.[subj.id] ?? [];
          if (elig.length === 1 && elig[0].id === teacher.id) {
            mandatoryInCls += c;
            if (!isMathSubject(subj)) onlyMathInCls = false;
          }
        }
        if (mandatoryInCls > 0) {
          const maxClsPeriod = Math.max(0, ...cls.periodsPerDay);
          const usablePeriodIndices =
            !allowMathInPeriod7 && onlyMathInCls && maxClsPeriod >= 7
              ? 6
              : maxClsPeriod;
          if (mandatoryInCls > usablePeriodIndices) {
            return false;
          }
        }
      }
    }

    let mandatoryTotal = 0;
    let onlyMathMandatory = true;
    const mandatoryClassIds = new Set<string>();
    for (const cls of classes) {
      for (const subj of subjects) {
        const c = subj.periodsPerClass[cls.id] ?? 0;
        if (c <= 0) continue;
        const elig = eligibleMap[cls.id]?.[subj.id] ?? [];
        if (elig.length === 1 && elig[0].id === teacher.id) {
          mandatoryTotal += c;
          mandatoryClassIds.add(cls.id);
          if (!isMathSubject(subj)) onlyMathMandatory = false;
        }
      }
    }

    if (mandatoryTotal > 0) {
      let maxCap = 0;
      for (let d = 0; d < 5; d++) {
        let dayMax = 0;
        for (const cls of classes) {
          if (mandatoryClassIds.has(cls.id)) {
            dayMax = Math.max(dayMax, cls.periodsPerDay[d]);
          }
        }
        if (dayMax <= 0) continue;
        const openFlags: boolean[] = [];
        for (let p = 0; p < dayMax; p++) {
          const blocked = isTeacherSlotBlocked(teacher, d, p);
          const forbiddenMath7 =
            !allowMathInPeriod7 && onlyMathMandatory && p >= 6;
          openFlags.push(!blocked && !forbiddenMath7);
        }
        maxCap += maxPeriodsWithConsecutive(openFlags, maxTeacherConsecutive);
      }
      if (mandatoryTotal > maxCap) {
        return false;
      }
    }
  }

  return true;
}

export function generateSchedule(
  classes: SchoolClass[],
  subjects: Subject[],
  teachers: Teacher[],
  options: ScheduleOptions = {}
): ScheduleGenerationResult {
  const pinnedSlots = options.pinnedSlots ?? [];
  const allowMathInPeriod7 = options.allowMathInPeriod7 ?? false;

  if (classes.length === 0) {
    return {
      success: false,
      entries: [],
      errorMessage: 'لا توجد فصول مسجلة. ابدأ بإضافة الفصول أولاً.',
      warnings: [],
    };
  }
  if (subjects.length === 0) {
    return {
      success: false,
      entries: [],
      errorMessage: 'لا توجد مواد مسجلة. أضف المواد الدراسية وحدد حصصها لكل فصل.',
      warnings: [],
    };
  }
  if (teachers.length === 0) {
    return {
      success: false,
      entries: [],
      errorMessage: 'لا يوجد معلمون مسجلون. أضف المعلمين وأسند لهم المواد والفصول.',
      warnings: [],
    };
  }

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));

  // 1. التحقق من صحة وتعارض الحصص المثبتة يدوياً قبل بدء التوزيع
  const pinnedCellKeys = new Set<string>();
  const pinnedTeacherTimeClass = new Map<string, string>();
  const pinnedCountPerClassSubj = new Map<string, Map<string, number>>();

  for (const pin of pinnedSlots) {
    const cls = classMap.get(pin.classId);
    const subj = subjectMap.get(pin.subjectId);
    const teacher = teacherMap.get(pin.teacherId);

    if (!cls || !subj || !teacher) {
      return {
        success: false,
        entries: [],
        errorMessage:
          'توجد حصة مثبتة يدوياً تشير إلى فصل أو مادة أو معلم محذوف. راجع شاشة التثبيت اليدوي.',
        warnings: [],
      };
    }

    if (
      pin.dayIndex < 0 ||
      pin.dayIndex >= 5 ||
      pin.periodIndex < 0 ||
      pin.periodIndex >= cls.periodsPerDay[pin.dayIndex]
    ) {
      return {
        success: false,
        entries: [],
        errorMessage: `الحصة المثبتة في فصل «${cls.name}» (${WEEK_DAYS[pin.dayIndex] ?? ''} - الحصة ${pin.periodIndex + 1}) خارج عدد حصص اليوم المحددة لهذا الفصل.`,
        warnings: [],
      };
    }

    if (!teacherTeaches(teacher, subj.id, cls.id)) {
      return {
        success: false,
        entries: [],
        errorMessage: `تعارض في التثبيت اليدوي: المعلم «${teacher.name}» غير مكلف بتدريس مادة «${subj.name}» في فصل «${cls.name}».`,
        warnings: [],
      };
    }

    if (isTeacherSlotBlocked(teacher, pin.dayIndex, pin.periodIndex)) {
      return {
        success: false,
        entries: [],
        errorMessage: `تعارض في التثبيت اليدوي: المعلم «${teacher.name}» محجوب يوم ${WEEK_DAYS[pin.dayIndex]} الحصة ${pin.periodIndex + 1} (قسم الحجب للمنتدبين).`,
        warnings: [],
      };
    }

    const cellKey = `${pin.classId}|${pin.dayIndex}|${pin.periodIndex}`;
    if (pinnedCellKeys.has(cellKey)) {
      return {
        success: false,
        entries: [],
        errorMessage: `تعارض في التثبيت اليدوي: توجد أكثر من حصة مثبتة في نفس الخانة لفصل «${cls.name}» يوم ${WEEK_DAYS[pin.dayIndex]} الحصة ${pin.periodIndex + 1}.`,
        warnings: [],
      };
    }
    pinnedCellKeys.add(cellKey);

    const tTimeKey = `${pin.teacherId}|${pin.dayIndex}|${pin.periodIndex}`;
    const existingClassId = pinnedTeacherTimeClass.get(tTimeKey);
    if (existingClassId) {
      const otherCls = classMap.get(existingClassId)?.name ?? '';
      return {
        success: false,
        entries: [],
        errorMessage: `تعارض معلم في التثبيت اليدوي: المعلم «${teacher.name}» مثبت في فصلين مختلفين («${otherCls}» و«${cls.name}») يوم ${WEEK_DAYS[pin.dayIndex]} الحصة ${pin.periodIndex + 1}.`,
        warnings: [],
      };
    }
    pinnedTeacherTimeClass.set(tTimeKey, pin.classId);

    let clsSubjMap = pinnedCountPerClassSubj.get(cls.id);
    if (!clsSubjMap) {
      clsSubjMap = new Map();
      pinnedCountPerClassSubj.set(cls.id, clsSubjMap);
    }
    const nextPinned = (clsSubjMap.get(subj.id) ?? 0) + 1;
    clsSubjMap.set(subj.id, nextPinned);
    const maxAllowed = subj.periodsPerClass[cls.id] ?? 0;
    if (nextPinned > maxAllowed) {
      return {
        success: false,
        entries: [],
        errorMessage: `تجاوز نصاب المادة في التثبيت اليدوي: تم تثبيت ${nextPinned} حصة لمادة «${subj.name}» في فصل «${cls.name}» بينما نصابها المحدد ${maxAllowed} حصة.`,
        warnings: [],
      };
    }
  }

  // 2. التحقق من مطابقة حصص المواد لحصص الفصول لكل فصل
  for (const cls of classes) {
    const classWeekly = getClassWeeklyTotal(cls);
    if (classWeekly <= 0) {
      return {
        success: false,
        entries: [],
        errorMessage: `الفصل «${cls.name}» لا يحتوي على أي حصص محددة خلال أيام الأسبوع.`,
        warnings: [],
      };
    }

    let assignedSum = 0;
    for (const subj of subjects) {
      const count = subj.periodsPerClass[cls.id] ?? 0;
      if (count < 0) {
        return {
          success: false,
          entries: [],
          errorMessage: `عدد حصص مادة «${subj.name}» في فصل «${cls.name}» لا يمكن أن يكون سالباً.`,
          warnings: [],
        };
      }
      if (count > classWeekly) {
        return {
          success: false,
          entries: [],
          errorMessage: `مادة «${subj.name}» عدد حصصها في فصل «${cls.name}» (${count} حصة) أكبر من إجمالي حصص الفصل (${classWeekly} حصة).`,
          warnings: [],
        };
      }
      assignedSum += count;
    }

    if (assignedSum > classWeekly) {
      return {
        success: false,
        entries: [],
        errorMessage: `مجموع حصص المواد في فصل «${cls.name}» (${assignedSum} حصة) أكبر من عدد حصص الفصل الأسبوعية (${classWeekly} حصة).`,
        warnings: [],
      };
    }
    if (assignedSum < classWeekly) {
      return {
        success: false,
        entries: [],
        errorMessage: `مجموع حصص المواد في فصل «${cls.name}» (${assignedSum} حصة) أقل من عدد حصص الفصل الأسبوعية (${classWeekly} حصة). يجب أن يتطابق المجموع لتوزيع كل الحصص بدقة.`,
        warnings: [],
      };
    }
  }

  // 3. التحقق من وجود معلم مكلف لكل مادة مطلوبة في كل فصل حسب التكليفات
  const eligibleMap: Record<string, Record<string, Teacher[]>> = {};
  for (const cls of classes) {
    eligibleMap[cls.id] = {};
    for (const subj of subjects) {
      const requiredPeriods = subj.periodsPerClass[cls.id] ?? 0;
      if (requiredPeriods <= 0) continue;

      const eligible = teachers.filter((t) =>
        teacherTeaches(t, subj.id, cls.id)
      );

      if (eligible.length === 0) {
        return {
          success: false,
          entries: [],
          errorMessage: `لا يوجد معلم مكلف بتدريس مادة «${subj.name}» في فصل «${cls.name}».`,
          warnings: [],
        };
      }
      eligibleMap[cls.id][subj.id] = eligible;
    }
  }

  // 4. فحص طاقة كل معلم الأسبوعية المتاحة (مع خصم أوقات الحجب للمنتدبين)
  for (const teacher of teachers) {
    const teacherClasses = getTeacherClassIds(teacher);
    const availableTimeSlots = new Set<string>();
    for (const cls of classes) {
      if (!teacherClasses.has(cls.id)) continue;
      for (let day = 0; day < 5; day++) {
        for (let p = 0; p < cls.periodsPerDay[day]; p++) {
          if (!isTeacherSlotBlocked(teacher, day, p)) {
            availableTimeSlots.add(`${day}-${p}`);
          }
        }
      }
    }

    let mandatoryPeriods = 0;
    for (const cls of classes) {
      for (const subj of subjects) {
        const count = subj.periodsPerClass[cls.id] ?? 0;
        if (count <= 0) continue;
        const eligible = eligibleMap[cls.id]?.[subj.id] ?? [];
        if (eligible.length === 1 && eligible[0].id === teacher.id) {
          mandatoryPeriods += count;
        }
      }
    }

    if (mandatoryPeriods > availableTimeSlots.size) {
      return {
        success: false,
        entries: [],
        errorMessage: `المعلم «${teacher.name}» عنده حصص مطلوبة (${mandatoryPeriods} حصة) أكثر من طاقته المتاحة بعد احتساب الحجب (${availableTimeSlots.size} حصة).`,
        warnings: [],
      };
    }
  }

  // 5. فحص التزاحم اللحظي في كل (يوم، حصة) مع استبعاد المعلمين المحجوبين
  const maxPeriodCount = classes.reduce(
    (m, c) => Math.max(m, ...c.periodsPerDay),
    0
  );

  for (let day = 0; day < 5; day++) {
    for (let p = 0; p < maxPeriodCount; p++) {
      const activeClasses = classes.filter((c) => p < c.periodsPerDay[day]);
      if (activeClasses.length === 0) continue;

      const activeClassIds = new Set(activeClasses.map((c) => c.id));
      const availableTeachersAtSlot = teachers.filter(
        (t) =>
          !isTeacherSlotBlocked(t, day, p) &&
          t.assignments.some((a) =>
            a.classIds.some((cid) => activeClassIds.has(cid))
          )
      ).length;

      if (activeClasses.length > availableTeachersAtSlot) {
        return {
          success: false,
          entries: [],
          errorMessage: `في يوم ${WEEK_DAYS[day]} الحصة ${p + 1} يوجد ${activeClasses.length} فصول نشطة مقابل ${availableTeachersAtSlot} معلم متاح غير محجوب فقط، مما يسبب تعارضاً حتمياً.`,
          warnings: [],
        };
      }
    }
  }

  // 6. حساب الحمل الأسبوعي وعدد الأيام المفتوحة لكل معلم لموازنة الأسبوع
  const expectedTeacherWeeklyLoad: Record<string, number> = {};
  const teacherUnblockedDaysCount: Record<string, number> = {};

  for (const t of teachers) {
    expectedTeacherWeeklyLoad[t.id] = 0;
    const tClasses = getTeacherClassIds(t);
    let openDays = 0;
    for (let d = 0; d < 5; d++) {
      if (!isTeacherDayBlocked(t, d)) {
        const hasClassOpen = classes.some((c) => {
          if (!tClasses.has(c.id)) return false;
          for (let p = 0; p < c.periodsPerDay[d]; p++) {
            if (!isTeacherSlotBlocked(t, d, p)) return true;
          }
          return false;
        });
        if (hasClassOpen) openDays++;
      }
    }
    teacherUnblockedDaysCount[t.id] = Math.max(1, openDays);
  }

  for (const cls of classes) {
    for (const subj of subjects) {
      const count = subj.periodsPerClass[cls.id] ?? 0;
      if (count <= 0) continue;
      const eligible = eligibleMap[cls.id][subj.id];
      const share = count / eligible.length;
      for (const t of eligible) {
        expectedTeacherWeeklyLoad[t.id] += share;
      }
    }
  }

  const remainingSlots: SlotTarget[] = [];
  for (const cls of classes) {
    for (let day = 0; day < 5; day++) {
      for (let p = 0; p < cls.periodsPerDay[day]; p++) {
        if (!pinnedCellKeys.has(`${cls.id}|${day}|${p}`)) {
          remainingSlots.push({ classId: cls.id, dayIndex: day, periodIndex: p });
        }
      }
    }
  }

  const passes: Array<{
    maxConsec: number;
    allowConsecSubj: boolean;
    noRepeat: boolean;
    warnings: string[];
  }> = [
    {
      maxConsec: 1,
      allowConsecSubj: false,
      noRepeat: true,
      warnings: [],
    },
    {
      maxConsec: 2,
      allowConsecSubj: false,
      noRepeat: true,
      warnings: [],
    },
    {
      maxConsec: 2,
      allowConsecSubj: true,
      noRepeat: true,
      warnings: [
        'تم توزيع الجدول مع السماح بتكرار بعض المواد لنفس الفصل لاستيفاء كافة القيود دون تعارض.',
      ],
    },
    {
      maxConsec: 3,
      allowConsecSubj: true,
      noRepeat: false,
      warnings: [
        'نظراً لضيق الخانات المتاحة بعد الحجب أو التثبيت، اضطر المحرك لتخفيف قيد التتالي أو تكرار رقم الحصة في بعض الفصول لتفادي التعارض.',
      ],
    },
  ];

  // المرحلة 1: البحث السريع بالتبديل الموضعي المحكوم (Swap-Repair + Optimization)
  for (const pass of passes) {
    if (
      !canAttemptPass({
        classes,
        subjects,
        teachers,
        eligibleMap,
        allowMathInPeriod7,
        maxTeacherConsecutive: pass.maxConsec,
        noRepeatTeacherClassPeriod: pass.noRepeat,
      })
    ) {
      continue;
    }

    const swapRes = solveWithLocalSearch({
      classes,
      subjects,
      subjectMap,
      teachers,
      eligibleMap,
      pinnedSlots,
      pinnedCellKeys,
      expectedTeacherWeeklyLoad,
      teacherUnblockedDaysCount,
      allowMathInPeriod7,
      maxTeacherConsecutive: pass.maxConsec,
      allowConsecutiveSubject: pass.allowConsecSubj,
      noRepeatTeacherClassPeriod: pass.noRepeat,
    });
    if (swapRes) {
      return { success: true, entries: swapRes, warnings: pass.warnings };
    }
  }

  // المرحلة 2: محرك التتبع العكسي الدقيق احتياطياً للحالات المترابطة جداً
  for (const pass of passes) {
    if (
      !canAttemptPass({
        classes,
        subjects,
        teachers,
        eligibleMap,
        allowMathInPeriod7,
        maxTeacherConsecutive: pass.maxConsec,
        noRepeatTeacherClassPeriod: pass.noRepeat,
      })
    ) {
      continue;
    }

    const res = solve({
      classes,
      subjects,
      subjectMap,
      teachers,
      eligibleMap,
      expectedTeacherWeeklyLoad,
      teacherUnblockedDaysCount,
      pinnedSlots,
      remainingSlots,
      allowMathInPeriod7,
      maxTeacherConsecutive: pass.maxConsec,
      allowConsecutiveSubject: pass.allowConsecSubj,
      noRepeatTeacherClassPeriod: pass.noRepeat,
    });
    if (res) {
      return { success: true, entries: res, warnings: pass.warnings };
    }
  }

  return {
    success: false,
    entries: [],
    errorMessage: diagnoseFailure(
      classes,
      subjects,
      teachers,
      eligibleMap,
      allowMathInPeriod7
    ),
    warnings: [],
  };
}

function solveWithLocalSearch(params: {
  classes: SchoolClass[];
  subjects: Subject[];
  subjectMap: Map<string, Subject>;
  teachers: Teacher[];
  eligibleMap: Record<string, Record<string, Teacher[]>>;
  pinnedSlots: PinnedSlot[];
  pinnedCellKeys: Set<string>;
  expectedTeacherWeeklyLoad: Record<string, number>;
  teacherUnblockedDaysCount: Record<string, number>;
  allowMathInPeriod7: boolean;
  maxTeacherConsecutive: number;
  allowConsecutiveSubject: boolean;
  noRepeatTeacherClassPeriod: boolean;
}): ScheduleEntry[] | null {
  const {
    classes,
    subjects,
    subjectMap,
    teachers,
    eligibleMap,
    pinnedSlots,
    pinnedCellKeys,
    expectedTeacherWeeklyLoad,
    teacherUnblockedDaysCount,
    allowMathInPeriod7,
    maxTeacherConsecutive,
    allowConsecutiveSubject,
    noRepeatTeacherClassPeriod,
  } = params;

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const maxPeriodsAcrossSchool = Math.max(
    1,
    ...classes.flatMap((c) => c.periodsPerDay)
  );
  const halfDay = maxPeriodsAcrossSchool / 2;

  // قائمة المعلمين الذين لديهم فرصة للحصة السابعة لتقييم عدالة السابعة
  const teachersEligibleForP7 = teachers.filter((t) => {
    const tClasses = getTeacherClassIds(t);
    return classes.some(
      (c) =>
        tClasses.has(c.id) &&
        [0, 1, 2, 3, 4].some(
          (d) => c.periodsPerDay[d] >= 7 && !isTeacherSlotBlocked(t, d, 6)
        )
    );
  });

  // مولد أرقام شبه عشوائي حتمي لنتائج مستقرة وسريعة
  let seed = 133791;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  interface MutableSlot {
    classId: string;
    dayIndex: number;
    periodIndex: number;
    subjectId: string;
    teacherId: string;
    isPinned: boolean;
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    const classGrids: Record<string, MutableSlot[][]> = {};
    const freePositionsByClass: Record<
      string,
      Array<{ d: number; p: number }>
    > = {};

    for (const cls of classes) {
      const remSubj: Record<string, number> = {};
      for (const s of subjects) {
        const cnt = s.periodsPerClass[cls.id] ?? 0;
        if (cnt > 0) remSubj[s.id] = cnt;
      }

      const grid: MutableSlot[][] = Array.from({ length: 5 }, (_, d) =>
        Array.from({ length: cls.periodsPerDay[d] }, () => ({
          classId: cls.id,
          dayIndex: d,
          periodIndex: 0,
          subjectId: '',
          teacherId: '',
          isPinned: false,
        }))
      );

      for (const pin of pinnedSlots) {
        if (pin.classId !== cls.id) continue;
        grid[pin.dayIndex][pin.periodIndex] = {
          classId: cls.id,
          dayIndex: pin.dayIndex,
          periodIndex: pin.periodIndex,
          subjectId: pin.subjectId,
          teacherId: pin.teacherId,
          isPinned: true,
        };
        remSubj[pin.subjectId] = (remSubj[pin.subjectId] ?? 0) - 1;
      }

      const pool: Array<{ subjectId: string; teacherId: string }> = [];
      for (const [subjId, count] of Object.entries(remSubj)) {
        if (count <= 0) continue;
        const eligible = eligibleMap[cls.id][subjId];
        const chosenTeacher = eligible[(attempt + pool.length) % eligible.length];
        for (let k = 0; k < count; k++) {
          pool.push({
            subjectId: subjId,
            teacherId:
              eligible.length > 1 && attempt > 0
                ? eligible[(k + attempt) % eligible.length].id
                : chosenTeacher.id,
          });
        }
      }

      // خلط المجمع
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(nextRand() * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }

      const freePos: Array<{ d: number; p: number }> = [];
      let pIdx = 0;
      for (let d = 0; d < 5; d++) {
        for (let p = 0; p < cls.periodsPerDay[d]; p++) {
          if (pinnedCellKeys.has(`${cls.id}|${d}|${p}`)) continue;
          const item = pool[pIdx++];
          grid[d][p] = {
            classId: cls.id,
            dayIndex: d,
            periodIndex: p,
            subjectId: item.subjectId,
            teacherId: item.teacherId,
            isPinned: false,
          };
          freePos.push({ d, p });
        }
      }
      classGrids[cls.id] = grid;
      freePositionsByClass[cls.id] = freePos;
    }

    const evaluate = () => {
      let hard = 0;
      let soft = 0;
      const badPositions: Array<{ clsId: string; d: number; p: number }> = [];

      const timeTeacherCells: Record<
        string,
        Record<string, Array<{ clsId: string; d: number; p: number; isPinned: boolean }>>
      > = {};
      const teacherDayCells: Record<
        string,
        Array<Array<{ clsId: string; d: number; p: number; isPinned: boolean }>>
      > = {};
      const teacherP7: Record<string, number> = {};
      const tcpCells: Record<
        string,
        Record<
          string,
          Record<number, Array<{ clsId: string; d: number; p: number; isPinned: boolean }>>
        >
      > = {};

      for (const t of teachers) {
        teacherDayCells[t.id] = [[], [], [], [], []];
        teacherP7[t.id] = 0;
        tcpCells[t.id] = {};
      }

      for (const cls of classes) {
        const grid = classGrids[cls.id];
        const distinctTeachersPerSubj: Record<string, Set<string>> = {};

        for (let d = 0; d < 5; d++) {
          const subjDayCount: Record<string, number> = {};
          const row = grid[d];
          for (let p = 0; p < row.length; p++) {
            const cell = row[p];
            const subj = subjectMap.get(cell.subjectId);
            const teacher = teacherMap.get(cell.teacherId)!;

            if (isTeacherSlotBlocked(teacher, d, p)) {
              hard += 10000;
              if (!cell.isPinned) badPositions.push({ clsId: cls.id, d, p });
            }

            if (isMathSubject(subj) && p >= 6) {
              if (!allowMathInPeriod7 && !cell.isPinned) {
                hard += 10000;
                badPositions.push({ clsId: cls.id, d, p });
              } else if (allowMathInPeriod7 && !cell.isPinned) {
                soft += 500;
              }
            }

            const tk = `${d}-${p}`;
            if (!timeTeacherCells[tk]) timeTeacherCells[tk] = {};
            if (!timeTeacherCells[tk][cell.teacherId]) {
              timeTeacherCells[tk][cell.teacherId] = [];
            }
            const tArr = timeTeacherCells[tk][cell.teacherId];
            tArr.push({ clsId: cls.id, d, p, isPinned: cell.isPinned });
            if (tArr.length > 1) {
              hard += 10000;
              for (const x of tArr) {
                if (!x.isPinned) badPositions.push(x);
              }
            }

            if (!tcpCells[cell.teacherId][cls.id]) {
              tcpCells[cell.teacherId][cls.id] = {};
            }
            if (!tcpCells[cell.teacherId][cls.id][p]) {
              tcpCells[cell.teacherId][cls.id][p] = [];
            }
            const pArr = tcpCells[cell.teacherId][cls.id][p];
            pArr.push({ clsId: cls.id, d, p, isPinned: cell.isPinned });
            if (pArr.length > 1) {
              if (noRepeatTeacherClassPeriod) {
                hard += 2500;
                for (const x of pArr) {
                  if (!x.isPinned) badPositions.push(x);
                }
              } else {
                soft += 1500;
              }
            }

            teacherDayCells[cell.teacherId][d].push({
              clsId: cls.id,
              d,
              p,
              isPinned: cell.isPinned,
            });
            if (p >= 6) {
              teacherP7[cell.teacherId] += 1;
            }

            if (p > 0 && row[p - 1].subjectId === cell.subjectId) {
              if (!allowConsecutiveSubject) {
                hard += 700;
                if (!cell.isPinned) badPositions.push({ clsId: cls.id, d, p });
                if (!row[p - 1].isPinned) {
                  badPositions.push({ clsId: cls.id, d, p: p - 1 });
                }
              } else {
                soft += 120;
              }
            }

            subjDayCount[cell.subjectId] = (subjDayCount[cell.subjectId] ?? 0) + 1;
            if (subjDayCount[cell.subjectId] > 1) {
              soft += 35;
            }

            if (!distinctTeachersPerSubj[cell.subjectId]) {
              distinctTeachersPerSubj[cell.subjectId] = new Set();
            }
            distinctTeachersPerSubj[cell.subjectId].add(cell.teacherId);
          }
        }

        for (const tSet of Object.values(distinctTeachersPerSubj)) {
          if (tSet.size > 1) soft += (tSet.size - 1) * 15;
        }
      }

      for (const t of teachers) {
        const openDays = teacherUnblockedDaysCount[t.id] ?? 5;
        const target = (expectedTeacherWeeklyLoad[t.id] ?? 0) / openDays;

        for (let d = 0; d < 5; d++) {
          const ps = teacherDayCells[t.id][d];
          const load = ps.length;
          if (!isTeacherDayBlocked(t, d)) {
            const diff = load - target;
            soft += diff * diff * 45;
          }
          if (load === 0) continue;
          ps.sort((a, b) => a.p - b.p);

          let early = 0;
          let late = 0;
          for (const item of ps) {
            if (item.p < halfDay) early++;
            else late++;
          }
          if (load >= 2) {
            soft += Math.abs(early - late) * 28;
          }

          let runStart = 0;
          for (let i = 1; i <= ps.length; i++) {
            if (i < ps.length && ps[i].p === ps[i - 1].p + 1) {
              continue;
            }
            const run = i - runStart;
            if (run > maxTeacherConsecutive) {
              hard += (run - maxTeacherConsecutive) * 1800;
              for (let r = runStart; r < i; r++) {
                if (!ps[r].isPinned) badPositions.push(ps[r]);
              }
            } else if (run === 2) {
              soft += 45;
            }
            runStart = i;
          }
        }
      }

      if (teachersEligibleForP7.length > 1) {
        let minP7 = Infinity;
        let maxP7 = 0;
        for (const t of teachersEligibleForP7) {
          const c = teacherP7[t.id] ?? 0;
          if (c < minP7) minP7 = c;
          if (c > maxP7) maxP7 = c;
          soft += c * c * 40;
        }
        soft += (maxP7 - minP7) * 180;
      }

      return { hard, soft, badPositions };
    };

    let current = evaluate();
    let bestHard = current.hard;
    let bestSoft = current.soft;
    let bestSnapshot: ScheduleEntry[] | null =
      bestHard === 0 ? flattenGrids(classes, classGrids) : null;
    let polishAfterZero = 0;

    const multiTeacherSlots: Array<{ clsId: string; d: number; p: number }> = [];
    for (const cls of classes) {
      for (const pos of freePositionsByClass[cls.id]) {
        const cell = classGrids[cls.id][pos.d][pos.p];
        if ((eligibleMap[cls.id][cell.subjectId]?.length ?? 0) > 1) {
          multiTeacherSlots.push({ clsId: cls.id, d: pos.d, p: pos.p });
        }
      }
    }

    const totalIterations = 9000;
    const activeClasses = classes.filter(
      (c) => freePositionsByClass[c.id].length >= 2
    );
    if (activeClasses.length === 0) {
      if (bestSnapshot) return bestSnapshot;
      continue;
    }

    for (let iter = 0; iter < totalIterations; iter++) {
      if (bestHard === 0) {
        polishAfterZero++;
        if (polishAfterZero >= 1200) break;
      }

      const temp = Math.max(1.0, 120 * (1 - iter / totalIterations));

      if (multiTeacherSlots.length > 0 && nextRand() < 0.1) {
        const target =
          multiTeacherSlots[Math.floor(nextRand() * multiTeacherSlots.length)];
        const cell = classGrids[target.clsId][target.d][target.p];
        const elig = eligibleMap[target.clsId][cell.subjectId];
        const oldTeacher = cell.teacherId;
        const cand = elig[Math.floor(nextRand() * elig.length)].id;
        if (cand !== oldTeacher) {
          cell.teacherId = cand;
          const nextEval = evaluate();
          const delta =
            (nextEval.hard - current.hard) * 50 + (nextEval.soft - current.soft);
          if (
            delta <= 0 ||
            (nextEval.hard <= current.hard && nextRand() < Math.exp(-delta / temp))
          ) {
            current = nextEval;
            if (
              current.hard === 0 &&
              (bestHard > 0 || current.soft < bestSoft)
            ) {
              bestHard = 0;
              bestSoft = current.soft;
              bestSnapshot = flattenGrids(classes, classGrids);
            }
          } else {
            cell.teacherId = oldTeacher;
          }
        }
        continue;
      }

      let clsId: string;
      let pos1: { d: number; p: number };

      if (current.badPositions.length > 0 && nextRand() < 0.8) {
        const bp =
          current.badPositions[
            Math.floor(nextRand() * current.badPositions.length)
          ];
        if (freePositionsByClass[bp.clsId].length < 2) continue;
        clsId = bp.clsId;
        pos1 = { d: bp.d, p: bp.p };
      } else {
        const cls =
          activeClasses[Math.floor(nextRand() * activeClasses.length)];
        clsId = cls.id;
        const freePos = freePositionsByClass[clsId];
        pos1 = freePos[Math.floor(nextRand() * freePos.length)];
      }

      const freePos = freePositionsByClass[clsId];
      let pos2 = freePos[Math.floor(nextRand() * freePos.length)];
      if (pos2.d === pos1.d && pos2.p === pos1.p) {
        pos2 = freePos[(freePos.indexOf(pos2) + 1) % freePos.length];
        if (pos2.d === pos1.d && pos2.p === pos1.p) continue;
      }

      const grid = classGrids[clsId];
      const cell1 = grid[pos1.d][pos1.p];
      const cell2 = grid[pos2.d][pos2.p];
      if (cell1.isPinned || cell2.isPinned) continue;

      const tmpSubj = cell1.subjectId;
      const tmpTeach = cell1.teacherId;
      cell1.subjectId = cell2.subjectId;
      cell1.teacherId = cell2.teacherId;
      cell2.subjectId = tmpSubj;
      cell2.teacherId = tmpTeach;

      const nextEval = evaluate();
      const delta =
        (nextEval.hard - current.hard) * 50 + (nextEval.soft - current.soft);

      if (
        delta <= 0 ||
        (nextEval.hard <= current.hard + 700 && nextRand() < Math.exp(-delta / temp))
      ) {
        current = nextEval;
        if (
          current.hard === 0 &&
          (bestHard > 0 || current.soft < bestSoft)
        ) {
          bestHard = 0;
          bestSoft = current.soft;
          bestSnapshot = flattenGrids(classes, classGrids);
        }
      } else {
        cell2.subjectId = cell1.subjectId;
        cell2.teacherId = cell1.teacherId;
        cell1.subjectId = tmpSubj;
        cell1.teacherId = tmpTeach;
      }
    }

    if (bestSnapshot) {
      return bestSnapshot;
    }
  }

  return null;
}

function flattenGrids(
  classes: SchoolClass[],
  classGrids: Record<string, Array<Array<{
    classId: string;
    dayIndex: number;
    periodIndex: number;
    subjectId: string;
    teacherId: string;
  }>>>
): ScheduleEntry[] {
  const result: ScheduleEntry[] = [];
  for (const cls of classes) {
    const grid = classGrids[cls.id];
    for (let d = 0; d < 5; d++) {
      for (let p = 0; p < cls.periodsPerDay[d]; p++) {
        const cell = grid[d][p];
        result.push({
          classId: cls.id,
          dayIndex: d,
          periodIndex: p,
          subjectId: cell.subjectId,
          teacherId: cell.teacherId,
        });
      }
    }
  }
  return result;
}

function solve(params: {
  classes: SchoolClass[];
  subjects: Subject[];
  subjectMap: Map<string, Subject>;
  teachers: Teacher[];
  eligibleMap: Record<string, Record<string, Teacher[]>>;
  expectedTeacherWeeklyLoad: Record<string, number>;
  teacherUnblockedDaysCount: Record<string, number>;
  pinnedSlots: PinnedSlot[];
  remainingSlots: SlotTarget[];
  allowMathInPeriod7: boolean;
  maxTeacherConsecutive: number;
  allowConsecutiveSubject: boolean;
  noRepeatTeacherClassPeriod: boolean;
}): ScheduleEntry[] | null {
  const {
    classes,
    subjects,
    subjectMap,
    teachers,
    eligibleMap,
    expectedTeacherWeeklyLoad,
    teacherUnblockedDaysCount,
    pinnedSlots,
    remainingSlots,
    allowMathInPeriod7,
    maxTeacherConsecutive,
    allowConsecutiveSubject,
    noRepeatTeacherClassPeriod,
  } = params;

  const remaining: Record<string, Record<string, number>> = {};
  for (const cls of classes) {
    remaining[cls.id] = {};
    for (const subj of subjects) {
      const count = subj.periodsPerClass[cls.id] ?? 0;
      if (count > 0) remaining[cls.id][subj.id] = count;
    }
  }

  const grid: Record<string, (ScheduleEntry | null)[][]> = {};
  for (const cls of classes) {
    grid[cls.id] = Array.from({ length: 5 }, (_, d) =>
      Array.from({ length: cls.periodsPerDay[d] }, () => null)
    );
  }

  const teacherBusyAtTime: Record<string, Set<string>> = {};
  const teacherDailyLoad: Record<string, number[]> = {};
  const teacherDayPeriods: Record<string, Set<number>[]> = {};
  const teacherClassPeriodCount: Record<
    string,
    Record<string, Record<number, number>>
  > = {};
  const teacherPeriod7Count: Record<string, number> = {};

  for (const t of teachers) {
    teacherDailyLoad[t.id] = [0, 0, 0, 0, 0];
    teacherDayPeriods[t.id] = [
      new Set(),
      new Set(),
      new Set(),
      new Set(),
      new Set(),
    ];
    teacherClassPeriodCount[t.id] = {};
    teacherPeriod7Count[t.id] = 0;
  }

  const classDaySubjectCount: Record<string, Record<string, number>[]> = {};
  const preferredTeacher: Record<string, Record<string, string>> = {};
  for (const cls of classes) {
    classDaySubjectCount[cls.id] = Array.from({ length: 5 }, () => ({}));
    preferredTeacher[cls.id] = {};
  }

  // تثبيت جميع الحصص المثبتة يدوياً قبل بدء التوزيع
  for (const pin of pinnedSlots) {
    const entry: ScheduleEntry = {
      classId: pin.classId,
      dayIndex: pin.dayIndex,
      periodIndex: pin.periodIndex,
      subjectId: pin.subjectId,
      teacherId: pin.teacherId,
    };
    grid[pin.classId][pin.dayIndex][pin.periodIndex] = entry;
    remaining[pin.classId][pin.subjectId] =
      (remaining[pin.classId][pin.subjectId] ?? 0) - 1;

    const timeKey = `${pin.dayIndex}-${pin.periodIndex}`;
    if (!teacherBusyAtTime[timeKey]) teacherBusyAtTime[timeKey] = new Set();
    teacherBusyAtTime[timeKey].add(pin.teacherId);
    teacherDailyLoad[pin.teacherId][pin.dayIndex] += 1;
    teacherDayPeriods[pin.teacherId][pin.dayIndex].add(pin.periodIndex);
    if (!teacherClassPeriodCount[pin.teacherId][pin.classId]) {
      teacherClassPeriodCount[pin.teacherId][pin.classId] = {};
    }
    const clsPMap = teacherClassPeriodCount[pin.teacherId][pin.classId];
    clsPMap[pin.periodIndex] = (clsPMap[pin.periodIndex] ?? 0) + 1;
    if (pin.periodIndex >= 6) {
      teacherPeriod7Count[pin.teacherId] += 1;
    }
    classDaySubjectCount[pin.classId][pin.dayIndex][pin.subjectId] =
      (classDaySubjectCount[pin.classId][pin.dayIndex][pin.subjectId] ?? 0) + 1;
    preferredTeacher[pin.classId][pin.subjectId] = pin.teacherId;
  }

  const maxPeriodsAcrossSchool = Math.max(
    1,
    ...classes.flatMap((c) => c.periodsPerDay)
  );

  let steps = 0;
  const unassigned = [...remainingSlots];

  function getCandidates(slot: SlotTarget): CandidateMove[] {
    const clsRem = remaining[slot.classId];
    const timeKey = `${slot.dayIndex}-${slot.periodIndex}`;
    const busyTeachers = teacherBusyAtTime[timeKey];

    const dayRow = grid[slot.classId][slot.dayIndex];
    const prevEntry =
      slot.periodIndex > 0 ? dayRow[slot.periodIndex - 1] : null;
    const nextEntry =
      slot.periodIndex + 1 < dayRow.length
        ? dayRow[slot.periodIndex + 1]
        : null;

    const moves: CandidateMove[] = [];

    for (const [subjId, remCount] of Object.entries(clsRem)) {
      if (remCount <= 0) continue;

      const subj = subjectMap.get(subjId);
      const isMath = isMathSubject(subj);

      if (!allowMathInPeriod7 && isMath && slot.periodIndex >= 6) {
        continue;
      }

      if (!allowConsecutiveSubject) {
        if (prevEntry && prevEntry.subjectId === subjId) continue;
        if (nextEntry && nextEntry.subjectId === subjId) continue;
      }

      const eligible = eligibleMap[slot.classId][subjId] ?? [];
      for (const teacher of eligible) {
        if (busyTeachers && busyTeachers.has(teacher.id)) continue;

        if (isTeacherSlotBlocked(teacher, slot.dayIndex, slot.periodIndex)) {
          continue;
        }

        const usedPeriodCount =
          teacherClassPeriodCount[teacher.id][slot.classId]?.[
            slot.periodIndex
          ] ?? 0;
        if (noRepeatTeacherClassPeriod && usedPeriodCount > 0) {
          continue;
        }

        const dayPeriods = teacherDayPeriods[teacher.id][slot.dayIndex];
        const consecLen = consecutiveRunLength(dayPeriods, slot.periodIndex);
        if (consecLen > maxTeacherConsecutive) {
          continue;
        }

        let score = 0;

        const currentDayLoad = teacherDailyLoad[teacher.id][slot.dayIndex];
        const openDays = teacherUnblockedDaysCount[teacher.id] ?? 5;
        const targetPerDay =
          (expectedTeacherWeeklyLoad[teacher.id] ?? 0) / openDays;
        score += (currentDayLoad - targetPerDay) * 28;
        score += currentDayLoad * 10;
        if (targetPerDay > 0 && currentDayLoad >= Math.ceil(targetPerDay)) {
          score += 75;
        }

        if (consecLen === 2) {
          score += 140;
        } else if (consecLen >= 3) {
          score += 900;
        }
        if (
          (dayPeriods.has(slot.periodIndex - 2) &&
            !dayPeriods.has(slot.periodIndex - 1)) ||
          (dayPeriods.has(slot.periodIndex + 2) &&
            !dayPeriods.has(slot.periodIndex + 1))
        ) {
          score -= 18;
        }

        const halfDay = maxPeriodsAcrossSchool / 2;
        let earlyCount = 0;
        let lateCount = 0;
        for (const p of dayPeriods) {
          if (p < halfDay) earlyCount++;
          else lateCount++;
        }
        if (slot.periodIndex < halfDay && earlyCount > lateCount) {
          score += (earlyCount - lateCount) * 20;
        } else if (slot.periodIndex >= halfDay && lateCount > earlyCount) {
          score += (lateCount - earlyCount) * 20;
        }

        if (slot.periodIndex >= 6) {
          const p7Count = teacherPeriod7Count[teacher.id] ?? 0;
          score += p7Count * 240;
          if (allowMathInPeriod7 && isMath) {
            score += 800;
          }
        }

        if (usedPeriodCount > 0) {
          score += usedPeriodCount * 5000;
        }

        const subjToday =
          classDaySubjectCount[slot.classId][slot.dayIndex][subjId] ?? 0;
        score += subjToday * 28;
        if (prevEntry && prevEntry.subjectId === subjId) score += 70;
        if (nextEntry && nextEntry.subjectId === subjId) score += 70;

        const pref = preferredTeacher[slot.classId][subjId];
        if (pref && pref !== teacher.id) score += 6;

        score -= remCount * 1.5;

        moves.push({ subjectId: subjId, teacherId: teacher.id, score });
      }
    }

    moves.sort((a, b) => a.score - b.score);
    return moves;
  }

  function backtrack(): boolean {
    if (unassigned.length === 0) return true;
    steps++;
    if (steps > MAX_BACKTRACK_STEPS) return false;

    let bestIdx = -1;
    let bestMoves: CandidateMove[] | null = null;
    const legalSlotsPerClassSubj: Record<string, Record<string, number>> = {};

    for (let i = 0; i < unassigned.length; i++) {
      const u = unassigned[i];
      const candidates = getCandidates(u);
      if (candidates.length === 0) return false;

      if (!legalSlotsPerClassSubj[u.classId]) {
        legalSlotsPerClassSubj[u.classId] = {};
      }
      const clsCounts = legalSlotsPerClassSubj[u.classId];
      const seenSubj = new Set<string>();
      for (const m of candidates) {
        if (!seenSubj.has(m.subjectId)) {
          seenSubj.add(m.subjectId);
          clsCounts[m.subjectId] = (clsCounts[m.subjectId] ?? 0) + 1;
        }
      }

      if (bestMoves === null || candidates.length < bestMoves.length) {
        bestMoves = candidates;
        bestIdx = i;
      }
    }

    for (const cls of classes) {
      const clsRem = remaining[cls.id];
      const clsAvail = legalSlotsPerClassSubj[cls.id];
      for (const [subjId, rem] of Object.entries(clsRem)) {
        if (rem > 0 && (clsAvail?.[subjId] ?? 0) < rem) {
          return false;
        }
      }
    }

    const slot = unassigned.splice(bestIdx, 1)[0];
    const timeKey = `${slot.dayIndex}-${slot.periodIndex}`;
    if (!teacherBusyAtTime[timeKey]) {
      teacherBusyAtTime[timeKey] = new Set();
    }
    const busySet = teacherBusyAtTime[timeKey];

    for (const move of bestMoves!) {
      const hadPref = move.subjectId in preferredTeacher[slot.classId];
      const prevPref = preferredTeacher[slot.classId][move.subjectId];

      const entry: ScheduleEntry = {
        classId: slot.classId,
        dayIndex: slot.dayIndex,
        periodIndex: slot.periodIndex,
        subjectId: move.subjectId,
        teacherId: move.teacherId,
      };

      grid[slot.classId][slot.dayIndex][slot.periodIndex] = entry;
      remaining[slot.classId][move.subjectId] -= 1;
      busySet.add(move.teacherId);
      teacherDailyLoad[move.teacherId][slot.dayIndex] += 1;
      teacherDayPeriods[move.teacherId][slot.dayIndex].add(slot.periodIndex);
      if (!teacherClassPeriodCount[move.teacherId][slot.classId]) {
        teacherClassPeriodCount[move.teacherId][slot.classId] = {};
      }
      const clsPMap = teacherClassPeriodCount[move.teacherId][slot.classId];
      clsPMap[slot.periodIndex] = (clsPMap[slot.periodIndex] ?? 0) + 1;
      if (slot.periodIndex >= 6) {
        teacherPeriod7Count[move.teacherId] += 1;
      }
      classDaySubjectCount[slot.classId][slot.dayIndex][move.subjectId] =
        (classDaySubjectCount[slot.classId][slot.dayIndex][move.subjectId] ??
          0) + 1;
      if (!hadPref) {
        preferredTeacher[slot.classId][move.subjectId] = move.teacherId;
      }

      if (backtrack()) return true;

      grid[slot.classId][slot.dayIndex][slot.periodIndex] = null;
      remaining[slot.classId][move.subjectId] += 1;
      busySet.delete(move.teacherId);
      teacherDailyLoad[move.teacherId][slot.dayIndex] -= 1;
      teacherDayPeriods[move.teacherId][slot.dayIndex].delete(slot.periodIndex);
      clsPMap[slot.periodIndex] -= 1;
      if (slot.periodIndex >= 6) {
        teacherPeriod7Count[move.teacherId] -= 1;
      }
      classDaySubjectCount[slot.classId][slot.dayIndex][move.subjectId] -= 1;
      if (!hadPref) {
        delete preferredTeacher[slot.classId][move.subjectId];
      } else if (prevPref) {
        preferredTeacher[slot.classId][move.subjectId] = prevPref;
      }
    }

    unassigned.splice(bestIdx, 0, slot);
    return false;
  }

  if (!backtrack()) return null;

  const result: ScheduleEntry[] = [];
  for (const cls of classes) {
    for (let d = 0; d < 5; d++) {
      for (let p = 0; p < cls.periodsPerDay[d]; p++) {
        const e = grid[cls.id][d][p];
        if (e) result.push(e);
      }
    }
  }
  return result;
}

function diagnoseFailure(
  classes: SchoolClass[],
  subjects: Subject[],
  teachers: Teacher[],
  eligibleMap: Record<string, Record<string, Teacher[]>>,
  allowMathInPeriod7: boolean
): string {
  if (!allowMathInPeriod7) {
    const hasPeriod7 = classes.some((c) => c.periodsPerDay.some((n) => n >= 7));
    const hasMath = subjects.some(isMathSubject);
    if (hasPeriod7 && hasMath) {
      return 'تعذر إكمال التوزيع بدون تعارض مع منع الرياضيات من الحصة السابعة وبقية القيود (الحجب والتثبيت وعدم تكرار رقم الحصة للفصل). يمكنك تفعيل خيار «السماح بالرياضيات في السابعة» أو مراجعة التثبيت والحجب.';
    }
  }

  for (const teacher of teachers) {
    const teacherClasses = getTeacherClassIds(teacher);
    let exclusivePeriods = 0;
    for (const cls of classes) {
      if (!teacherClasses.has(cls.id)) continue;
      for (const subj of subjects) {
        if (!teacherTeaches(teacher, subj.id, cls.id)) continue;
        const c = subj.periodsPerClass[cls.id] ?? 0;
        if (c <= 0) continue;
        const elig = eligibleMap[cls.id]?.[subj.id] ?? [];
        if (elig.length === 1 && elig[0].id === teacher.id) {
          exclusivePeriods += c;
        }
      }
    }
    const maxSlots = new Set<string>();
    for (const cls of classes) {
      if (!teacherClasses.has(cls.id)) continue;
      for (let d = 0; d < 5; d++) {
        for (let p = 0; p < cls.periodsPerDay[d]; p++) {
          if (!isTeacherSlotBlocked(teacher, d, p)) {
            maxSlots.add(`${d}-${p}`);
          }
        }
      }
    }
    if (exclusivePeriods > 0 && exclusivePeriods > maxSlots.size) {
      return `المعلم «${teacher.name}» عنده ${exclusivePeriods} حصة إلزامية مقابل ${maxSlots.size} خانة متاحة بعد احتساب الحجب.`;
    }
  }

  return 'تعذر إيجاد توزيع خالٍ من التعارضات بالقيود الحالية (التثبيت، الحجب، عدم تكرار رقم الحصة للفصل). راجع التثبيت اليدوي أو حجب المنتدبين أو أضف معلمين مؤهلين.';
}
