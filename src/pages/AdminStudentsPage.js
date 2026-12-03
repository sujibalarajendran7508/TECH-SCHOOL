// Admin Student Management Page (/admin/students) connected to Flask REST API with Search, Filters, Sort & Pagination
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { api, requireAdminSession } from '../utils/api.js';
import { closeModal, escapeHtml, loadingSkeletonHtml, openModal, showToast, studentAvatarHtml } from '../utils/ui.js';

export async function renderAdminStudentsPage() {
  document.title = 'Student Management — QR Smart Student';
  const admin = await requireAdminSession();
  if (!admin) return;

  const app = document.getElementById('app');

  let searchQuery = window.__pendingStudentSearch || '';
  window.__pendingStudentSearch = '';
  let departmentFilter = 'All Departments';
  let yearFilter = 'All Years';
  let semesterFilter = 'All Semesters';
  let sectionFilter = 'All Sections';
  let sortBy = 'name_asc';
  let page = 1;
  const perPage = 10;

  const content = `
    <!-- Page Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 class="font-headline text-headline-lg text-on-surface">Student Management</h1>
        <p class="font-body text-body-md text-on-surface-variant mt-0.5">Search, filter, update, and manage QR identity records for all enrolled students.</p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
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

    <!-- Search & Filter Bar -->
    <section class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
      <div class="lg:col-span-4 relative flex items-center">
        <span class="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">search</span>
        <input id="students-search-input" type="search" value="${escapeHtml(searchQuery)}" placeholder="Search by name or register no..." aria-label="Search students" class="qs-input pl-9 pr-3 py-2 font-body text-body-md">
      </div>
      <select id="students-dept-filter" aria-label="Filter by Department" class="lg:col-span-2 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface">
        <option>All Departments</option>
        <option>Science</option>
        <option>Computer Science</option>
        <option>Commerce</option>
        <option>General</option>
        <option>Humanities</option>
      </select>
      <select id="students-year-filter" aria-label="Filter by Year" class="lg:col-span-2 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface">
        <option>All Years</option>
        <option>Grade 9</option>
        <option>Grade 10</option>
        <option>Grade 11</option>
        <option>Grade 12</option>
      </select>
      <select id="students-sem-filter" aria-label="Filter by Semester" class="lg:col-span-1 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-2.5 py-2 font-body text-body-sm text-on-surface">
        <option>All Semesters</option>
        <option>Term 1</option>
        <option>Term 2</option>
        <option>Semester 1</option>
        <option>Semester 2</option>
      </select>
      <select id="students-section-filter" aria-label="Filter by Section" class="lg:col-span-1 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-2.5 py-2 font-body text-body-sm text-on-surface">
        <option>All Sections</option>
        <option>Section A</option>
        <option>Section B</option>
        <option>Section C</option>
      </select>
      <select id="students-sort-select" aria-label="Sort students" class="lg:col-span-2 rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface">
        <option value="name_asc">Sort: Name (A–Z)</option>
        <option value="reg_asc">Sort: Register No.</option>
        <option value="qr_status">Sort: QR Status</option>
        <option value="newest">Sort: Newest</option>
      </select>
    </section>

    <!-- Student Table -->
    <section id="students-table-card" class="bg-surface-container-lowest border border-outline-variant rounded-md overflow-hidden shadow-sm">
      ${loadingSkeletonHtml('Loading students from central database...')}
    </section>
  `;

  app.innerHTML = renderAdminShell('/admin/students', content);
  bindAdminShellEvents();

  async function fetchAndRenderTable() {
    const container = document.getElementById('students-table-card');
    if (!container) return;

    try {
      const res = await api.students.list({
        q: searchQuery,
        department: departmentFilter,
        year: yearFilter,
        semester: semesterFilter,
        section: sectionFilter,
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
            <p class="font-body text-body-md text-on-surface-variant">No active student records match your current search or filter criteria.</p>
            <div class="flex flex-wrap items-center gap-3 mt-1">
              <button type="button" id="reset-student-filters" class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-md hover:bg-surface-container-low">Reset Filters</button>
              <a href="/admin/students/add" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md">+ Add Student</a>
            </div>
          </div>
        `;
        document.getElementById('reset-student-filters')?.addEventListener('click', () => {
          searchQuery = '';
          departmentFilter = 'All Departments';
          yearFilter = 'All Years';
          semesterFilter = 'All Semesters';
          sectionFilter = 'All Sections';
          page = 1;
          document.getElementById('students-search-input').value = '';
          document.getElementById('students-dept-filter').value = 'All Departments';
          document.getElementById('students-year-filter').value = 'All Years';
          document.getElementById('students-sem-filter').value = 'All Semesters';
          document.getElementById('students-section-filter').value = 'All Sections';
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
        return `
          <tr class="hover:bg-surface-container-low/50">
            <td class="px-4 py-3.5 flex items-center gap-3">
              ${studentAvatarHtml(s.profile_photo, s.full_name, 'w-9 h-9')}
              <div>
                <p class="font-body text-body-md text-on-surface">${escapeHtml(s.full_name)}</p>
                <p class="font-body text-body-sm text-on-surface-variant">${escapeHtml(s.department)}</p>
              </div>
            </td>
            <td class="px-4 py-3.5 font-mono text-mono-md text-primary">${escapeHtml(s.register_number)}</td>
            <td class="px-4 py-3.5 font-body text-body-md text-on-surface-variant">${escapeHtml(s.year)}</td>
            <td class="px-4 py-3.5 font-body text-body-md text-on-surface-variant">${escapeHtml(s.section_short)}</td>
            <td class="px-4 py-3.5"><span class="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">${escapeHtml(s.student_status)}</span></td>
            <td class="px-4 py-3.5">${qrBadge}</td>
            <td class="px-4 py-3.5 text-right space-x-2 whitespace-nowrap">
              <a href="/admin/students/${encodeURIComponent(s.register_number)}" class="text-primary font-label text-label-md hover:underline">View</a>
              <a href="/admin/students/edit/${encodeURIComponent(s.register_number)}" class="text-on-surface-variant font-label text-label-md hover:text-on-surface">Edit</a>
              <button type="button" data-delete-id="${s.id}" data-delete-name="${escapeHtml(s.full_name)}" data-delete-reg="${escapeHtml(s.register_number)}" class="text-error font-label text-label-md hover:underline">Delete</button>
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
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Register No.</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Year</th>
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

      container.querySelectorAll('[data-delete-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.deleteId;
          const name = btn.dataset.deleteName;
          const reg = btn.dataset.deleteReg;

          openModal(`
            <header class="pb-2">
              <h2 class="font-title text-title-lg text-on-surface">Deactivate Student?</h2>
            </header>
            <div class="pb-5">
              <p class="font-body text-body-md text-on-surface-variant">
                Deactivate <span class="font-label text-on-surface">${escapeHtml(name)}</span> (<span class="font-mono text-mono-sm text-primary">${escapeHtml(reg)}</span>)? Their active QR will be revoked while preserving historical attendance and marks records safely.
              </p>
            </div>
            <footer class="flex items-center justify-end gap-3">
              <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Cancel</button>
              <button type="button" id="confirm-delete-student-btn" class="px-4 py-2 rounded-DEFAULT bg-error text-on-error font-label text-label-lg hover:opacity-90">Deactivate</button>
            </footer>
          `, { maxWidthClass: 'max-w-sm' });

          document.getElementById('confirm-delete-student-btn')?.addEventListener('click', async () => {
            try {
              await api.students.delete(id);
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
  document.getElementById('students-dept-filter')?.addEventListener('change', (e) => {
    departmentFilter = e.target.value;
    page = 1;
    fetchAndRenderTable();
  });
  document.getElementById('students-year-filter')?.addEventListener('change', (e) => {
    yearFilter = e.target.value;
    page = 1;
    fetchAndRenderTable();
  });
  document.getElementById('students-sem-filter')?.addEventListener('change', (e) => {
    semesterFilter = e.target.value;
    page = 1;
    fetchAndRenderTable();
  });
  document.getElementById('students-section-filter')?.addEventListener('change', (e) => {
    sectionFilter = e.target.value;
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
