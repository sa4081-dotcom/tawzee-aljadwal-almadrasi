import 'package:hive/hive.dart';

/// نموذج المادة الدراسية
/// يحتوي على اسم المادة، لونها المميز، وعدد حصصها لكل فصل على حدة
class Subject {
  final String id;
  final String name;
  final int colorValue;

  /// خريطة تربط معرف كل فصل بعدد الحصص الأسبوعية لهذه المادة في ذلك الفصل
  final Map<String, int> periodsPerClass;

  Subject({
    required this.id,
    required this.name,
    required this.colorValue,
    Map<String, int>? periodsPerClass,
  }) : periodsPerClass = Map<String, int>.from(periodsPerClass ?? {});

  /// إرجاع عدد حصص المادة لفصل محدد (0 إذا لم يُحدد)
  int periodsForClass(String classId) => periodsPerClass[classId] ?? 0;

  /// إجمالي الحصص المسندة للمادة عبر جميع الفصول
  int get totalPeriods =>
      periodsPerClass.values.fold<int>(0, (sum, count) => sum + count);

  Subject copyWith({
    String? id,
    String? name,
    int? colorValue,
    Map<String, int>? periodsPerClass,
  }) {
    return Subject(
      id: id ?? this.id,
      name: name ?? this.name,
      colorValue: colorValue ?? this.colorValue,
      periodsPerClass: periodsPerClass ?? this.periodsPerClass,
    );
  }
}

/// محول Hive اليدوي لحفظ وقراءة بيانات المواد
class SubjectAdapter extends TypeAdapter<Subject> {
  @override
  final int typeId = 1;

  @override
  Subject read(BinaryReader reader) {
    final id = reader.readString();
    final name = reader.readString();
    final colorValue = reader.readInt();
    final mapLen = reader.readInt();
    final periodsPerClass = <String, int>{};
    for (int i = 0; i < mapLen; i++) {
      final k = reader.readString();
      final v = reader.readInt();
      periodsPerClass[k] = v;
    }
    return Subject(
      id: id,
      name: name,
      colorValue: colorValue,
      periodsPerClass: periodsPerClass,
    );
  }

  @override
  void write(BinaryWriter writer, Subject obj) {
    writer.writeString(obj.id);
    writer.writeString(obj.name);
    writer.writeInt(obj.colorValue);
    writer.writeInt(obj.periodsPerClass.length);
    obj.periodsPerClass.forEach((key, value) {
      writer.writeString(key);
      writer.writeInt(value);
    });
  }
}
