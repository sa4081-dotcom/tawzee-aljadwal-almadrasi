import 'dart:io';
import 'dart:math';

import 'package:flutter/services.dart';
import 'package:intl/intl.dart' hide TextDirection;
import 'package:path_provider/path_provider.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../models/schedule_entry.dart';
import '../models/school_class.dart';
import '../models/subject.dart';
import '../models/teacher.dart';

/// خدمة إنشاء وتصدير ملفات PDF للجدول المدرسي وجدول المعلم باللغة العربية (RTL)
/// مضمونة الطباعة في صفحة واحدة فقط (A4 Landscape) مع تصغير تلقائي للمقاسات
class PdfExportService {
  static const double _pageMargin = 10.0;

  static Future<pw.ThemeData> _loadArabicTheme() async {
    final regularData =
        await rootBundle.load('assets/fonts/Amiri-Regular.ttf');
    final boldData = await rootBundle.load('assets/fonts/Amiri-Bold.ttf');
    final regularFont = pw.Font.ttf(regularData);
    final boldFont = pw.Font.ttf(boldData);

    return pw.ThemeData.withFont(
      base: regularFont,
      bold: boldFont,
    );
  }

  /// تحويل لون المادة إلى لون خلفية خفيف ومقروء داخل خلايا الـ PDF
  static PdfColor _tintColor(int colorValue, {double opacity = 0.13}) {
    final r = (colorValue >> 16) & 0xFF;
    final g = (colorValue >> 8) & 0xFF;
    final b = colorValue & 0xFF;
    final tr = (255 - ((255 - r) * opacity)).round().clamp(0, 255);
    final tg = (255 - ((255 - g) * opacity)).round().clamp(0, 255);
    final tb = (255 - ((255 - b) * opacity)).round().clamp(0, 255);
    return PdfColor.fromInt((0xFF << 24) | (tr << 16) | (tg << 8) | tb);
  }

  static PdfColor _solidColor(int colorValue) {
    return PdfColor.fromInt(colorValue | 0xFF000000);
  }

  static String _formatExportDate() {
    return DateFormat('yyyy/MM/dd - HH:mm').format(DateTime.now());
  }

  /// عنصر نصي آمن داخل خلية الجدول يصغر تلقائياً ليمنع تجاوز الصفحة أو قص النص
  static pw.Widget _scaledCellContent({
    required double maxWidth,
    required double maxHeight,
    required pw.Widget child,
  }) {
    final safeW = max(6.0, maxWidth);
    final safeH = max(6.0, maxHeight);
    return pw.SizedBox(
      width: safeW,
      height: safeH,
      child: pw.FittedBox(
        fit: pw.BoxFit.scaleDown,
        alignment: pw.Alignment.center,
        child: pw.ConstrainedBox(
          constraints: pw.BoxConstraints(maxWidth: safeW),
          child: child,
        ),
      ),
    );
  }

  /// ترويسة علوية مضغوطة وواضحة تملأ عرض الورقة بدون فراغات زائدة
  static pw.Widget _buildTopBanner({
    required double width,
    required double height,
    required String schoolName,
    required String primaryTitle,
    String? subtitle,
  }) {
    final trimmedSchool = schoolName.trim();
    return pw.Container(
      width: width,
      height: height,
      padding: const pw.EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      decoration: pw.BoxDecoration(
        color: PdfColor.fromInt(0xFFF1F5F9),
        border: pw.Border.all(color: PdfColor.fromInt(0xFFCBD5E1), width: 0.6),
        borderRadius: pw.BorderRadius.circular(5),
      ),
      child: pw.FittedBox(
        fit: pw.BoxFit.scaleDown,
        alignment: pw.Alignment.center,
        child: pw.SizedBox(
          width: width - 20,
          child: pw.Row(
            mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
            crossAxisAlignment: pw.CrossAxisAlignment.center,
            children: [
              pw.Row(
                mainAxisSize: pw.MainAxisSize.min,
                children: [
                  if (trimmedSchool.isNotEmpty) ...[
                    pw.Text(
                      trimmedSchool,
                      style: pw.TextStyle(
                        fontSize: 12.5,
                        fontWeight: pw.FontWeight.bold,
                        color: PdfColor.fromInt(0xFF0F766E),
                        lineSpacing: 0,
                      ),
                    ),
                    pw.Text(
                      '  |  ',
                      style: pw.TextStyle(
                        fontSize: 11,
                        color: PdfColor.fromInt(0xFF94A3B8),
                        lineSpacing: 0,
                      ),
                    ),
                  ],
                  pw.Text(
                    primaryTitle,
                    style: pw.TextStyle(
                      fontSize: 12.5,
                      fontWeight: pw.FontWeight.bold,
                      color: PdfColor.fromInt(0xFF0F172A),
                      lineSpacing: 0,
                    ),
                  ),
                ],
              ),
              if (subtitle != null && subtitle.isNotEmpty)
                pw.Text(
                  subtitle,
                  style: pw.TextStyle(
                    fontSize: 9.5,
                    color: PdfColor.fromInt(0xFF475569),
                    lineSpacing: 0,
                  ),
                )
              else
                pw.SizedBox(width: 1),
            ],
          ),
        ),
      ),
    );
  }

  /// سطر تذييل صغير في الأسفل يحتوي على تاريخ الطباعة فقط
  static pw.Widget _buildPrintFooter({
    required double width,
    required double height,
    required String exportDate,
  }) {
    return pw.Container(
      width: width,
      height: height,
      alignment: pw.Alignment.centerRight,
      child: pw.Text(
        'تاريخ الطباعة: $exportDate',
        style: pw.TextStyle(
          fontSize: 7.5,
          color: PdfColor.fromInt(0xFF64748B),
          lineSpacing: 0,
        ),
      ),
    );
  }

  /// إنشاء ملف PDF خاص بمعلم واحد فقط — صفحة واحدة دائماً (A4 Landscape)
  static Future<Uint8List> buildTeacherPdf({
    required String schoolName,
    required Teacher teacher,
    required List<ScheduleEntry> entries,
    required List<SchoolClass> classes,
    required List<Subject> subjects,
  }) async {
    final theme = await _loadArabicTheme();
    final pdf = pw.Document(theme: theme);
    final exportDate = _formatExportDate();

    final teacherEntries =
        entries.where((e) => e.teacherId == teacher.id).toList();
    final classMap = {for (final c in classes) c.id: c};
    final subjectMap = {for (final s in subjects) s.id: s};

    // حساب أقصى عدد حصص لكل يوم حسب الفصول المسجلة
    final maxPerDay = List<int>.filled(5, 0);
    for (int d = 0; d < 5; d++) {
      int m = 0;
      for (final c in classes) {
        if (d < c.periodsPerDay.length) {
          m = max(m, c.periodsPerDay[d]);
        }
      }
      for (final e in teacherEntries.where((e) => e.dayIndex == d)) {
        m = max(m, e.periodIndex + 1);
      }
      maxPerDay[d] = m;
    }
    final maxPeriods = maxPerDay.fold<int>(0, max);

    // ترتيب الأعمدة بصرياً من اليمين إلى اليسار: [الخميس..الأحد، الحصة]
    final dayIndicesRtl = [4, 3, 2, 1, 0];

    final pageFormat = PdfPageFormat.a4.landscape;
    final availW = pageFormat.width - (_pageMargin * 2);
    final availH = pageFormat.height - (_pageMargin * 2);
    const headerH = 28.0;
    const footerH = 12.0;
    const vGap = 4.0;
    final tableH = availH - headerH - footerH - (vGap * 2);

    pdf.addPage(
      pw.Page(
        pageFormat: pageFormat,
        margin: const pw.EdgeInsets.all(_pageMargin),
        build: (context) {
          return pw.Directionality(
            textDirection: pw.TextDirection.rtl,
            child: pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.stretch,
              children: [
                _buildTopBanner(
                  width: availW,
                  height: headerH,
                  schoolName: schoolName,
                  primaryTitle: 'جدول المعلم: ${teacher.name}',
                  subtitle:
                      'التخصص: ${teacher.specialty}  |  إجمالي الحصص: ${teacherEntries.length}',
                ),
                pw.SizedBox(height: vGap),
                if (maxPeriods == 0)
                  pw.SizedBox(
                    width: availW,
                    height: tableH,
                    child: pw.Center(
                      child: pw.Text('لا توجد حصص مسجلة للعرض.'),
                    ),
                  )
                else
                  _buildSingleTeacherTable(
                    tableW: availW,
                    tableH: tableH,
                    maxPeriods: maxPeriods,
                    maxPerDay: maxPerDay,
                    dayIndicesRtl: dayIndicesRtl,
                    teacherEntries: teacherEntries,
                    classMap: classMap,
                    subjectMap: subjectMap,
                  ),
                pw.SizedBox(height: vGap),
                _buildPrintFooter(
                  width: availW,
                  height: footerH,
                  exportDate: exportDate,
                ),
              ],
            ),
          );
        },
      ),
    );

    return pdf.save();
  }

  static pw.Widget _buildSingleTeacherTable({
    required double tableW,
    required double tableH,
    required int maxPeriods,
    required List<int> maxPerDay,
    required List<int> dayIndicesRtl,
    required List<ScheduleEntry> teacherEntries,
    required Map<String, SchoolClass> classMap,
    required Map<String, Subject> subjectMap,
  }) {
    const borderW = 0.6;
    final netH = max(40.0, tableH - ((maxPeriods + 2) * borderW));
    final dayHdrH = (netH * 0.075).clamp(16.0, 28.0);
    final rowH = (netH - dayHdrH) / maxPeriods;

    final periodColW = (tableW * 0.078).clamp(40.0, 64.0);
    final dayColW = ((tableW - periodColW) - (7 * borderW)) / 5.0;

    final padV = (rowH * 0.06).clamp(0.5, 4.0);
    final padH = (dayColW * 0.03).clamp(1.0, 4.0);
    final hdrFs = (dayHdrH * 0.44).clamp(6.5, 11.5);
    final subjFs = (rowH * 0.28).clamp(5.0, 13.0);
    final subFs = (rowH * 0.21).clamp(4.2, 10.0);
    final periodFs = (rowH * 0.24).clamp(5.0, 10.5);
    final emptyFs = (rowH * 0.23).clamp(4.8, 10.5);

    return pw.SizedBox(
      width: tableW,
      height: tableH,
      child: pw.Table(
        border: pw.TableBorder.all(
          color: PdfColor.fromInt(0xFFCBD5E1),
          width: borderW,
        ),
        defaultVerticalAlignment: pw.TableCellVerticalAlignment.middle,
        columnWidths: {
          0: pw.FixedColumnWidth(dayColW),
          1: pw.FixedColumnWidth(dayColW),
          2: pw.FixedColumnWidth(dayColW),
          3: pw.FixedColumnWidth(dayColW),
          4: pw.FixedColumnWidth(dayColW),
          5: pw.FixedColumnWidth(periodColW),
        },
        children: [
          pw.TableRow(
            decoration: pw.BoxDecoration(
              color: PdfColor.fromInt(0xFFE2E8F0),
            ),
            children: [
              ...dayIndicesRtl.map(
                (d) => pw.Container(
                  height: dayHdrH,
                  padding: const pw.EdgeInsets.symmetric(horizontal: 2),
                  alignment: pw.Alignment.center,
                  child: _scaledCellContent(
                    maxWidth: dayColW - 4,
                    maxHeight: dayHdrH - 2,
                    child: pw.Text(
                      SchoolClass.weekDays[d],
                      textAlign: pw.TextAlign.center,
                      style: pw.TextStyle(
                        fontSize: hdrFs,
                        fontWeight: pw.FontWeight.bold,
                        lineSpacing: 0,
                      ),
                    ),
                  ),
                ),
              ),
              pw.Container(
                height: dayHdrH,
                padding: const pw.EdgeInsets.symmetric(horizontal: 2),
                alignment: pw.Alignment.center,
                child: _scaledCellContent(
                  maxWidth: periodColW - 4,
                  maxHeight: dayHdrH - 2,
                  child: pw.Text(
                    'الحصة',
                    textAlign: pw.TextAlign.center,
                    style: pw.TextStyle(
                      fontSize: hdrFs,
                      fontWeight: pw.FontWeight.bold,
                      lineSpacing: 0,
                    ),
                  ),
                ),
              ),
            ],
          ),
          ...List.generate(maxPeriods, (pIdx) {
            return pw.TableRow(
              children: [
                ...dayIndicesRtl.map((dIdx) {
                  if (pIdx >= maxPerDay[dIdx]) {
                    return pw.Container(
                      height: rowH,
                      color: PdfColor.fromInt(0xFFF8FAFC),
                      alignment: pw.Alignment.center,
                      child: _scaledCellContent(
                        maxWidth: dayColW - 2 * padH,
                        maxHeight: rowH - 2 * padV,
                        child: pw.Text(
                          '—',
                          textAlign: pw.TextAlign.center,
                          style: pw.TextStyle(
                            fontSize: emptyFs,
                            color: PdfColor.fromInt(0xFF94A3B8),
                            lineSpacing: 0,
                          ),
                        ),
                      ),
                    );
                  }

                  final matches = teacherEntries.where(
                    (e) => e.dayIndex == dIdx && e.periodIndex == pIdx,
                  );

                  if (matches.isEmpty) {
                    return pw.Container(
                      height: rowH,
                      alignment: pw.Alignment.center,
                      child: _scaledCellContent(
                        maxWidth: dayColW - 2 * padH,
                        maxHeight: rowH - 2 * padV,
                        child: pw.Text(
                          'فراغ',
                          textAlign: pw.TextAlign.center,
                          style: pw.TextStyle(
                            fontSize: emptyFs,
                            color: PdfColor.fromInt(0xFF64748B),
                            lineSpacing: 0,
                          ),
                        ),
                      ),
                    );
                  }

                  final entry = matches.first;
                  final subj = subjectMap[entry.subjectId];
                  final cls = classMap[entry.classId];
                  final colorInt = subj?.colorValue ?? 0xFF0F766E;
                  final subLabel = rowH < 24
                      ? '${cls?.name ?? ''} · ح${pIdx + 1}'
                      : '${cls?.name ?? ''} · الحصة ${pIdx + 1}';

                  return pw.Container(
                    height: rowH,
                    padding: pw.EdgeInsets.symmetric(
                      vertical: padV,
                      horizontal: padH,
                    ),
                    color: _tintColor(colorInt),
                    alignment: pw.Alignment.center,
                    child: _scaledCellContent(
                      maxWidth: dayColW - 2 * padH,
                      maxHeight: rowH - 2 * padV,
                      child: pw.Column(
                        mainAxisSize: pw.MainAxisSize.min,
                        mainAxisAlignment: pw.MainAxisAlignment.center,
                        children: [
                          pw.Text(
                            subj?.name ?? 'مادة',
                            textAlign: pw.TextAlign.center,
                            style: pw.TextStyle(
                              fontSize: subjFs,
                              fontWeight: pw.FontWeight.bold,
                              color: _solidColor(colorInt),
                              lineSpacing: 0,
                            ),
                          ),
                          pw.Text(
                            subLabel,
                            textAlign: pw.TextAlign.center,
                            style: pw.TextStyle(
                              fontSize: subFs,
                              color: PdfColor.fromInt(0xFF334155),
                              lineSpacing: 0,
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                }),
                pw.Container(
                  height: rowH,
                  color: PdfColor.fromInt(0xFFF8FAFC),
                  padding: pw.EdgeInsets.symmetric(horizontal: 2, vertical: padV),
                  alignment: pw.Alignment.center,
                  child: _scaledCellContent(
                    maxWidth: periodColW - 4,
                    maxHeight: rowH - 2 * padV,
                    child: pw.Text(
                      periodColW < 45 ? 'ح${pIdx + 1}' : 'الحصة ${pIdx + 1}',
                      textAlign: pw.TextAlign.center,
                      style: pw.TextStyle(
                        fontSize: periodFs,
                        fontWeight: pw.FontWeight.bold,
                        lineSpacing: 0,
                      ),
                    ),
                  ),
                ),
              ],
            );
          }),
        ],
      ),
    );
  }

  /// حساب أفضل توزيع شبكي (أعمدة × صفوف) لوضع جميع الفصول في صفحة واحدة
  static ({int cols, int rows}) _computeGridDimensions({
    required int count,
    required double gridW,
    required double gridH,
  }) {
    if (count <= 1) return (cols: 1, rows: 1);
    if (count == 2) return (cols: 2, rows: 1);

    int bestCols = 2;
    int bestRows = (count / 2).ceil();
    double bestScore = double.infinity;

    for (int c = 1; c <= count; c++) {
      final r = (count / c).ceil();
      final tileW = gridW / c;
      final tileH = gridH / r;
      final ratio = tileW / tileH;
      final emptySlots = (c * r) - count;
      final score = (ratio - 1.45).abs() + (emptySlots * 0.25);
      if (score < bestScore) {
        bestScore = score;
        bestCols = c;
        bestRows = r;
      }
    }

    return (cols: bestCols, rows: bestRows);
  }

  /// إنشاء ملف PDF لجدول المدرسة (كل الفصول أو فصل واحد) — صفحة واحدة فقط دائماً!
  static Future<Uint8List> buildSchoolPdf({
    required String schoolName,
    required List<SchoolClass> targetClasses,
    required List<ScheduleEntry> entries,
    required List<Subject> subjects,
    required List<Teacher> teachers,
  }) async {
    final theme = await _loadArabicTheme();
    final pdf = pw.Document(theme: theme);
    final exportDate = _formatExportDate();

    final subjectMap = {for (final s in subjects) s.id: s};
    final teacherMap = {for (final t in teachers) t.id: t};
    final dayIndicesRtl = [4, 3, 2, 1, 0];

    final pageFormat = PdfPageFormat.a4.landscape;
    final availW = pageFormat.width - (_pageMargin * 2);
    final availH = pageFormat.height - (_pageMargin * 2);
    const headerH = 26.0;
    const footerH = 12.0;
    const vGap = 4.0;
    final bodyH = availH - headerH - footerH - (vGap * 2);

    pdf.addPage(
      pw.Page(
        pageFormat: pageFormat,
        margin: const pw.EdgeInsets.all(_pageMargin),
        build: (context) {
          if (targetClasses.isEmpty) {
            return pw.Directionality(
              textDirection: pw.TextDirection.rtl,
              child: pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.stretch,
                children: [
                  _buildTopBanner(
                    width: availW,
                    height: headerH,
                    schoolName: schoolName,
                    primaryTitle: 'الجدول المدرسي',
                  ),
                  pw.Expanded(
                    child: pw.Center(
                      child: pw.Text('لا توجد فصول للعرض.'),
                    ),
                  ),
                  _buildPrintFooter(
                    width: availW,
                    height: footerH,
                    exportDate: exportDate,
                  ),
                ],
              ),
            );
          }

          if (targetClasses.length == 1) {
            final cls = targetClasses.first;
            final clsEntries =
                entries.where((e) => e.classId == cls.id).toList();
            final maxPeriods = cls.periodsPerDay.isEmpty
                ? 0
                : cls.periodsPerDay.reduce(max);

            return pw.Directionality(
              textDirection: pw.TextDirection.rtl,
              child: pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.stretch,
                children: [
                  _buildTopBanner(
                    width: availW,
                    height: headerH,
                    schoolName: schoolName,
                    primaryTitle: 'جدول الفصل: ${cls.name} (${cls.stage})',
                    subtitle:
                        'إجمالي الحصص الأسبوعية: ${cls.totalWeeklyPeriods}',
                  ),
                  pw.SizedBox(height: vGap),
                  if (maxPeriods == 0)
                    pw.SizedBox(
                      width: availW,
                      height: bodyH,
                      child: pw.Center(
                        child: pw.Text('لا توجد حصص محددة لهذا الفصل.'),
                      ),
                    )
                  else
                    _buildClassTable(
                      tableW: availW,
                      tableH: bodyH,
                      cls: cls,
                      maxPeriods: maxPeriods,
                      clsEntries: clsEntries,
                      dayIndicesRtl: dayIndicesRtl,
                      subjectMap: subjectMap,
                      teacherMap: teacherMap,
                      compactMode: false,
                    ),
                  pw.SizedBox(height: vGap),
                  _buildPrintFooter(
                    width: availW,
                    height: footerH,
                    exportDate: exportDate,
                  ),
                ],
              ),
            );
          }

          // تصدير كل الفصول في صفحة واحدة فقط عبر شبكة متناسقة تملأ الورقة بالكامل
          final dims = _computeGridDimensions(
            count: targetClasses.length,
            gridW: availW,
            gridH: bodyH,
          );
          final cols = dims.cols;
          final rows = dims.rows;
          final gridGap = targetClasses.length > 8 ? 3.0 : 5.0;
          final tileW = (availW - ((cols - 1) * gridGap)) / cols;
          final tileH = (bodyH - ((rows - 1) * gridGap)) / rows;

          return pw.Directionality(
            textDirection: pw.TextDirection.rtl,
            child: pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.stretch,
              children: [
                _buildTopBanner(
                  width: availW,
                  height: headerH,
                  schoolName: schoolName,
                  primaryTitle: 'الجدول المدرسي',
                  subtitle: 'عدد الفصول: ${targetClasses.length}',
                ),
                pw.SizedBox(height: vGap),
                pw.SizedBox(
                  width: availW,
                  height: bodyH,
                  child: pw.Column(
                    children: List.generate(rows, (rIdx) {
                      return pw.Padding(
                        padding: pw.EdgeInsets.only(
                          bottom: rIdx == rows - 1 ? 0 : gridGap,
                        ),
                        child: pw.Row(
                          crossAxisAlignment: pw.CrossAxisAlignment.start,
                          children: List.generate(cols, (cIdx) {
                            // داخل pw.Directionality(rtl) يبدأ pw.Row من اليمين تلقائياً
                            final classIndex = (rIdx * cols) + cIdx;
                            final gapLeft = cIdx == cols - 1 ? 0.0 : gridGap;

                            if (classIndex >= targetClasses.length) {
                              return pw.Padding(
                                padding: pw.EdgeInsets.only(left: gapLeft),
                                child: pw.SizedBox(width: tileW, height: tileH),
                              );
                            }

                            final cls = targetClasses[classIndex];
                            final clsEntries = entries
                                .where((e) => e.classId == cls.id)
                                .toList();
                            final maxPeriods = cls.periodsPerDay.isEmpty
                                ? 0
                                : cls.periodsPerDay.reduce(max);

                            final cardHdrH =
                                (tileH * 0.11).clamp(10.0, 20.0);
                            final cardTableH =
                                max(20.0, tileH - cardHdrH - 1.2);

                            return pw.Padding(
                              padding: pw.EdgeInsets.only(left: gapLeft),
                              child: pw.Container(
                                width: tileW,
                                height: tileH,
                                decoration: pw.BoxDecoration(
                                  border: pw.Border.all(
                                    color: PdfColor.fromInt(0xFF94A3B8),
                                    width: 0.6,
                                  ),
                                  borderRadius: pw.BorderRadius.circular(3),
                                ),
                                child: pw.Column(
                                  crossAxisAlignment:
                                      pw.CrossAxisAlignment.stretch,
                                  children: [
                                    pw.Container(
                                      width: tileW - 1.2,
                                      height: cardHdrH,
                                      padding: const pw.EdgeInsets.symmetric(
                                        horizontal: 4,
                                      ),
                                      color: PdfColor.fromInt(0xFFF1F5F9),
                                      alignment: pw.Alignment.center,
                                      child: _scaledCellContent(
                                        maxWidth: tileW - 10,
                                        maxHeight: cardHdrH - 2,
                                        child: pw.Text(
                                          tileW >= 185
                                              ? '${cls.name} (${cls.stage})'
                                              : cls.name,
                                          textAlign: pw.TextAlign.center,
                                          style: pw.TextStyle(
                                            fontSize: (cardHdrH * 0.56)
                                                .clamp(5.5, 10.5),
                                            fontWeight: pw.FontWeight.bold,
                                            color: PdfColor.fromInt(0xFF0F172A),
                                            lineSpacing: 0,
                                          ),
                                        ),
                                      ),
                                    ),
                                    if (maxPeriods == 0)
                                      pw.SizedBox(
                                        width: tileW - 1.2,
                                        height: cardTableH,
                                        child: pw.Center(
                                          child: pw.Text(
                                            'لا توجد حصص',
                                            style: pw.TextStyle(
                                              fontSize: 6.5,
                                              color:
                                                  PdfColor.fromInt(0xFF64748B),
                                            ),
                                          ),
                                        ),
                                      )
                                    else
                                      _buildClassTable(
                                        tableW: tileW - 1.2,
                                        tableH: cardTableH,
                                        cls: cls,
                                        maxPeriods: maxPeriods,
                                        clsEntries: clsEntries,
                                        dayIndicesRtl: dayIndicesRtl,
                                        subjectMap: subjectMap,
                                        teacherMap: teacherMap,
                                        compactMode: true,
                                      ),
                                  ],
                                ),
                              ),
                            );
                          }),
                        ),
                      );
                    }),
                  ),
                ),
                pw.SizedBox(height: vGap),
                _buildPrintFooter(
                  width: availW,
                  height: footerH,
                  exportDate: exportDate,
                ),
              ],
            ),
          );
        },
      ),
    );

    return pdf.save();
  }

  static pw.Widget _buildClassTable({
    required double tableW,
    required double tableH,
    required SchoolClass cls,
    required int maxPeriods,
    required List<ScheduleEntry> clsEntries,
    required List<int> dayIndicesRtl,
    required Map<String, Subject> subjectMap,
    required Map<String, Teacher> teacherMap,
    required bool compactMode,
  }) {
    final borderW = compactMode ? (tableH < 150 ? 0.35 : 0.45) : 0.6;
    final netH = max(18.0, tableH - ((maxPeriods + 2) * borderW));
    final dayHdrH = compactMode
        ? (netH * 0.11).clamp(8.5, 18.0)
        : (netH * 0.075).clamp(16.0, 28.0);
    final rowH = (netH - dayHdrH) / maxPeriods;

    final periodColW = compactMode
        ? (tableW * 0.105).clamp(16.0, 40.0)
        : (tableW * 0.078).clamp(40.0, 64.0);
    final dayColW = max(8.0, ((tableW - periodColW) - (7 * borderW)) / 5.0);

    final padV = (rowH * 0.05).clamp(0.4, 4.0);
    final padH = (dayColW * 0.025).clamp(0.5, 4.0);
    final hdrFs = compactMode
        ? min(dayHdrH * 0.46, dayColW * 0.18).clamp(4.0, 9.5)
        : (dayHdrH * 0.44).clamp(6.5, 11.5);
    final subjFs = compactMode
        ? min(rowH * 0.34, dayColW * 0.17).clamp(3.6, 10.5)
        : (rowH * 0.28).clamp(5.0, 13.0);
    final tchrFs = compactMode
        ? min(rowH * 0.26, dayColW * 0.14).clamp(3.0, 8.5)
        : (rowH * 0.21).clamp(4.2, 10.0);
    final periodFs = compactMode
        ? min(rowH * 0.32, periodColW * 0.36).clamp(3.6, 9.5)
        : (rowH * 0.24).clamp(5.0, 10.5);
    final emptyFs = compactMode
        ? (rowH * 0.28).clamp(3.4, 8.5)
        : (rowH * 0.23).clamp(4.8, 10.5);

    return pw.SizedBox(
      width: tableW,
      height: tableH,
      child: pw.Table(
        border: pw.TableBorder.all(
          color: PdfColor.fromInt(0xFFCBD5E1),
          width: borderW,
        ),
        defaultVerticalAlignment: pw.TableCellVerticalAlignment.middle,
        columnWidths: {
          0: pw.FixedColumnWidth(dayColW),
          1: pw.FixedColumnWidth(dayColW),
          2: pw.FixedColumnWidth(dayColW),
          3: pw.FixedColumnWidth(dayColW),
          4: pw.FixedColumnWidth(dayColW),
          5: pw.FixedColumnWidth(periodColW),
        },
        children: [
          pw.TableRow(
            decoration: pw.BoxDecoration(
              color: PdfColor.fromInt(0xFFE2E8F0),
            ),
            children: [
              ...dayIndicesRtl.map((d) {
                final dayText = dayColW >= 72
                    ? '${SchoolClass.weekDays[d]} (${cls.periodsPerDay[d]})'
                    : SchoolClass.weekDays[d];
                return pw.Container(
                  height: dayHdrH,
                  padding: const pw.EdgeInsets.symmetric(horizontal: 1),
                  alignment: pw.Alignment.center,
                  child: _scaledCellContent(
                    maxWidth: dayColW - 2,
                    maxHeight: dayHdrH - 1.5,
                    child: pw.Text(
                      dayText,
                      textAlign: pw.TextAlign.center,
                      style: pw.TextStyle(
                        fontSize: hdrFs,
                        fontWeight: pw.FontWeight.bold,
                        lineSpacing: 0,
                      ),
                    ),
                  ),
                );
              }),
              pw.Container(
                height: dayHdrH,
                padding: const pw.EdgeInsets.symmetric(horizontal: 1),
                alignment: pw.Alignment.center,
                child: _scaledCellContent(
                  maxWidth: periodColW - 2,
                  maxHeight: dayHdrH - 1.5,
                  child: pw.Text(
                    periodColW < 24 ? 'ح' : 'الحصة',
                    textAlign: pw.TextAlign.center,
                    style: pw.TextStyle(
                      fontSize: hdrFs,
                      fontWeight: pw.FontWeight.bold,
                      lineSpacing: 0,
                    ),
                  ),
                ),
              ),
            ],
          ),
          ...List.generate(maxPeriods, (pIdx) {
            return pw.TableRow(
              children: [
                ...dayIndicesRtl.map((dIdx) {
                  if (pIdx >= cls.periodsPerDay[dIdx]) {
                    return pw.Container(
                      height: rowH,
                      color: PdfColor.fromInt(0xFFF8FAFC),
                      alignment: pw.Alignment.center,
                      child: _scaledCellContent(
                        maxWidth: dayColW - 2 * padH,
                        maxHeight: rowH - 2 * padV,
                        child: pw.Text(
                          '—',
                          textAlign: pw.TextAlign.center,
                          style: pw.TextStyle(
                            fontSize: emptyFs,
                            color: PdfColor.fromInt(0xFF94A3B8),
                            lineSpacing: 0,
                          ),
                        ),
                      ),
                    );
                  }

                  final matches = clsEntries.where(
                    (e) => e.dayIndex == dIdx && e.periodIndex == pIdx,
                  );

                  if (matches.isEmpty) {
                    return pw.Container(
                      height: rowH,
                      alignment: pw.Alignment.center,
                      child: _scaledCellContent(
                        maxWidth: dayColW - 2 * padH,
                        maxHeight: rowH - 2 * padV,
                        child: pw.Text(
                          '—',
                          textAlign: pw.TextAlign.center,
                          style: pw.TextStyle(
                            fontSize: emptyFs,
                            color: PdfColor.fromInt(0xFF94A3B8),
                            lineSpacing: 0,
                          ),
                        ),
                      ),
                    );
                  }

                  final entry = matches.first;
                  final subj = subjectMap[entry.subjectId];
                  final teacher = teacherMap[entry.teacherId];
                  final colorInt = subj?.colorValue ?? 0xFF0F766E;

                  return pw.Container(
                    height: rowH,
                    padding: pw.EdgeInsets.symmetric(
                      vertical: padV,
                      horizontal: padH,
                    ),
                    color: _tintColor(colorInt),
                    alignment: pw.Alignment.center,
                    child: _scaledCellContent(
                      maxWidth: dayColW - 2 * padH,
                      maxHeight: rowH - 2 * padV,
                      child: pw.Column(
                        mainAxisSize: pw.MainAxisSize.min,
                        mainAxisAlignment: pw.MainAxisAlignment.center,
                        children: [
                          pw.Text(
                            subj?.name ?? 'مادة',
                            textAlign: pw.TextAlign.center,
                            style: pw.TextStyle(
                              fontSize: subjFs,
                              fontWeight: pw.FontWeight.bold,
                              color: _solidColor(colorInt),
                              lineSpacing: 0,
                            ),
                          ),
                          pw.Text(
                            teacher?.name ?? '',
                            textAlign: pw.TextAlign.center,
                            style: pw.TextStyle(
                              fontSize: tchrFs,
                              color: PdfColor.fromInt(0xFF334155),
                              lineSpacing: 0,
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                }),
                pw.Container(
                  height: rowH,
                  color: PdfColor.fromInt(0xFFF8FAFC),
                  padding: pw.EdgeInsets.symmetric(horizontal: 1, vertical: padV),
                  alignment: pw.Alignment.center,
                  child: _scaledCellContent(
                    maxWidth: periodColW - 2,
                    maxHeight: rowH - 2 * padV,
                    child: pw.Text(
                      periodColW < 28
                          ? '${pIdx + 1}'
                          : (periodColW < 45
                              ? 'ح${pIdx + 1}'
                              : 'الحصة ${pIdx + 1}'),
                      textAlign: pw.TextAlign.center,
                      style: pw.TextStyle(
                        fontSize: periodFs,
                        fontWeight: pw.FontWeight.bold,
                        lineSpacing: 0,
                      ),
                    ),
                  ),
                ),
              ],
            );
          }),
        ],
      ),
    );
  }

  /// إنشاء ملف PDF "الجدول العام للمعلمين - نسخة" على ورقة A4 بالعرض (صفحة واحدة فقط)
  static Future<Uint8List> buildGeneralTeachersPdf({
    required String schoolName,
    required String educationDept,
    required String principalName,
    required List<SchoolClass> classes,
    required List<Subject> subjects,
    required List<Teacher> teachers,
    required List<ScheduleEntry> entries,
    required Set<String> activitySlots,
  }) async {
    final theme = await _loadArabicTheme();
    final pdf = pw.Document(theme: theme);

    final pageFormat = PdfPageFormat.a4.landscape;
    const double margin = 8.0;
    final availW = pageFormat.width - (margin * 2);
    final availH = pageFormat.height - (margin * 2);

    // ترقيم الفصول بالتسلسل حسب ترتيب إدخالها (1، 2، 3...)
    final classNumberMap = <String, int>{
      for (int i = 0; i < classes.length; i++) classes[i].id: i + 1,
    };
    final subjectMap = {for (final s in subjects) s.id: s};

    // حساب عدد حصص كل يوم ديناميكياً من الفصول المدخلة
    final dayPeriods = List<int>.filled(5, 0);
    for (int d = 0; d < 5; d++) {
      int m = 0;
      for (final c in classes) {
        if (d < c.periodsPerDay.length) {
          m = max(m, c.periodsPerDay[d]);
        }
      }
      for (final e in entries.where((e) => e.dayIndex == d)) {
        m = max(m, e.periodIndex + 1);
      }
      dayPeriods[d] = m;
    }
    final totalPeriodCols = dayPeriods.fold<int>(0, (a, b) => a + b);

    const double headerH = 50.0;
    const double footerH = 30.0;
    const double gapV = 4.0;

    // حساب ارتفاع مفتاح الأرقام أسفل الجدول ديناميكياً
    final int legendCols = classes.isEmpty
        ? 1
        : (classes.length <= 5
            ? classes.length
            : min(8, (classes.length / 2).ceil().clamp(4, 8)));
    final int legendRows =
        classes.isEmpty ? 0 : (classes.length / legendCols).ceil();
    final double legendRowH = legendRows <= 2
        ? 14.0
        : (legendRows <= 4 ? 11.5 : (46.0 / legendRows).clamp(5.0, 11.5));
    final double legendH =
        classes.isEmpty ? 0.0 : (11.2 + legendRows * legendRowH);

    final double tableAvailH = max(
      80.0,
      availH - headerH - footerH - (classes.isEmpty ? 0.0 : legendH + gapV) - (gapV * 2),
    );

    final borderDark = PdfColor.fromInt(0xFF334155);
    final borderLight = PdfColor.fromInt(0xFF94A3B8);
    final freeGray = PdfColor.fromInt(0xFFE5E7EB);
    final headerBg = PdfColor.fromInt(0xFFF1F5F9);
    final subHeaderBg = PdfColor.fromInt(0xFFE2E8F0);
    final activityBg = PdfColor.fromInt(0xFFFEF9C3);

    bool isActivity(String teacherId, int dayIdx, int periodIdx, Subject? subj) {
      if (subj != null && subj.name.contains('نشاط')) return true;
      if (activitySlots.contains('$dayIdx-$periodIdx')) return true;
      if (activitySlots.contains('t:$teacherId:$dayIdx-$periodIdx')) return true;
      return false;
    }

    pdf.addPage(
      pw.Page(
        pageFormat: pageFormat,
        margin: const pw.EdgeInsets.all(margin),
        build: (context) {
          final double innerW = availW - 1.6;
          final double teacherColW = (innerW * 0.14).clamp(58.0, 116.0);
          final double periodColW =
              totalPeriodCols > 0 ? (innerW - teacherColW) / totalPeriodCols : innerW - teacherColW;

          final double daysHdrH = (tableAvailH * 0.065).clamp(12.0, 18.0);
          final double periodsHdrH = (tableAvailH * 0.055).clamp(10.0, 16.0);
          final double bodyInnerH = max(20.0, tableAvailH - 1.6 - daysHdrH - periodsHdrH);
          final int nTeachers = max(1, teachers.length);
          final double teacherRowH = bodyInnerH / nTeachers;

          final double teacherFs =
              min(teacherRowH * 0.42, teacherColW * 0.15).clamp(4.0, 10.0);
          final double cellNumFs =
              min(teacherRowH * 0.48, periodColW * 0.50).clamp(3.8, 10.5);
          final double actFs =
              min(teacherRowH * 0.34, periodColW * 0.28).clamp(3.0, 7.5);
          final double dayHdrFs = (daysHdrH * 0.50).clamp(5.5, 9.5);
          final double pNumFs =
              min(periodsHdrH * 0.52, periodColW * 0.48).clamp(3.8, 8.5);

          return pw.Directionality(
            textDirection: pw.TextDirection.rtl,
            child: pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.stretch,
              children: [
                // 1. الترويسة الرسمية أعلى الورقة
                pw.Container(
                  width: availW,
                  height: headerH,
                  padding: const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: pw.BoxDecoration(
                    border: pw.Border(
                      bottom: pw.BorderSide(color: borderDark, width: 1.0),
                    ),
                  ),
                  child: pw.Row(
                    crossAxisAlignment: pw.CrossAxisAlignment.center,
                    children: [
                      pw.Expanded(
                        flex: 3,
                        child: _scaledCellContent(
                          maxWidth: availW * 0.30,
                          maxHeight: headerH - 4,
                          child: pw.Column(
                            crossAxisAlignment: pw.CrossAxisAlignment.start,
                            mainAxisSize: pw.MainAxisSize.min,
                            children: [
                              pw.Text(
                                'المملكة العربية السعودية',
                                style: pw.TextStyle(
                                  fontSize: 8.5,
                                  fontWeight: pw.FontWeight.bold,
                                  lineSpacing: 0,
                                ),
                              ),
                              pw.Text(
                                'وزارة التعليم',
                                style: pw.TextStyle(
                                  fontSize: 8.5,
                                  fontWeight: pw.FontWeight.bold,
                                  lineSpacing: 0,
                                ),
                              ),
                              pw.Text(
                                educationDept.trim().isNotEmpty
                                    ? 'إدارة التعليم: ${educationDept.trim()}'
                                    : 'إدارة التعليم',
                                style: pw.TextStyle(
                                  fontSize: 8.0,
                                  lineSpacing: 0,
                                ),
                              ),
                              pw.Text(
                                schoolName.trim().isNotEmpty
                                    ? 'المدرسة: ${schoolName.trim()}'
                                    : 'المدرسة: ........................',
                                style: pw.TextStyle(
                                  fontSize: 8.0,
                                  fontWeight: pw.FontWeight.bold,
                                  lineSpacing: 0,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      pw.Expanded(
                        flex: 4,
                        child: pw.Center(
                          child: pw.Container(
                            padding: const pw.EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 4,
                            ),
                            decoration: pw.BoxDecoration(
                              color: headerBg,
                              border: pw.Border.all(color: borderDark, width: 0.8),
                              borderRadius: pw.BorderRadius.circular(4),
                            ),
                            child: pw.Text(
                              'الجدول العام للمعلمين - نسخة',
                              textAlign: pw.TextAlign.center,
                              style: pw.TextStyle(
                                fontSize: 12.5,
                                fontWeight: pw.FontWeight.bold,
                                color: PdfColor.fromInt(0xFF0F172A),
                                lineSpacing: 0,
                              ),
                            ),
                          ),
                        ),
                      ),
                      pw.Expanded(
                        flex: 3,
                        child: pw.Align(
                          alignment: pw.Alignment.centerLeft,
                          child: pw.Text(
                            'عدد المعلمين: ${teachers.length}  |  عدد الفصول: ${classes.length}',
                            style: pw.TextStyle(
                              fontSize: 8.0,
                              color: PdfColor.fromInt(0xFF475569),
                              lineSpacing: 0,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                pw.SizedBox(height: gapV),

                // 2. شبكة الجدول العام للمعلمين (من اليمين إلى اليسار)
                if (totalPeriodCols == 0)
                  pw.SizedBox(
                    width: availW,
                    height: tableAvailH,
                    child: pw.Center(
                      child: pw.Text('أضف الفصول والحصص لعرض الجدول العام للمعلمين.'),
                    ),
                  )
                else
                  pw.Container(
                    width: availW,
                    height: tableAvailH,
                    decoration: pw.BoxDecoration(
                      border: pw.Border.all(color: borderDark, width: 0.8),
                    ),
                    child: pw.Column(
                      children: [
                        // صف الرأس (المعلم + الأيام + أرقام الحصص 1..N)
                        pw.Row(
                          crossAxisAlignment: pw.CrossAxisAlignment.start,
                          children: [
                            pw.Container(
                              width: teacherColW,
                              height: daysHdrH + periodsHdrH,
                              decoration: pw.BoxDecoration(
                                color: subHeaderBg,
                                border: pw.Border(
                                  left: pw.BorderSide(color: borderDark, width: 0.9),
                                  bottom: pw.BorderSide(color: borderDark, width: 0.8),
                                ),
                              ),
                              alignment: pw.Alignment.center,
                              child: _scaledCellContent(
                                maxWidth: teacherColW - 4,
                                maxHeight: daysHdrH + periodsHdrH - 2,
                                child: pw.Text(
                                  'المعلم',
                                  textAlign: pw.TextAlign.center,
                                  style: pw.TextStyle(
                                    fontSize: dayHdrFs,
                                    fontWeight: pw.FontWeight.bold,
                                    lineSpacing: 0,
                                  ),
                                ),
                              ),
                            ),
                            ...List.generate(5, (dIdx) {
                              final pCount = dayPeriods[dIdx];
                              if (pCount == 0) return pw.SizedBox();
                              final dayW = pCount * periodColW;
                              final isLastDay = dIdx == 4;

                              return pw.SizedBox(
                                width: dayW,
                                height: daysHdrH + periodsHdrH,
                                child: pw.Column(
                                  children: [
                                    pw.Container(
                                      width: dayW,
                                      height: daysHdrH,
                                      decoration: pw.BoxDecoration(
                                        color: subHeaderBg,
                                        border: pw.Border(
                                          left: isLastDay
                                              ? pw.BorderSide.none
                                              : pw.BorderSide(color: borderDark, width: 0.9),
                                          bottom: pw.BorderSide(color: borderLight, width: 0.6),
                                        ),
                                      ),
                                      alignment: pw.Alignment.center,
                                      child: _scaledCellContent(
                                        maxWidth: dayW - 2,
                                        maxHeight: daysHdrH - 1,
                                        child: pw.Text(
                                          SchoolClass.weekDays[dIdx],
                                          textAlign: pw.TextAlign.center,
                                          style: pw.TextStyle(
                                            fontSize: dayHdrFs,
                                            fontWeight: pw.FontWeight.bold,
                                            lineSpacing: 0,
                                          ),
                                        ),
                                      ),
                                    ),
                                    pw.Row(
                                      children: List.generate(pCount, (pIdx) {
                                        final isEndOfDay = pIdx == pCount - 1;
                                        return pw.Container(
                                          width: periodColW,
                                          height: periodsHdrH,
                                          decoration: pw.BoxDecoration(
                                            color: headerBg,
                                            border: pw.Border(
                                              left: (isLastDay && isEndOfDay)
                                                  ? pw.BorderSide.none
                                                  : pw.BorderSide(
                                                      color: isEndOfDay ? borderDark : borderLight,
                                                      width: isEndOfDay ? 0.9 : 0.45,
                                                    ),
                                              bottom: pw.BorderSide(color: borderDark, width: 0.8),
                                            ),
                                          ),
                                          alignment: pw.Alignment.center,
                                          child: _scaledCellContent(
                                            maxWidth: periodColW - 1,
                                            maxHeight: periodsHdrH - 1,
                                            child: pw.Text(
                                              '${pIdx + 1}',
                                              textAlign: pw.TextAlign.center,
                                              style: pw.TextStyle(
                                                fontSize: pNumFs,
                                                fontWeight: pw.FontWeight.bold,
                                                lineSpacing: 0,
                                              ),
                                            ),
                                          ),
                                        );
                                      }),
                                    ),
                                  ],
                                ),
                              );
                            }),
                          ],
                        ),

                        // صفوف المعلمين مرتبين حسب إدخالهم
                        if (teachers.isEmpty)
                          pw.Container(
                            width: innerW,
                            height: bodyInnerH,
                            alignment: pw.Alignment.center,
                            child: pw.Text(
                              'لا يوجد معلمون مسجلون.',
                              style: pw.TextStyle(fontSize: 9),
                            ),
                          )
                        else
                          ...List.generate(teachers.length, (tIdx) {
                            final teacher = teachers[tIdx];
                            final isLastTeacher = tIdx == teachers.length - 1;
                            final teacherEntries = entries
                                .where((e) => e.teacherId == teacher.id)
                                .toList();

                            return pw.Row(
                              children: [
                                pw.Container(
                                  width: teacherColW,
                                  height: teacherRowH,
                                  padding: const pw.EdgeInsets.symmetric(horizontal: 3),
                                  decoration: pw.BoxDecoration(
                                    color: PdfColor.fromInt(0xFFF8FAFC),
                                    border: pw.Border(
                                      left: pw.BorderSide(color: borderDark, width: 0.9),
                                      bottom: isLastTeacher
                                          ? pw.BorderSide.none
                                          : pw.BorderSide(color: borderLight, width: 0.45),
                                    ),
                                  ),
                                  alignment: pw.Alignment.centerRight,
                                  child: _scaledCellContent(
                                    maxWidth: teacherColW - 6,
                                    maxHeight: teacherRowH - 1.5,
                                    child: pw.Text(
                                      teacher.name,
                                      textAlign: pw.TextAlign.right,
                                      style: pw.TextStyle(
                                        fontSize: teacherFs,
                                        fontWeight: pw.FontWeight.bold,
                                        color: PdfColor.fromInt(0xFF0F172A),
                                        lineSpacing: 0,
                                      ),
                                    ),
                                  ),
                                ),
                                ...List.generate(5, (dIdx) {
                                  final pCount = dayPeriods[dIdx];
                                  if (pCount == 0) return pw.SizedBox();
                                  final isLastDay = dIdx == 4;

                                  return pw.Row(
                                    children: List.generate(pCount, (pIdx) {
                                      final isEndOfDay = pIdx == pCount - 1;
                                      final matches = teacherEntries.where(
                                        (e) =>
                                            e.dayIndex == dIdx &&
                                            e.periodIndex == pIdx,
                                      );
                                      final entry =
                                          matches.isEmpty ? null : matches.first;
                                      final subj = entry != null
                                          ? subjectMap[entry.subjectId]
                                          : null;

                                      final activity = isActivity(
                                        teacher.id,
                                        dIdx,
                                        pIdx,
                                        subj,
                                      );
                                      final int? clsNum = entry != null
                                          ? classNumberMap[entry.classId]
                                          : null;

                                      PdfColor cellBg;
                                      String cellText = '';
                                      double cellFs = cellNumFs;
                                      PdfColor textColor =
                                          PdfColor.fromInt(0xFF0F172A);

                                      if (activity) {
                                        cellBg = activityBg;
                                        cellText = 'نشاط';
                                        cellFs = actFs;
                                        textColor = PdfColor.fromInt(0xFF713F12);
                                      } else if (clsNum != null) {
                                        cellBg = PdfColors.white;
                                        cellText = '$clsNum';
                                      } else {
                                        cellBg = freeGray;
                                      }

                                      return pw.Container(
                                        width: periodColW,
                                        height: teacherRowH,
                                        decoration: pw.BoxDecoration(
                                          color: cellBg,
                                          border: pw.Border(
                                            left: (isLastDay && isEndOfDay)
                                                ? pw.BorderSide.none
                                                : pw.BorderSide(
                                                    color: isEndOfDay
                                                        ? borderDark
                                                        : borderLight,
                                                    width: isEndOfDay ? 0.9 : 0.45,
                                                  ),
                                            bottom: isLastTeacher
                                                ? pw.BorderSide.none
                                                : pw.BorderSide(
                                                    color: borderLight,
                                                    width: 0.45,
                                                  ),
                                          ),
                                        ),
                                        alignment: pw.Alignment.center,
                                        child: cellText.isEmpty
                                            ? pw.SizedBox()
                                            : _scaledCellContent(
                                                maxWidth: periodColW - 1,
                                                maxHeight: teacherRowH - 1,
                                                child: pw.Text(
                                                  cellText,
                                                  textAlign: pw.TextAlign.center,
                                                  style: pw.TextStyle(
                                                    fontSize: cellFs,
                                                    fontWeight: pw.FontWeight.bold,
                                                    color: textColor,
                                                    lineSpacing: 0,
                                                  ),
                                                ),
                                              ),
                                      );
                                    }),
                                  );
                                }),
                              ],
                            );
                          }),
                      ],
                    ),
                  ),

                // 3. مفتاح أرقام الفصول أسفل الجدول
                if (classes.isNotEmpty) ...[
                  pw.SizedBox(height: gapV),
                  pw.Container(
                    width: availW,
                    height: legendH,
                    decoration: pw.BoxDecoration(
                      border: pw.Border.all(color: borderDark, width: 0.6),
                      color: PdfColors.white,
                    ),
                    child: pw.Column(
                      children: [
                        pw.Container(
                          width: availW - 1.2,
                          height: 10.0,
                          color: subHeaderBg,
                          alignment: pw.Alignment.center,
                          child: pw.Text(
                            'مفتاح أرقام الفصول',
                            style: pw.TextStyle(
                              fontSize: 6.5,
                              fontWeight: pw.FontWeight.bold,
                              lineSpacing: 0,
                            ),
                          ),
                        ),
                        ...List.generate(legendRows, (rIdx) {
                          final itemW = (availW - 1.2) / legendCols;
                          return pw.Row(
                            children: List.generate(legendCols, (cIdx) {
                              final idx = (rIdx * legendCols) + cIdx;
                              final isLastCol = cIdx == legendCols - 1;
                              final isLastRow = rIdx == legendRows - 1;
                              final label = idx < classes.length
                                  ? '${idx + 1} = ${classes[idx].name}'
                                  : '';
                              return pw.Container(
                                width: itemW,
                                height: legendRowH,
                                padding: const pw.EdgeInsets.symmetric(horizontal: 2),
                                decoration: pw.BoxDecoration(
                                  border: pw.Border(
                                    left: isLastCol
                                        ? pw.BorderSide.none
                                        : pw.BorderSide(color: borderLight, width: 0.4),
                                    bottom: isLastRow
                                        ? pw.BorderSide.none
                                        : pw.BorderSide(color: borderLight, width: 0.4),
                                  ),
                                ),
                                alignment: pw.Alignment.center,
                                child: label.isEmpty
                                    ? pw.SizedBox()
                                    : _scaledCellContent(
                                        maxWidth: itemW - 4,
                                        maxHeight: legendRowH - 1,
                                        child: pw.Text(
                                          label,
                                          textAlign: pw.TextAlign.center,
                                          style: pw.TextStyle(
                                            fontSize: (legendRowH * 0.54).clamp(5.0, 8.0),
                                            fontWeight: pw.FontWeight.bold,
                                            lineSpacing: 0,
                                          ),
                                        ),
                                      ),
                              );
                            }),
                          );
                        }),
                      ],
                    ),
                  ),
                ],

                pw.SizedBox(height: gapV),

                // 4. التذييل الرسمي والاعتماد وتوقيع قائد المدرسة
                pw.SizedBox(
                  width: availW,
                  height: footerH,
                  child: pw.Row(
                    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                    crossAxisAlignment: pw.CrossAxisAlignment.center,
                    children: [
                      pw.Text(
                        'تعتمد هذه النسخة ويعمل بها من تاريخه',
                        style: pw.TextStyle(
                          fontSize: 8.5,
                          fontWeight: pw.FontWeight.bold,
                          color: PdfColor.fromInt(0xFF0F172A),
                          lineSpacing: 0,
                        ),
                      ),
                      pw.Column(
                        crossAxisAlignment: pw.CrossAxisAlignment.center,
                        mainAxisAlignment: pw.MainAxisAlignment.center,
                        children: [
                          pw.Text(
                            principalName.trim().isNotEmpty
                                ? 'قائد المدرسة: ${principalName.trim()}'
                                : 'قائد المدرسة',
                            style: pw.TextStyle(
                              fontSize: 8.5,
                              fontWeight: pw.FontWeight.bold,
                              color: PdfColor.fromInt(0xFF0F172A),
                              lineSpacing: 0,
                            ),
                          ),
                          pw.SizedBox(height: 6),
                          pw.Text(
                            'التوقيع: ........................................',
                            style: pw.TextStyle(
                              fontSize: 8.0,
                              color: PdfColor.fromInt(0xFF475569),
                              lineSpacing: 0,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );

    return pdf.save();
  }

  /// حفظ ملف PDF محلياً في مجلد التطبيق/التنزيلات وإرجاع المسار الكامل
  static Future<String> savePdfToDevice({
    required Uint8List bytes,
    required String fileName,
  }) async {
    Directory? dir;
    try {
      dir = await getDownloadsDirectory();
    } catch (_) {
      dir = null;
    }
    dir ??= await getApplicationDocumentsDirectory();

    final safeName = fileName.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
    final file = File('${dir.path}/$safeName');
    await file.writeAsBytes(bytes, flush: true);
    return file.path;
  }
}
