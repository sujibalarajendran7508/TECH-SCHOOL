// Admin Student Management Page (/admin/students) connected to Flask REST API with Search, Filters, Sort & Pagination
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { api, requireAdminSession } from '../utils/api.js';
import { closeModal, escapeHtml, loadingSkeletonHtml, openModal, showToast, studentAvatarHtml } from '../utils/ui.js';

export async function renderAdminStudentsPage() {
  document.title = 'Student Management — SRI SWAMY INTERNATIONAL SCHOOL';
  const admin = await requireAdminSession();
  if (!admin) return;

  const app = document.getElementById('app');

  let schoolCfg = { classes: [], sections: [], academic_years: [] };
  try {
    schoolCfg = await api.school.config();
  } catch {
    schoolCfg = {
      classes: ['LKG', 'UKG', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12'],
      sections: ['Section A', 'Section B', 'Section C'],
      academic_years: ['2025–26', '2026–27', '2027–28'],
    };
  }

  let searchQuery = window.__pendingStudentSearch || '';
  window.__pendingStudentSearch = '';
  let classFilter = 'All Classes';
  let sectionFilter = 'All Sections';
  let academicYearFilter = 'All Years';
  let statusFilter = 'Active';
  let sortBy = 'name_asc';
  let page = 1;
  const perPage = 10;

  const buildExportUrl = () => api.reports.exportUrl({
    category: 'student',
    class_name: classFilter.startsWith('All') ? 'All' : classFilter,
    section: sectionFilter.startsWith('All') ? 'All' : sectionFilter,
    academic_year: academicYearFilter.startsWith('All') ? 'All' : academicYearFilter,
    status: statusFilter,
    q: searchQuery,
  });

  const content = `
    <!-- Page Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 class="font-headline text-headline-lg text-on-surface">Student Management</h1>
        <p class="font-body text-body-md text-on-surface-variant mt-0.5">Search, filter by Class &amp; Section, edit, archive, and manage QR IDs for SRI SWAMY INTERNATIONAL SCHOOL.</p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <a id="students-export-csv-btn" href="${buildExportUrl()}" class="qs-btn qs-btn-secondary">
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
          <span>Export CSV</span>
        </a>
        <a href="/admin/qr-management" class="qs-btn qs-btn-secondary">
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">qr_code_2</span>
          <span>Generate QR</span>
        </a>
        <a href="/admin/students/add" class="qs-btn qs-btn-primary">
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
          <span>Add Student</span>
        </a>
      </div>
    </div>

    <!-- Search & School Filter Bar -->
    <section class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
      <div class="lg:col-span-4 relative flex items-center">
        <span class="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">search</span>
        <input id="students-search-input" type="search" value="${escapeHtml(searchQuery)}" placeholder="Search by name, admission or ID..." aria-label="Search students" class="qs-input pl-9 pr-3 py-2 font-body text-body-md">
      </div>
      <select id="students-year-filter" aria-label="Filter by Class" class="lg:col-span-2 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface">
        <option value="All Classes">All Classes</option>
        ${(schoolCfg.classes || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
      </select>
      <select id="students-section-filter" aria-label="Filter by Section" class="lg:col-span-2 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface">
        <option value="All Sections">All Sections</option>
        ${(schoolCfg.sections || []).map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
      </select>
      <select id="students-batch-filter" aria-label="Filter by Academic Year" class="lg:col-span-2 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface">
        <option value="All Years">All Academic Years</option>
        ${(schoolCfg.academic_years || []).map((y) => `<option value="${escapeHtml(y)}">${escapeHtml(y)}</option>`).join('')}
      </select>
      <select id="students-status-filter" aria-label="Filter by Status" class="lg:col-span-1 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-2.5 py-2 font-body text-body-sm text-on-surface">
        <option value="Active">Active</option>
        <option value="Inactive">Inactive</option>
        <option value="Archived">Archived</option>
        <option value="All">All Status</option>
      </select>
      <select id="students-sort-select" aria-label="Sort students" class="lg:col-span-1 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-2.5 py-2 font-body text-body-sm text-on-surface">
        <option value="name_asc">Name (A–Z)</option>
        <option value="reg_asc">Student ID</option>
        <option value="qr_status">QR Status</option>
        <option value="newest">Newest</option>
      </select>
    </section>

    <!-- Student Table -->
    <section id="students-table-card" class="bg-surface-container-lowest border border-outline-variant rounded-md overflow-hidden shadow-sm">
      ${loadingSkeletonHtml('Loading students from central school database...')}
    </section>
  `;

  app.innerHTML = renderAdminShell('/admin/students', content);
  bindAdminShellEvents();

  async function fetchAndRenderTable() {
    const container = document.getElementById('students-table-card');
    if (!container) return;

    const exportBtn = document.getElementById('students-export-csv-btn');
    if (exportBtn) exportBtn.href = buildExportUrl();

    try {
      const res = await api.students.list({
        q: searchQuery,
        class_name: classFilter,
        section: sectionFilter,
        academic_year: academicYearFilter,
        status: statusFilter,
        sort: sortBy,
        page,
        per_page: perPage,
      });

      const list = res.students || [];
      if (list.length === 0) {
        container.innerHTML = `
          <div class="p-10 flex flex-col items-center text-center justify-center gap-3">
            <span class="w-12 h-12 rounded-full bg-secondary-container text-primary flex items-center justify-center">
              <span class="material-symbols-outlined text-[24px]">groups</span>
            </span>
            <h2 class="font-title text-title-lg text-on-surface">No Students Found</h2>
            <p class="font-body text-body-md text-on-surface-variant">No student records match your current search or filter criteria.</p>
            <div class="flex flex-wrap items-center gap-3 mt-1">
              <button type="button" id="reset-student-filters" class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-md hover:bg-surface-container-low">Reset Filters</button>
              <a href="/admin/students/add" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md">+ Add Student</a>
            </div>
          </div>
        `;
        document.getElementById('reset-student-filters')?.addEventListener('click', () => {
          searchQuery = '';
          classFilter = 'All Classes';
          sectionFilter = 'All Sections';
          academicYearFilter = 'All Years';
          statusFilter = 'Active';
          page = 1;
          document.getElementById('students-search-input').value = '';
          document.getElementById('students-year-filter').value = 'All Classes';
          document.getElementById('students-section-filter').value = 'All Sections';
          document.getElementById('students-batch-filter').value = 'All Years';
          document.getElementById('students-status-filter').value = 'Active';
          fetchAndRenderTable();
        });
        return;
      }

      const rowsHtml = list.map((s) => {
        const qrBadge = s.qr_status === 'Issued'
          ? '<span class="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">Issued</span>'
          : (s.qr_status === 'Revoked'
            ? '<span class="px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm">Revoked</span>'
            : '<span class="px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">Pending</span>');
        const statusCls = s.student_status === 'Active'
          ? 'bg-success-container text-on-success-container'
          : (s.student_status === 'Archived' ? 'bg-surface-container-high text-on-surface-variant' : 'bg-warning-container text-on-warning-container');
        const actionToggle = s.student_status === 'Active'
          ? `<button type="button" data-delete-id="${s.id}" data-delete-name="${escapeHtml(s.full_name)}" data-delete-reg="${escapeHtml(s.register_number)}" class="text-error font-label text-label-md hover:underline">Manage</button>`
          : `<button type="button" data-activate-id="${s.id}" data-activate-name="${escapeHtml(s.full_name)}" class="text-success font-label text-label-md hover:underline">Activate</button>`;
        const teacherSub = s.class_teacher ? `Class Teacher: ${s.class_teacher}` : (s.academic_year || s.batch || '');
        return `
          <tr class="hover:bg-surface-container-low/50">
            <td class="px-4 py-3.5 flex items-center gap-3">
              ${studentAvatarHtml(s.profile_photo, s.full_name, 'w-9 h-9')}
              <div>
                <p class="font-body text-body-md text-on-surface">${escapeHtml(s.full_name)}</p>
                <p class="font-body text-body-sm text-on-surface-variant">${escapeHtml(teacherSub)}</p>
              </div>
            </td>
            <td class="px-4 py-3.5 font-mono text-mono-md text-primary">${escapeHtml(s.admission_number || s.register_number)}</td>
            <td class="px-4 py-3.5 font-body text-body-md text-on-surface-variant">${escapeHtml(s.class_name || s.year)}</td>
            <td class="px-4 py-3.5 font-body text-body-md text-on-surface-variant">${escapeHtml(s.section_short)}</td>
            <td class="px-4 py-3.5"><span class="px-2.5 py-0.5 rounded-full ${statusCls} font-label text-label-sm">${escapeHtml(s.student_status)}</span></td>
            <td class="px-4 py-3.5">${qrBadge}</td>
            <td class="px-4 py-3.5 text-right space-x-2 whitespace-nowrap">
              <a href="/admin/students/${encodeURIComponent(s.register_number)}" class="text-primary font-label text-label-md hover:underline">View</a>
              <a href="/admin/students/edit/${encodeURIComponent(s.register_number)}" class="text-on-surface-variant font-label text-label-md hover:text-on-surface">Edit</a>
              ${actionToggle}
            </td>
          </tr>
        `;
      }).join('');

      const paginationHtml = `
        <div class="px-4 py-3 border-t border-outline-variant flex items-center justify-between text-body-sm text-on-surface-variant">
          <span>Showing page ${res.page} of ${Math.max(1, res.pages)} (${res.total} total)</span>
          <div class="flex items-center gap-2">
            <button type="button" id="students-prev-page" ${res.page <= 1 ? 'disabled' : ''} class="px-3 py-1 rounded-DEFAULT border border-outline-variant disabled:opacity-40 hover:bg-surface-container-low font-label text-label-sm">Previous</button>
            <button type="button" id="students-next-page" ${res.page >= res.pages ? 'disabled' : ''} class="px-3 py-1 rounded-DEFAULT border border-outline-variant disabled:opacity-40 hover:bg-surface-container-low font-label text-label-sm">Next</button>
          </div>
        </div>
      `;

      container.innerHTML = `
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead class="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Student</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Admission / ID</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Class</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Section</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Status</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">QR Status</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-outline-variant">
              ${rowsHtml}
            </tbody>
          </table>
        </div>
        ${paginationHtml}
      `;

      document.getElementById('students-prev-page')?.addEventListener('click', () => {
        if (page > 1) {
          page -= 1;
          fetchAndRenderTable();
        }
      });
      document.getElementById('students-next-page')?.addEventListener('click', () => {
        if (page < res.pages) {
          page += 1;
          fetchAndRenderTable();
        }
      });

      container.querySelectorAll('[data-activate-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await api.students.update(btn.dataset.activateId, { student_status: 'Active' });
            showToast(`Reactivated ${btn.dataset.activateName}.`, 'success');
            fetchAndRenderTable();
          } catch (err) {
            showToast(err.message || 'Unable to reactivate student.', 'error');
          }
        });
      });

      container.querySelectorAll('[data-delete-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.deleteId;
          const name = btn.dataset.deleteName;
          const reg = btn.dataset.deleteReg;

          openModal(`
            <header class="pb-2">
              <h2 class="font-title text-title-lg text-on-surface">Deactivate or Archive Student?</h2>
            </header>
            <div class="pb-5">
              <p class="font-body text-body-md text-on-surface-variant">
                Update status for <span class="font-label text-on-surface">${escapeHtml(name)}</span> (<span class="font-mono text-mono-sm text-primary">${escapeHtml(reg)}</span>)? Active QR tokens will be revoked while all attendance and marks history remain safely preserved.
              </p>
            </div>
            <footer class="flex flex-wrap items-center justify-end gap-2.5">
              <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-md hover:bg-surface-container-low">Cancel</button>
              <button type="button" id="confirm-archive-student-btn" class="px-4 py-2 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-md hover:opacity-90">Archive</button>
              <button type="button" id="confirm-delete-student-btn" class="px-4 py-2 rounded-DEFAULT bg-error text-on-error font-label text-label-md hover:opacity-90">Deactivate</button>
            </footer>
          `, { maxWidthClass: 'max-w-md' });

          document.getElementById('confirm-archive-student-btn')?.addEventListener('click', async () => {
            try {
              await api.students.delete(id, 'Archived');
              closeModal();
              showToast(`Student ${name} (${reg}) archived.`, 'success');
              fetchAndRenderTable();
            } catch (err) {
              showToast(err.message || 'Unable to archive student.', 'error');
            }
          });
          document.getElementById('confirm-delete-student-btn')?.addEventListener('click', async () => {
            try {
              await api.students.delete(id, 'Inactive');
              closeModal();
              showToast(`Student ${name} (${reg}) deactivated.`, 'success');
              fetchAndRenderTable();
            } catch (err) {
              showToast(err.message || 'Unable to deactivate student.', 'error');
            }
          });
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="p-6 text-error font-body text-body-md">${escapeHtml(err.message)}</div>`;
    }
  }

  let debounceTimer = null;
  document.getElementById('students-search-input')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    page = 1;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(fetchAndRenderTable, 180);
  });
  document.getElementById('students-year-filter')?.addEventListener('change', (e) => {
    classFilter = e.target.value;
    page = 1;
    fetchAndRenderTable();
  });
  document.getElementById('students-section-filter')?.addEventListener('change', (e) => {
    sectionFilter = e.target.value;
    page = 1;
    fetchAndRenderTable();
  });
  document.getElementById('students-batch-filter')?.addEventListener('change', (e) => {
    academicYearFilter = e.target.value;
    page = 1;
    fetchAndRenderTable();
  });
  document.getElementById('students-status-filter')?.addEventListener('change', (e) => {
    statusFilter = e.target.value;
    page = 1;
    fetchAndRenderTable();
  });
  document.getElementById('students-sort-select')?.addEventListener('change', (e) => {
    sortBy = e.target.value;
    page = 1;
    fetchAndRenderTable();
  });

  fetchAndRenderTable();
}
