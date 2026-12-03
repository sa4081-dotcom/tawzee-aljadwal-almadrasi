import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:provider/provider.dart';

import 'models/schedule_entry.dart';
import 'models/school_class.dart';
import 'models/subject.dart';
import 'models/teacher.dart';
import 'providers/school_provider.dart';
import 'screens/home_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  bool hiveReady = false;
  try {
    // تهيئة Hive للتخزين المحلي مع مهلة ومنع تعليق التطبيق في الوضع الخفي أو سفاري
    await Hive.initFlutter().timeout(const Duration(seconds: 4));

    // تسجيل المحولات اليدوية لجميع النماذج
    Hive.registerAdapter(SchoolClassAdapter());
    Hive.registerAdapter(SubjectAdapter());
    Hive.registerAdapter(TeacherAssignmentAdapter());
    Hive.registerAdapter(TeacherAdapter());
    Hive.registerAdapter(ScheduleEntryAdapter());
    Hive.registerAdapter(SavedScheduleAdapter());
    hiveReady = true;
  } catch (_) {
    hiveReady = false;
  }

  final schoolProvider = SchoolProvider();
  try {
    await schoolProvider.init(hiveAvailable: hiveReady);
  } catch (_) {
    // المتابعة بوضع الذاكرة المؤقتة حتى لا تظهر شاشة بيضاء أبداً
  }

  runApp(
    ChangeNotifierProvider<SchoolProvider>.value(
      value: schoolProvider,
      child: const SchoolTimetableApp(),
    ),
  );
}

class SchoolTimetableApp extends StatelessWidget {
  const SchoolTimetableApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'توزيع الجدول المدرسي',
      debugShowCheckedModeBanner: false,
      // دعم اللغة العربية واتجاه RTL بالكامل
      locale: const Locale('ar', 'SA'),
      supportedLocales: const [Locale('ar', 'SA')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      builder: (context, child) {
        return Directionality(
          textDirection: TextDirection.rtl,
          child: child ?? const SizedBox.shrink(),
        );
      },
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0F766E),
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: const Color(0xFFF8FAFC),
        cardTheme: CardThemeData(
          elevation: 0,
          color: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
        ),
        appBarTheme: const AppBarTheme(
          backgroundColor: Colors.white,
          foregroundColor: Color(0xFF0F172A),
          elevation: 0,
          scrolledUnderElevation: 1,
          centerTitle: false,
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: const Color(0xFFF8FAFC),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: Color(0xFF0F766E), width: 1.8),
          ),
        ),
      ),
      home: const HomeScreen(),
    );
  }
}
