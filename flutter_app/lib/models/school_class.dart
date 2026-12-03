import 'package:hive/hive.dart';

/// نموذج الفصل الدراسي
/// يحتوي على اسم الفصل، المرحلة الدراسية، وعدد الحصص لكل يوم من الأحد إلى الخميس
class SchoolClass {
  final String id;
  final String name;
  final String stage;

  /// قائمة من 5 عناصر تمثل عدد الحصص لكل يوم:
  /// [0] الأحد، [1] الاثنين، [2] الثلاثاء، [3] الأربعاء، [4] الخميس
  final List<int> periodsPerDay;

  static const List<String> weekDays = [
    'الأحد',
    'الاثنين',
    'الثلاثاء',
    'الأربعاء',
    'الخميس',
  ];

  SchoolClass({
    required this.id,
    required this.name,
    required this.stage,
    required List<int> periodsPerDay,
  }) : periodsPerDay = List<int>.from(periodsPerDay);

  /// إجمالي عدد الحصص الأسبوعية للفصل
  int get totalWeeklyPeriods =>
      periodsPerDay.fold<int>(0, (sum, count) => sum + count);

  SchoolClass copyWith({
    String? id,
    String? name,
    String? stage,
    List<int>? periodsPerDay,
  }) {
    return SchoolClass(
      id: id ?? this.id,
      name: name ?? this.name,
      stage: stage ?? this.stage,
      periodsPerDay: periodsPerDay ?? this.periodsPerDay,
    );
  }
}

/// محول Hive اليدوي لحفظ وقراءة بيانات الفصول بدون الحاجة إلى build_runner
class SchoolClassAdapter extends TypeAdapter<SchoolClass> {
  @override
  final int typeId = 0;

  @override
  SchoolClass read(BinaryReader reader) {
    final id = reader.readString();
    final name = reader.readString();
    final stage = reader.readString();
    final periodsLen = reader.readInt();
    final periodsPerDay = <int>[];
    for (int i = 0; i < periodsLen; i++) {
      periodsPerDay.add(reader.readInt());
    }
    return SchoolClass(
      id: id,
      name: name,
      stage: stage,
      periodsPerDay: periodsPerDay,
    );
  }

  @override
  void write(BinaryWriter writer, SchoolClass obj) {
    writer.writeString(obj.id);
    writer.writeString(obj.name);
    writer.writeString(obj.stage);
    writer.writeInt(obj.periodsPerDay.length);
    for (final p in obj.periodsPerDay) {
      writer.writeInt(p);
    }
  }
}
