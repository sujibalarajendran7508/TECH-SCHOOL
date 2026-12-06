// Admin Examinations & Marks, Homework/Classwork, and Announcements Management (/admin/marks)
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { api, requireAdminSession } from '../utils/api.js';
import { closeModal, escapeHtml, loadingSkeletonHtml, openModal, showToast } from '../utils/ui.js';

function evaluateFromRules(obtained, maximum, rules) {
  const pct = maximum > 0 ? Number(((obtained / maximum) * 100).toFixed(1)) : 0;
  const sorted = [...(rules || [])].sort((a, b) => Number(b.min_pct) - Number(a.min_pct));
  for (const r of sorted) {
    if (pct >= Number(r.min_pct)) {
      return { pct, grade: r.grade, status: r.status || (pct < 35 ? 'Needs Improvement' : 'Pass') };
    }
  }
  return {
    pct,
    grade: pct >= 90 ? 'A+' : (pct >= 80 ? 'A' : (pct >= 70 ? 'B+' : (pct >= 60 ? 'B' : (pct >= 50 ? 'C' : (pct >= 35 ? 'D' : 'F'))))),
    status: pct < 35 ? 'Needs Improvement' : 'Pass',
  };
}

export async function renderAdminMarksPage({ path }) {
  document.title = 'Exams, Homework & Notices — SRI SWAMY INTERNATIONAL SCHOOL';
  const admin = await requireAdminSession();
  if (!admin) return;

  const app = document.getElementById('app');
  let activeTab = path === '/admin/assignments' ? 'assignments' : (path === '/admin/announcements' ? 'announcements' : 'marks');

  let filterQ = '';
  let filterClass = 'All';
  let filterExam = 'All';
  let filterSub = '';

  app.innerHTML = renderAdminShell('/admin/marks', loadingSkeletonHtml('Loading school examinations & homework records...'));
  bindAdminShellEvents();

  async function renderTab() {
    try {
      const [stuRes, subRes, examRes, cfgRes] = await Promise.all([
        api.students.list({ per_page: 200 }),
        api.subjects.list(),
        api.examinations.list(),
        api.school.config(),
      ]);
      const students = stuRes.students || [];
      const subjects = subRes.subjects || [];
      const exams = (examRes.examinations || []).filter((e) => e.is_active !== false);
      const schoolCfg = cfgRes || {
        classes: ['LKG', 'UKG', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12'],
        sections: ['Section A', 'Section B', 'Section C'],
        academic_years: ['2025–26', '2026–27', '2027–28'],
        grading_rules: [],
      };
      const classList = schoolCfg.classes || [];
      const sectionList = schoolCfg.sections || ['Section A', 'Section B', 'Section C'];
      const yearList = schoolCfg.academic_years || ['2026–27'];
      const gradingRules = schoolCfg.grading_rules || [];

      const tabHeader = `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="font-headline text-headline-lg text-on-surface">Examinations, Homework &amp; Notices</h1>
            <p class="font-body text-body-md text-on-surface-variant mt-0.5">SRI SWAMY INTERNATIONAL SCHOOL • Manage school exams, marks, homework, and announcements.</p>
          </div>
          <div class="inline-flex bg-surface-container-low p-1 rounded-DEFAULT border border-outline-variant self-start" role="tablist">
            <button type="button" data-acad-tab="marks" class="px-3.5 py-1.5 rounded-sm font-label text-label-md ${activeTab === 'marks' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}">Exams &amp; Marks</button>
            <button type="button" data-acad-tab="assignments" class="px-3.5 py-1.5 rounded-sm font-label text-label-md ${activeTab === 'assignments' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}">Homework &amp; Tasks</button>
            <button type="button" data-acad-tab="announcements" class="px-3.5 py-1.5 rounded-sm font-label text-label-md ${activeTab === 'announcements' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}">Announcements</button>
          </div>
        </div>
      `;

      let bodyHtml = '';
      let marksList = [];
      let assignments = [];
      let anns = [];

      if (activeTab === 'marks') {
        const marksRes = await api.marks.list({
          q: filterQ,
          class_name: filterClass,
          exam_name: filterExam,
          subject_id: filterSub,
        });
        marksList = marksRes.marks || [];

        const studentOpts = students.map((s) =>
          `<option value="${s.id}">${escapeHtml(s.full_name)} (${escapeHtml(s.admission_number || s.register_number)} • ${escapeHtml(s.class_name || s.year)})</option>`
        ).join('');
        const subjectOpts = subjects.map((sub) => `<option value="${sub.id}">${escapeHtml(sub.subject_name)}</option>`).join('');
        const examOpts = exams.map((ex) => {
          const exName = ex.exam_name || ex.name || '';
          return `<option value="${ex.id}" data-exam-name="${escapeHtml(exName)}" data-max="${ex.default_max_marks || 100}">${escapeHtml(exName)}</option>`;
        }).join('');

        const rowsHtml = marksList.map((m) => {
          const gradeCls = String(m.grade || '').startsWith('A')
            ? 'bg-success-container text-on-success-container'
            : (m.result_status === 'Needs Improvement' ? 'bg-warning-container text-on-warning-container' : 'bg-secondary-container text-on-secondary-container');
          const statusCls = m.result_status === 'Needs Improvement'
            ? 'bg-warning-container text-on-warning-container'
            : 'bg-success-container text-on-success-container';
          return `
            <tr>
              <td class="px-4 py-3.5 font-body text-body-md text-on-surface">${escapeHtml(m.student_name)} <span class="font-mono text-mono-sm text-primary">(${escapeHtml(m.admission_number || m.register_number)})</span></td>
              <td class="px-4 py-3.5 font-body text-body-sm text-on-surface-variant">${escapeHtml(m.class_name || '')} ${escapeHtml(m.section ? `• ${m.section}` : '')}</td>
              <td class="px-4 py-3.5 font-body text-body-sm text-on-surface">${escapeHtml(m.exam_name || m.exam_type || 'Annual Examination')}</td>
              <td class="px-4 py-3.5 font-body text-body-md text-on-surface-variant">${escapeHtml(m.subject_name)}</td>
              <td class="px-4 py-3.5 font-mono text-mono-md font-semibold text-right tabular-nums">${m.obtained_marks ?? m.total_marks} / ${m.maximum_marks}</td>
              <td class="px-4 py-3.5 font-mono text-mono-md text-right tabular-nums">${m.percentage ?? 0}%</td>
              <td class="px-4 py-3.5"><span class="px-2.5 py-0.5 rounded-full ${gradeCls} font-label text-label-sm">${escapeHtml(m.grade)}</span></td>
              <td class="px-4 py-3.5"><span class="px-2.5 py-0.5 rounded-full ${statusCls} font-label text-label-sm">${escapeHtml(m.result_status || 'Pass')}</span></td>
              <td class="px-4 py-3.5 text-right">
                <button type="button" data-edit-marks="${m.id}" class="text-primary font-label text-label-sm hover:underline">Edit</button>
              </td>
            </tr>
          `;
        }).join('');

        const subAgg = {};
        marksList.forEach((m) => {
          if (!subAgg[m.subject_name]) subAgg[m.subject_name] = { total: 0, max: 0, count: 0 };
          subAgg[m.subject_name].total += Number(m.total_marks || 0);
          subAgg[m.subject_name].max += Number(m.maximum_marks || 0);
          subAgg[m.subject_name].count += 1;
        });
        const subPerfCards = Object.entries(subAgg).map(([subName, s]) => {
          const pct = s.max > 0 ? ((s.total / s.max) * 100).toFixed(1) : '0.0';
          return `
            <div class="bg-surface-container-low border border-outline-variant/70 rounded-DEFAULT p-3 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="font-label text-label-md text-on-surface truncate">${escapeHtml(subName)}</p>
                <p class="font-body text-body-sm text-on-surface-variant">${s.count} exam entry(ies)</p>
              </div>
              <span class="font-mono text-mono-md text-primary tabular-nums">${pct}%</span>
            </div>
          `;
        }).join('');

        bodyHtml = `
          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
            <div class="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-outline-variant">
              <h2 class="font-title text-title-lg text-on-surface">Enter / Update Examination Marks</h2>
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" id="btn-open-add-exam" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-sm hover:bg-secondary-container">
                  <span class="material-symbols-outlined text-[16px]">event_note</span>
                  <span>Add Examination</span>
                </button>
                <button type="button" id="btn-open-add-subject" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-sm hover:bg-secondary-container">
                  <span class="material-symbols-outlined text-[16px]">add</span>
                  <span>Add Subject</span>
                </button>
              </div>
            </div>
            <form id="marks-form" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" novalidate>
              <label class="flex flex-col gap-1.5 lg:col-span-2">
                <span class="font-label text-label-md text-on-surface">Select Student</span>
                <select id="m-student" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-body text-body-md">${studentOpts}</select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Examination</span>
                <select id="m-exam" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-body text-body-md">${examOpts}</select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Academic Year</span>
                <select id="m-academic-year" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-body text-body-md">
                  ${yearList.map((y) => `<option>${escapeHtml(y)}</option>`).join('')}
                </select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Subject</span>
                <select id="m-subject" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-body text-body-md">${subjectOpts}</select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Obtained Marks *</span>
                <input id="m-obtained" type="number" min="0" step="0.5" value="86" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-mono text-mono-md">
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Maximum Marks *</span>
                <input id="m-max" type="number" min="1" step="1" value="100" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-mono text-mono-md">
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Grade Override (optional)</span>
                <input id="m-grade" type="text" placeholder="Auto" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-body text-body-md">
              </label>
              <div class="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-1">
                <div class="inline-flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-DEFAULT bg-surface-container-low border border-outline-variant font-mono text-mono-sm text-on-surface">
                  <span>Calculated Result:</span>
                  <span id="m-live-total" class="text-primary font-semibold">86 / 100 (86%)</span>
                  <span id="m-live-grade" class="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">A</span>
                  <span id="m-live-status" class="font-label text-label-sm text-success">Pass</span>
                </div>
                <button type="submit" class="qs-btn qs-btn-primary whitespace-nowrap">Save / Update Marks</button>
              </div>
            </form>
          </section>

          ${subPerfCards ? `
          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-5 shadow-sm flex flex-col gap-3">
            <h2 class="font-title text-title-md text-on-surface">Subject-Wise Examination Average</h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">${subPerfCards}</div>
          </section>` : ''}

          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
            <div class="p-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
              <h2 class="font-title text-title-lg text-on-surface">Recorded Examination Marks</h2>
              <div class="flex flex-wrap items-center gap-2">
                <input id="marks-search-q" type="search" value="${escapeHtml(filterQ)}" placeholder="Search student or subject..." class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                <select id="marks-filter-class" aria-label="Filter by Class" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                  <option value="All">All Classes</option>
                  ${classList.map((c) => `<option value="${escapeHtml(c)}" ${filterClass === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                </select>
                <select id="marks-filter-exam" aria-label="Filter by Examination" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                  <option value="All">All Examinations</option>
                  ${exams.map((ex) => `<option value="${escapeHtml(ex.name)}" ${filterExam === ex.name ? 'selected' : ''}>${escapeHtml(ex.name)}</option>`).join('')}
                </select>
                <select id="marks-filter-sub" aria-label="Filter by Subject" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                  <option value="">All Subjects</option>
                  ${subjects.map((sub) => `<option value="${sub.id}" ${String(filterSub) === String(sub.id) ? 'selected' : ''}>${escapeHtml(sub.subject_name)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead class="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Student</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Class / Sec</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Examination</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Subject</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Marks</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">%</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Grade</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Result</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant">
                  ${rowsHtml || '<tr><td colspan="9" class="px-4 py-6 text-center text-on-surface-variant">No matching examination marks records.</td></tr>'}
                </tbody>
              </table>
            </div>
          </section>
        `;
      } else if (activeTab === 'assignments') {
        const aRes = await api.assignments.list();
        assignments = aRes.assignments || [];
        const records = aRes.records || [];
        const subjectOpts = subjects.map((sub) => `<option value="${sub.id}">${escapeHtml(sub.subject_name)}</option>`).join('');
        const studentOpts = students.map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)} (${escapeHtml(s.admission_number || s.register_number)})</option>`).join('');
        const assignOpts = assignments.map((a) => `<option value="${a.id}">${escapeHtml(a.title)} (${escapeHtml(a.subject_name)})</option>`).join('');

        const assignRows = assignments.map((a) => `
          <tr>
            <td class="px-4 py-3 font-body text-body-md text-on-surface">
              <span class="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-[11px] mr-1.5">${escapeHtml(a.work_type || 'Homework')}</span>
              ${escapeHtml(a.title)}
            </td>
            <td class="px-4 py-3 font-body text-body-md text-on-surface-variant">${escapeHtml(a.subject_name)}</td>
            <td class="px-4 py-3 font-body text-body-sm text-on-surface-variant">${escapeHtml(a.target_class || 'All Classes')} • ${escapeHtml(a.target_section || 'All Sections')}</td>
            <td class="px-4 py-3 font-body text-body-sm text-on-surface-variant">${escapeHtml(a.issue_date_display || '—')} → ${escapeHtml(a.due_date_display)}</td>
            <td class="px-4 py-3 font-mono text-mono-md text-right">${a.maximum_marks}</td>
            <td class="px-4 py-3 text-right space-x-2 whitespace-nowrap">
              <button type="button" data-edit-assign="${a.id}" class="text-primary font-label text-label-sm hover:underline">Edit</button>
              <button type="button" data-del-assign="${a.id}" class="text-error font-label text-label-sm hover:underline">Deactivate</button>
            </td>
          </tr>
        `).join('');

        const recRows = records.slice(0, 12).map((r) => `
          <tr>
            <td class="px-4 py-3 font-body text-body-sm text-on-surface">${escapeHtml(r.student_name)}</td>
            <td class="px-4 py-3 font-body text-body-sm text-on-surface-variant">${escapeHtml(r.title)}</td>
            <td class="px-4 py-3"><span class="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">${escapeHtml(r.submission_status)}</span></td>
            <td class="px-4 py-3 font-mono text-mono-sm text-right">${r.marks_obtained ?? '—'} / ${r.maximum_marks}</td>
          </tr>
        `).join('');

        bodyHtml = `
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
            <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
              <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Create Homework / Classwork</h2>
              <form id="create-assignment-form" class="flex flex-col gap-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Work Type</span>
                    <select id="as-type" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                      <option>Homework</option>
                      <option>Classwork</option>
                      <option>Project Work</option>
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Subject</span>
                    <select id="as-subject" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">${subjectOpts}</select>
                  </label>
                </div>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Task / Homework Title *</span>
                  <input id="as-title" type="text" required placeholder="e.g. Chapter 4 Algebra Worksheet" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                </label>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Instructions</span>
                  <textarea id="as-desc" rows="2" placeholder="Instructions for students..." class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md"></textarea>
                </label>
                <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Target Class</span>
                    <select id="as-class" class="rounded-DEFAULT border border-outline-variant px-2 py-2 text-body-sm">
                      <option>All Classes</option>
                      ${classList.map((c) => `<option>${escapeHtml(c)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Section</span>
                    <select id="as-section" class="rounded-DEFAULT border border-outline-variant px-2 py-2 text-body-sm">
                      <option>All Sections</option>
                      ${sectionList.map((sec) => `<option>${escapeHtml(sec)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Issue Date</span>
                    <input id="as-issue" type="date" value="${new Date().toISOString().slice(0, 10)}" class="rounded-DEFAULT border border-outline-variant px-2 py-2 text-body-sm">
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Due Date</span>
                    <input id="as-due" type="date" value="${new Date().toISOString().slice(0, 10)}" required class="rounded-DEFAULT border border-outline-variant px-2 py-2 text-body-sm">
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Max Marks</span>
                    <input id="as-max" type="number" min="1" value="25" required class="rounded-DEFAULT border border-outline-variant px-2 py-2 font-mono text-mono-md">
                  </label>
                </div>
                <button type="submit" class="self-end px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">Publish Homework</button>
              </form>
            </section>

            <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
              <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Update Student Homework Status</h2>
              <form id="update-assign-record-form" class="flex flex-col gap-3">
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Homework / Task</span>
                  <select id="ar-assign" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">${assignOpts}</select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Student</span>
                  <select id="ar-student" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">${studentOpts}</select>
                </label>
                <div class="grid grid-cols-2 gap-3">
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Completion Status</span>
                    <select id="ar-status" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                      <option>Completed</option>
                      <option>Submitted</option>
                      <option>Pending</option>
                      <option>Late</option>
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Marks Obtained</span>
                    <input id="ar-marks" type="number" min="0" value="24" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-mono text-mono-md">
                  </label>
                </div>
                <button type="submit" class="self-end px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">Save Submission Status</button>
              </form>
            </section>
          </div>

          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
            <div class="p-4 border-b border-outline-variant"><h2 class="font-title text-title-lg text-on-surface">Active Homework &amp; Classwork</h2></div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead class="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Title</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Subject</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Target Class / Sec</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Issue → Due Date</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Max Marks</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant">${assignRows}</tbody>
              </table>
            </div>
          </section>

          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
            <div class="p-4 border-b border-outline-variant"><h2 class="font-title text-title-lg text-on-surface">Recent Student Homework Records</h2></div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead class="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Student</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Task</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Status</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Score</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant">${recRows}</tbody>
              </table>
            </div>
          </section>
        `;
      } else {
        const annRes = await api.announcements.list();
        anns = annRes.announcements || [];
        const annRows = anns.map((a) => `
          <tr>
            <td class="px-4 py-3 font-body text-body-md text-on-surface">${escapeHtml(a.title)}</td>
            <td class="px-4 py-3 font-body text-body-sm text-on-surface-variant">${escapeHtml(a.category)} • ${escapeHtml(a.target_class || 'All Classes')} • ${escapeHtml(a.target_section || 'All Sections')}</td>
            <td class="px-4 py-3"><span class="px-2.5 py-0.5 rounded-full ${a.priority === 'Important' ? 'bg-error-container text-on-error-container' : 'bg-secondary-container text-on-secondary-container'} font-label text-label-sm">${escapeHtml(a.priority)}</span></td>
            <td class="px-4 py-3"><span class="px-2.5 py-0.5 rounded-full ${a.status === 'Published' ? 'bg-success-container text-on-success-container' : 'bg-surface-container text-on-surface-variant'} font-label text-label-sm">${escapeHtml(a.status)}</span></td>
            <td class="px-4 py-3 font-mono text-mono-sm text-on-surface-variant">${escapeHtml(a.published_date_display)}</td>
            <td class="px-4 py-3 text-right space-x-2 whitespace-nowrap">
              <button type="button" data-edit-ann="${a.id}" class="text-primary font-label text-label-sm hover:underline">Edit</button>
              <button type="button" data-toggle-ann="${a.id}" data-status="${escapeHtml(a.status)}" class="text-on-surface-variant font-label text-label-sm hover:underline">${a.status === 'Published' ? 'Unpublish' : 'Publish'}</button>
              ${a.status !== 'Archived' ? `<button type="button" data-del-ann="${a.id}" class="text-error font-label text-label-sm hover:underline">Archive</button>` : ''}
            </td>
          </tr>
        `).join('');

        bodyHtml = `
          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
            <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Publish School Announcement</h2>
            <form id="create-ann-form" class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label class="flex flex-col gap-1.5 md:col-span-3">
                <span class="font-label text-label-md">Announcement Title</span>
                <input id="an-title" type="text" required placeholder="e.g. Annual Sports Day & Exam Timetable" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md">
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md">Category</span>
                <select id="an-cat" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md">
                  <option>School Event</option>
                  <option>Examination Schedule</option>
                  <option>Homework Notice</option>
                  <option>Attendance Notice</option>
                  <option>General Circular</option>
                </select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md">Target Class</span>
                <select id="an-class" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md">
                  <option>All Classes</option>
                  ${classList.map((c) => `<option>${escapeHtml(c)}</option>`).join('')}
                </select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md">Target Section</span>
                <select id="an-section" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md">
                  <option>All Sections</option>
                  ${sectionList.map((sec) => `<option>${escapeHtml(sec)}</option>`).join('')}
                </select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md">Priority</span>
                <select id="an-priority" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md">
                  <option>Normal</option>
                  <option>Important</option>
                </select>
              </label>
              <label class="flex flex-col gap-1.5 md:col-span-2">
                <span class="font-label text-label-md">Publish Status &amp; Expiry</span>
                <div class="grid grid-cols-2 gap-2">
                  <select id="an-status" class="rounded-DEFAULT border border-outline-variant px-2.5 py-2.5 text-body-md">
                    <option>Published</option>
                    <option>Draft</option>
                  </select>
                  <input id="an-expiry" type="date" class="rounded-DEFAULT border border-outline-variant px-2.5 py-2.5 text-body-md">
                </div>
              </label>
              <label class="flex flex-col gap-1.5 md:col-span-3">
                <span class="font-label text-label-md">Description</span>
                <textarea id="an-desc" rows="3" required placeholder="Enter official SRI SWAMY INTERNATIONAL SCHOOL notice..." class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md"></textarea>
              </label>
              <div class="md:col-span-3 flex justify-end">
                <button type="submit" class="qs-btn qs-btn-primary">Publish Announcement</button>
              </div>
            </form>
          </section>

          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
            <div class="p-4 border-b border-outline-variant"><h2 class="font-title text-title-lg text-on-surface">School Announcements</h2></div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead class="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Title</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Category / Target</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Priority</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Status</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Date</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant">${annRows}</tbody>
              </table>
            </div>
          </section>
        `;
      }

      app.innerHTML = renderAdminShell('/admin/marks', tabHeader + bodyHtml);
      bindAdminShellEvents();

      document.querySelectorAll('[data-acad-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeTab = btn.dataset.acadTab;
          renderTab();
        });
      });

      if (activeTab === 'marks') {
        const updateLiveMarks = () => {
          const obt = Number(document.getElementById('m-obtained')?.value || 0);
          const mx = Number(document.getElementById('m-max')?.value || 100);
          const ev = evaluateFromRules(obt, mx, gradingRules);
          const totEl = document.getElementById('m-live-total');
          const gEl = document.getElementById('m-live-grade');
          const sEl = document.getElementById('m-live-status');
          if (totEl) {
            totEl.textContent = `${obt} / ${mx} (${ev.pct}%)`;
            totEl.className = obt > mx ? 'text-error font-semibold' : 'text-primary font-semibold';
          }
          if (gEl) gEl.textContent = document.getElementById('m-grade')?.value.trim() || ev.grade;
          if (sEl) {
            sEl.textContent = ev.status;
            sEl.className = ev.status === 'Needs Improvement' ? 'font-label text-label-sm text-warning' : 'font-label text-label-sm text-success';
          }
        };
        ['m-obtained', 'm-max', 'm-grade'].forEach((id) => {
          document.getElementById(id)?.addEventListener('input', updateLiveMarks);
        });
        document.getElementById('m-exam')?.addEventListener('change', (e) => {
          const opt = e.target.options[e.target.selectedIndex];
          const maxEl = document.getElementById('m-max');
          if (opt?.dataset.max && maxEl) {
            maxEl.value = opt.dataset.max;
            updateLiveMarks();
          }
        });
        updateLiveMarks();

        document.getElementById('btn-open-add-exam')?.addEventListener('click', () => {
          openModal(`
            <header class="pb-3 border-b border-outline-variant mb-4">
              <h2 class="font-title text-title-lg text-on-surface">Add School Examination</h2>
            </header>
            <form id="modal-add-exam-form" class="flex flex-col gap-3">
              <label class="flex flex-col gap-1">
                <span class="font-label text-label-sm">Examination Name *</span>
                <input id="ex-name" type="text" required placeholder="e.g. Unit Test 4" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
              </label>
              <div class="grid grid-cols-2 gap-3">
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Academic Year</span>
                  <select id="ex-year" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                    ${yearList.map((y) => `<option>${escapeHtml(y)}</option>`).join('')}
                  </select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Default Max Marks</span>
                  <input id="ex-max" type="number" min="1" value="100" required class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-mono text-mono-md">
                </label>
              </div>
              <footer class="flex justify-end gap-2 pt-3 border-t border-outline-variant mt-2">
                <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant font-label text-label-md">Cancel</button>
                <button type="submit" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">Save Examination</button>
              </footer>
            </form>
          `, { maxWidthClass: 'max-w-md' });
          document.getElementById('modal-add-exam-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
              const res = await api.examinations.create({
                name: document.getElementById('ex-name').value.trim(),
                academic_year: document.getElementById('ex-year').value,
                default_max_marks: document.getElementById('ex-max').value,
              });
              closeModal();
              showToast(res.message || 'Examination added.', 'success');
              renderTab();
            } catch (err) {
              showToast(err.message || 'Unable to add examination.', 'error');
            }
          });
        });

        document.getElementById('btn-open-add-subject')?.addEventListener('click', () => {
          openModal(`
            <header class="pb-3 border-b border-outline-variant mb-4">
              <h2 class="font-title text-title-lg text-on-surface">Add New School Subject</h2>
            </header>
            <form id="modal-add-subject-form" class="flex flex-col gap-3">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Subject Name *</span>
                  <input id="sub-name" type="text" required placeholder="Science" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                </label>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Subject Code *</span>
                  <input id="sub-code" type="text" required placeholder="SCI-106" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-mono text-mono-md">
                </label>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Assign Class</span>
                  <select id="sub-class" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                    <option>All Classes</option>
                    ${classList.map((c) => `<option>${escapeHtml(c)}</option>`).join('')}
                  </select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Academic Year</span>
                  <select id="sub-year" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                    ${yearList.map((y) => `<option>${escapeHtml(y)}</option>`).join('')}
                  </select>
                </label>
                <label class="flex flex-col gap-1 sm:col-span-2">
                  <span class="font-label text-label-sm">Max Marks</span>
                  <input id="sub-max" type="number" min="1" value="100" required class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-mono text-mono-md">
                </label>
              </div>
              <footer class="flex justify-end gap-2 pt-3 border-t border-outline-variant mt-2">
                <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant font-label text-label-md">Cancel</button>
                <button type="submit" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">Save Subject</button>
              </footer>
            </form>
          `, { maxWidthClass: 'max-w-lg' });
          document.getElementById('modal-add-subject-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
              const res = await api.subjects.create({
                subject_name: document.getElementById('sub-name').value.trim(),
                subject_code: document.getElementById('sub-code').value.trim(),
                class_name: document.getElementById('sub-class').value,
                academic_year: document.getElementById('sub-year').value,
                maximum_marks: document.getElementById('sub-max').value,
              });
              closeModal();
              showToast(res.message || 'Subject added.', 'success');
              renderTab();
            } catch (err) {
              showToast(err.message || 'Unable to add subject.', 'error');
            }
          });
        });

        document.querySelectorAll('[data-edit-marks]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const rec = marksList.find((m) => String(m.id) === btn.dataset.editMarks);
            if (!rec) return;
            document.getElementById('m-student').value = String(rec.student_id);
            if (rec.examination_id) document.getElementById('m-exam').value = String(rec.examination_id);
            if (rec.academic_year) document.getElementById('m-academic-year').value = rec.academic_year;
            document.getElementById('m-subject').value = String(rec.subject_id);
            document.getElementById('m-obtained').value = String(rec.obtained_marks ?? rec.total_marks);
            document.getElementById('m-max').value = String(rec.maximum_marks);
            document.getElementById('m-grade').value = rec.grade || '';
            updateLiveMarks();
            document.getElementById('marks-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        });

        document.getElementById('marks-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const examSelect = document.getElementById('m-exam');
          const examOpt = examSelect?.options[examSelect.selectedIndex];
          try {
            const res = await api.marks.save({
              student_id: document.getElementById('m-student').value,
              examination_id: examSelect?.value || '',
              exam_name: examOpt?.dataset.examName || examOpt?.textContent || 'Annual Examination',
              academic_year: document.getElementById('m-academic-year').value,
              subject_id: document.getElementById('m-subject').value,
              obtained_marks: document.getElementById('m-obtained').value,
              maximum_marks: document.getElementById('m-max').value,
              grade: document.getElementById('m-grade').value.trim(),
            });
            showToast(res.message, 'success');
            renderTab();
          } catch (err) {
            showToast(err.message || 'Unable to save examination marks.', 'error');
          }
        });

        document.getElementById('marks-search-q')?.addEventListener('input', (e) => {
          filterQ = e.target.value;
          clearTimeout(window.__marksTimer);
          window.__marksTimer = setTimeout(renderTab, 200);
        });
        document.getElementById('marks-filter-class')?.addEventListener('change', (e) => {
          filterClass = e.target.value;
          renderTab();
        });
        document.getElementById('marks-filter-exam')?.addEventListener('change', (e) => {
          filterExam = e.target.value;
          renderTab();
        });
        document.getElementById('marks-filter-sub')?.addEventListener('change', (e) => {
          filterSub = e.target.value;
          renderTab();
        });
      } else if (activeTab === 'assignments') {
        document.getElementById('create-assignment-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const res = await api.assignments.create({
              work_type: document.getElementById('as-type')?.value || 'Homework',
              subject_id: document.getElementById('as-subject').value,
              title: document.getElementById('as-title').value.trim(),
              description: document.getElementById('as-desc').value.trim(),
              target_class: document.getElementById('as-class')?.value || 'All Classes',
              target_section: document.getElementById('as-section')?.value || 'All Sections',
              issue_date: document.getElementById('as-issue')?.value || '',
              due_date: document.getElementById('as-due').value,
              maximum_marks: document.getElementById('as-max').value,
            });
            showToast(res.message, 'success');
            renderTab();
          } catch (err) {
            showToast(err.message || 'Failed to publish homework.', 'error');
          }
        });

        document.getElementById('update-assign-record-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const assignId = document.getElementById('ar-assign').value;
          try {
            const res = await api.assignments.updateRecord(assignId, {
              student_id: document.getElementById('ar-student').value,
              submission_status: document.getElementById('ar-status').value,
              marks_obtained: document.getElementById('ar-marks').value,
            });
            showToast(res.message, 'success');
            renderTab();
          } catch (err) {
            showToast(err.message || 'Failed to update homework submission.', 'error');
          }
        });

        document.querySelectorAll('[data-edit-assign]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const item = assignments.find((a) => String(a.id) === btn.dataset.editAssign);
            if (!item) return;
            openModal(`
              <header class="pb-3 border-b border-outline-variant mb-4">
                <h2 class="font-title text-title-lg text-on-surface">Edit Homework / Task</h2>
              </header>
              <form id="modal-edit-assign-form" class="flex flex-col gap-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Work Type</span>
                    <select id="ea-type" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                      ${['Homework', 'Classwork', 'Project Work'].map((t) => `<option ${(item.work_type || 'Homework') === t ? 'selected' : ''}>${t}</option>`).join('')}
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Title</span>
                    <input id="ea-title" type="text" value="${escapeHtml(item.title)}" required class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                  </label>
                </div>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Instructions</span>
                  <textarea id="ea-desc" rows="2" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">${escapeHtml(item.description || '')}</textarea>
                </label>
                <div class="grid grid-cols-2 gap-3">
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Target Class</span>
                    <select id="ea-class" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                      ${['All Classes', ...classList].map((c) => `<option ${item.target_class === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Target Section</span>
                    <select id="ea-section" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                      ${['All Sections', ...sectionList].map((sec) => `<option ${(item.target_section || 'All Sections') === sec ? 'selected' : ''}>${escapeHtml(sec)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Issue Date</span>
                    <input id="ea-issue" type="date" value="${escapeHtml(item.issue_date || '')}" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Due Date</span>
                    <input id="ea-due" type="date" value="${escapeHtml(item.due_date || '')}" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                  </label>
                  <label class="flex flex-col gap-1 col-span-2">
                    <span class="font-label text-label-sm">Max Marks</span>
                    <input id="ea-max" type="number" min="1" value="${item.maximum_marks}" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-mono text-mono-md">
                  </label>
                </div>
                <footer class="flex justify-end gap-2 pt-3 border-t border-outline-variant mt-2">
                  <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant font-label text-label-md">Cancel</button>
                  <button type="submit" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md">Save Changes</button>
                </footer>
              </form>
            `, { maxWidthClass: 'max-w-lg' });
            document.getElementById('modal-edit-assign-form')?.addEventListener('submit', async (ev) => {
              ev.preventDefault();
              try {
                await api.assignments.update(item.id, {
                  work_type: document.getElementById('ea-type').value,
                  title: document.getElementById('ea-title').value.trim(),
                  description: document.getElementById('ea-desc').value.trim(),
                  target_class: document.getElementById('ea-class').value,
                  target_section: document.getElementById('ea-section').value,
                  issue_date: document.getElementById('ea-issue').value,
                  due_date: document.getElementById('ea-due').value,
                  maximum_marks: document.getElementById('ea-max').value,
                });
                closeModal();
                showToast('Homework updated.', 'success');
                renderTab();
              } catch (err) {
                showToast(err.message || 'Unable to update homework.', 'error');
              }
            });
          });
        });

        document.querySelectorAll('[data-del-assign]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await api.assignments.deactivate(btn.dataset.delAssign);
            showToast('Homework deactivated.', 'info');
            renderTab();
          });
        });
      } else {
        document.getElementById('create-ann-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const res = await api.announcements.create({
              title: document.getElementById('an-title').value.trim(),
              category: document.getElementById('an-cat').value,
              target_class: document.getElementById('an-class')?.value || 'All Classes',
              target_section: document.getElementById('an-section')?.value || 'All Sections',
              priority: document.getElementById('an-priority').value,
              status: document.getElementById('an-status')?.value || 'Published',
              expiry_date: document.getElementById('an-expiry')?.value || '',
              description: document.getElementById('an-desc').value.trim(),
            });
            showToast(res.message, 'success');
            renderTab();
          } catch (err) {
            showToast(err.message || 'Failed to publish announcement.', 'error');
          }
        });

        document.querySelectorAll('[data-edit-ann]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const item = anns.find((a) => String(a.id) === btn.dataset.editAnn);
            if (!item) return;
            openModal(`
              <header class="pb-3 border-b border-outline-variant mb-4">
                <h2 class="font-title text-title-lg text-on-surface">Edit Announcement</h2>
              </header>
              <form id="modal-edit-ann-form" class="flex flex-col gap-3">
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Title</span>
                  <input id="ean-title" type="text" value="${escapeHtml(item.title)}" required class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                </label>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Target Class</span>
                    <select id="ean-class" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                      ${['All Classes', 'All Students', ...classList].map((c) => `<option ${item.target_class === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Target Section</span>
                    <select id="ean-section" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                      ${['All Sections', ...sectionList].map((sec) => `<option ${(item.target_section || 'All Sections') === sec ? 'selected' : ''}>${escapeHtml(sec)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Priority</span>
                    <select id="ean-priority" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                      ${['Normal', 'Important'].map((p) => `<option ${item.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
                    </select>
                  </label>
                </div>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Description</span>
                  <textarea id="ean-desc" rows="3" required class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">${escapeHtml(item.description || '')}</textarea>
                </label>
                <footer class="flex justify-end gap-2 pt-3 border-t border-outline-variant mt-2">
                  <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant font-label text-label-md">Cancel</button>
                  <button type="submit" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md">Save Changes</button>
                </footer>
              </form>
            `, { maxWidthClass: 'max-w-lg' });
            document.getElementById('modal-edit-ann-form')?.addEventListener('submit', async (ev) => {
              ev.preventDefault();
              try {
                await api.announcements.update(item.id, {
                  title: document.getElementById('ean-title').value.trim(),
                  target_class: document.getElementById('ean-class').value,
                  target_section: document.getElementById('ean-section').value,
                  priority: document.getElementById('ean-priority').value,
                  description: document.getElementById('ean-desc').value.trim(),
                });
                closeModal();
                showToast('Announcement updated.', 'success');
                renderTab();
              } catch (err) {
                showToast(err.message || 'Unable to update announcement.', 'error');
              }
            });
          });
        });

        document.querySelectorAll('[data-toggle-ann]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const nextStatus = btn.dataset.status === 'Published' ? 'Draft' : 'Published';
            await api.announcements.update(btn.dataset.toggleAnn, { status: nextStatus });
            showToast(`Announcement marked ${nextStatus}.`, 'success');
            renderTab();
          });
        });

        document.querySelectorAll('[data-del-ann]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await api.announcements.deactivate(btn.dataset.delAnn, 'archive');
            showToast('Announcement archived.', 'info');
            renderTab();
          });
        });
      }
    } catch (err) {
      app.innerHTML = renderAdminShell('/admin/marks', `<p class="text-error">${escapeHtml(err.message)}</p>`);
      bindAdminShellEvents();
    }
  }

  renderTab();
}
