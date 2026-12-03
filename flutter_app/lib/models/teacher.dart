import 'dart:convert';
import 'dart:typed_data';

import 'package:hive/hive.dart';

/// تكليف واحد للمعلم: يربط مادة واحدة فقط بالفصول المحددة لهذه المادة
class TeacherAssignment {
  final String subjectId;
  final List<String> classIds;

  TeacherAssignment({
    required this.subjectId,
    List<String>? classIds,
  }) : classIds = List<String>.from(classIds ?? []);

  TeacherAssignment copyWith({
    String? subjectId,
    List<String>? classIds,
  }) {
    return TeacherAssignment(
      subjectId: subjectId ?? this.subjectId,
      classIds: classIds ?? this.classIds,
    );
  }

  Map<String, dynamic> toJson() => {
        'subjectId': subjectId,
        'classIds': classIds,
      };

  factory TeacherAssignment.fromJson(Map<String, dynamic> json) {
    final rawClasses = json['classIds'];
    return TeacherAssignment(
      subjectId: (json['subjectId'] ?? '').toString(),
      classIds: rawClasses is List
          ? rawClasses.map((e) => e.toString()).toList()
          : <String>[],
    );
  }
}

/// نموذج المعلم
/// يحتوي على الاسم، التخصص، قائمة التكليفات (كل تكليف = مادة + فصولها الخاصة)، وحصص الحجب للمنتدبين
class Teacher {
  final String id;
  final String name;
  final String specialty;

  /// قائمة التكليفات: كل تكليف يربط مادة واحدة بالفصول الخاصة بها فقط
  final List<TeacherAssignment> assignments;

  /// قائمة الحجب للمعلمين المنتدبين:
  /// - 'day:2' لحجب يوم الثلاثاء كاملاً
  /// - '2-0' لحجب الحصة الأولى من يوم الثلاثاء فقط
  final List<String> blockedSlots;

  /// علامة مؤقتة في الذاكرة فقط تُستخدم لترقية السجلات القديمة تلقائياً بدون فقدان
  final bool migratedFromLegacy;

  Teacher({
    required this.id,
    required this.name,
    required this.specialty,
    List<TeacherAssignment>? assignments,
    List<String>? blockedSlots,
    this.migratedFromLegacy = false,
  })  : assignments = (assignments ?? [])
            .map((a) => a.copyWith())
            .toList(),
        blockedSlots = List<String>.from(blockedSlots ?? const []);

  /// هل المعلم مكلف بتدريس هذه المادة في هذا الفصل تحديداً؟
  bool teaches(String subjectId, String classId) {
    return assignments.any(
      (a) => a.subjectId == subjectId && a.classIds.contains(classId),
    );
  }

  /// هل تم حجب هذا اليوم كاملاً عن المعلم؟
  bool isDayFullyBlocked(int dayIndex) =>
      blockedSlots.contains('day:$dayIndex');

  /// هل هذه الحصة محجوبة عن المعلم (سواء بحجب اليوم كاملاً أو حجب الحصة نفسها)؟
  bool isSlotBlocked(int dayIndex, int periodIndex) =>
      isDayFullyBlocked(dayIndex) ||
      blockedSlots.contains('$dayIndex-$periodIndex');

  /// جميع معرفات المواد المكلف بها المعلم
  Set<String> get allSubjectIds =>
      assignments.map((a) => a.subjectId).toSet();

  /// جميع معرفات الفصول التي يدرس فيها المعلم أياً من مواده
  Set<String> get allClassIds =>
      assignments.expand((a) => a.classIds).toSet();

  Teacher copyWith({
    String? id,
    String? name,
    String? specialty,
    List<TeacherAssignment>? assignments,
    List<String>? blockedSlots,
    bool? migratedFromLegacy,
  }) {
    return Teacher(
      id: id ?? this.id,
      name: name ?? this.name,
      specialty: specialty ?? this.specialty,
      assignments: assignments ?? this.assignments,
      blockedSlots: blockedSlots ?? this.blockedSlots,
      migratedFromLegacy: migratedFromLegacy ?? this.migratedFromLegacy,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'specialty': specialty,
        'assignments': assignments.map((a) => a.toJson()).toList(),
        'blockedSlots': blockedSlots,
      };

  /// يدعم كلاً من الشكل الحديث (assignments + blockedSlots) والشكل القديم (subjectIds + classIds)
  factory Teacher.fromJson(Map<String, dynamic> json) {
    final rawAssignments = json['assignments'];
    List<TeacherAssignment> parsedAssignments;

    if (rawAssignments is List) {
      parsedAssignments = rawAssignments
          .whereType<Map>()
          .map((e) => TeacherAssignment.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    } else {
      final oldSubjects = json['subjectIds'] is List
          ? (json['subjectIds'] as List).map((e) => e.toString()).toList()
          : <String>[];
      final oldClasses = json['classIds'] is List
          ? (json['classIds'] as List).map((e) => e.toString()).toList()
          : <String>[];
      parsedAssignments = oldSubjects
          .map((sid) => TeacherAssignment(
                subjectId: sid,
                classIds: List<String>.from(oldClasses),
              ))
          .toList();
    }

    final rawBlocked = json['blockedSlots'];
    final parsedBlocked = rawBlocked is List
        ? rawBlocked
            .map((e) => e.toString().trim())
            .where((e) => e.isNotEmpty)
            .toList()
        : <String>[];

    return Teacher(
      id: (json['id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      specialty: (json['specialty'] ?? '').toString(),
      assignments: parsedAssignments,
      blockedSlots: parsedBlocked,
    );
  }
}

/// محول Hive اليدوي لنموذج تكليف المعلم
class TeacherAssignmentAdapter extends TypeAdapter<TeacherAssignment> {
  @override
  final int typeId = 5;

  @override
  TeacherAssignment read(BinaryReader reader) {
    final subjectId = reader.readString();
    final clsLen = reader.readInt();
    final classIds = <String>[];
    for (int i = 0; i < clsLen; i++) {
      classIds.add(reader.readString());
    }
    return TeacherAssignment(subjectId: subjectId, classIds: classIds);
  }

  @override
  void write(BinaryWriter writer, TeacherAssignment obj) {
    writer.writeString(obj.subjectId);
    writer.writeInt(obj.classIds.length);
    for (final c in obj.classIds) {
      writer.writeString(c);
    }
  }
}

class _LegacyTeacherTail {
  final List<String> extraSubjectIds;
  final List<String> classIds;

  _LegacyTeacherTail({
    required this.extraSubjectIds,
    required this.classIds,
  });
}

/// محول Hive اليدوي لحفظ وقراءة بيانات المعلمين وتكليفاتهم
/// يدعم القراءة التلقائية والترحيل الآمن للبيانات القديمة (subjectIds + classIds)
class TeacherAdapter extends TypeAdapter<Teacher> {
  @override
  final int typeId = 2;

  static _LegacyTeacherTail? _tryParseLegacyTail(
    Uint8List rem,
    int remainingSubjectsCount,
  ) {
    if (remainingSubjectsCount < 0) return null;
    final bd = ByteData.sublistView(rem);
    int offset = 0;

    String? readStr() {
      if (offset + 4 > rem.length) return null;
      final byteLen = bd.getUint32(offset, Endian.little);
      offset += 4;
      if (byteLen > rem.length - offset) return null;
      final slice = rem.sublist(offset, offset + byteLen);
      offset += byteLen;
      try {
        return utf8.decode(slice);
      } catch (_) {
        return null;
      }
    }

    final extraSubjects = <String>[];
    for (int i = 0; i < remainingSubjectsCount; i++) {
      final s = readStr();
      if (s == null) return null;
      extraSubjects.add(s);
    }

    if (offset + 8 > rem.length) return null;
    final int64Val = bd.getInt64(offset, Endian.little);
    final float64Val = bd.getFloat64(offset, Endian.little);
    final intPos = offset + 8;

    List<String>? tryReadClassList(int clsCount) {
      if (clsCount < 0 || clsCount > 5000) return null;
      offset = intPos;
      final clsIds = <String>[];
      for (int i = 0; i < clsCount; i++) {
        final c = readStr();
        if (c == null) return null;
        clsIds.add(c);
      }
      if (offset != rem.length) return null;
      return clsIds;
    }

    List<String>? classIds;
    if (int64Val >= 0 && int64Val <= 5000) {
      classIds = tryReadClassList(int64Val);
    }
    if (classIds == null &&
        float64Val.isFinite &&
        float64Val == float64Val.roundToDouble() &&
        float64Val >= 0 &&
        float64Val <= 5000) {
      classIds = tryReadClassList(float64Val.toInt());
    }

    if (classIds == null) return null;
    return _LegacyTeacherTail(
      extraSubjectIds: extraSubjects,
      classIds: classIds,
    );
  }

  static final RegExp _blockPattern = RegExp(r'^(day:\d+|\d+-\d+)$');

  static List<String> _readTrailingBlockedSlots(BinaryReader reader) {
    if (reader.availableBytes <= 0) return const [];
    final len = reader.readInt();
    final blocked = <String>[];
    for (int i = 0; i < len && reader.availableBytes > 0; i++) {
      blocked.add(reader.readString());
    }
    return blocked;
  }

  @override
  Teacher read(BinaryReader reader) {
    final id = reader.readString();
    final name = reader.readString();
    final specialty = reader.readString();
    final firstLen = reader.readInt();

    // حالة 0: لا توجد تكليفات (سجل قديم فيه 0 مواد أو سجل حديث قد يحمل حجباً)
    if (firstLen <= 0) {
      bool wasLegacy = false;
      List<String> blocked = const [];
      if (reader.availableBytes > 0) {
        final tailStrings = _readTrailingBlockedSlots(reader);
        if (tailStrings.isNotEmpty &&
            tailStrings.every((s) => _blockPattern.hasMatch(s))) {
          blocked = tailStrings;
        } else {
          wasLegacy = true;
        }
      }
      return Teacher(
        id: id,
        name: name,
        specialty: specialty,
        assignments: const [],
        blockedSlots: blocked,
        migratedFromLegacy: wasLegacy,
      );
    }

    // قراءة أول نص (subjectId في كل من الشكل القديم والحديث)
    final firstSubjectId = reader.readString();
    final assignAdapter = TeacherAssignmentAdapter();

    // حالة 1: مادة واحدة — البنية الثنائية متطابقة بين القديم والحديث مع دعم الحجب الاختياري في النهاية
    if (firstLen == 1) {
      final clsLen = reader.readInt();
      final classIds = <String>[];
      for (int i = 0; i < clsLen; i++) {
        classIds.add(reader.readString());
      }
      final blocked = _readTrailingBlockedSlots(reader);
      return Teacher(
        id: id,
        name: name,
        specialty: specialty,
        assignments: [
          TeacherAssignment(subjectId: firstSubjectId, classIds: classIds),
        ],
        blockedSlots: blocked,
      );
    }

    // حالة 2 فأكثر: فحص تلقائي إن كانت البيانات بالصيغة القديمة (subjectIds + classIds)
    final rem = reader.peekBytes(reader.availableBytes);
    final legacyTail = _tryParseLegacyTail(rem, firstLen - 1);
    if (legacyTail != null) {
      reader.skip(rem.length);
      final allSubjectIds = [firstSubjectId, ...legacyTail.extraSubjectIds];
      final migratedAssignments = allSubjectIds
          .map((sid) => TeacherAssignment(
                subjectId: sid,
                classIds: List<String>.from(legacyTail.classIds),
              ))
          .toList();
      return Teacher(
        id: id,
        name: name,
        specialty: specialty,
        assignments: migratedAssignments,
        migratedFromLegacy: true,
      );
    }

    // القراءة بالصيغة الحديثة (assignments + blockedSlots اختياري)
    final firstClsLen = reader.readInt();
    final firstClassIds = <String>[];
    for (int i = 0; i < firstClsLen; i++) {
      firstClassIds.add(reader.readString());
    }
    final assignments = <TeacherAssignment>[
      TeacherAssignment(subjectId: firstSubjectId, classIds: firstClassIds),
    ];
    for (int i = 1; i < firstLen; i++) {
      assignments.add(assignAdapter.read(reader));
    }
    final blocked = _readTrailingBlockedSlots(reader);

    return Teacher(
      id: id,
      name: name,
      specialty: specialty,
      assignments: assignments,
      blockedSlots: blocked,
    );
  }

  @override
  void write(BinaryWriter writer, Teacher obj) {
    writer.writeString(obj.id);
    writer.writeString(obj.name);
    writer.writeString(obj.specialty);
    writer.writeInt(obj.assignments.length);
    final assignAdapter = TeacherAssignmentAdapter();
    for (final a in obj.assignments) {
      assignAdapter.write(writer, a);
    }
    writer.writeInt(obj.blockedSlots.length);
    for (final b in obj.blockedSlots) {
      writer.writeString(b);
    }
  }
}
