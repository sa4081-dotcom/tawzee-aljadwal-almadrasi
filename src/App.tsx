import { Component, ErrorInfo, ReactNode, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  DoorOpen,
  GraduationCap,
  Grid2x2,
  LayoutDashboard,
  Settings,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { SchoolProvider, useSchool } from './context/SchoolContext';
import { AuthView } from './components/AuthView';
import { ClassesView } from './components/ClassesView';
import { GeneralTeachersScheduleView } from './components/GeneralTeachersScheduleView';
import { AppTab, HomeView } from './components/HomeView';
import { ManualPinView } from './components/ManualPinView';
import { ScheduleResultView } from './components/ScheduleResultView';
import { SettingsView } from './components/SettingsView';
import { SubjectsView } from './components/SubjectsView';
import { TeacherProfileView } from './components/TeacherProfileView';
import { TeachersView } from './components/TeachersView';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message ?? '' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // منع ظهور صفحة بيضاء عند أي خطأ غير متوقع
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-900"
        >
          <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <h1 className="font-display text-lg font-bold text-slate-900">
              الجدول المدرسي
            </h1>
            <p className="mt-2 text-xs text-slate-600">
              حدث عارض تقني غير متوقع في المتصفح. يمكنك إعادة تحميل الصفحة للاستمرار.
            </p>
            {this.state.message && (
              <p className="mt-2 rounded-lg bg-slate-100 p-2 text-xs text-slate-500">
                {this.state.message}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 inline-flex h-8 items-center rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppShell() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(
    null
  );
  const {
    authUser,
    authLoading,
    isPasswordRecovery,
    clearPasswordRecovery,
    generateSchedule,
    isInMemoryMode,
    isOnline,
    isSyncing,
    syncIssue,
    retryCloudSync,
  } = useSchool();

  if (authLoading) {
    return (
      <div
        dir="rtl"
        className="flex min-h-screen items-center justify-center bg-slate-50 p-6"
      >
        <div className="rounded-3xl border border-slate-200 bg-white px-6 py-5 text-center shadow-xs">
          <div className="font-display text-xl font-bold text-slate-900">
            الجدول المدرسي
          </div>
          <p className="mt-1.5 text-xs text-slate-500">جارٍ التحقق من الجلسة...</p>
        </div>
      </div>
    );
  }

  if (!authUser || isPasswordRecovery) {
    return (
      <AuthView
        isPasswordRecovery={isPasswordRecovery}
        onPasswordRecovered={clearPasswordRecovery}
      />
    );
  }

  const handleNavigate = (tab: AppTab) => {
    setSelectedTeacherId(null);
    setActiveTab(tab);
  };

  const handleAutoDistribute = () => {
    const res = generateSchedule();
    if (res.success) {
      setSelectedTeacherId(null);
      setActiveTab('schedule');
    } else {
      setActiveTab('home');
    }
  };

  const desktopNavItems: {
    id: AppTab;
    label: string;
    icon: typeof LayoutDashboard;
  }[] = [
    { id: 'home', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'classes', label: 'الفصول', icon: DoorOpen },
    { id: 'subjects', label: 'المواد', icon: BookOpen },
    { id: 'teachers', label: 'المعلمون', icon: GraduationCap },
    { id: 'schedule', label: 'الجدول', icon: CalendarDays },
    { id: 'general', label: 'الجدول العام', icon: Grid2x2 },
    { id: 'settings', label: 'الإعدادات', icon: Settings },
  ];

  const bottomNavItems: {
    id: AppTab;
    label: string;
    icon: typeof LayoutDashboard;
  }[] = [
    { id: 'home', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'classes', label: 'الفصول', icon: DoorOpen },
    { id: 'subjects', label: 'المواد', icon: BookOpen },
    { id: 'teachers', label: 'المعلمون', icon: GraduationCap },
    { id: 'schedule', label: 'الجدول', icon: CalendarDays },
    { id: 'settings', label: 'الإعدادات', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 lg:pb-0">
      {/* الشريط العلوي المتجاوب */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-13 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-14">
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            الجدول المدرسي
          </button>

          <nav className="hidden lg:flex items-center gap-5 text-xs font-medium text-slate-600">
            {desktopNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'font-bold text-teal-700 underline underline-offset-8 decoration-2'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleAutoDistribute}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-xl bg-teal-700 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
          >
            <Sparkles className="h-3 w-3" />
            <span>وزع الجدول تلقائياً</span>
          </button>
        </div>
      </header>

      {/* المحتوى الرئيسي */}
      <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:py-5">
        {!isOnline && (
          <div
            role="status"
            className="mb-3 flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950"
          >
            <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
            <span>أنت غير متصل، سيتم المزامنة عند عودة الإنترنت</span>
          </div>
        )}

        {isOnline && syncIssue && (
          <div
            role="status"
            className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>حدثت مشكلة في المزامنة، سيتم المحاولة لاحقاً</span>
            </div>
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void retryCloudSync()}
              className="inline-flex h-7 items-center rounded-xl bg-teal-700 px-3 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {isSyncing ? 'جارٍ الإصلاح...' : 'إصلاح المزامنة'}
            </button>
          </div>
        )}

        {isInMemoryMode && (
          <div
            role="status"
            className="mb-3 flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>أنت في وضع خفي، البيانات لن تحفظ بعد إغلاق الصفحة</span>
          </div>
        )}

        {activeTab === 'home' && (
          <HomeView
            onNavigate={handleNavigate}
            onAutoDistribute={handleAutoDistribute}
          />
        )}
        {activeTab === 'classes' && <ClassesView />}
        {activeTab === 'subjects' && <SubjectsView />}
        {activeTab === 'teachers' &&
          (selectedTeacherId ? (
            <TeacherProfileView
              teacherId={selectedTeacherId}
              onBack={() => setSelectedTeacherId(null)}
            />
          ) : (
            <TeachersView
              onSelectTeacher={(id) => setSelectedTeacherId(id)}
            />
          ))}
        {activeTab === 'pin' && (
          <ManualPinView onBack={() => handleNavigate('home')} />
        )}
        {activeTab === 'schedule' && (
          <ScheduleResultView
            onOpenGeneral={() => handleNavigate('general')}
            onOpenPin={() => handleNavigate('pin')}
          />
        )}
        {activeTab === 'general' && <GeneralTeachersScheduleView />}
        {activeTab === 'settings' && <SettingsView />}
      </main>

      {/* شريط التنقل السفلي للجوال */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden">
        <div className="grid h-14 grid-cols-6 items-center">
          {bottomNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex min-h-[40px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'text-teal-700 font-bold' : 'text-slate-500'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <SchoolProvider>
        <AppShell />
      </SchoolProvider>
    </AppErrorBoundary>
  );
}
