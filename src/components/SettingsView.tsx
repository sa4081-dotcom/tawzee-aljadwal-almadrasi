import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  FileUp,
  LogOut,
  Save,
  ShieldCheck,
  Upload,
  UserCircle2,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { ParsedSchoolBackup, parseAndValidateBackup } from '../services/backup';
import { DEFAULT_MANAGER_NAME } from '../services/cloudSync';
import { SUPABASE_SETUP_SQL } from '../services/supabaseClient';

export function SettingsView() {
  const {
    classes,
    subjects,
    teachers,
    savedSchedules,
    authUser,
    profile,
    schoolName: ctxSchoolName,
    educationDept: ctxEducationDept,
    principalName: ctxPrincipalName,
    cloudSchemaMissing,
    pendingSync,
    isSyncing,
    saveProfile,
    saveSchoolHeader,
    retryCloudSync,
    signOut,
    exportBackupJson,
    restoreBackup,
  } = useSchool();

  const [managerName, setManagerName] = useState(
    profile?.fullName || DEFAULT_MANAGER_NAME
  );
  const [schoolName, setSchoolName] = useState(ctxSchoolName);
  const [educationDept, setEducationDept] = useState(ctxEducationDept);
  const [principalName, setPrincipalName] = useState(ctxPrincipalName);

  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);

  const [pastedJson, setPastedJson] = useState('');
  const [pendingPreview, setPendingPreview] =
    useState<ParsedSchoolBackup | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setManagerName(profile?.fullName || DEFAULT_MANAGER_NAME);
  }, [profile?.fullName]);

  useEffect(() => {
    setSchoolName(ctxSchoolName);
  }, [ctxSchoolName]);

  useEffect(() => {
    setEducationDept(ctxEducationDept);
  }, [ctxEducationDept]);

  useEffect(() => {
    setPrincipalName(ctxPrincipalName);
  }, [ctxPrincipalName]);

  const userEmail = authUser?.email || profile?.email || '';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileSaving(true);
    try {
      const res = await saveProfile({
        fullName: managerName,
        schoolName,
      });
      setProfileMsg({ ok: res.ok, text: res.message });
      setTimeout(() => setProfileMsg(null), 4000);
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    saveSchoolHeader({
      schoolName,
      educationDept,
      principalName,
    });
    setSettingsSavedMsg('تم حفظ بيانات المدرسة والترويسة الرسمية بنجاح.');
    setTimeout(() => setSettingsSavedMsg(null), 4000);
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 3000);
    } catch {
      // تجاهل
    }
  };

  const handleExportDownload = () => {
    setBackupError(null);
    const jsonStr = exportBackupJson();
    const blob = new Blob([jsonStr], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `نسخة_احتياطية_الجدول_المدرسي_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setBackupMsg('تم تصدير ملف النسخة الاحتياطية وتنزيله بنجاح.');
  };

  const handleCopyBackup = async () => {
    setBackupError(null);
    try {
      const jsonStr = exportBackupJson();
      await navigator.clipboard.writeText(jsonStr);
      setBackupMsg('تم نسخ بيانات النسخة الاحتياطية إلى الحافظة.');
    } catch {
      setBackupError('تعذر النسخ التلقائي للحافظة، استخدم زر تنزيل الملف.');
    }
  };

  const prepareImportPreview = (rawText: string) => {
    setBackupError(null);
    setBackupMsg(null);
    try {
      const parsed = parseAndValidateBackup(rawText);
      setPendingPreview(parsed);
    } catch (err) {
      setPendingPreview(null);
      setBackupError(
        err instanceof Error ? err.message : 'تعذر قراءة ملف النسخة الاحتياطية.'
      );
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setPastedJson(content);
      prepareImportPreview(content);
    } catch {
      setBackupError('تعذر قراءة محتوى الملف المحدد.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = () => {
    if (!pendingPreview) return;
    restoreBackup(pendingPreview);
    setSchoolName(pendingPreview.settings.schoolName);
    setEducationDept(pendingPreview.settings.educationDept);
    setPrincipalName(pendingPreview.settings.principalName);
    setPendingPreview(null);
    setPastedJson('');
    setBackupError(null);
    setBackupMsg(
      'تم استيراد النسخة الاحتياطية واستعادة كافة بيانات المدرسة بنجاح.'
    );
  };

  return (
    <div className="space-y-5">
      {/* قسم ملف المدير في أعلى صفحة الإعدادات */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              <UserCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">ملف المدير</h1>
              <p className="text-xs text-slate-500">
                بيانات الحساب السحابي والمزامنة بين الأجهزة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Cloud className="h-3.5 w-3.5 text-teal-700" />
            <span>
              {isSyncing
                ? 'جارٍ المزامنة...'
                : pendingSync
                  ? 'بانتظار المزامنة'
                  : 'متصل بالسحابة'}
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div>
              <label
                htmlFor="profile-manager-name"
                className="block text-xs font-semibold text-slate-700"
              >
                الاسم
              </label>
              <input
                id="profile-manager-name"
                type="text"
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                placeholder="سليمان المحمودي"
                className="mt-1 h-9 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="profile-email"
                className="block text-xs font-semibold text-slate-700"
              >
                الإيميل
              </label>
              <input
                id="profile-email"
                type="email"
                dir="ltr"
                readOnly
                disabled
                value={userEmail}
                className="mt-1 h-9 w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs text-slate-600"
              />
            </div>

            <div>
              <label
                htmlFor="profile-school-name"
                className="block text-xs font-semibold text-slate-700"
              >
                اسم المدرسة
              </label>
              <input
                id="profile-school-name"
                type="text"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="أدخل اسم المدرسة..."
                className="mt-1 h-9 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={profileSaving}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{profileSaving ? 'جارٍ الحفظ...' : 'حفظ الملف'}</span>
              </button>

              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>تسجيل خروج</span>
              </button>
            </div>
          </div>

          {profileMsg && (
            <div
              className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs ${
                profileMsg.ok
                  ? 'border-teal-200 bg-teal-50 text-teal-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              {profileMsg.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
              )}
              <span>{profileMsg.text}</span>
            </div>
          )}
        </form>

        {cloudSchemaMissing && (
          <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <Database className="h-4 w-4 shrink-0 text-amber-700" />
              <span>جداول المزامنة السحابية غير منشأة في Supabase بعد</span>
            </div>
            <p className="leading-relaxed text-amber-900">
              بياناتك محفوظة بأمان محلياً على هذا الجهاز ولن تضيع. لتفعيل المزامنة السحابية مع بقية الأجهزة، انسخ كود SQL ونفذه مرة واحدة في Supabase SQL Editor ثم اضغط «إعادة المحاولة».
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{sqlCopied ? 'تم نسخ كود SQL' : 'نسخ كود إعداد الجداول SQL'}</span>
              </button>
              <button
                type="button"
                onClick={() => void retryCloudSync()}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <span>إعادة محاولة المزامنة</span>
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              الإعدادات والنسخ الاحتياطي
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              احفظ نسخة احتياطية كاملة من بيانات المدرسة (الفصول، المواد، المعلمين، الجداول المحفوظة، والإعدادات) أو استعدها بأمان دون مسح أي سجلات تلقائياً.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-800">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>حفظ آمن مع حماية تلقائية قبل الاستيراد</span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div className="text-[11px] text-slate-500">الفصول</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
              {classes.length}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div className="text-[11px] text-slate-500">المواد</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
              {subjects.length}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div className="text-[11px] text-slate-500">المعلمون</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
              {teachers.length}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div className="text-[11px] text-slate-500">الجداول المحفوظة</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
              {savedSchedules.length}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* قسم النسخ الاحتياطي والاستعادة */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              النسخ الاحتياطي والاستعادة (JSON)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              متوافق بالكامل مع تطبيق Flutter على الجوال لتبادل ونقل بيانات المدرسة بين الأجهزة.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportDownload}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>تصدير نسخة احتياطية</span>
            </button>

            <button
              type="button"
              onClick={handleCopyBackup}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>نسخ النص الاحتياطي</span>
            </button>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900">
                استيراد نسخة احتياطية
              </h3>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <FileUp className="h-3.5 w-3.5" />
                <span>اختيار ملف (.json)</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <textarea
              value={pastedJson}
              onChange={(e) => setPastedJson(e.target.value)}
              rows={4}
              dir="ltr"
              placeholder='{ "classes": [...], "subjects": [...], "teachers": [...] }'
              className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus:border-teal-700 focus:bg-white focus:outline-none"
            />

            <button
              type="button"
              onClick={() => {
                if (!pastedJson.trim()) {
                  setBackupError(
                    'اختر ملف نسخة احتياطية أو الصق نص JSON أولاً.'
                  );
                  return;
                }
                prepareImportPreview(pastedJson);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-teal-700 bg-white px-3.5 text-xs font-semibold text-teal-700 hover:bg-teal-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>استيراد نسخة احتياطية</span>
            </button>
          </div>

          {backupError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{backupError}</span>
            </div>
          )}

          {backupMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <span>{backupMsg}</span>
            </div>
          )}

          {pendingPreview && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-amber-950">
                تأكيد استيراد النسخة الاحتياطية
              </div>
              <p className="text-xs leading-relaxed text-amber-900">
                تم التحقق من صحة الملف. سيتم حفظ نسخة أمان تلقائية من بياناتك الحالية ثم استعادة السجلات التالية:
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-amber-950 sm:grid-cols-4 tabular-nums">
                <div>الفصول: {pendingPreview.classes.length}</div>
                <div>المواد: {pendingPreview.subjects.length}</div>
                <div>المعلمون: {pendingPreview.teachers.length}</div>
                <div>الجداول: {pendingPreview.savedSchedules.length}</div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmRestore}
                  className="inline-flex h-8 items-center rounded-xl bg-teal-700 px-3.5 text-xs font-bold text-white hover:bg-teal-800"
                >
                  تأكيد الاستيراد والاستعادة
                </button>
                <button
                  type="button"
                  onClick={() => setPendingPreview(null)}
                  className="inline-flex h-8 items-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </section>

        {/* قسم إعدادات المدرسة والترويسة */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">
            بيانات المدرسة والترويسة الرسمية
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            تُحفظ هذه البيانات سحابياً ومحلياً وتظهر تلقائياً في ملفات الـ PDF والجدول العام للمعلمين.
          </p>

          <form onSubmit={handleSaveSettings} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="settings-school-name"
                className="block text-xs font-semibold text-slate-700"
              >
                اسم المدرسة
              </label>
              <input
                id="settings-school-name"
                type="text"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="مثال: مدرسة الملك فهد المتوسطة"
                className="mt-1 h-9 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="settings-education-dept"
                className="block text-xs font-semibold text-slate-700"
              >
                إدارة التعليم
              </label>
              <input
                id="settings-education-dept"
                type="text"
                value={educationDept}
                onChange={(e) => setEducationDept(e.target.value)}
                placeholder="مثال: إدارة التعليم بمنطقة الرياض"
                className="mt-1 h-9 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="settings-principal-name"
                className="block text-xs font-semibold text-slate-700"
              >
                اسم قائد المدرسة
              </label>
              <input
                id="settings-principal-name"
                type="text"
                value={principalName}
                onChange={(e) => setPrincipalName(e.target.value)}
                placeholder="يظهر في تذيل الجدول العام للمعلمين"
                className="mt-1 h-9 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
            >
              <Save className="h-3.5 w-3.5" />
              <span>حفظ بيانات المدرسة</span>
            </button>

            {settingsSavedMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 p-2.5 text-xs text-teal-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" />
                <span>{settingsSavedMsg}</span>
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
