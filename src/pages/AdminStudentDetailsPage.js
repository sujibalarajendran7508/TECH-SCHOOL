// Admin Student Details Page (/admin/students/:id) connected to live Flask DB
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { api, requireAdminSession } from '../utils/api.js';
import {
  escapeHtml,
  loadingSkeletonHtml,
  openPrintQrModal,
  renderBackendQrImg,
  showToast,
  studentAvatarHtml,
  triggerBackendQrDownload,
} from '../utils/ui.js';

export async function renderAdminStudentDetailsPage({ params }) {
  const admin = await requireAdminSession();
  if (!admin) return;

  const app = document.getElementById('app');
  app.innerHTML = renderAdminShell('/admin/students', loadingSkeletonHtml('Loading student details...'));
  bindAdminShellEvents();

  let student = null;
  try {
    const res = await api.students.get(params?.id || '');
    student = res.student;
    } catch {
      document.title = 'Student Not Found — SRI SWAMY INTERNATIONAL SCHOOL';
      app.innerHTML = renderAdminShell('/admin/students', `
        <div class="bg-surface-container-lowest border border-outline-variant rounded-lg p-8 shadow-sm flex flex-col items-center text-center gap-3">
          <span class="font-mono text-mono-md text-warning">NOT_FOUND</span>
          <h1 class="font-title text-title-lg text-on-surface">Student Not Found</h1>
          <p class="font-body text-body-md text-on-surface-variant">No student matches admission/ID reference "${escapeHtml(params?.id || '')}".</p>
          <a href="/admin/students" class="mt-2 px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md">Back to Student Management</a>
        </div>
      `);
      bindAdminShellEvents();
      return;
    }

  document.title = `${student.full_name} — Student Details — SRI SWAMY INTERNATIONAL SCHOOL`;
  const hasQr = Boolean(student.qr && student.qr.qr_status === 'Active');
  const stats = student.stats || {};
  const recentAtt = student.recent_attendance || [];

  const recentAttHtml = recentAtt.map((r) => `
    <li class="py-2.5 flex items-center justify-between text-body-sm border-b border-outline-variant last:border-b-0">
      <div>
        <span class="font-label text-on-surface">${escapeHtml(r.subject_name)}</span>
        <span class="text-on-surface-variant"> • ${escapeHtml(r.attendance_date_display)} (${escapeHtml(r.attendance_time)})</span>
      </div>
      <span class="px-2 py-0.5 rounded-full ${r.status === 'Present' ? 'bg-success-container text-on-success-container' : (r.status === 'Late' ? 'bg-warning-container text-on-warning-container' : 'bg-error-container text-on-error-container')} font-label text-label-sm">${escapeHtml(r.status)}</span>
    </li>
  `).join('');

  const content = `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <a href="/admin/students" class="inline-flex items-center gap-1 font-label text-label-md text-primary hover:underline mb-1">
          <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
          Back to Student Management
        </a>
        <h1 class="font-headline text-headline-lg text-on-surface">${escapeHtml(student.full_name)}</h1>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <a href="/admin/students/edit/${encodeURIComponent(student.register_number)}" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg shadow-sm hover:bg-primary-container">
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
          <span>Edit Student</span>
        </a>
        <button type="button" id="details-download-qr-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-surface-container-lowest border border-outline-variant text-primary font-label text-label-lg hover:bg-secondary-container">
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
          <span>Download QR</span>
        </button>
        <button type="button" id="details-print-qr-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
          <span>Print QR</span>
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      <!-- Left: Photo + QR Code -->
      <section class="lg:col-span-4 bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col items-center text-center gap-4">
        ${studentAvatarHtml(student.profile_photo, student.full_name, 'w-24 h-24', 'border-2 border-secondary-container')}
        <div>
          <h2 class="font-title text-title-lg text-on-surface">${escapeHtml(student.full_name)}</h2>
          <p class="font-mono text-mono-md text-primary mt-0.5">${escapeHtml(student.admission_number || student.register_number)}</p>
          <p class="font-body text-body-md text-on-surface-variant">${escapeHtml(student.class_name || student.year)} • ${escapeHtml(student.section)}</p>
        </div>
        <div class="p-4 rounded-md bg-surface-container-low border border-outline-variant">
          ${hasQr
            ? renderBackendQrImg(student.qr, 140, 'Unique Student QR Code')
            : `<div class="w-[140px] h-[140px] flex flex-col items-center justify-center gap-2 text-center">
                 <span class="material-symbols-outlined text-[32px] text-warning">qr_code_2</span>
                 <span class="font-label text-label-sm text-warning">QR ${escapeHtml(student.qr_status)}</span>
               </div>`}
        </div>
        <p class="font-mono text-mono-sm text-on-surface-variant">QR Ref: ${escapeHtml(student.qr?.qr_reference || 'Not Generated')}</p>
        ${!hasQr ? `<button type="button" id="details-issue-qr-btn" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-md hover:bg-primary-container">Generate Unique QR</button>` : ''}
      </section>

      <!-- Right: Personal, School, Attendance & Marks Summaries -->
      <div class="lg:col-span-8 flex flex-col gap-gutter-lg">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <article class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm">
            <p class="font-label text-label-md text-on-surface-variant">Attendance Summary</p>
            <p class="font-headline text-headline-lg text-success tabular-nums mt-1">${stats.attendance_pct ?? 0}%</p>
            <p class="font-body text-body-sm text-on-surface-variant mt-0.5">${stats.days_present ?? 0} of ${stats.days_held ?? 0} recorded school days present</p>
          </article>
          <article class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm">
            <p class="font-label text-label-md text-on-surface-variant">Examination Average</p>
            <p class="font-headline text-headline-lg text-primary tabular-nums mt-1">${stats.avg_marks_pct ?? 0}%</p>
            <p class="font-body text-body-sm text-on-surface-variant mt-0.5">${stats.total_marks_obtained ?? 0} / ${stats.total_marks_max ?? 0} • ${escapeHtml(stats.overall_grade || 'N/A')}</p>
          </article>
        </div>

        <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
          <div class="flex items-center justify-between pb-2 border-b border-outline-variant">
            <h2 class="font-title text-title-lg text-on-surface">Personal, School &amp; Guardian Details</h2>
            <span class="px-2.5 py-0.5 rounded-full ${student.student_status === 'Active' ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'} font-label text-label-sm">${escapeHtml(student.student_status)}</span>
          </div>
          <dl class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Student ID / Admission No.</dt>
              <dd class="font-mono text-mono-md text-on-surface mt-0.5">${escapeHtml(student.register_number)} / ${escapeHtml(student.admission_number || '—')}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Class, Section &amp; Academic Year</dt>
              <dd class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(student.class_name || student.year)} • ${escapeHtml(student.section)} • ${escapeHtml(student.academic_year || student.batch || '—')}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Class Teacher</dt>
              <dd class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(student.class_teacher || '—')}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Admission Date</dt>
              <dd class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(student.admission_date || '—')}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Email</dt>
              <dd class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(student.email)}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Contact Number</dt>
              <dd class="font-mono text-mono-md text-on-surface mt-0.5">${escapeHtml(student.contact_number)}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Date of Birth / Gender</dt>
              <dd class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(student.date_of_birth || '—')} • ${escapeHtml(student.gender || '—')}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Blood Group</dt>
              <dd class="font-mono text-mono-md text-on-surface mt-0.5">${escapeHtml(student.blood_group || '—')}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Guardian Name (${escapeHtml(student.guardian_relationship || 'Guardian')})</dt>
              <dd class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(student.guardian_name || '—')}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Guardian Contact / Email</dt>
              <dd class="font-mono text-mono-sm text-on-surface mt-0.5">${escapeHtml(student.guardian_contact || '—')}${student.guardian_email ? ` • ${escapeHtml(student.guardian_email)}` : ''}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Student Address</dt>
              <dd class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(student.address || '—')}</dd>
            </div>
            <div>
              <dt class="font-label text-label-md text-on-surface-variant">Guardian Address</dt>
              <dd class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(student.guardian_address || student.address || '—')}</dd>
            </div>
          </dl>
        </section>

        <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-3">
          <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Recent Attendance Activity</h2>
          <ul>${recentAttHtml || '<li class="text-on-surface-variant text-body-sm">No attendance logs yet.</li>'}</ul>
        </section>
      </div>
    </div>
  `;

  app.innerHTML = renderAdminShell('/admin/students', content);
  bindAdminShellEvents();

  document.getElementById('details-download-qr-btn')?.addEventListener('click', () => {
    triggerBackendQrDownload(student);
  });

  document.getElementById('details-print-qr-btn')?.addEventListener('click', () => {
    if (!hasQr) {
      showToast('No active QR code has been issued yet for this student.', 'warning');
      return;
    }
    openPrintQrModal(student);
  });

  document.getElementById('details-issue-qr-btn')?.addEventListener('click', async () => {
    try {
      await api.qr.generate(student.id);
      showToast('Unique QR code issued.', 'success');
      renderAdminStudentDetailsPage({ params });
    } catch (err) {
      showToast(err.message || 'Unable to generate QR.', 'error');
    }
  });
}
