import { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Code2,
  DoorOpen,
  GraduationCap,
  Grid2x2,
  LayoutDashboard,
  Settings,
  Sparkles,
} from 'lucide-react';
import { SchoolProvider, useSchool } from './context/SchoolContext';
import { ClassesView } from './components/ClassesView';
import { FlutterCodeView } from './components/FlutterCodeView';
import { GeneralTeachersScheduleView } from './components/GeneralTeachersScheduleView';
import { AppTab, HomeView } from './components/HomeView';
import { ManualPinView } from './components/ManualPinView';
import { ScheduleResultView } from './components/ScheduleResultView';
import { SettingsView } from './components/SettingsView';
import { SubjectsView } from './components/SubjectsView';
import { TeacherProfileView } from './components/TeacherProfileView';
import { TeachersView } from './components/TeachersView';

function AppShell() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(
    null
  );
  const { generateSchedule } = useSchool();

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

  const navItems: { id: AppTab; label: string; icon: typeof LayoutDashboard }[] =
    [
      { id: 'home', label: 'الرئيسية', icon: LayoutDashboard },
      { id: 'classes', label: 'الفصول', icon: DoorOpen },
      { id: 'subjects', label: 'المواد', icon: BookOpen },
      { id: 'teachers', label: 'المعلمون', icon: GraduationCap },
      { id: 'schedule', label: 'الجدول', icon: CalendarDays },
      { id: 'general', label: 'الجدول العام', icon: Grid2x2 },
      { id: 'settings', label: 'الإعدادات', icon: Settings },
      { id: 'flutter', label: 'كود Flutter', icon: Code2 },
    ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 lg:pb-0">
      {/* الشريط العلوي المتجاوب */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-16">
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            توزيع الجدول المدرسي
          </button>

          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-600">
            {navItems.map((item) => {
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
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>وزع الجدول تلقائياً</span>
          </button>
        </div>
      </header>

      {/* المحتوى الرئيسي */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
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
        {activeTab === 'flutter' && <FlutterCodeView />}
      </main>

      {/* شريط التنقل السفلي للجوال */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden">
        <div className="grid h-16 grid-cols-8 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'text-teal-700 font-bold' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5" />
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
    <SchoolProvider>
      <AppShell />
    </SchoolProvider>
  );
}
