// Admin Attendance Management Page (/admin/attendance) connected to Flask DB + Real QR Scanner
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { api, requireAdminSession } from '../utils/api.js';
import { CameraQrScanner, decodeQrFromImageFile, listVideoCameras } from '../utils/qrScanner.js';
import { escapeHtml, loadingSkeletonHtml, renderQrSvg, showToast, studentAvatarHtml } from '../utils/ui.js';

let attCameraScanner = null;

export async function renderAdminAttendancePage() {
  if (attCameraScanner) {
    attCameraScanner.stop();
    attCameraScanner = null;
  }

  document.title = 'Attendance Management — SRI SWAMY INTERNATIONAL SCHOOL';
  const admin = await requireAdminSession();
  if (!admin) return;

  const app = document.getElementById('app');
  app.innerHTML = renderAdminShell('/admin/attendance', loadingSkeletonHtml('Loading school attendance session controls...'));
  bindAdminShellEvents();

  let subjects = [];
  let students = [];
  let schoolCfg = {
    classes: ['LKG', 'UKG', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12'],
    sections: ['Section A', 'Section B', 'Section C'],
    academic_years: ['2025–26', '2026–27', '2027–28'],
  };
  try {
    const [subRes, stuRes, cfgRes] = await Promise.all([
      api.subjects.list(),
      api.students.list({ per_page: 200 }),
      api.school.config(),
    ]);
    subjects = subRes.subjects || [];
    students = stuRes.students || [];
    if (cfgRes && cfgRes.classes?.length) schoolCfg = cfgRes;
  } catch (err) {
    app.innerHTML = renderAdminShell('/admin/attendance', `<p class="text-error">${escapeHtml(err.message)}</p>`);
    bindAdminShellEvents();
    return;
  }

  let selectedStudent = students[0] || null;
  const todayIso = new Date().toISOString().slice(0, 10);

  const subjectOptions = subjects.map((sub) =>
    `<option value="${sub.id}">${escapeHtml(sub.subject_name)} (${escapeHtml(sub.subject_code)})</option>`
  ).join('');

  const buildStudentOptionsHtml = (list, currentSelectedId) => list.map((s) =>
    `<option value="${s.id}" ${currentSelectedId === s.id ? 'selected' : ''}>${escapeHtml(s.full_name)} (${escapeHtml(s.admission_number || s.register_number)} • ${escapeHtml(s.class_name || s.year)} ${escapeHtml(s.section_short || s.section)})</option>`
  ).join('') || '<option value="">No students match selected Class / Section</option>';

  const studentSelectOptions = buildStudentOptionsHtml(students, selectedStudent?.id);

  const content = `
    <div>
      <h1 class="font-headline text-headline-lg text-on-surface">Attendance Management</h1>
      <p class="font-body text-body-md text-on-surface-variant mt-0.5">Filter by Class, Section, Academic Year &amp; Date, then scan student ID QR codes to record attendance.</p>
    </div>

    <!-- School Session Controls -->
    <section class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
      <input id="att-date-input" type="date" value="${todayIso}" aria-label="Select Date" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-body text-body-md">
      <select id="att-class-select" aria-label="Filter by Class" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-body text-body-md">
        <option value="All">All Classes</option>
        ${(schoolCfg.classes || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
      </select>
      <select id="att-section-select" aria-label="Filter by Section" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-body text-body-md">
        <option value="All">All Sections</option>
        ${(schoolCfg.sections || []).map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
      </select>
      <select id="att-year-select" aria-label="Filter by Academic Year" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-body text-body-md">
        <option value="All">All Academic Years</option>
        ${(schoolCfg.academic_years || []).map((y) => `<option value="${escapeHtml(y)}">${escapeHtml(y)}</option>`).join('')}
      </select>
      <select id="att-subject-select" aria-label="Select Subject" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-body text-body-md">
        ${subjectOptions}
      </select>
      <button type="button" id="att-scan-btn" class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">
        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">qr_code_scanner</span>
        <span>Scan QR</span>
      </button>
    </section>

    <!-- Main Scanner + Result Panel -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      <section class="lg:col-span-6 bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-title text-title-lg text-on-surface">Scan Student QR</h2>
          <div class="flex items-center gap-2">
            <select id="att-camera-select" aria-label="Select camera" class="hidden rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 font-body text-body-sm text-on-surface max-w-[160px]"></select>
            <label class="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-sm hover:bg-secondary-container">
              <span class="material-symbols-outlined text-[16px]">upload_file</span>
              <span>Upload QR</span>
              <input id="att-qr-upload" type="file" accept="image/*" class="hidden">
            </label>
          </div>
        </div>

        <div class="aspect-[4/3] rounded-md bg-inverse-surface flex flex-col items-center justify-center p-6 relative overflow-hidden">
          <video id="att-qr-video" playsinline muted class="hidden absolute inset-0 w-full h-full object-cover"></video>
          <div class="relative z-10 w-44 h-44 border-2 border-inverse-primary rounded-md flex items-center justify-center bg-surface-container-lowest p-3">
            <div id="att-sweep-line" class="hidden animate-scan-sweep absolute inset-x-2 top-1/2 h-0.5 bg-tertiary-container"></div>
            <div id="att-qr-placeholder">${renderQrSvg(selectedStudent?.register_number || 'SSIS-10A-042', 112, 'Active QR')}</div>
          </div>
          <p id="att-scanner-caption" class="relative z-10 font-label text-label-md text-inverse-on-surface mt-4 text-center bg-inverse-surface/70 px-3 py-1 rounded-full">Scanner ready</p>
        </div>

        <form id="att-token-form" class="flex gap-2">
          <input id="att-token-input" type="text" placeholder="Scan or paste QR token / URL..." class="flex-1 rounded-DEFAULT border border-outline-variant px-3 py-2 font-mono text-mono-sm">
          <button type="submit" class="px-4 py-2 rounded-DEFAULT bg-secondary text-on-secondary font-label text-label-md">Identify</button>
        </form>

        <div class="pt-2 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2">
          <select id="att-student-manual-select" aria-label="Or select student manually" class="flex-1 min-w-[180px] rounded-DEFAULT border border-outline-variant px-3 py-2 font-body text-body-sm">
            ${studentSelectOptions}
          </select>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" id="att-mark-present-btn" class="px-3 py-2 rounded-DEFAULT bg-success text-on-success font-label text-label-sm hover:opacity-95">Present</button>
            <button type="button" id="att-mark-late-btn" class="px-3 py-2 rounded-DEFAULT bg-warning text-on-warning font-label text-label-sm hover:opacity-95">Late</button>
            <button type="button" id="att-mark-absent-btn" class="px-3 py-2 rounded-DEFAULT bg-error text-on-error font-label text-label-sm hover:opacity-95">Absent</button>
          </div>
        </div>
      </section>

      <section class="lg:col-span-6 bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-5">
        <div id="att-banner" class="rounded-DEFAULT p-4 bg-info-container text-on-info-container flex items-center gap-3">
          <span id="att-icon" class="material-symbols-outlined text-[22px]">qr_code_scanner</span>
          <p id="att-msg" class="font-label text-label-lg">Ready to scan or confirm attendance</p>
        </div>

        <div id="att-student-card" class="flex items-center gap-4 pb-4 border-b border-outline-variant">
          ${selectedStudent ? `
            ${studentAvatarHtml(selectedStudent.profile_photo, selectedStudent.full_name, 'w-16 h-16', 'border border-outline-variant')}
            <div>
              <h3 class="font-title text-title-lg text-on-surface">${escapeHtml(selectedStudent.full_name)}</h3>
              <p class="font-mono text-mono-md text-primary">${escapeHtml(selectedStudent.admission_number || selectedStudent.register_number)}</p>
              <p class="font-body text-body-sm text-on-surface-variant">${escapeHtml(selectedStudent.class_name || selectedStudent.year)} • ${escapeHtml(selectedStudent.section)} • ${escapeHtml(selectedStudent.academic_year || selectedStudent.batch || '')}</p>
            </div>
          ` : '<p class="text-on-surface-variant">No student selected.</p>'}
        </div>

        <dl class="grid grid-cols-2 gap-4">
          <div>
            <dt class="font-label text-label-sm text-on-surface-variant">Subject</dt>
            <dd id="att-detail-subject" class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(subjects[0]?.subject_name || 'Mathematics')}</dd>
          </div>
          <div>
            <dt class="font-label text-label-sm text-on-surface-variant">Subject Attendance</dt>
            <dd id="att-detail-pct" class="font-mono text-mono-md text-success mt-0.5">—</dd>
          </div>
          <div>
            <dt class="font-label text-label-sm text-on-surface-variant">Date</dt>
            <dd id="att-detail-date" class="font-body text-body-md text-on-surface mt-0.5">${escapeHtml(todayIso)}</dd>
          </div>
          <div>
            <dt class="font-label text-label-sm text-on-surface-variant">Time Recorded</dt>
            <dd id="att-detail-time" class="font-mono text-mono-md text-on-surface mt-0.5">—</dd>
          </div>
        </dl>
      </section>
    </div>

    <!-- Live Session Attendance Log -->
    <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
      <div class="p-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="font-title text-title-lg text-on-surface">Session Attendance Log</h2>
          <span id="att-session-count" class="font-body text-body-sm text-on-surface-variant">Loading session...</span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <input id="att-month-filter" type="month" aria-label="Filter by Month (overrides date)" class="rounded-DEFAULT border border-outline-variant px-2.5 py-1.5 font-body text-body-sm" title="Filter full month">
          <a id="att-export-csv-btn" href="${api.reports.exportUrl({ category: 'attendance' })}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-sm hover:bg-secondary-container">
            <span class="material-symbols-outlined text-[16px]">download</span>
            <span>CSV</span>
          </a>
        </div>
      </div>
      <div class="qs-table-scroll">
        <table class="w-full text-left border-collapse">
          <thead class="bg-surface-container-low border-b border-outline-variant">
            <tr>
              <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Student</th>
              <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Admission / ID</th>
              <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Subject</th>
              <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Date / Time</th>
              <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Status</th>
              <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Edit</th>
            </tr>
          </thead>
          <tbody id="att-session-tbody" class="divide-y divide-outline-variant">
            <tr><td colspan="6" class="px-4 py-6 text-center text-on-surface-variant">Loading...</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  `;

  app.innerHTML = renderAdminShell('/admin/attendance', content);
  bindAdminShellEvents();

  function setBanner(type, message) {
    const b = document.getElementById('att-banner');
    const i = document.getElementById('att-icon');
    const m = document.getElementById('att-msg');
    if (!b || !i || !m) return;
    if (type === 'ok') {
      b.className = 'rounded-DEFAULT p-4 bg-success-container text-on-success-container flex items-center gap-3';
      i.textContent = 'check_circle';
    } else if (type === 'dup') {
      b.className = 'rounded-DEFAULT p-4 bg-warning-container text-on-warning-container flex items-center gap-3';
      i.textContent = 'warning';
    } else if (type === 'err') {
      b.className = 'rounded-DEFAULT p-4 bg-error-container text-on-error-container flex items-center gap-3';
      i.textContent = 'error';
    } else {
      b.className = 'rounded-DEFAULT p-4 bg-info-container text-on-info-container flex items-center gap-3';
      i.textContent = 'qr_code_scanner';
    }
    m.textContent = message;
  }

  function updateStudentPreview(st, subStats = null, timeStr = null) {
    selectedStudent = st;
    const card = document.getElementById('att-student-card');
    if (card && st) {
      card.innerHTML = `
        ${studentAvatarHtml(st.profile_photo, st.full_name, 'w-16 h-16', 'border border-outline-variant')}
        <div>
          <h3 class="font-title text-title-lg text-on-surface">${escapeHtml(st.full_name)}</h3>
          <p class="font-mono text-mono-md text-primary">${escapeHtml(st.admission_number || st.register_number)}</p>
          <p class="font-body text-body-sm text-on-surface-variant">${escapeHtml(st.class_name || st.year)} • ${escapeHtml(st.section)} • ${escapeHtml(st.academic_year || st.batch || '')}</p>
        </div>
      `;
    }
    if (subStats) {
      document.getElementById('att-detail-pct').textContent = `${subStats.percentage}% (${subStats.present}/${subStats.held})`;
    }
    if (timeStr) {
      document.getElementById('att-detail-time').textContent = timeStr;
    }
  }

  async function processScannedToken(rawToken) {
    const subjectId = document.getElementById('att-subject-select').value;
    const attDate = document.getElementById('att-date-input').value;
    try {
      const scanRes = await api.attendance.scan({ token: rawToken, subject_id: subjectId, date: attDate });
      updateStudentPreview(scanRes.student, scanRes.subject_attendance);
      if (scanRes.already_recorded) {
        setBanner('dup', 'Attendance Already Recorded');
        updateStudentPreview(scanRes.student, scanRes.subject_attendance, scanRes.existing_record?.attendance_time);
        showToast('Attendance Already Recorded for this session.', 'warning');
      } else {
        const markRes = await api.attendance.mark({
          token: rawToken,
          subject_id: subjectId,
          date: attDate,
          status: 'Present',
        });
        setBanner('ok', markRes.message);
        updateStudentPreview(markRes.student, markRes.subject_attendance, markRes.attendance?.attendance_time);
        showToast(markRes.message, 'success');
      }
    } catch (err) {
      if (err.status === 409) {
        setBanner('dup', 'Attendance Already Recorded');
        showToast('Attendance Already Recorded', 'warning');
      } else {
        setBanner('err', err.message || 'Invalid Student QR Code');
        showToast(err.message || 'Invalid Student QR Code', 'error');
      }
    }
  }

  async function markSelectedManually(status) {
    const studentId = document.getElementById('att-student-manual-select').value;
    if (!studentId) {
      showToast('Select a student first.', 'warning');
      return;
    }
    const subjectId = document.getElementById('att-subject-select').value;
    const attDate = document.getElementById('att-date-input').value;
    try {
      const res = await api.attendance.mark({ student_id: studentId, subject_id: subjectId, date: attDate, status });
      setBanner('ok', `${res.message} (${status})`);
      updateStudentPreview(res.student, res.subject_attendance, res.attendance?.attendance_time);
      showToast(`${res.message} (${status})`, 'success');
    } catch (err) {
      if (err.status === 409) {
        setBanner('dup', 'Attendance Already Recorded');
        if (err.data?.student) updateStudentPreview(err.data.student, null, err.data.attendance?.attendance_time);
        showToast('Attendance Already Recorded', 'warning');
      } else {
        setBanner('err', err.message || 'Unable to mark attendance.');
        showToast(err.message || 'Unable to mark attendance.', 'error');
      }
    }
  }

  function refreshManualStudentSelect() {
    const clsVal = document.getElementById('att-class-select')?.value || 'All';
    const secVal = document.getElementById('att-section-select')?.value || 'All';
    const yrVal = document.getElementById('att-year-select')?.value || 'All';
    const filtered = students.filter((s) =>
      (clsVal === 'All' || (s.class_name || s.year) === clsVal)
      && (secVal === 'All' || s.section === secVal)
      && (yrVal === 'All' || (s.academic_year || s.batch) === yrVal)
    );
    const selEl = document.getElementById('att-student-manual-select');
    if (selEl) {
      const nextSt = filtered[0] || null;
      selEl.innerHTML = buildStudentOptionsHtml(filtered, nextSt?.id);
      if (nextSt) updateStudentPreview(nextSt);
    }
  }

  async function loadSessionLog() {
    const subjectId = document.getElementById('att-subject-select')?.value;
    const attDate = document.getElementById('att-date-input')?.value;
    const monthVal = document.getElementById('att-month-filter')?.value;
    const clsVal = document.getElementById('att-class-select')?.value || 'All';
    const secVal = document.getElementById('att-section-select')?.value || 'All';
    const yrVal = document.getElementById('att-year-select')?.value || 'All';
    const tbody = document.getElementById('att-session-tbody');
    const countEl = document.getElementById('att-session-count');
    const csvEl = document.getElementById('att-export-csv-btn');
    if (csvEl) {
      csvEl.href = api.reports.exportUrl({
        category: 'attendance',
        class_name: clsVal,
        section: secVal,
        academic_year: yrVal,
        subject_id: subjectId,
      });
    }
    if (!tbody) return;
    try {
      const params = monthVal
        ? { month: monthVal, subject_id: subjectId, class_name: clsVal, section: secVal, academic_year: yrVal }
        : { date: attDate, subject_id: subjectId, class_name: clsVal, section: secVal, academic_year: yrVal };
      const res = await api.attendance.list(params);
      const rows = res.attendance || [];
      if (countEl) countEl.textContent = monthVal ? `${rows.length} record(s) in ${monthVal}` : `${rows.length} record(s) on ${attDate}`;
      tbody.innerHTML = rows.length > 0
        ? rows.map((r) => {
          const badgeCls = r.status === 'Present'
            ? 'bg-success-container text-on-success-container'
            : (r.status === 'Late' ? 'bg-warning-container text-on-warning-container' : 'bg-error-container text-on-error-container');
          return `
            <tr>
              <td class="px-4 py-3 font-body text-body-md text-on-surface">${escapeHtml(r.student_name)}</td>
              <td class="px-4 py-3 font-mono text-mono-md text-primary">${escapeHtml(r.register_number)}</td>
              <td class="px-4 py-3 font-body text-body-md text-on-surface-variant">${escapeHtml(r.subject_name)}</td>
              <td class="px-4 py-3 font-mono text-mono-sm text-on-surface-variant">${escapeHtml(r.attendance_date_display || '')} • ${escapeHtml(r.attendance_time)}</td>
              <td class="px-4 py-3"><span class="px-2.5 py-0.5 rounded-full ${badgeCls} font-label text-label-sm">${escapeHtml(r.status)}</span></td>
              <td class="px-4 py-3 text-right">
                <select data-att-edit-id="${r.id}" aria-label="Edit status for ${escapeHtml(r.student_name)}" class="rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-2 py-1 font-label text-label-sm">
                  ${['Present', 'Late', 'Absent'].map((opt) => `<option value="${opt}" ${r.status === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                </select>
              </td>
            </tr>
          `;
        }).join('')
        : '<tr><td colspan="6" class="px-4 py-6 text-center font-body text-body-md text-on-surface-variant">No attendance marked for the selected filters yet.</td></tr>';

      tbody.querySelectorAll('[data-att-edit-id]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          try {
            const up = await api.attendance.update(sel.dataset.attEditId, { status: sel.value });
            showToast(up.message || 'Attendance updated.', 'success');
            loadSessionLog();
          } catch (err) {
            showToast(err.message || 'Unable to update attendance.', 'error');
          }
        });
      });
    } catch {
      tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-error">Unable to load session log.</td></tr>';
    }
  }

  document.getElementById('att-subject-select')?.addEventListener('change', (e) => {
    const text = e.target.options[e.target.selectedIndex]?.text || '';
    document.getElementById('att-detail-subject').textContent = text;
    loadSessionLog();
  });
  document.getElementById('att-date-input')?.addEventListener('change', (e) => {
    const mEl = document.getElementById('att-month-filter');
    if (mEl) mEl.value = '';
    document.getElementById('att-detail-date').textContent = e.target.value;
    loadSessionLog();
  });
  document.getElementById('att-month-filter')?.addEventListener('change', loadSessionLog);
  document.getElementById('att-class-select')?.addEventListener('change', () => {
    refreshManualStudentSelect();
    loadSessionLog();
  });
  document.getElementById('att-section-select')?.addEventListener('change', () => {
    refreshManualStudentSelect();
    loadSessionLog();
  });
  document.getElementById('att-year-select')?.addEventListener('change', () => {
    refreshManualStudentSelect();
    loadSessionLog();
  });

  document.getElementById('att-student-manual-select')?.addEventListener('change', (e) => {
    const st = students.find((x) => String(x.id) === e.target.value);
    if (st) updateStudentPreview(st);
  });

  document.getElementById('att-mark-present-btn')?.addEventListener('click', async () => {
    await markSelectedManually('Present');
    loadSessionLog();
  });
  document.getElementById('att-mark-late-btn')?.addEventListener('click', async () => {
    await markSelectedManually('Late');
    loadSessionLog();
  });
  document.getElementById('att-mark-absent-btn')?.addEventListener('click', async () => {
    await markSelectedManually('Absent');
    loadSessionLog();
  });

  document.getElementById('att-token-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = document.getElementById('att-token-input')?.value.trim();
    if (!raw) return;
    await processScannedToken(raw);
    loadSessionLog();
  });

  document.getElementById('att-qr-upload')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const decoded = await decodeQrFromImageFile(file);
      await processScannedToken(decoded);
      loadSessionLog();
    } catch (err) {
      setBanner('err', err.message || 'Invalid Student QR Code');
      showToast(err.message || 'Invalid Student QR Code', 'error');
    }
    e.target.value = '';
  });

  const videoEl = document.getElementById('att-qr-video');
  const placeholderEl = document.getElementById('att-qr-placeholder');
  const sweepEl = document.getElementById('att-sweep-line');
  const captionEl = document.getElementById('att-scanner-caption');
  const camSelect = document.getElementById('att-camera-select');

  async function startAttScanner(deviceId = null) {
    if (attCameraScanner) {
      attCameraScanner.stop();
      attCameraScanner = null;
    }
    sweepEl?.classList.remove('hidden');
    attCameraScanner = new CameraQrScanner(videoEl, {
      deviceId,
      onReady: async () => {
        videoEl?.classList.remove('hidden');
        placeholderEl?.classList.add('hidden');
        if (captionEl) captionEl.textContent = 'Camera active — scan student ID QR code';
        const cams = await listVideoCameras();
        if (cams.length > 1 && camSelect) {
          camSelect.innerHTML = cams.map((c, idx) =>
            `<option value="${escapeHtml(c.deviceId)}" ${deviceId === c.deviceId ? 'selected' : ''}>${escapeHtml(c.label || `Camera ${idx + 1}`)}</option>`
          ).join('');
          camSelect.classList.remove('hidden');
        }
      },
      onDetected: async (rawText) => {
        videoEl?.classList.add('hidden');
        placeholderEl?.classList.remove('hidden');
        sweepEl?.classList.add('hidden');
        await processScannedToken(rawText);
        loadSessionLog();
      },
      onError: () => {
        sweepEl?.classList.add('hidden');
        setBanner('dup', 'Camera permission required — use Upload QR or manual selection.');
        showToast('Camera access unavailable; you can upload a QR image or select a student.', 'warning');
      },
    });
    await attCameraScanner.start(deviceId);
  }

  document.getElementById('att-scan-btn')?.addEventListener('click', () => startAttScanner(camSelect?.value || null));
  camSelect?.addEventListener('change', () => startAttScanner(camSelect.value));

  loadSessionLog();
}
