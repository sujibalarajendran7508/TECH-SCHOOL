// Admin Academic Marks, Assignment Management, and Announcement Management (/admin/marks)
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { api, requireAdminSession } from '../utils/api.js';
import { escapeHtml, loadingSkeletonHtml, showToast } from '../utils/ui.js';

export async function renderAdminMarksPage({ path }) {
  document.title = 'Academic & Marks Management — QR Smart Student';
  const admin = await requireAdminSession();
  if (!admin) return;

  const app = document.getElementById('app');
  let activeTab = path === '/admin/assignments' ? 'assignments' : (path === '/admin/announcements' ? 'announcements' : 'marks');

  let filterQ = '';
  let filterSem = 'All';
  let filterSub = '';

  app.innerHTML = renderAdminShell('/admin/marks', loadingSkeletonHtml('Loading academic records...'));
  bindAdminShellEvents();

  async function renderTab() {
    try {
      const [stuRes, subRes] = await Promise.all([
        api.students.list({ per_page: 100 }),
        api.subjects.list(),
      ]);
      const students = stuRes.students || [];
      const subjects = subRes.subjects || [];

      const tabHeader = `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="font-headline text-headline-lg text-on-surface">Academic, Assignments &amp; Notices</h1>
            <p class="font-body text-body-md text-on-surface-variant mt-0.5">Manage student marks, assignments, and official school announcements.</p>
          </div>
          <div class="inline-flex bg-surface-container-low p-1 rounded-DEFAULT border border-outline-variant self-start" role="tablist">
            <button type="button" data-acad-tab="marks" class="px-3.5 py-1.5 rounded-sm font-label text-label-md ${activeTab === 'marks' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}">Academic Marks</button>
            <button type="button" data-acad-tab="assignments" class="px-3.5 py-1.5 rounded-sm font-label text-label-md ${activeTab === 'assignments' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}">Assignments</button>
            <button type="button" data-acad-tab="announcements" class="px-3.5 py-1.5 rounded-sm font-label text-label-md ${activeTab === 'announcements' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}">Announcements</button>
          </div>
        </div>
      `;

      let bodyHtml = '';

      if (activeTab === 'marks') {
        const marksRes = await api.marks.list({ q: filterQ, semester: filterSem, subject_id: filterSub });
        const marksList = marksRes.marks || [];

        const studentOpts = students.map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)} (${escapeHtml(s.register_number)})</option>`).join('');
        const subjectOpts = subjects.map((sub) => `<option value="${sub.id}">${escapeHtml(sub.subject_name)}</option>`).join('');

        const rowsHtml = marksList.map((m) => {
          const badgeCls = m.grade.startsWith('A') ? 'bg-success-container text-on-success-container' : 'bg-secondary-container text-on-secondary-container';
          return `
            <tr>
              <td class="px-4 py-3.5 font-body text-body-md text-on-surface">${escapeHtml(m.student_name)} <span class="font-mono text-mono-sm text-primary">(${escapeHtml(m.register_number)})</span></td>
              <td class="px-4 py-3.5 font-body text-body-md text-on-surface-variant">${escapeHtml(m.subject_name)}</td>
              <td class="px-4 py-3.5 font-body text-body-sm text-on-surface-variant">${escapeHtml(m.semester)}</td>
              <td class="px-4 py-3.5 font-mono text-mono-md text-right tabular-nums">${m.assignment_marks}</td>
              <td class="px-4 py-3.5 font-mono text-mono-md text-right tabular-nums">${m.internal_marks}</td>
              <td class="px-4 py-3.5 font-mono text-mono-md font-semibold text-right tabular-nums">${m.total_marks} / ${m.maximum_marks}</td>
              <td class="px-4 py-3.5"><span class="px-2.5 py-0.5 rounded-full ${badgeCls} font-label text-label-sm">${escapeHtml(m.grade)}</span></td>
            </tr>
          `;
        }).join('');

        bodyHtml = `
          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
            <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Enter / Update Student Marks</h2>
            <form id="marks-form" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" novalidate>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Select Student</span>
                <select id="m-student" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-body text-body-md">${studentOpts}</select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Select Semester / Term</span>
                <select id="m-term" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-body text-body-md">
                  <option>Term 2</option>
                  <option>Term 1</option>
                  <option>Semester 1</option>
                  <option>Semester 2</option>
                </select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Select Subject</span>
                <select id="m-subject" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-body text-body-md">${subjectOpts}</select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Grade (optional auto)</span>
                <input id="m-grade" type="text" placeholder="A+" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-body text-body-md">
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Assignment Marks</span>
                <input id="m-assign" type="number" min="0" value="23" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-mono text-mono-md">
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Internal / Unit Test Marks</span>
                <input id="m-internal" type="number" min="0" value="68" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-mono text-mono-md">
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Maximum Marks</span>
                <input id="m-max" type="number" min="1" value="100" class="rounded-DEFAULT border border-outline-variant px-3 py-2.5 font-mono text-mono-md">
              </label>
              <div class="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-1">
                <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-DEFAULT bg-surface-container-low border border-outline-variant font-mono text-mono-sm text-on-surface">
                  <span>Calculated Total:</span>
                  <span id="m-live-total" class="text-primary font-semibold">91 / 100</span>
                  <span id="m-live-grade" class="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">A+</span>
                </div>
                <button type="submit" class="qs-btn qs-btn-primary whitespace-nowrap">Save / Update Marks</button>
              </div>
            </form>
          </section>

          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
            <div class="p-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
              <h2 class="font-title text-title-lg text-on-surface">Recorded Marks</h2>
              <div class="flex flex-wrap items-center gap-2">
                <input id="marks-search-q" type="search" value="${escapeHtml(filterQ)}" placeholder="Search student or subject..." class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                <select id="marks-filter-sem" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
                  ${['All', 'Term 2', 'Term 1', 'Semester 1', 'Semester 2'].map((s) => `<option ${filterSem === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
                <select id="marks-filter-sub" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-sm">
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
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Subject</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Semester</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Assignment</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Internal</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Total</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Grade</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant">
                  ${rowsHtml || '<tr><td colspan="7" class="px-4 py-6 text-center text-on-surface-variant">No matching marks records.</td></tr>'}
                </tbody>
              </table>
            </div>
          </section>
        `;
      } else if (activeTab === 'assignments') {
        const aRes = await api.assignments.list();
        const assignments = aRes.assignments || [];
        const records = aRes.records || [];
        const subjectOpts = subjects.map((sub) => `<option value="${sub.id}">${escapeHtml(sub.subject_name)}</option>`).join('');
        const studentOpts = students.map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)} (${escapeHtml(s.register_number)})</option>`).join('');
        const assignOpts = assignments.map((a) => `<option value="${a.id}">${escapeHtml(a.title)} (${escapeHtml(a.subject_name)})</option>`).join('');

        const assignRows = assignments.map((a) => `
          <tr>
            <td class="px-4 py-3 font-body text-body-md text-on-surface">${escapeHtml(a.title)}</td>
            <td class="px-4 py-3 font-body text-body-md text-on-surface-variant">${escapeHtml(a.subject_name)}</td>
            <td class="px-4 py-3 font-body text-body-sm text-on-surface-variant">${escapeHtml(a.due_date_display)}</td>
            <td class="px-4 py-3 font-mono text-mono-md text-right">${a.maximum_marks}</td>
            <td class="px-4 py-3 text-right">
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
              <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Create Assignment</h2>
              <form id="create-assignment-form" class="flex flex-col gap-3">
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Subject</span>
                  <select id="as-subject" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">${subjectOpts}</select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Assignment Title</span>
                  <input id="as-title" type="text" required placeholder="e.g. Electrostatics Worksheet" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                </label>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Description</span>
                  <textarea id="as-desc" rows="2" placeholder="Instructions for students..." class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md"></textarea>
                </label>
                <div class="grid grid-cols-2 gap-3">
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Due Date</span>
                    <input id="as-due" type="date" value="${new Date().toISOString().slice(0, 10)}" required class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Max Marks</span>
                    <input id="as-max" type="number" min="1" value="25" required class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-mono text-mono-md">
                  </label>
                </div>
                <button type="submit" class="self-end px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">Create Assignment</button>
              </form>
            </section>

            <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
              <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Update Student Submission</h2>
              <form id="update-assign-record-form" class="flex flex-col gap-3">
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Assignment</span>
                  <select id="ar-assign" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">${assignOpts}</select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="font-label text-label-sm">Student</span>
                  <select id="ar-student" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">${studentOpts}</select>
                </label>
                <div class="grid grid-cols-2 gap-3">
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Submission Status</span>
                    <select id="ar-status" class="rounded-DEFAULT border border-outline-variant px-3 py-2 text-body-md">
                      <option>Completed</option>
                      <option>Pending</option>
                      <option>Late</option>
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="font-label text-label-sm">Marks Obtained</span>
                    <input id="ar-marks" type="number" min="0" value="24" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-mono text-mono-md">
                  </label>
                </div>
                <button type="submit" class="self-end px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">Save Submission Record</button>
              </form>
            </section>
          </div>

          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
            <div class="p-4 border-b border-outline-variant"><h2 class="font-title text-title-lg text-on-surface">Active Assignments</h2></div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead class="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Title</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Subject</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Due Date</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Max Marks</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant">${assignRows}</tbody>
              </table>
            </div>
          </section>

          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
            <div class="p-4 border-b border-outline-variant"><h2 class="font-title text-title-lg text-on-surface">Recent Student Assignment Records</h2></div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead class="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Student</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Assignment</th>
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
        const anns = annRes.announcements || [];
        const annRows = anns.map((a) => `
          <tr>
            <td class="px-4 py-3 font-body text-body-md text-on-surface">${escapeHtml(a.title)}</td>
            <td class="px-4 py-3 font-body text-body-sm text-on-surface-variant">${escapeHtml(a.category)}</td>
            <td class="px-4 py-3"><span class="px-2.5 py-0.5 rounded-full ${a.priority === 'Important' ? 'bg-error-container text-on-error-container' : 'bg-secondary-container text-on-secondary-container'} font-label text-label-sm">${escapeHtml(a.priority)}</span></td>
            <td class="px-4 py-3"><span class="px-2.5 py-0.5 rounded-full ${a.status === 'Published' ? 'bg-success-container text-on-success-container' : 'bg-surface-container text-on-surface-variant'} font-label text-label-sm">${escapeHtml(a.status)}</span></td>
            <td class="px-4 py-3 font-mono text-mono-sm text-on-surface-variant">${escapeHtml(a.published_date_display)}</td>
            <td class="px-4 py-3 text-right">
              ${a.status === 'Published' ? `<button type="button" data-del-ann="${a.id}" class="text-error font-label text-label-sm hover:underline">Deactivate</button>` : '—'}
            </td>
          </tr>
        `).join('');

        bodyHtml = `
          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
            <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Publish School Announcement</h2>
            <form id="create-ann-form" class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label class="flex flex-col gap-1.5 md:col-span-2">
                <span class="font-label text-label-md">Announcement Title</span>
                <input id="an-title" type="text" required placeholder="e.g. Science Fair Schedule" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md">
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md">Category</span>
                <select id="an-cat" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md">
                  <option>School Event</option>
                  <option>Examination Schedule</option>
                  <option>Assignment Deadline</option>
                  <option>Attendance Notice</option>
                </select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md">Priority</span>
                <select id="an-priority" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md">
                  <option>Normal</option>
                  <option>Important</option>
                </select>
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md">Expiry Date (optional)</span>
                <input id="an-expiry" type="date" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md">
              </label>
              <label class="flex flex-col gap-1.5 md:col-span-2">
                <span class="font-label text-label-md">Description</span>
                <textarea id="an-desc" rows="3" required placeholder="Enter official announcement details..." class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 text-body-md"></textarea>
              </label>
              <div class="md:col-span-2 flex justify-end">
                <button type="submit" class="qs-btn qs-btn-primary">Publish Announcement</button>
              </div>
            </form>
          </section>

          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
            <div class="p-4 border-b border-outline-variant"><h2 class="font-title text-title-lg text-on-surface">Published Announcements</h2></div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead class="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Title</th>
                    <th class="px-4 py-3 font-label text-label-md text-on-surface-variant">Category</th>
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
          const a = Number(document.getElementById('m-assign')?.value || 0);
          const i = Number(document.getElementById('m-internal')?.value || 0);
          const mx = Number(document.getElementById('m-max')?.value || 100);
          const tot = a + i;
          const pct = mx > 0 ? (tot / mx) * 100 : 0;
          const grade = pct >= 90 ? 'A+' : (pct >= 80 ? 'A' : (pct >= 70 ? 'B+' : (pct >= 60 ? 'B' : (pct >= 50 ? 'C' : 'F'))));
          const totEl = document.getElementById('m-live-total');
          const gEl = document.getElementById('m-live-grade');
          if (totEl) {
            totEl.textContent = `${tot} / ${mx}`;
            totEl.className = tot > mx ? 'text-error font-semibold' : 'text-primary font-semibold';
          }
          if (gEl) gEl.textContent = document.getElementById('m-grade')?.value.trim() || grade;
        };
        ['m-assign', 'm-internal', 'm-max', 'm-grade'].forEach((id) => {
          document.getElementById(id)?.addEventListener('input', updateLiveMarks);
        });
        updateLiveMarks();

        document.getElementById('marks-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const res = await api.marks.save({
              student_id: document.getElementById('m-student').value,
              semester: document.getElementById('m-term').value,
              subject_id: document.getElementById('m-subject').value,
              grade: document.getElementById('m-grade').value.trim(),
              assignment_marks: document.getElementById('m-assign').value,
              internal_marks: document.getElementById('m-internal').value,
              maximum_marks: document.getElementById('m-max').value,
            });
            showToast(res.message, 'success');
            renderTab();
          } catch (err) {
            showToast(err.message || 'Unable to save marks.', 'error');
          }
        });

        document.getElementById('marks-search-q')?.addEventListener('input', (e) => {
          filterQ = e.target.value;
          clearTimeout(window.__marksTimer);
          window.__marksTimer = setTimeout(renderTab, 200);
        });
        document.getElementById('marks-filter-sem')?.addEventListener('change', (e) => {
          filterSem = e.target.value;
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
              subject_id: document.getElementById('as-subject').value,
              title: document.getElementById('as-title').value.trim(),
              description: document.getElementById('as-desc').value.trim(),
              due_date: document.getElementById('as-due').value,
              maximum_marks: document.getElementById('as-max').value,
            });
            showToast(res.message, 'success');
            renderTab();
          } catch (err) {
            showToast(err.message || 'Failed to create assignment.', 'error');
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
            showToast(err.message || 'Failed to update submission record.', 'error');
          }
        });

        document.querySelectorAll('[data-del-assign]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await api.assignments.deactivate(btn.dataset.delAssign);
            showToast('Assignment deactivated.', 'info');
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
              priority: document.getElementById('an-priority').value,
              expiry_date: document.getElementById('an-expiry')?.value || '',
              description: document.getElementById('an-desc').value.trim(),
            });
            showToast(res.message, 'success');
            renderTab();
          } catch (err) {
            showToast(err.message || 'Failed to publish announcement.', 'error');
          }
        });

        document.querySelectorAll('[data-del-ann]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await api.announcements.deactivate(btn.dataset.delAnn);
            showToast('Announcement deactivated.', 'info');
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
