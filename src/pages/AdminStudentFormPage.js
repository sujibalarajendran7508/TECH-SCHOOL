// Admin Add / Edit Student Page (/admin/students/add & /admin/students/edit/:id) connected to Flask DB
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { navigate } from '../router.js';
import { api, requireAdminSession } from '../utils/api.js';
import {
  escapeHtml,
  loadingSkeletonHtml,
  openModal,
  openPrintQrModal,
  renderBackendQrImg,
  showToast,
  triggerBackendQrDownload,
} from '../utils/ui.js';

export async function renderAdminStudentFormPage({ params, path }) {
  const admin = await requireAdminSession();
  if (!admin) return;

  const isEditRoute = path.startsWith('/admin/students/edit/');
  const targetId = params?.id || null;
  const app = document.getElementById('app');

  let schoolCfg = {
    classes: ['LKG', 'UKG', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12'],
    sections: ['Section A', 'Section B', 'Section C'],
    academic_years: ['2025–26', '2026–27', '2027–28'],
  };
  try {
    const cfg = await api.school.config();
    if (cfg && cfg.classes?.length) schoolCfg = cfg;
  } catch {
    // Fallback to standard school list
  }

  let existing = null;
  if (isEditRoute) {
    app.innerHTML = renderAdminShell('/admin/students', loadingSkeletonHtml('Loading student record...'), { maxWidthClass: 'max-w-5xl' });
    bindAdminShellEvents();
    try {
      const res = await api.students.get(targetId);
      existing = res.student;
    } catch {
      document.title = 'Student Not Found — SRI SWAMY INTERNATIONAL SCHOOL';
      app.innerHTML = renderAdminShell('/admin/students', `
        <div class="bg-surface-container-lowest border border-outline-variant rounded-lg p-8 shadow-sm flex flex-col items-center text-center gap-3">
          <span class="font-mono text-mono-md text-warning">NOT_FOUND</span>
          <h1 class="font-title text-title-lg text-on-surface">Student Not Found</h1>
          <p class="font-body text-body-md text-on-surface-variant">No student matches admission/ID reference "${escapeHtml(targetId)}".</p>
          <a href="/admin/students" class="mt-2 px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md">Back to Student Management</a>
        </div>
      `);
      bindAdminShellEvents();
      return;
    }
  }

  document.title = isEditRoute
    ? `Edit ${existing.full_name} — SRI SWAMY INTERNATIONAL SCHOOL`
    : 'Add Student — SRI SWAMY INTERNATIONAL SCHOOL';
  const val = (key, fallback = '') => (existing ? (existing[key] ?? fallback) : fallback);
  let lastSavedStudent = existing;

  const classOptions = Array.from(new Set([...(schoolCfg.classes || []), val('class_name') || val('year')].filter(Boolean)));
  const sectionOptions = Array.from(new Set([...(schoolCfg.sections || []), val('section')].filter(Boolean)));
  const yearOptions = Array.from(new Set([...(schoolCfg.academic_years || []), val('academic_year') || val('batch')].filter(Boolean)));

  const content = `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <a href="/admin/students" class="inline-flex items-center gap-1 font-label text-label-md text-primary hover:underline mb-1">
          <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
          Back to Student Management
        </a>
        <h1 class="font-headline text-headline-lg text-on-surface">${isEditRoute ? `Edit Student — ${escapeHtml(existing.full_name)}` : 'Student Registration Form'}</h1>
      </div>
      <div class="flex items-center gap-2 bg-surface-container-low p-1 rounded-DEFAULT border border-outline-variant self-start">
        <button type="button" id="btn-mode-add" class="${!isEditRoute ? 'px-3 py-1.5 rounded-sm bg-surface-container-lowest text-primary font-label text-label-md shadow-sm' : 'px-3 py-1.5 rounded-sm text-on-surface-variant font-label text-label-md'}">Add Student</button>
        <button type="button" id="btn-mode-edit" class="${isEditRoute ? 'px-3 py-1.5 rounded-sm bg-surface-container-lowest text-primary font-label text-label-md shadow-sm' : 'px-3 py-1.5 rounded-sm text-on-surface-variant font-label text-label-md'}">Edit Student</button>
      </div>
    </div>

    <!-- Post-Save Confirmation Banner -->
    <div id="save-banner" class="hidden rounded-DEFAULT bg-success-container text-on-success-container p-4 flex flex-wrap items-center justify-between gap-4">
      <div class="flex items-center gap-2.5">
        <span class="material-symbols-outlined text-[20px]">check_circle</span>
        <span id="save-banner-text" class="font-label text-label-lg">Student saved successfully.</span>
      </div>
      <button type="button" id="btn-open-qr-preview" class="px-4 py-2 rounded-DEFAULT bg-success text-on-success font-label text-label-md hover:opacity-95">View Unique QR Code</button>
    </div>

    <form id="student-form" class="flex flex-col gap-gutter-lg" novalidate>
      <!-- Personal Information -->
      <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
        <div class="flex items-center justify-between pb-2 border-b border-outline-variant">
          <h2 class="font-title text-title-lg text-on-surface">1. Personal Information</h2>
          <span class="font-body text-body-sm text-on-surface-variant">* Required fields</span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Full Name *</span>
            <input id="f-name" type="text" value="${escapeHtml(val('full_name'))}" placeholder="Enter student full name" required class="qs-input px-3.5 py-2.5 font-body text-body-md">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Date of Birth</span>
            <input id="f-dob" type="date" value="${escapeHtml(val('date_of_birth', '2011-05-14'))}" class="qs-input px-3.5 py-2.5 font-body text-body-md">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Gender</span>
            <select id="f-gender" class="qs-input px-3.5 py-2.5 font-body text-body-md">
              ${['Female', 'Male', 'Other'].map((g) => `<option ${val('gender', 'Female') === g ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Blood Group</span>
            <select id="f-blood" class="qs-input px-3.5 py-2.5 font-body text-body-md">
              ${['', 'O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => `<option value="${bg}" ${(val('blood_group') || '') === bg ? 'selected' : ''}>${bg || 'Select Blood Group'}</option>`).join('')}
            </select>
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Contact Number *</span>
            <input id="f-phone" type="tel" value="${escapeHtml(val('contact_number'))}" placeholder="+91 98450 21490" required class="qs-input px-3.5 py-2.5 font-body text-body-md">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Email *</span>
            <input id="f-email" type="email" value="${escapeHtml(val('email'))}" placeholder="student@sriswamyschool.edu" required class="qs-input px-3.5 py-2.5 font-body text-body-md">
          </label>
          <div class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Student Photograph (PNG/JPG, max 2MB)</span>
            <div class="flex items-center gap-3">
              <img id="f-photo-preview" src="${escapeHtml(val('profile_photo'))}" alt="Student preview" class="${val('profile_photo') ? '' : 'hidden'} w-11 h-11 rounded-full object-cover border border-outline-variant shrink-0">
              <input id="f-photo" type="file" accept="image/png,image/jpeg,image/webp" class="w-full rounded-DEFAULT border border-outline-variant px-3 py-2 font-body text-body-sm text-on-surface file:mr-3 file:py-1 file:px-3 file:rounded-DEFAULT file:border-0 file:bg-secondary-container file:text-on-secondary-container file:font-label">
            </div>
          </div>
        </div>
      </section>

      <!-- School Academic Information -->
      <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
        <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">2. School &amp; Class Information</h2>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Student ID / Register No. *</span>
            <input id="f-reg" type="text" value="${escapeHtml(val('register_number'))}" placeholder="SSIS-10A-043" required ${isEditRoute ? 'readonly' : ''} class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-mono text-mono-md text-on-surface ${isEditRoute ? 'bg-surface-container-low' : ''}">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Admission Number</span>
            <input id="f-adm-no" type="text" value="${escapeHtml(val('admission_number') || '')}" placeholder="ADM-2026-0001" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-mono text-mono-md text-on-surface">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Admission Date</span>
            <input id="f-adm-date" type="date" value="${escapeHtml(val('admission_date') || '')}" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Class *</span>
            <select id="f-year" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
              ${classOptions.map((c) => `<option ${(val('class_name') || val('year') || 'Class 10') === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
            </select>
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Section *</span>
            <select id="f-section" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
              ${sectionOptions.map((sec) => `<option ${val('section', 'Section A') === sec ? 'selected' : ''}>${escapeHtml(sec)}</option>`).join('')}
            </select>
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Academic Year *</span>
            <select id="f-batch" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
              ${yearOptions.map((y) => `<option ${(val('academic_year') || val('batch') || '2026–27') === y ? 'selected' : ''}>${escapeHtml(y)}</option>`).join('')}
            </select>
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Class Teacher</span>
            <input id="f-class-teacher" type="text" value="${escapeHtml(val('class_teacher') || '')}" placeholder="Mrs. Kavitha Nair" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Student Status</span>
            <select id="f-status" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
              ${['Active', 'Inactive', 'Archived'].map((st) => `<option ${val('student_status', 'Active') === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </label>
        </div>
      </section>

      <!-- Additional & Guardian Information -->
      <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
        <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">3. Additional &amp; Guardian Information</h2>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Guardian Name</span>
            <input id="f-guardian" type="text" value="${escapeHtml(val('guardian_name'))}" placeholder="Parent or guardian full name" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Relationship</span>
            <select id="f-grel" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
              ${['Father', 'Mother', 'Legal Guardian', 'Parent / Guardian', 'Other'].map((r) => `<option ${(val('guardian_relationship') || 'Father') === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Guardian Contact</span>
            <input id="f-gphone" type="tel" value="${escapeHtml(val('guardian_contact'))}" placeholder="+91 98450 11223" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Guardian Email</span>
            <input id="f-gemail" type="email" value="${escapeHtml(val('guardian_email') || '')}" placeholder="parent@example.com" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Student Residential Address</span>
            <input id="f-addr" type="text" value="${escapeHtml(val('address'))}" placeholder="42 Maplewood Avenue, Indiranagar" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Guardian Address</span>
            <input id="f-gaddr" type="text" value="${escapeHtml(val('guardian_address') || '')}" placeholder="Same as residential address" class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
        </div>
      </section>

      <div class="flex flex-wrap items-center justify-end gap-3">
        <a href="/admin/students" class="px-5 py-2.5 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Cancel</a>
        ${isEditRoute ? `<button type="button" id="btn-inline-view-qr" class="px-5 py-2.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-lg hover:bg-secondary-container">View QR Code</button>` : ''}
        <button id="submit-btn" type="submit" class="px-5 py-2.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg shadow-sm hover:bg-primary-container">${isEditRoute ? 'Save Changes' : 'Save Student'}</button>
      </div>
    </form>
  `;

  app.innerHTML = renderAdminShell('/admin/students', content, {
    maxWidthClass: 'max-w-5xl',
    breadcrumbExtra: isEditRoute ? `Edit ${existing.register_number}` : 'Add Student',
  });
  bindAdminShellEvents();

  document.getElementById('f-photo')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    const preview = document.getElementById('f-photo-preview');
    if (file && preview) {
      preview.src = URL.createObjectURL(file);
      preview.classList.remove('hidden');
    }
  });

  document.getElementById('btn-mode-add')?.addEventListener('click', () => {
    if (isEditRoute) navigate('/admin/students/add');
  });
  document.getElementById('btn-mode-edit')?.addEventListener('click', async () => {
    if (!isEditRoute) {
      try {
        const res = await api.students.list({ per_page: 1 });
        const first = res.students?.[0];
        if (first) navigate(`/admin/students/edit/${encodeURIComponent(first.register_number)}`);
      } catch {
        showToast('No existing student available to edit.', 'info');
      }
    }
  });

  async function openQrModalForStudent(student) {
    if (!student) return;
    let current = student;
    if (!current.qr || current.qr.qr_status !== 'Active') {
      const res = await api.qr.generate(current.id);
      current = res.student;
      lastSavedStudent = current;
    }

    openModal(`
      <header class="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant">
        <div>
          <h2 class="font-title text-title-lg text-on-surface">Unique Student QR Code</h2>
          <p class="font-body text-body-sm text-on-surface-variant">Cryptographically random token bound to ${escapeHtml(current.register_number)}.</p>
        </div>
        <button type="button" data-modal-close aria-label="Close dialog" class="w-8 h-8 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center">
          <span class="material-symbols-outlined text-[20px]">close</span>
        </button>
      </header>
      <div class="py-5 flex flex-col items-center text-center gap-3">
        <p class="font-title text-title-md text-on-surface">${escapeHtml(current.full_name)}</p>
        <p class="font-mono text-mono-md text-primary">${escapeHtml(current.register_number)}</p>
        <div class="p-4 rounded-md bg-surface-container-low border border-outline-variant">
          ${renderBackendQrImg(current.qr, 160, `${current.full_name} QR Code`)}
        </div>
        <p class="font-mono text-mono-sm text-on-surface-variant">QR Ref: ${escapeHtml(current.qr?.qr_reference || '—')}</p>
      </div>
      <footer class="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-outline-variant">
        <button type="button" id="preview-dl-qr" class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Download QR</button>
        <button type="button" id="preview-print-qr" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">Print QR</button>
      </footer>
    `);
    document.getElementById('preview-dl-qr')?.addEventListener('click', () => triggerBackendQrDownload(current));
    document.getElementById('preview-print-qr')?.addEventListener('click', () => openPrintQrModal(current));
  }

  document.getElementById('btn-open-qr-preview')?.addEventListener('click', () => openQrModalForStudent(lastSavedStudent));
  document.getElementById('btn-inline-view-qr')?.addEventListener('click', () => openQrModalForStudent(lastSavedStudent));

  document.getElementById('student-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('submit-btn');
    const payload = {
      full_name: document.getElementById('f-name').value.trim(),
      date_of_birth: document.getElementById('f-dob').value,
      gender: document.getElementById('f-gender').value,
      blood_group: document.getElementById('f-blood')?.value || '',
      contact_number: document.getElementById('f-phone').value.trim(),
      email: document.getElementById('f-email').value.trim(),
      register_number: document.getElementById('f-reg').value.trim(),
      admission_number: document.getElementById('f-adm-no')?.value.trim() || '',
      admission_date: document.getElementById('f-adm-date')?.value || '',
      year: document.getElementById('f-year').value,
      class_name: document.getElementById('f-year').value,
      section: document.getElementById('f-section').value,
      batch: document.getElementById('f-batch').value,
      academic_year: document.getElementById('f-batch').value,
      class_teacher: document.getElementById('f-class-teacher')?.value.trim() || '',
      student_status: document.getElementById('f-status')?.value || 'Active',
      guardian_name: document.getElementById('f-guardian').value.trim(),
      guardian_relationship: document.getElementById('f-grel')?.value || '',
      guardian_contact: document.getElementById('f-gphone').value.trim(),
      guardian_email: document.getElementById('f-gemail')?.value.trim() || '',
      address: document.getElementById('f-addr').value.trim(),
      guardian_address: document.getElementById('f-gaddr')?.value.trim() || '',
    };

    const requiredIds = [
      ['f-name', payload.full_name],
      ['f-reg', payload.register_number],
      ['f-email', payload.email],
      ['f-phone', payload.contact_number],
    ];
    let firstBad = null;
    for (const [id, valStr] of requiredIds) {
      const el = document.getElementById(id);
      if (!valStr) {
        el?.setAttribute('aria-invalid', 'true');
        if (!firstBad) firstBad = el;
      } else {
        el?.removeAttribute('aria-invalid');
      }
    }
    if (firstBad) {
      firstBad.focus();
      showToast('Please complete all required fields (Full Name, Student ID, Email, Contact).', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';

    try {
      let savedRes;
      if (isEditRoute) {
        savedRes = await api.students.update(existing.id, payload);
      } else {
        savedRes = await api.students.create({ ...payload, generate_qr: true });
      }
      lastSavedStudent = savedRes.student;

      const photoInput = document.getElementById('f-photo');
      if (photoInput && photoInput.files && photoInput.files[0]) {
        const upRes = await api.students.uploadPhoto(lastSavedStudent.id, photoInput.files[0]);
        lastSavedStudent = upRes.student;
      }

      document.getElementById('save-banner-text').textContent = isEditRoute
        ? `Updated ${lastSavedStudent.full_name} (${lastSavedStudent.register_number}). Existing QR preserved.`
        : `Student ${lastSavedStudent.full_name} (${lastSavedStudent.register_number}) registered and unique QR issued.`;
      document.getElementById('save-banner')?.classList.remove('hidden');
      showToast(savedRes.message || 'Student saved successfully.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save student record.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = isEditRoute ? 'Save Changes' : 'Save Student';
    }
  });
}
