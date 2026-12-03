import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  ScheduleEntry,
  SchoolClass,
  Subject,
  Teacher,
  WEEK_DAYS,
  getClassWeeklyTotal,
} from '../types/school';

const SCHOOL_NAME_STORAGE_KEY = 'school_timetable_school_name_v1';
const EDUCATION_DEPT_STORAGE_KEY = 'school_timetable_education_dept_v1';
const PRINCIPAL_NAME_STORAGE_KEY = 'school_timetable_principal_name_v1';
const ACTIVITY_SLOTS_STORAGE_KEY = 'school_timetable_activity_slots_v1';

// أبعاد الصفحة A4 بالعرض بعد خصم هوامش صغيرة جداً (3.5mm من كل جهة -> 290mm × 203mm)
const PAGE_PX_WIDTH = 1160;
const PAGE_PX_HEIGHT = 812;

export function getSavedSchoolName(): string {
  try {
    return localStorage.getItem(SCHOOL_NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setSavedSchoolName(name: string): void {
  try {
    localStorage.setItem(SCHOOL_NAME_STORAGE_KEY, name.trim());
  } catch {
    // تجاهل أخطاء التخزين
  }
}

export function getSavedEducationDept(): string {
  try {
    return localStorage.getItem(EDUCATION_DEPT_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setSavedEducationDept(dept: string): void {
  try {
    localStorage.setItem(EDUCATION_DEPT_STORAGE_KEY, dept.trim());
  } catch {
    // تجاهل أخطاء التخزين
  }
}

export function getSavedPrincipalName(): string {
  try {
    return localStorage.getItem(PRINCIPAL_NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setSavedPrincipalName(name: string): void {
  try {
    localStorage.setItem(PRINCIPAL_NAME_STORAGE_KEY, name.trim());
  } catch {
    // تجاهل أخطاء التخزين
  }
}

export function getSavedActivitySlots(): string[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_SLOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function setSavedActivitySlots(slots: string[]): void {
  try {
    localStorage.setItem(ACTIVITY_SLOTS_STORAGE_KEY, JSON.stringify(slots));
  } catch {
    // تجاهل أخطاء التخزين
  }
}

export function isGeneralActivityCell(params: {
  dayIndex: number;
  periodIndex: number;
  teacherId?: string;
  subject?: Subject;
  activitySlots: string[];
}): boolean {
  const { dayIndex, periodIndex, teacherId, subject, activitySlots } = params;
  if (subject && subject.name.includes('نشاط')) return true;
  if (activitySlots.includes(`${dayIndex}-${periodIndex}`)) return true;
  if (teacherId && activitySlots.includes(`t:${teacherId}:${dayIndex}-${periodIndex}`)) {
    return true;
  }
  return false;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hexToRgbaBg(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#F1F5F9';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const tr = Math.round(255 - (255 - r) * 0.13);
  const tg = Math.round(255 - (255 - g) * 0.13);
  const tb = Math.round(255 - (255 - b) * 0.13);
  return `rgb(${tr}, ${tg}, ${tb})`;
}

function formatPrintDate(): string {
  return new Date().toLocaleString('ar-SA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function computeGridDimensions(
  count: number,
  gridW: number,
  gridH: number
): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 };
  if (count === 2) return { cols: 2, rows: 1 };

  let bestCols = 2;
  let bestRows = Math.ceil(count / 2);
  let bestScore = Infinity;

  for (let c = 1; c <= count; c++) {
    const r = Math.ceil(count / c);
    const tileW = gridW / c;
    const tileH = gridH / r;
    const ratio = tileW / tileH;
    const emptySlots = c * r - count;
    const score = Math.abs(ratio - 1.45) + emptySlots * 0.25;
    if (score < bestScore) {
      bestScore = score;
      bestCols = c;
      bestRows = r;
    }
  }

  return { cols: bestCols, rows: bestRows };
}

/**
 * يرسم المحتوى في صفحة A4 Landscape واحدة فقط، ويقلص المقاسات تلقائياً
 * في حال تجاوز المحتوى حدود الورقة لضمان عدم الخروج إلى صفحة ثانية أو قص أي حصة.
 */
async function renderSinglePageHtmlToPdf(
  buildHtml: (scale: number) => string,
  initialScale = 1
): Promise<Blob> {
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-14000px';
  host.style.top = '0';
  host.style.width = `${PAGE_PX_WIDTH}px`;
  host.style.backgroundColor = '#ffffff';
  host.style.zIndex = '-1';
  document.body.appendChild(host);

  try {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    let scale = initialScale;
    let pageEl: HTMLElement | null = null;

    // حلقة قياس وتصغير تلقائي للخطوط والهوامش والمسافات حتى يدخل الجدول في ورقة واحدة
    for (let attempt = 0; attempt < 14; attempt++) {
      host.innerHTML = buildHtml(scale);
      pageEl = host.firstElementChild as HTMLElement;
      if (!pageEl) break;

      const contentBox = pageEl.querySelector('[data-pdf-body]') as HTMLElement | null;
      const overflowsH =
        pageEl.scrollHeight > PAGE_PX_HEIGHT + 1 ||
        (contentBox ? contentBox.scrollHeight > contentBox.clientHeight + 1 : false);
      const overflowsW =
        pageEl.scrollWidth > PAGE_PX_WIDTH + 1 ||
        (contentBox ? contentBox.scrollWidth > contentBox.clientWidth + 1 : false);

      if (!overflowsH && !overflowsW) {
        break;
      }
      scale = Number((scale * 0.86).toFixed(3));
    }

    // ضبط دقيق أخير إذا بقيت زيادة طفيفة بعد الوصول للحد الأدنى من التصغير
    if (pageEl) {
      const contentBox = pageEl.querySelector('[data-pdf-body]') as HTMLElement | null;
      if (contentBox) {
        const ratioH = contentBox.clientHeight / Math.max(1, contentBox.scrollHeight);
        const ratioW = contentBox.clientWidth / Math.max(1, contentBox.scrollWidth);
        const ratio = Math.min(1, ratioH, ratioW);
        if (ratio < 0.998) {
          contentBox.style.transformOrigin = 'top center';
          contentBox.style.transform = `scale(${ratio.toFixed(3)})`;
        }
      }
      pageEl.style.height = `${PAGE_PX_HEIGHT}px`;
      pageEl.style.overflow = 'hidden';
    }

    const dataUrl = await toPng(pageEl!, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      width: PAGE_PX_WIDTH,
      height: PAGE_PX_HEIGHT,
    });

    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const marginMm = 3.5;
    pdf.addImage(
      dataUrl,
      'PNG',
      marginMm,
      marginMm,
      pdfWidth - marginMm * 2,
      pdfHeight - marginMm * 2
    );

    return pdf.output('blob');
  } finally {
    document.body.removeChild(host);
  }
}

export async function generateTeacherPdfBlob(params: {
  schoolName: string;
  teacher: Teacher;
  entries: ScheduleEntry[];
  classes: SchoolClass[];
  subjects: Subject[];
}): Promise<Blob> {
  const { schoolName, teacher, entries, classes, subjects } = params;
  const teacherEntries = entries.filter((e) => e.teacherId === teacher.id);
  const exportDate = formatPrintDate();

  const maxPerDay = [0, 1, 2, 3, 4].map((d) => {
    const classMax = Math.max(0, ...classes.map((c) => c.periodsPerDay[d] ?? 0));
    const entryMax = Math.max(
      0,
      ...teacherEntries
        .filter((e) => e.dayIndex === d)
        .map((e) => e.periodIndex + 1)
    );
    return Math.max(classMax, entryMax);
  });
  const maxPeriods = Math.max(0, ...maxPerDay);

  const initialScale =
    maxPeriods > 10 ? Math.max(0.55, 8.5 / maxPeriods) : 1;

  return renderSinglePageHtmlToPdf((scale) => {
    const padPage = Math.max(4, Math.round(8 * scale));
    const headerFs = Math.max(10, Math.round(16 * scale));
    const subHeaderFs = Math.max(8, Math.round(11.5 * scale));
    const thFs = Math.max(8, Math.round(12.5 * scale));
    const subjFs = Math.max(7.5, Math.round(13 * scale));
    const metaFs = Math.max(6.5, Math.round(10.5 * scale));
    const cellPadV = Math.max(1, Math.round(5 * scale));
    const cellPadH = Math.max(2, Math.round(5 * scale));
    const periodLabelW = Math.max(54, Math.round(86 * scale));

    const rowsHtml = Array.from({ length: maxPeriods }, (_, pIdx) => {
      const dayCells = WEEK_DAYS.map((_, dIdx) => {
        if (pIdx >= maxPerDay[dIdx]) {
          return `<td style="border:1px solid #CBD5E1;background:#F8FAFC;padding:${cellPadV}px ${cellPadH}px;color:#94A3B8;font-size:${metaFs}px;">—</td>`;
        }
        const match = teacherEntries.find(
          (e) => e.dayIndex === dIdx && e.periodIndex === pIdx
        );
        if (!match) {
          return `<td style="border:1px solid #CBD5E1;background:#FFFFFF;padding:${cellPadV}px ${cellPadH}px;color:#64748B;font-size:${metaFs}px;">فراغ</td>`;
        }
        const subj = subjects.find((s) => s.id === match.subjectId);
        const cls = classes.find((c) => c.id === match.classId);
        const bg = subj ? hexToRgbaBg(subj.color) : '#F1F5F9';
        const fg = subj?.color ?? '#0F766E';
        const periodTag = maxPeriods > 10 ? `ح${pIdx + 1}` : `الحصة ${pIdx + 1}`;
        return `<td style="border:1px solid #CBD5E1;background:${bg};padding:${cellPadV}px ${cellPadH}px;line-height:1.18;">
          <div style="font-weight:700;font-size:${subjFs}px;color:${fg};">${escapeHtml(subj?.name ?? 'مادة')}</div>
          <div style="margin-top:${Math.max(1, Math.round(2 * scale))}px;font-size:${metaFs}px;color:#334155;">${escapeHtml(cls?.name ?? '')} · ${periodTag}</div>
        </td>`;
      }).join('');

      return `<tr>
        <td style="border:1px solid #CBD5E1;background:#F8FAFC;padding:${cellPadV}px ${cellPadH}px;font-weight:700;font-size:${metaFs}px;color:#0F172A;width:${periodLabelW}px;">الحصة ${pIdx + 1}</td>
        ${dayCells}
      </tr>`;
    }).join('');

    return `<div dir="rtl" style="width:${PAGE_PX_WIDTH}px;height:${PAGE_PX_HEIGHT}px;padding:${padPage}px ${padPage + 2}px;background:#FFFFFF;color:#0F172A;font-family:'Cairo','IBM Plex Sans Arabic',sans-serif;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;gap:${Math.max(4, Math.round(6 * scale))}px;">
      <div style="flex-shrink:0;display:flex;align-items:center;justify-content:space-between;border:1px solid #CBD5E1;background:#F1F5F9;border-radius:6px;padding:${Math.max(4, Math.round(7 * scale))}px 12px;">
        <div style="display:flex;align-items:center;gap:10px;">
          ${
            schoolName.trim()
              ? `<span style="font-size:${headerFs}px;font-weight:700;color:#0F766E;">${escapeHtml(schoolName.trim())}</span><span style="color:#94A3B8;">|</span>`
              : ''
          }
          <span style="font-size:${headerFs}px;font-weight:700;color:#0F172A;">جدول المعلم: ${escapeHtml(teacher.name)}</span>
        </div>
        <span style="font-size:${subHeaderFs}px;color:#475569;">التخصص: ${escapeHtml(teacher.specialty)} &nbsp;|&nbsp; إجمالي الحصص: ${teacherEntries.length}</span>
      </div>

      <div data-pdf-body="1" style="flex:1;min-height:0;display:flex;flex-direction:column;">
        <table style="width:100%;height:100%;table-layout:fixed;border-collapse:collapse;text-align:center;">
          <thead>
            <tr style="background:#E2E8F0;height:${Math.max(22, Math.round(32 * scale))}px;">
              <th style="border:1px solid #CBD5E1;padding:${cellPadV}px ${cellPadH}px;font-size:${thFs}px;font-weight:700;width:${periodLabelW}px;">الحصة</th>
              ${WEEK_DAYS.map(
                (day) =>
                  `<th style="border:1px solid #CBD5E1;padding:${cellPadV}px ${cellPadH}px;font-size:${thFs}px;font-weight:700;">${day}</th>`
              ).join('')}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="6" style="padding:24px;border:1px solid #CBD5E1;">لا توجد حصص مسجلة.</td></tr>`}
          </tbody>
        </table>
      </div>

      <div style="flex-shrink:0;font-size:10px;color:#64748B;line-height:1.1;">
        تاريخ الطباعة: ${escapeHtml(exportDate)}
      </div>
    </div>`;
  }, initialScale);
}

export async function generateSchoolPdfBlob(params: {
  schoolName: string;
  targetClasses: SchoolClass[];
  entries: ScheduleEntry[];
  subjects: Subject[];
  teachers: Teacher[];
}): Promise<Blob> {
  const { schoolName, targetClasses, entries, subjects, teachers } = params;
  const exportDate = formatPrintDate();

  // حالة 1: فصل واحد فقط -> يملأ الصفحة الواحدة بالكامل
  if (targetClasses.length <= 1) {
    const cls = targetClasses[0];
    if (!cls) {
      return renderSinglePageHtmlToPdf(
        () =>
          `<div dir="rtl" style="width:${PAGE_PX_WIDTH}px;height:${PAGE_PX_HEIGHT}px;padding:10px;display:flex;align-items:center;justify-content:center;font-family:'Cairo',sans-serif;">لا توجد فصول للعرض.</div>`
      );
    }

    const clsEntries = entries.filter((e) => e.classId === cls.id);
    const maxPeriods = Math.max(0, ...cls.periodsPerDay);
    const initialScale = maxPeriods > 10 ? Math.max(0.55, 8.5 / maxPeriods) : 1;

    return renderSinglePageHtmlToPdf((scale) => {
      const padPage = Math.max(4, Math.round(8 * scale));
      const headerFs = Math.max(10, Math.round(16 * scale));
      const subHeaderFs = Math.max(8, Math.round(11.5 * scale));
      const thFs = Math.max(8, Math.round(12.5 * scale));
      const subjFs = Math.max(7.5, Math.round(13 * scale));
      const metaFs = Math.max(6.5, Math.round(10.5 * scale));
      const cellPadV = Math.max(1, Math.round(5 * scale));
      const cellPadH = Math.max(2, Math.round(5 * scale));
      const periodLabelW = Math.max(54, Math.round(86 * scale));

      const rowsHtml = Array.from({ length: maxPeriods }, (_, pIdx) => {
        const dayCells = WEEK_DAYS.map((_, dIdx) => {
          if (pIdx >= cls.periodsPerDay[dIdx]) {
            return `<td style="border:1px solid #CBD5E1;background:#F8FAFC;padding:${cellPadV}px ${cellPadH}px;color:#94A3B8;font-size:${metaFs}px;">—</td>`;
          }
          const match = clsEntries.find(
            (e) => e.dayIndex === dIdx && e.periodIndex === pIdx
          );
          if (!match) {
            return `<td style="border:1px solid #CBD5E1;background:#FFFFFF;padding:${cellPadV}px ${cellPadH}px;color:#94A3B8;font-size:${metaFs}px;">—</td>`;
          }
          const subj = subjects.find((s) => s.id === match.subjectId);
          const teacher = teachers.find((t) => t.id === match.teacherId);
          const bg = subj ? hexToRgbaBg(subj.color) : '#F1F5F9';
          const fg = subj?.color ?? '#0F766E';
          return `<td style="border:1px solid #CBD5E1;background:${bg};padding:${cellPadV}px ${cellPadH}px;line-height:1.18;">
            <div style="font-weight:700;font-size:${subjFs}px;color:${fg};">${escapeHtml(subj?.name ?? 'مادة')}</div>
            <div style="margin-top:${Math.max(1, Math.round(2 * scale))}px;font-size:${metaFs}px;color:#334155;">${escapeHtml(teacher?.name ?? '')}</div>
          </td>`;
        }).join('');

        return `<tr>
          <td style="border:1px solid #CBD5E1;background:#F8FAFC;padding:${cellPadV}px ${cellPadH}px;font-weight:700;font-size:${metaFs}px;color:#0F172A;width:${periodLabelW}px;">الحصة ${pIdx + 1}</td>
          ${dayCells}
        </tr>`;
      }).join('');

      return `<div dir="rtl" style="width:${PAGE_PX_WIDTH}px;height:${PAGE_PX_HEIGHT}px;padding:${padPage}px ${padPage + 2}px;background:#FFFFFF;color:#0F172A;font-family:'Cairo','IBM Plex Sans Arabic',sans-serif;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;gap:${Math.max(4, Math.round(6 * scale))}px;">
        <div style="flex-shrink:0;display:flex;align-items:center;justify-content:space-between;border:1px solid #CBD5E1;background:#F1F5F9;border-radius:6px;padding:${Math.max(4, Math.round(7 * scale))}px 12px;">
          <div style="display:flex;align-items:center;gap:10px;">
            ${
              schoolName.trim()
                ? `<span style="font-size:${headerFs}px;font-weight:700;color:#0F766E;">${escapeHtml(schoolName.trim())}</span><span style="color:#94A3B8;">|</span>`
                : ''
            }
            <span style="font-size:${headerFs}px;font-weight:700;color:#0F172A;">جدول الفصل: ${escapeHtml(cls.name)} (${escapeHtml(cls.stage)})</span>
          </div>
          <span style="font-size:${subHeaderFs}px;color:#475569;">إجمالي الحصص الأسبوعية: ${getClassWeeklyTotal(cls)}</span>
        </div>

        <div data-pdf-body="1" style="flex:1;min-height:0;display:flex;flex-direction:column;">
          <table style="width:100%;height:100%;table-layout:fixed;border-collapse:collapse;text-align:center;">
            <thead>
              <tr style="background:#E2E8F0;height:${Math.max(22, Math.round(32 * scale))}px;">
                <th style="border:1px solid #CBD5E1;padding:${cellPadV}px ${cellPadH}px;font-size:${thFs}px;font-weight:700;width:${periodLabelW}px;">الحصة</th>
                ${WEEK_DAYS.map(
                  (day, dIdx) =>
                    `<th style="border:1px solid #CBD5E1;padding:${cellPadV}px ${cellPadH}px;font-size:${thFs}px;font-weight:700;">${day} (${cls.periodsPerDay[dIdx]})</th>`
                ).join('')}
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || `<tr><td colspan="6" style="padding:24px;border:1px solid #CBD5E1;">لا توجد حصص محددة لهذا الفصل.</td></tr>`}
            </tbody>
          </table>
        </div>

        <div style="flex-shrink:0;font-size:10px;color:#64748B;line-height:1.1;">
          تاريخ الطباعة: ${escapeHtml(exportDate)}
        </div>
      </div>`;
    }, initialScale);
  }

  // حالة 2: كل الفصول (جدول المدرسة بالكامل في صفحة واحدة فقط!)
  const { cols, rows } = computeGridDimensions(
    targetClasses.length,
    PAGE_PX_WIDTH - 16,
    PAGE_PX_HEIGHT - 64
  );
  const maxPeriodsAcrossClasses = Math.max(
    1,
    ...targetClasses.flatMap((c) => c.periodsPerDay)
  );
  const initialScale = Math.min(
    1,
    Math.max(0.45, 2.2 / Math.max(cols, rows)) *
      (maxPeriodsAcrossClasses > 8 ? 8 / maxPeriodsAcrossClasses : 1)
  );

  return renderSinglePageHtmlToPdf((scale) => {
    const gridGap = Math.max(3, Math.round((targetClasses.length > 8 ? 5 : 8) * scale));
    const cardTitleFs = Math.max(7.5, Math.round(13 * scale));
    const thFs = Math.max(6, Math.round(10.5 * scale));
    const subjFs = Math.max(6, Math.round(11 * scale));
    const tchrFs = Math.max(5.5, Math.round(9 * scale));
    const cellPadV = Math.max(1, Math.round(3 * scale));
    const cellPadH = Math.max(1, Math.round(3 * scale));
    const periodColW = cols >= 4 ? '28px' : cols === 3 ? '36px' : '48px';

    const classCardsHtml = targetClasses
      .map((cls) => {
        const clsEntries = entries.filter((e) => e.classId === cls.id);
        const maxPeriods = Math.max(0, ...cls.periodsPerDay);

        const rowsHtml = Array.from({ length: maxPeriods }, (_, pIdx) => {
          const dayCells = WEEK_DAYS.map((_, dIdx) => {
            if (pIdx >= cls.periodsPerDay[dIdx]) {
              return `<td style="border:1px solid #CBD5E1;background:#F8FAFC;padding:${cellPadV}px ${cellPadH}px;color:#94A3B8;font-size:${tchrFs}px;">—</td>`;
            }
            const match = clsEntries.find(
              (e) => e.dayIndex === dIdx && e.periodIndex === pIdx
            );
            if (!match) {
              return `<td style="border:1px solid #CBD5E1;background:#FFFFFF;padding:${cellPadV}px ${cellPadH}px;color:#94A3B8;font-size:${tchrFs}px;">—</td>`;
            }
            const subj = subjects.find((s) => s.id === match.subjectId);
            const teacher = teachers.find((t) => t.id === match.teacherId);
            const bg = subj ? hexToRgbaBg(subj.color) : '#F1F5F9';
            const fg = subj?.color ?? '#0F766E';
            return `<td style="border:1px solid #CBD5E1;background:${bg};padding:${cellPadV}px ${cellPadH}px;line-height:1.1;">
              <div style="font-weight:700;font-size:${subjFs}px;color:${fg};overflow:hidden;text-overflow:ellipsis;">${escapeHtml(subj?.name ?? 'مادة')}</div>
              <div style="font-size:${tchrFs}px;color:#334155;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(teacher?.name ?? '')}</div>
            </td>`;
          }).join('');

          const pLabel = cols >= 4 ? `${pIdx + 1}` : `ح${pIdx + 1}`;
          return `<tr>
            <td style="border:1px solid #CBD5E1;background:#F8FAFC;padding:${cellPadV}px 2px;font-weight:700;font-size:${tchrFs}px;color:#0F172A;width:${periodColW};">${pLabel}</td>
            ${dayCells}
          </tr>`;
        }).join('');

        return `<div style="display:flex;flex-direction:column;border:1px solid #94A3B8;border-radius:5px;overflow:hidden;background:#FFFFFF;min-height:0;min-width:0;">
          <div style="flex-shrink:0;background:#F1F5F9;border-bottom:1px solid #CBD5E1;padding:${Math.max(2, Math.round(4 * scale))}px 6px;text-align:center;font-size:${cardTitleFs}px;font-weight:700;color:#0F172A;">
            ${escapeHtml(cls.name)}${cols <= 3 ? ` (${escapeHtml(cls.stage)})` : ''}
          </div>
          <div style="flex:1;min-height:0;display:flex;flex-direction:column;">
            <table style="width:100%;height:100%;table-layout:fixed;border-collapse:collapse;text-align:center;">
              <thead>
                <tr style="background:#E2E8F0;">
                  <th style="border:1px solid #CBD5E1;padding:${cellPadV}px 2px;font-size:${thFs}px;font-weight:700;width:${periodColW};">${cols >= 4 ? 'ح' : 'الحصة'}</th>
                  ${WEEK_DAYS.map(
                    (day) =>
                      `<th style="border:1px solid #CBD5E1;padding:${cellPadV}px 2px;font-size:${thFs}px;font-weight:700;">${day}</th>`
                  ).join('')}
                </tr>
              </thead>
              <tbody>
                ${rowsHtml || `<tr><td colspan="6" style="padding:8px;font-size:${tchrFs}px;">لا توجد حصص</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>`;
      })
      .join('');

    return `<div dir="rtl" style="width:${PAGE_PX_WIDTH}px;height:${PAGE_PX_HEIGHT}px;padding:6px 8px;background:#FFFFFF;color:#0F172A;font-family:'Cairo','IBM Plex Sans Arabic',sans-serif;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;gap:4px;">
      <div style="flex-shrink:0;display:flex;align-items:center;justify-content:space-between;border:1px solid #CBD5E1;background:#F1F5F9;border-radius:6px;padding:5px 12px;">
        <div style="display:flex;align-items:center;gap:10px;">
          ${
            schoolName.trim()
              ? `<span style="font-size:15px;font-weight:700;color:#0F766E;">${escapeHtml(schoolName.trim())}</span><span style="color:#94A3B8;">|</span>`
              : ''
          }
          <span style="font-size:15px;font-weight:700;color:#0F172A;">الجدول المدرسي</span>
        </div>
        <span style="font-size:11px;color:#475569;">عدد الفصول: ${targetClasses.length}</span>
      </div>

      <div data-pdf-body="1" style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${cols}, minmax(0, 1fr));grid-template-rows:repeat(${rows}, minmax(0, 1fr));gap:${gridGap}px;">
        ${classCardsHtml}
      </div>

      <div style="flex-shrink:0;font-size:9.5px;color:#64748B;line-height:1.1;">
        تاريخ الطباعة: ${escapeHtml(exportDate)}
      </div>
    </div>`;
  }, initialScale);
}

export async function generateGeneralTeachersPdfBlob(params: {
  schoolName: string;
  educationDept: string;
  principalName: string;
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  entries: ScheduleEntry[];
  activitySlots: string[];
}): Promise<Blob> {
  const {
    schoolName,
    educationDept,
    principalName,
    classes,
    subjects,
    teachers,
    entries,
    activitySlots,
  } = params;

  const classNumberMap = new Map<string, number>();
  classes.forEach((cls, idx) => classNumberMap.set(cls.id, idx + 1));

  const dayPeriods = [0, 1, 2, 3, 4].map((d) => {
    const clsMax = Math.max(0, ...classes.map((c) => c.periodsPerDay[d] ?? 0));
    const entryMax = Math.max(
      0,
      ...entries
        .filter((e) => e.dayIndex === d)
        .map((e) => e.periodIndex + 1)
    );
    return Math.max(clsMax, entryMax);
  });
  const totalPeriodCols = dayPeriods.reduce((a, b) => a + b, 0);

  const initialScale = Math.min(
    1,
    Math.max(0.45, 16 / Math.max(12, teachers.length)) *
      (totalPeriodCols > 35 ? 35 / totalPeriodCols : 1)
  );

  return renderSinglePageHtmlToPdf((scale) => {
    const teacherColW = Math.max(76, Math.round(132 * scale));
    const dayHdrFs = Math.max(7, Math.round(11.5 * scale));
    const pNumFs = Math.max(6, Math.round(9.5 * scale));
    const teacherFs = Math.max(6.5, Math.round(11 * scale));
    const cellNumFs = Math.max(6.5, Math.round(11 * scale));
    const actFs = Math.max(5, Math.round(8 * scale));
    const cellPadV = Math.max(1, Math.round(3 * scale));
    const legendFs = Math.max(6.5, Math.round(9.5 * scale));

    const daysHeaderHtml = WEEK_DAYS.map((day, dIdx) => {
      const count = dayPeriods[dIdx];
      if (count === 0) return '';
      const isLastDay = dIdx === 4;
      const borderLeft = isLastDay ? '1px solid #334155' : '2px solid #334155';
      return `<th colspan="${count}" style="border-top:1px solid #334155;border-bottom:1px solid #94A3B8;border-right:1px solid #334155;border-left:${borderLeft};background:#E2E8F0;padding:${Math.max(1, Math.round(3 * scale))}px 2px;font-size:${dayHdrFs}px;font-weight:700;">${day}</th>`;
    }).join('');

    const periodsHeaderHtml = WEEK_DAYS.map((_, dIdx) => {
      const count = dayPeriods[dIdx];
      if (count === 0) return '';
      const isLastDay = dIdx === 4;
      return Array.from({ length: count }, (__, pIdx) => {
        const isEnd = pIdx === count - 1;
        const borderLeft =
          isEnd && !isLastDay
            ? '2px solid #334155'
            : isEnd
              ? '1px solid #334155'
              : '1px solid #94A3B8';
        return `<th style="border-bottom:2px solid #334155;border-left:${borderLeft};background:#F1F5F9;padding:${Math.max(1, Math.round(2 * scale))}px 1px;font-size:${pNumFs}px;font-weight:700;">${pIdx + 1}</th>`;
      }).join('');
    }).join('');

    const teacherRowsHtml = teachers
      .map((teacher) => {
        const teacherEntries = entries.filter((e) => e.teacherId === teacher.id);
        const dayCellsHtml = WEEK_DAYS.map((_, dIdx) => {
          const count = dayPeriods[dIdx];
          if (count === 0) return '';
          const isLastDay = dIdx === 4;
          return Array.from({ length: count }, (__, pIdx) => {
            const isEnd = pIdx === count - 1;
            const borderLeft =
              isEnd && !isLastDay
                ? '2px solid #334155'
                : isEnd
                  ? '1px solid #334155'
                  : '1px solid #94A3B8';
            const match = teacherEntries.find(
              (e) => e.dayIndex === dIdx && e.periodIndex === pIdx
            );
            const subj = match
              ? subjects.find((s) => s.id === match.subjectId)
              : undefined;
            const isAct = isGeneralActivityCell({
              dayIndex: dIdx,
              periodIndex: pIdx,
              teacherId: teacher.id,
              subject: subj,
              activitySlots,
            });
            const clsNum = match ? classNumberMap.get(match.classId) : undefined;

            if (isAct) {
              return `<td style="border-bottom:1px solid #94A3B8;border-left:${borderLeft};background:#FEF9C3;color:#713F12;padding:${cellPadV}px 1px;font-size:${actFs}px;font-weight:700;line-height:1;">نشاط</td>`;
            }
            if (clsNum !== undefined) {
              return `<td style="border-bottom:1px solid #94A3B8;border-left:${borderLeft};background:#FFFFFF;color:#0F172A;padding:${cellPadV}px 1px;font-size:${cellNumFs}px;font-weight:700;line-height:1;">${clsNum}</td>`;
            }
            return `<td style="border-bottom:1px solid #94A3B8;border-left:${borderLeft};background:#E5E7EB;padding:${cellPadV}px 1px;"></td>`;
          }).join('');
        }).join('');

        return `<tr>
          <td style="border-right:1px solid #334155;border-bottom:1px solid #94A3B8;border-left:2px solid #334155;background:#F8FAFC;padding:${cellPadV}px 6px;font-size:${teacherFs}px;font-weight:700;color:#0F172A;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:${teacherColW}px;">${escapeHtml(teacher.name)}</td>
          ${dayCellsHtml}
        </tr>`;
      })
      .join('');

    const legendCols = Math.min(8, Math.max(4, Math.ceil(classes.length / 2)));
    const legendHtml =
      classes.length > 0
        ? `<div style="flex-shrink:0;border:1px solid #334155;background:#FFFFFF;">
            <div style="background:#E2E8F0;border-bottom:1px solid #94A3B8;padding:2px 6px;font-size:${Math.max(7, legendFs - 1)}px;font-weight:700;text-align:center;">مفتاح أرقام الفصول</div>
            <div style="display:grid;grid-template-columns:repeat(${legendCols}, minmax(0, 1fr));">
              ${classes
                .map(
                  (c, idx) =>
                    `<div style="border-left:1px solid #CBD5E1;border-bottom:1px solid #E2E8F0;padding:2px 4px;font-size:${legendFs}px;font-weight:600;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${idx + 1} = ${escapeHtml(c.name)}</div>`
                )
                .join('')}
            </div>
          </div>`
        : '';

    return `<div dir="rtl" style="width:${PAGE_PX_WIDTH}px;height:${PAGE_PX_HEIGHT}px;padding:7px 9px;background:#FFFFFF;color:#0F172A;font-family:'Cairo','IBM Plex Sans Arabic',sans-serif;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;gap:5px;">
      <div style="flex-shrink:0;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;border-bottom:1.5px solid #334155;padding-bottom:5px;gap:10px;">
        <div style="font-size:10.5px;line-height:1.3;color:#0F172A;">
          <div style="font-weight:700;">المملكة العربية السعودية</div>
          <div style="font-weight:700;">وزارة التعليم</div>
          <div>${educationDept.trim() ? `إدارة التعليم: ${escapeHtml(educationDept.trim())}` : 'إدارة التعليم'}</div>
          <div style="font-weight:700;">${schoolName.trim() ? `المدرسة: ${escapeHtml(schoolName.trim())}` : 'المدرسة: ....................'}</div>
        </div>
        <div style="background:#F1F5F9;border:1.5px solid #334155;border-radius:6px;padding:6px 18px;font-size:15.5px;font-weight:700;color:#0F172A;text-align:center;">
          الجدول العام للمعلمين - نسخة
        </div>
        <div style="text-align:left;font-size:10px;color:#475569;">
          عدد المعلمين: ${teachers.length} &nbsp;|&nbsp; عدد الفصول: ${classes.length}
        </div>
      </div>

      <div data-pdf-body="1" style="flex:1;min-height:0;display:flex;flex-direction:column;">
        <table style="width:100%;height:100%;table-layout:fixed;border-collapse:collapse;text-align:center;border:1.5px solid #334155;">
          <thead>
            <tr>
              <th rowspan="2" style="width:${teacherColW}px;border-top:1px solid #334155;border-right:1px solid #334155;border-bottom:2px solid #334155;border-left:2px solid #334155;background:#E2E8F0;font-size:${dayHdrFs}px;font-weight:700;">المعلم</th>
              ${daysHeaderHtml}
            </tr>
            <tr>
              ${periodsHeaderHtml}
            </tr>
          </thead>
          <tbody>
            ${teacherRowsHtml || `<tr><td colspan="${totalPeriodCols + 1}" style="padding:24px;">لا يوجد معلمون لعرضهم.</td></tr>`}
          </tbody>
        </table>
      </div>

      ${legendHtml}

      <div style="flex-shrink:0;display:flex;align-items:flex-start;justify-content:space-between;padding-top:2px;font-size:11px;color:#0F172A;">
        <div style="font-weight:700;">تعتمد هذه النسخة ويعمل بها من تاريخه</div>
        <div style="text-align:center;min-width:210px;">
          <div style="font-weight:700;">${principalName.trim() ? `قائد المدرسة: ${escapeHtml(principalName.trim())}` : 'قائد المدرسة'}</div>
          <div style="margin-top:12px;font-size:10px;color:#475569;">التوقيع: ........................................</div>
        </div>
      </div>
    </div>`;
  }, initialScale);
}
