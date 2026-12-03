import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  FileUp,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { ParsedSchoolBackup, parseAndValidateBackup } from '../services/backup';
import {
  getSavedEducationDept,
  getSavedPrincipalName,
  getSavedSchoolName,
  setSavedEducationDept,
  setSavedPrincipalName,
  setSavedSchoolName,
} from '../services/pdfExport';

export function SettingsView() {
  const {
    classes,
    subjects,
    teachers,
    savedSchedules,
    exportBackupJson,
    restoreBackup,
  } = useSchool();

  const [schoolName, setSchoolName] = useState(getSavedSchoolName);
  const [educationDept, setEducationDept] = useState(getSavedEducationDept);
  const [principalName, setPrincipalName] = useState(getSavedPrincipalName);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const [pastedJson, setPastedJson] = useState('');
  const [pendingPreview, setPendingPreview] =
    useState<ParsedSchoolBackup | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setSavedSchoolName(schoolName);
    setSavedEducationDept(educationDept);
    setSavedPrincipalName(principalName);
    setSettingsSavedMsg('تم حفظ بيانات المدرسة والترويسة الرسمية بنجاح.');
    setTimeout(() => setSettingsSavedMsg(null), 4000);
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
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              الإعدادات والنسخ الاحتياطي
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              احفظ نسخة احتياطية كاملة من بيانات المدرسة (الفصول، المواد، المعلمين، الجداول المحفوظة، والإعدادات) أو استعدها بأمان دون مسح أي سجلات تلقائياً.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>حفظ آمن مع حماية تلقائية قبل الاستيراد</span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
            <div className="text-xs text-slate-500">الفصول</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {classes.length}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
            <div className="text-xs text-slate-500">المواد</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {subjects.length}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
            <div className="text-xs text-slate-500">المعلمون</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {teachers.length}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
            <div className="text-xs text-slate-500">الجداول المحفوظة</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {savedSchedules.length}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* قسم النسخ الاحتياطي والاستعادة */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              النسخ الاحتياطي والاستعادة (JSON)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              متوافق بالكامل مع تطبيق Flutter على الجوال لتبادل ونقل بيانات المدرسة بين الأجهزة.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExportDownload}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800"
            >
              <Download className="h-4 w-4" />
              <span>تصدير نسخة احتياطية</span>
            </button>

            <button
              type="button"
              onClick={handleCopyBackup}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <Copy className="h-4 w-4" />
              <span>نسخ النص الاحتياطي</span>
            </button>
          </div>

          <div className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                استيراد نسخة احتياطية
              </h3>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <FileUp className="h-4 w-4" />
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
              rows={5}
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
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-teal-700 bg-white px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50"
            >
              <Upload className="h-4 w-4" />
              <span>استيراد نسخة احتياطية</span>
            </button>
          </div>

          {backupError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{backupError}</span>
            </div>
          )}

          {backupMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-sm text-teal-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <span>{backupMsg}</span>
            </div>
          )}

          {pendingPreview && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
              <div className="text-sm font-bold text-amber-950">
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
                  className="inline-flex min-h-[40px] items-center rounded-lg bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
                >
                  تأكيد الاستيراد والاستعادة
                </button>
                <button
                  type="button"
                  onClick={() => setPendingPreview(null)}
                  className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </section>

        {/* قسم إعدادات المدرسة والترويسة */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-slate-900">
            بيانات المدرسة والترويسة الرسمية
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            تُحفظ هذه البيانات محلياً وتظهر تلقائياً في ملفات الـ PDF والجدول العام للمعلمين.
          </p>

          <form onSubmit={handleSaveSettings} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="settings-school-name"
                className="block text-sm font-medium text-slate-800"
              >
                اسم المدرسة
              </label>
              <input
                id="settings-school-name"
                type="text"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="مثال: مدرسة الملك فهد المتوسطة"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="settings-education-dept"
                className="block text-sm font-medium text-slate-800"
              >
                إدارة التعليم
              </label>
              <input
                id="settings-education-dept"
                type="text"
                value={educationDept}
                onChange={(e) => setEducationDept(e.target.value)}
                placeholder="مثال: إدارة التعليم بمنطقة الرياض"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="settings-principal-name"
                className="block text-sm font-medium text-slate-800"
              >
                اسم قائد المدرسة
              </label>
              <input
                id="settings-principal-name"
                type="text"
                value={principalName}
                onChange={(e) => setPrincipalName(e.target.value)}
                placeholder="يظهر في تذيل الجدول العام للمعلمين"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
            >
              <Save className="h-4 w-4" />
              <span>حفظ بيانات المدرسة</span>
            </button>

            {settingsSavedMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">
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
