import { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';

// استيراد جميع ملفات مشروع Flutter مباشرة من مجلد flutter_app
const rawFlutterFiles = import.meta.glob('/flutter_app/**/*.{dart,yaml}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const fontAssets = import.meta.glob('/flutter_app/assets/fonts/*.ttf', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export function FlutterCodeView() {
  const files = useMemo(() => {
    return Object.entries(rawFlutterFiles)
      .map(([fullPath, content]) => ({
        path: fullPath.replace(/^\/flutter_app\//, ''),
        content,
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, []);

  const [selectedPath, setSelectedPath] = useState<string>(
    () => files[0]?.path ?? ''
  );
  const [copied, setCopied] = useState(false);

  const selectedFile = files.find((f) => f.path === selectedPath) ?? files[0];

  const handleCopy = async () => {
    if (!selectedFile) return;
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // تجاهل إذا منع المتصفح الحافظة
    }
  };

  const handleDownloadZip = async () => {
    const zip = new JSZip();
    for (const file of files) {
      zip.file(file.path, file.content);
    }
    for (const [fullPath, url] of Object.entries(fontAssets)) {
      const relativePath = fullPath.replace(/^\/flutter_app\//, '');
      const res = await fetch(url);
      if (res.ok) {
        const buffer = await res.arrayBuffer();
        zip.file(relativePath, buffer);
      }
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'school_timetable_flutter.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            مشروع Flutter / Dart الكامل
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            الكود الكامل مقسم إلى ملفات جاهزة للتشغيل مباشرة في VS Code مع Hive و Provider ودعم RTL الكامل.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadZip}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>تحميل المشروع كامل (.zip)</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 lg:col-span-4">
          <div className="px-2 py-2 text-xs font-bold text-slate-500">
            ملفات المشروع ({files.length})
          </div>
          <div className="mt-1 space-y-1">
            {files.map((file) => {
              const active = selectedFile?.path === file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-mono transition-colors ${
                    active
                      ? 'bg-teal-700 font-semibold text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                  dir="ltr"
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{file.path}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 text-slate-100 lg:col-span-8">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <span className="truncate font-mono text-xs text-slate-300" dir="ltr">
              {selectedFile?.path}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-400" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>نسخ الملف</span>
                </>
              )}
            </button>
          </div>
          <pre
            className="max-h-[600px] overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200"
            dir="ltr"
          >
            <code>{selectedFile?.content ?? ''}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
