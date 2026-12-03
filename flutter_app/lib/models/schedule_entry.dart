import 'package:hive/hive.dart';

/// خلية واحدة في الجدول المدرسي تمثل حصة في يوم محدد وفصل محدد
class ScheduleEntry {
  final String classId;
  final int dayIndex; // 0 = الأحد .. 4 = الخميس
  final int periodIndex; // 0 = الحصة الأولى ..
  final String subjectId;
  final String teacherId;

  ScheduleEntry({
    required this.classId,
    required this.dayIndex,
    required this.periodIndex,
    required this.subjectId,
    required this.teacherId,
  });
}

/// حصة مثبتة يدوياً قبل التوزيع التلقائي
class PinnedSlot {
  final String classId;
  final int dayIndex;
  final int periodIndex;
  final String subjectId;
  final String teacherId;

  PinnedSlot({
    required this.classId,
    required this.dayIndex,
    required this.periodIndex,
    required this.subjectId,
    required this.teacherId,
  });

  Map<String, dynamic> toJson() => {
        'classId': classId,
        'dayIndex': dayIndex,
        'periodIndex': periodIndex,
        'subjectId': subjectId,
        'teacherId': teacherId,
      };

  factory PinnedSlot.fromJson(Map<String, dynamic> json) {
    return PinnedSlot(
      classId: (json['classId'] ?? '').toString(),
      dayIndex: json['dayIndex'] is num
          ? (json['dayIndex'] as num).toInt()
          : int.tryParse('${json['dayIndex']}') ?? 0,
      periodIndex: json['periodIndex'] is num
          ? (json['periodIndex'] as num).toInt()
          : int.tryParse('${json['periodIndex']}') ?? 0,
      subjectId: (json['subjectId'] ?? '').toString(),
      teacherId: (json['teacherId'] ?? '').toString(),
    );
  }
}

/// جدول محفوظ (منشور أو مسودة)
class SavedSchedule {
  final String id;
  final String title;
  final DateTime createdAt;
  final bool isPublished;
  final List<ScheduleEntry> entries;

  SavedSchedule({
    required this.id,
    required this.title,
    required this.createdAt,
    required this.isPublished,
    required this.entries,
  });

  SavedSchedule copyWith({
    String? id,
    String? title,
    DateTime? createdAt,
    bool? isPublished,
    List<ScheduleEntry>? entries,
  }) {
    return SavedSchedule(
      id: id ?? this.id,
      title: title ?? this.title,
      createdAt: createdAt ?? this.createdAt,
      isPublished: isPublished ?? this.isPublished,
      entries: entries ?? this.entries,
    );
  }
}

class ScheduleEntryAdapter extends TypeAdapter<ScheduleEntry> {
  @override
  final int typeId = 3;

  @override
  ScheduleEntry read(BinaryReader reader) {
    return ScheduleEntry(
      classId: reader.readString(),
      dayIndex: reader.readInt(),
      periodIndex: reader.readInt(),
      subjectId: reader.readString(),
      teacherId: reader.readString(),
    );
  }

  @override
  void write(BinaryWriter writer, ScheduleEntry obj) {
    writer.writeString(obj.classId);
    writer.writeInt(obj.dayIndex);
    writer.writeInt(obj.periodIndex);
    writer.writeString(obj.subjectId);
    writer.writeString(obj.teacherId);
  }
}

class SavedScheduleAdapter extends TypeAdapter<SavedSchedule> {
  @override
  final int typeId = 4;

  @override
  SavedSchedule read(BinaryReader reader) {
    final id = reader.readString();
    final title = reader.readString();
    final createdAt = DateTime.fromMillisecondsSinceEpoch(reader.readInt());
    final isPublished = reader.readBool();
    final len = reader.readInt();
    final entries = <ScheduleEntry>[];
    for (int i = 0; i < len; i++) {
      entries.add(ScheduleEntryAdapter().read(reader));
    }
    return SavedSchedule(
      id: id,
      title: title,
      createdAt: createdAt,
      isPublished: isPublished,
      entries: entries,
    );
  }

  @override
  void write(BinaryWriter writer, SavedSchedule obj) {
    writer.writeString(obj.id);
    writer.writeString(obj.title);
    writer.writeInt(obj.createdAt.millisecondsSinceEpoch);
    writer.writeBool(obj.isPublished);
    writer.writeInt(obj.entries.length);
    final entryAdapter = ScheduleEntryAdapter();
    for (final e in obj.entries) {
      entryAdapter.write(writer, e);
    }
  }
}
