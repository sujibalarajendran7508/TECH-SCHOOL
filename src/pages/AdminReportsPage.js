// Admin Central Reports Page (/admin/reports) connected to live DB queries & real CSV exports
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { api, requireAdminSession } from '../utils/api.js';
import { escapeHtml, loadingSkeletonHtml, showToast } from '../utils/ui.js';

export async function renderAdminReportsPage() {
  document.title = 'School Reports — SRI SWAMY INTERNATIONAL SCHOOL';
  const admin = await requireAdminSession();
  if (!admin) return;

  const app = document.getElementById('app');

  let activeCategory = 'attendance';
  let periodFilter = 'Monthly';
  let classFilter = 'All';
  let sectionFilter = 'All';
  let academicYearFilter = 'All';
  let examFilter = 'All';
  let subjectFilter = '';
  let searchQ = '';
  let fromDate = '';
  let toDate = '';

  app.innerHTML = renderAdminShell('/admin/reports', loadingSkeletonHtml('Generating school report preview...'));
  bindAdminShellEvents();

  let subjects = [];
  let schoolCfg = { classes: [], sections: [], academic_years: [], examinations: [] };
  try {
    const [subRes, cfgRes] = await Promise.all([api.subjects.list(), api.school.config()]);
    subjects = subRes.subjects || [];
    schoolCfg = cfgRes || schoolCfg;
  } catch {
    subjects = [];
  }

  async function loadAndRender() {
    try {
      const params = {
        category: activeCategory,
        period: periodFilter,
        class_name: classFilter,
        section: sectionFilter,
        academic_year: academicYearFilter,
        exam_name: examFilter,
        subject_id: subjectFilter,
        q: searchQ,
        from_date: fromDate,
        to_date: toDate,
      };
      const report = await api.reports.get(params);

      const thHtml = (report.headers || []).map((h, i) =>
        `<th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant ${i >= 2 && h.includes('%') ? 'text-right' : ''}">${escapeHtml(h)}</th>`
      ).join('');

      const tbodyHtml = (report.rows || []).length > 0
        ? report.rows.map((row) => `
            <tr>
              ${row.map((cell, idx) => {
                if (idx === 0) return `<td class="px-4 py-3.5 font-mono text-mono-md text-primary">${escapeHtml(cell)}</td>`;
                if (cell === 'Good Standing' || cell === 'Issued' || cell === 'Active' || cell === 'Pass') {
                  return `<td class="px-4 py-3.5"><span class="inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">${escapeHtml(cell)}</span></td>`;
                }
                if (cell === 'Low Attendance' || cell === 'Pending' || cell === 'Needs Improvement') {
                  return `<td class="px-4 py-3.5"><span class="inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">${escapeHtml(cell)}</span></td>`;
                }
                return `<td class="px-4 py-3.5 font-body text-body-md text-on-surface">${escapeHtml(cell)}</td>`;
              }).join('')}
            </tr>
          `).join('')
        : '<tr><td colspan="10" class="px-4 py-8 text-center font-body text-body-md text-on-surface-variant">No school database records match the selected filters.</td></tr>';

      const content = `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="font-headline text-headline-lg text-on-surface">Central School Reports</h1>
            <p class="font-body text-body-md text-on-surface-variant mt-0.5">SRI SWAMY INTERNATIONAL SCHOOL • Live student, attendance, and examination reports.</p>
          </div>
          <div class="flex flex-wrap items-center gap-3 no-print">
            <button type="button" id="btn-export-report" class="qs-btn qs-btn-secondary">
              <span class="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
              <span>Export CSV</span>
            </button>
            <button type="button" id="btn-print-report" class="qs-btn qs-btn-primary">
              <span class="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
              <span>Print Report</span>
            </button>
          </div>
        </div>

        <!-- 3 School Report Categories -->
        <section class="grid grid-cols-1 md:grid-cols-3 gap-gutter-md no-print">
          <article class="bg-surface-container-lowest border ${activeCategory === 'student' ? 'border-primary ring-1 ring-primary/20' : 'border-outline-variant'} rounded-md p-5 shadow-sm flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-center justify-between gap-2">
                <h2 class="font-title text-title-lg text-on-surface">Student Roster Reports</h2>
                <span class="material-symbols-outlined text-primary text-[20px]" aria-hidden="true">groups</span>
              </div>
              <p class="font-body text-body-sm text-on-surface-variant mt-1">Class-wise &amp; section-wise student roster, admission details, and active QR status.</p>
            </div>
            <div class="flex items-center gap-2 pt-3 border-t border-outline-variant">
              <button type="button" data-view-report="student" class="px-3 py-1.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">View Report</button>
              <button type="button" data-dl-report="student" class="px-3 py-1.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-md hover:bg-secondary-container">Download</button>
            </div>
          </article>

          <article class="bg-surface-container-lowest border ${activeCategory === 'attendance' ? 'border-primary ring-1 ring-primary/20' : 'border-outline-variant'} rounded-md p-5 shadow-sm flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-center justify-between gap-2">
                <h2 class="font-title text-title-lg text-on-surface">Attendance Reports</h2>
                <span class="material-symbols-outlined text-tertiary text-[20px]" aria-hidden="true">fact_check</span>
              </div>
              <p class="font-body text-body-sm text-on-surface-variant mt-1">Daily, weekly, monthly, subject-wise, and low-attendance alerts by Class &amp; Section.</p>
            </div>
            <div class="flex items-center gap-2 pt-3 border-t border-outline-variant">
              <button type="button" data-view-report="attendance" class="px-3 py-1.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">View Report</button>
              <button type="button" data-dl-report="attendance" class="px-3 py-1.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-md hover:bg-secondary-container">Download</button>
            </div>
          </article>

          <article class="bg-surface-container-lowest border ${activeCategory === 'academic' ? 'border-primary ring-1 ring-primary/20' : 'border-outline-variant'} rounded-md p-5 shadow-sm flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-center justify-between gap-2">
                <h2 class="font-title text-title-lg text-on-surface">Examination Reports</h2>
                <span class="material-symbols-outlined text-secondary text-[20px]" aria-hidden="true">analytics</span>
              </div>
              <p class="font-body text-body-sm text-on-surface-variant mt-1">Subject marks, examination percentages, school grades, and pass status sheets.</p>
            </div>
            <div class="flex items-center gap-2 pt-3 border-t border-outline-variant">
              <button type="button" data-view-report="academic" class="px-3 py-1.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">View Report</button>
              <button type="button" data-dl-report="academic" class="px-3 py-1.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-md hover:bg-secondary-container">Download</button>
            </div>
          </article>
        </section>

        <!-- Report Filter + Preview Table -->
        <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
          <div class="p-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <h2 class="font-title text-title-lg text-on-surface">${escapeHtml(report.title)}</h2>
              <span class="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-mono text-mono-sm">${(report.rows || []).length} rows</span>
            </div>
            <div class="flex flex-wrap items-center gap-2 no-print">
              <input id="rep-search" type="search" value="${escapeHtml(searchQ)}" placeholder="Search student or admission..." class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
              <select id="report-class-select" aria-label="Class" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                <option value="All">All Classes</option>
                ${(schoolCfg.classes || []).map((c) => `<option value="${escapeHtml(c)}" ${classFilter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
              </select>
              <select id="report-section-select" aria-label="Section" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                <option value="All">All Sections</option>
                ${(schoolCfg.sections || []).map((s) => `<option value="${escapeHtml(s)}" ${sectionFilter === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
              </select>
              <select id="report-year-select" aria-label="Academic Year" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                <option value="All">All Academic Years</option>
                ${(schoolCfg.academic_years || []).map((y) => `<option value="${escapeHtml(y)}" ${academicYearFilter === y ? 'selected' : ''}>${escapeHtml(y)}</option>`).join('')}
              </select>
              <select id="report-exam-select" aria-label="Examination" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                <option value="All">All Examinations</option>
                ${(schoolCfg.examinations || []).map((ex) => {
                  const exName = ex.exam_name || ex.name || '';
                  return `<option value="${escapeHtml(exName)}" ${examFilter === exName ? 'selected' : ''}>${escapeHtml(exName)}</option>`;
                }).join('')}
              </select>
              <select id="report-period-select" aria-label="Period" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                ${['Monthly', 'Weekly', 'Daily', 'Low Attendance (<75%)'].map((p) => `<option ${periodFilter === p ? 'selected' : ''}>${p}</option>`).join('')}
              </select>
              <select id="report-sub-select" aria-label="Subject" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                <option value="">All Subjects</option>
                ${subjects.map((sub) => `<option value="${sub.id}" ${String(subjectFilter) === String(sub.id) ? 'selected' : ''}>${escapeHtml(sub.subject_name)}</option>`).join('')}
              </select>
              <input id="rep-from" type="date" value="${escapeHtml(fromDate)}" aria-label="From date" class="rounded-DEFAULT border border-outline-variant px-2.5 py-1.5 font-body text-body-sm">
              <input id="rep-to" type="date" value="${escapeHtml(toDate)}" aria-label="To date" class="rounded-DEFAULT border border-outline-variant px-2.5 py-1.5 font-body text-body-sm">
            </div>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead class="bg-surface-container-low border-b border-outline-variant">
                <tr>${thHtml}</tr>
              </thead>
              <tbody class="divide-y divide-outline-variant">
                ${tbodyHtml}
              </tbody>
            </table>
          </div>
        </section>
      `;

      app.innerHTML = renderAdminShell('/admin/reports', content);
      bindAdminShellEvents();

      const triggerCsv = (cat) => {
        const url = api.reports.exportUrl({
          category: cat,
          period: periodFilter,
          class_name: classFilter,
          section: sectionFilter,
          academic_year: academicYearFilter,
          exam_name: examFilter,
          subject_id: subjectFilter,
          q: searchQ,
          from_date: fromDate,
          to_date: toDate,
        });
        window.location.href = url;
        showToast('Downloading school CSV report...', 'success');
      };

      document.getElementById('btn-export-report')?.addEventListener('click', () => triggerCsv(activeCategory));
      document.getElementById('btn-print-report')?.addEventListener('click', () => window.print());
      document.querySelectorAll('[data-view-report]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeCategory = btn.dataset.viewReport;
          loadAndRender();
        });
      });
      document.querySelectorAll('[data-dl-report]').forEach((btn) => {
        btn.addEventListener('click', () => triggerCsv(btn.dataset.dlReport));
      });
      document.getElementById('rep-search')?.addEventListener('input', (e) => {
        searchQ = e.target.value;
        clearTimeout(window.__repTimer);
        window.__repTimer = setTimeout(loadAndRender, 220);
      });
      document.getElementById('report-class-select')?.addEventListener('change', (e) => {
        classFilter = e.target.value;
        loadAndRender();
      });
      document.getElementById('report-section-select')?.addEventListener('change', (e) => {
        sectionFilter = e.target.value;
        loadAndRender();
      });
      document.getElementById('report-year-select')?.addEventListener('change', (e) => {
        academicYearFilter = e.target.value;
        loadAndRender();
      });
      document.getElementById('report-exam-select')?.addEventListener('change', (e) => {
        examFilter = e.target.value;
        loadAndRender();
      });
      document.getElementById('report-period-select')?.addEventListener('change', (e) => {
        periodFilter = e.target.value;
        loadAndRender();
      });
      document.getElementById('report-sub-select')?.addEventListener('change', (e) => {
        subjectFilter = e.target.value;
        loadAndRender();
      });
      document.getElementById('rep-from')?.addEventListener('change', (e) => {
        fromDate = e.target.value;
        loadAndRender();
      });
      document.getElementById('rep-to')?.addEventListener('change', (e) => {
        toDate = e.target.value;
        loadAndRender();
      });
    } catch (err) {
      app.innerHTML = renderAdminShell('/admin/reports', `<p class="text-error">${escapeHtml(err.message)}</p>`);
      bindAdminShellEvents();
    }
  }

  loadAndRender();
}
