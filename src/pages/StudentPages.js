// Student Portal (Strictly Read-Only) connected to Flask Backend APIs
import { bindStudentShellEvents, renderStudentShell } from '../components/StudentLayout.js';
import { navigate } from '../router.js';
import { api } from '../utils/api.js';
import { CameraQrScanner, decodeQrFromImageFile, listVideoCameras } from '../utils/qrScanner.js';
import {
  closeModal,
  escapeHtml,
  loadingSkeletonHtml,
  openModal,
  renderQrSvg,
  showToast,
  studentAvatarHtml,
} from '../utils/ui.js';

let activeScanner = null;

function stopActiveScanner() {
  if (activeScanner) {
    activeScanner.stop();
    activeScanner = null;
  }
}

function openPinModal(studentPreview, onVerified) {
  openModal(`
    <header class="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant">
      <div>
        <h2 class="font-title text-title-lg text-on-surface">Student PIN Verification</h2>
        <p class="font-body text-body-sm text-on-surface-variant">Verify PIN for ${escapeHtml(studentPreview.full_name)} (${escapeHtml(studentPreview.register_number)}).</p>
      </div>
      <button type="button" data-modal-close aria-label="Close dialog" class="w-8 h-8 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center">
        <span class="material-symbols-outlined text-[20px]">close</span>
      </button>
    </header>
    <form id="student-pin-form" class="py-4 flex flex-col gap-4" novalidate>
      <label class="flex flex-col gap-1.5">
        <span class="font-label text-label-md text-on-surface">Student Access PIN</span>
        <input id="student-pin-input" type="password" placeholder="Enter 4-digit PIN (demo: 2026)" required class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-mono text-mono-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none">
      </label>
      <div class="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant">
        <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">Verify &amp; Open</button>
      </div>
    </form>
  `);

  document.getElementById('student-pin-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = document.getElementById('student-pin-input')?.value.trim() || '';
    try {
      await api.portal.verifyPin(pin);
      closeModal();
      onVerified();
    } catch (err) {
      showToast(err.message || 'Invalid Student PIN.', 'error');
    }
  });
}

async function handleTokenIdentification(rawToken, setBannerFn) {
  try {
    const res = await api.portal.identify(rawToken);
    setBannerFn?.('success', `${res.student_preview.full_name} (${res.student_preview.register_number}) — opening read-only profile.`);
    showToast(res.message || 'Student Identified Successfully', 'success');
    if (res.pin_required) {
      openPinModal(res.student_preview, () => navigate('/student/profile'));
    } else {
      setTimeout(() => navigate('/student/profile'), 350);
    }
  } catch (err) {
    const msg = err.message || 'Invalid or Unregistered QR Code';
    if (err.code === 'QR_REVOKED') {
      setBannerFn?.('invalid', 'This QR Code Is No Longer Active');
    } else if (err.code === 'STUDENT_NOT_FOUND') {
      setBannerFn?.('invalid', 'Student Record Not Found');
    } else {
      setBannerFn?.('invalid', msg);
    }
    showToast(msg, 'error');
  }
}

export function renderStudentAccessTokenPage({ params }) {
  document.title = 'Verifying Student QR — SRI SWAMY INTERNATIONAL SCHOOL';
  const app = document.getElementById('app');
  const token = params?.token || '';

  app.innerHTML = renderStudentShell('/student/scan', `
    <div class="max-w-xl mx-auto w-full py-10">
      ${loadingSkeletonHtml('Verifying Student QR Token...')}
    </div>
  `);
  bindStudentShellEvents();

  api.portal.identify(token).then((res) => {
    showToast(res.message || 'Student Identified Successfully', 'success');
    if (res.pin_required) {
      openPinModal(res.student_preview, () => navigate('/student/profile', { replace: true }));
    } else {
      navigate('/student/profile', { replace: true });
    }
  }).catch((err) => {
    app.innerHTML = renderStudentShell('/student/scan', `
      <section class="max-w-lg mx-auto w-full bg-surface-container-lowest border border-outline-variant rounded-lg p-8 shadow-sm flex flex-col items-center text-center gap-4">
        <span class="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center">
          <span class="material-symbols-outlined text-[24px]">error</span>
        </span>
        <h1 class="font-headline text-headline-md text-on-surface">${escapeHtml(err.message || 'Invalid or Unregistered QR Code')}</h1>
        <p class="font-body text-body-md text-on-surface-variant">Please scan an active official SRI SWAMY INTERNATIONAL SCHOOL Student ID card.</p>
        <a href="/student/scan" class="px-5 py-2.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">Return to QR Scanner</a>
      </section>
    `);
    bindStudentShellEvents();
  });
}

export function renderStudentScanPage() {
  stopActiveScanner();
  document.title = 'Student QR Access — SRI SWAMY INTERNATIONAL SCHOOL';
  const app = document.getElementById('app');

  const states = {
    scanning: {
      cls: 'rounded-DEFAULT p-4 bg-info-container text-on-info-container flex items-center gap-3',
      icon: 'qr_code_scanner',
      title: 'Scanning QR code...',
      desc: 'Hold steady about 15 cm from the camera lens.',
      hint: 'Place the QR code inside the frame',
    },
    success: {
      cls: 'rounded-DEFAULT p-4 bg-success-container text-on-success-container flex items-center gap-3',
      icon: 'check_circle',
      title: 'Student Identified Successfully',
      desc: 'Opening verified read-only student profile...',
      hint: 'QR verified',
    },
    invalid: {
      cls: 'rounded-DEFAULT p-4 bg-error-container text-on-error-container flex items-center gap-3',
      icon: 'error',
      title: 'Invalid or Unregistered QR Code',
      desc: 'Please scan an official SRI SWAMY INTERNATIONAL SCHOOL Student ID card.',
      hint: 'Unrecognized or revoked QR reference',
    },
    permission: {
      cls: 'rounded-DEFAULT p-4 bg-warning-container text-on-warning-container flex items-center gap-3',
      icon: 'no_photography',
      title: 'Camera Permission Is Required',
      desc: 'Allow camera access in your browser settings or upload a QR image below.',
      hint: 'Camera access needed to activate live feed',
    },
  };

  const content = `
    <!-- Page Heading -->
    <section class="flex flex-col gap-1.5">
      <p class="font-label text-label-sm text-primary uppercase tracking-wider">SRI SWAMY INTERNATIONAL SCHOOL • One Scan. Complete Student Information.</p>
      <h1 class="font-headline text-headline-lg text-on-surface">Scan Your Student ID QR Code</h1>
      <p class="font-body text-body-lg text-on-surface-variant max-w-prose">
        Use your webcam or device camera to scan the unique QR code printed on your school identity card and open your verified read-only profile.
      </p>
    </section>

    <!-- 2-Column Web Scanner Workspace -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
      <!-- Left: Camera Scanner Viewport -->
      <section class="lg:col-span-7 bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-5">
        <div class="relative w-full aspect-[4/3] rounded-md bg-inverse-surface overflow-hidden flex flex-col items-center justify-center p-6">
          <video id="student-qr-video" playsinline muted class="hidden absolute inset-0 w-full h-full object-cover"></video>

          <!-- Viewfinder Corner Brackets -->
          <div class="relative z-10 w-56 h-56 flex items-center justify-center">
            <span class="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-inverse-primary rounded-tl-DEFAULT"></span>
            <span class="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-inverse-primary rounded-tr-DEFAULT"></span>
            <span class="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-inverse-primary rounded-bl-DEFAULT"></span>
            <span class="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-inverse-primary rounded-br-DEFAULT"></span>

            <!-- Active Scan Sweep Line -->
            <div class="animate-scan-sweep absolute inset-x-3 top-1/2 h-0.5 bg-tertiary-container shadow-sm"></div>

            <!-- Sample QR placeholder when camera inactive -->
            <div id="student-qr-placeholder" class="bg-surface-container-lowest p-3.5 rounded-DEFAULT shadow-sm">
              ${renderQrSvg('SSIS-10A-042', 120, 'QR Code in scanner frame')}
            </div>
          </div>

          <p id="scanner-hint" class="relative z-10 font-label text-label-md text-inverse-on-surface mt-5 text-center bg-inverse-surface/70 px-3 py-1 rounded-full">
            Place the QR code inside the frame
          </p>
        </div>

        <!-- Scanner Action Buttons -->
        <div class="flex flex-wrap items-center gap-3">
          <button type="button" id="btn-use-camera" data-component-id="button-with-icon" data-component-type="button" data-component-variant="with-icon" class="qs-btn qs-btn-primary">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">photo_camera</span>
            <span data-design-text-token="label-lg">Use Camera</span>
          </button>
          <select id="student-camera-select" aria-label="Select camera" class="hidden rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-sm text-on-surface max-w-[200px]"></select>
          <label class="cursor-pointer qs-btn qs-btn-secondary">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">upload_file</span>
            <span>Upload QR Image</span>
            <input id="qr-file-upload" type="file" accept="image/*" class="hidden">
          </label>
          <button type="button" id="btn-stop-camera" class="hidden qs-btn qs-btn-outline text-error border-error/40 hover:bg-error-container/40">
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">stop_circle</span>
            <span>Stop Camera</span>
          </button>
        </div>

        <!-- Token / URL Verification Input -->
        <form id="manual-qr-form" class="pt-3 border-t border-outline-variant flex flex-col sm:flex-row gap-2.5">
          <input id="manual-qr-token" type="text" placeholder="Or paste scanned QR URL / secure token..." class="flex-1 rounded-DEFAULT border border-outline-variant px-3.5 py-2 font-mono text-mono-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none">
          <button type="submit" class="px-4 py-2 rounded-DEFAULT bg-secondary text-on-secondary font-label text-label-md hover:opacity-95 whitespace-nowrap">Verify QR Token</button>
        </form>
      </section>

      <!-- Right: Scanner States & ID Card Guide -->
      <aside class="lg:col-span-5 flex flex-col gap-5">
        <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
          <span class="font-label text-label-md text-on-surface-variant">SCANNER STATUS</span>
          <div class="grid grid-cols-2 gap-2.5" role="tablist" aria-label="Scanner state">
            <button type="button" data-scan-tab="scanning" id="tab-scanning" class="px-3.5 py-2.5 rounded-DEFAULT bg-secondary-container text-on-secondary-container font-label text-label-md text-left">Scanning...</button>
            <button type="button" data-scan-tab="success" id="tab-success" class="px-3.5 py-2.5 rounded-DEFAULT bg-surface-container-low text-on-surface-variant font-label text-label-md text-left">Success</button>
            <button type="button" data-scan-tab="invalid" id="tab-invalid" class="px-3.5 py-2.5 rounded-DEFAULT bg-surface-container-low text-on-surface-variant font-label text-label-md text-left">Invalid QR</button>
            <button type="button" data-scan-tab="permission" id="tab-permission" class="px-3.5 py-2.5 rounded-DEFAULT bg-surface-container-low text-on-surface-variant font-label text-label-md text-left">Camera Permission</button>
          </div>

          <!-- Status Banner -->
          <div id="status-banner" class="${states.scanning.cls}">
            <span id="status-icon" class="material-symbols-outlined text-[22px] shrink-0">${states.scanning.icon}</span>
            <div class="flex-1">
              <p id="status-title" class="font-label text-label-lg">${escapeHtml(states.scanning.title)}</p>
              <p id="status-desc" class="font-body text-body-sm mt-0.5">${escapeHtml(states.scanning.desc)}</p>
            </div>
          </div>
        </section>

        <!-- Student ID Card Reference Hint -->
        <section class="bg-surface-container-low border border-outline-variant rounded-lg p-5 flex items-start gap-4">
          <span class="w-11 h-11 rounded-DEFAULT bg-surface-container-lowest border border-outline-variant flex items-center justify-center text-primary shrink-0">
            <span class="material-symbols-outlined text-[22px]" aria-hidden="true">badge</span>
          </span>
          <div class="flex flex-col gap-1">
            <h2 class="font-title text-title-md text-on-surface">Where is my QR code?</h2>
            <p class="font-body text-body-md text-on-surface-variant">
              Your unique QR code is printed on the back of your SRI SWAMY INTERNATIONAL SCHOOL Student ID Card. Scanning opens your profile in strict read-only mode.
            </p>
          </div>
        </section>
      </aside>
    </div>
  `;

  app.innerHTML = renderStudentShell('/student/scan', content);
  bindStudentShellEvents();

  function setScanState(key, customDesc = null, customTitle = null) {
    const s = states[key];
    if (!s) return;
    document.getElementById('status-banner').className = s.cls;
    document.getElementById('status-icon').textContent = s.icon;
    document.getElementById('status-title').textContent = customTitle || s.title;
    document.getElementById('status-desc').textContent = customDesc || s.desc;
    document.getElementById('scanner-hint').textContent = s.hint;

    Object.keys(states).forEach((k) => {
      const btn = document.getElementById('tab-' + k);
      if (!btn) return;
      btn.className = k === key
        ? 'px-3.5 py-2.5 rounded-DEFAULT bg-secondary-container text-on-secondary-container font-label text-label-md text-left'
        : 'px-3.5 py-2.5 rounded-DEFAULT bg-surface-container-low text-on-surface-variant font-label text-label-md text-left';
    });
  }

  document.querySelectorAll('[data-scan-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setScanState(btn.dataset.scanTab));
  });

  const videoEl = document.getElementById('student-qr-video');
  const placeholderEl = document.getElementById('student-qr-placeholder');
  const stopBtn = document.getElementById('btn-stop-camera');
  const camSelect = document.getElementById('student-camera-select');

  async function startCameraWithDevice(deviceId = null) {
    stopActiveScanner();
    setScanState('scanning', 'Requesting camera access...');
    activeScanner = new CameraQrScanner(videoEl, {
      deviceId,
      onReady: async () => {
        videoEl?.classList.remove('hidden');
        placeholderEl?.classList.add('hidden');
        stopBtn?.classList.remove('hidden');
        setScanState('scanning', 'Camera active. Point your Student ID QR code into the frame.');
        const cams = await listVideoCameras();
        if (cams.length > 1 && camSelect) {
          camSelect.innerHTML = cams.map((c, idx) =>
            `<option value="${escapeHtml(c.deviceId)}" ${deviceId === c.deviceId ? 'selected' : ''}>${escapeHtml(c.label || `Camera ${idx + 1}`)}</option>`
          ).join('');
          camSelect.classList.remove('hidden');
        }
      },
      onDetected: (rawText) => {
        videoEl?.classList.add('hidden');
        placeholderEl?.classList.remove('hidden');
        stopBtn?.classList.add('hidden');
        handleTokenIdentification(rawText, (st, msg) => setScanState(st, msg, st === 'invalid' ? msg : null));
      },
      onError: () => {
        setScanState('permission');
        showToast('Camera Permission Is Required to scan via live webcam.', 'warning');
      },
    });
    await activeScanner.start(deviceId);
  }

  document.getElementById('btn-use-camera')?.addEventListener('click', () => startCameraWithDevice(camSelect?.value || null));
  camSelect?.addEventListener('change', () => startCameraWithDevice(camSelect.value));

  stopBtn?.addEventListener('click', () => {
    stopActiveScanner();
    videoEl?.classList.add('hidden');
    placeholderEl?.classList.remove('hidden');
    stopBtn?.classList.add('hidden');
  });

  document.getElementById('qr-file-upload')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setScanState('scanning', 'Decoding uploaded QR image...');
      const decoded = await decodeQrFromImageFile(file);
      await handleTokenIdentification(decoded, (st, msg) => setScanState(st, msg, st === 'invalid' ? msg : null));
    } catch (err) {
      setScanState('invalid', err.message || 'Could not detect a valid QR code in this image.');
      showToast(err.message || 'Could not detect a valid QR code.', 'error');
    }
    e.target.value = '';
  });

  document.getElementById('manual-qr-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = document.getElementById('manual-qr-token')?.value.trim();
    if (!val) {
      showToast('Paste a scanned QR token or URL first.', 'warning');
      return;
    }
    await handleTokenIdentification(val, (st, msg) => setScanState(st, msg, st === 'invalid' ? msg : null));
  });
}

async function loadPortalDataOrPrompt(activePath, renderBody, afterRender = null) {
  stopActiveScanner();
  const app = document.getElementById('app');
  app.innerHTML = renderStudentShell(activePath, loadingSkeletonHtml('Loading verified student record...'));
  bindStudentShellEvents();

  try {
    const data = await api.portal.getStudent();
    app.innerHTML = renderStudentShell(activePath, renderBody(data));
    bindStudentShellEvents();
    afterRender?.(data);
  } catch (err) {
    if (err.code === 'PIN_REQUIRED') {
      openPinModal({ full_name: 'Student Record', register_number: 'PIN Gate' }, () => loadPortalDataOrPrompt(activePath, renderBody, afterRender));
      return;
    }
    app.innerHTML = renderStudentShell(activePath, `
      <section class="max-w-xl mx-auto w-full bg-surface-container-lowest border border-outline-variant rounded-lg p-8 shadow-sm flex flex-col items-center text-center gap-4">
        <span class="w-12 h-12 rounded-full bg-secondary-container text-primary flex items-center justify-center">
          <span class="material-symbols-outlined text-[24px]">qr_code_scanner</span>
        </span>
        <h1 class="font-headline text-headline-md text-on-surface">Scan a Student ID QR Code First</h1>
        <p class="font-body text-body-md text-on-surface-variant">
          SRI SWAMY INTERNATIONAL SCHOOL Student Portal records are strictly read-only and open after scanning your student ID QR code.
        </p>
        <a href="/student/scan" class="px-5 py-2.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">Open QR Scanner</a>
      </section>
    `);
    bindStudentShellEvents();
  }
}

export function renderStudentProfilePage() {
  document.title = 'Student Profile — SRI SWAMY INTERNATIONAL SCHOOL';
  loadPortalDataOrPrompt('/student/profile', (data) => {
    const s = data.student;
    const stats = data.stats;
    const clsName = s.class_name || s.year || '—';
    const acadYr = s.academic_year || s.batch || '2026–27';
    return `
      <!-- Read-Only Notice Banner -->
      <div class="rounded-DEFAULT bg-info-container text-on-info-container px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div class="flex items-center gap-2.5">
          <span class="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">lock</span>
          <p class="font-body text-body-md">SRI SWAMY INTERNATIONAL SCHOOL • Verified read-only student record. Only school office administrators can update records.</p>
        </div>
        <a href="/student/scan" class="font-label text-label-md text-on-info-container hover:underline shrink-0">Scan Another ID</a>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <section class="lg:col-span-4 bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-5">
          <div class="flex flex-col items-center text-center gap-3">
            ${studentAvatarHtml(s.profile_photo, s.full_name, 'w-24 h-24', 'border-2 border-secondary-container')}
            <div>
              <h1 class="font-headline text-headline-md text-on-surface">${escapeHtml(s.full_name)}</h1>
              <p class="font-mono text-mono-md text-primary mt-1">${escapeHtml(s.admission_number || s.register_number)}</p>
              <p class="font-body text-body-md text-on-surface-variant mt-0.5">${escapeHtml(clsName)} • ${escapeHtml(s.section)}</p>
            </div>
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
              <span class="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true"></span>
              ${escapeHtml(s.student_status)} Student
            </span>
          </div>

          <div class="grid grid-cols-3 gap-2 pt-4 border-t border-outline-variant text-center">
            <div class="bg-surface-container-low rounded-DEFAULT py-2.5 px-2">
              <p class="font-label text-label-sm text-on-surface-variant">Class</p>
              <p class="font-label text-label-md text-on-surface truncate">${escapeHtml(clsName)}</p>
            </div>
            <div class="bg-surface-container-low rounded-DEFAULT py-2.5 px-2">
              <p class="font-label text-label-sm text-on-surface-variant">Section</p>
              <p class="font-label text-label-md text-on-surface">${escapeHtml(s.section_short)}</p>
            </div>
            <div class="bg-surface-container-low rounded-DEFAULT py-2.5 px-2">
              <p class="font-label text-label-sm text-on-surface-variant">Year</p>
              <p class="font-label text-label-md text-on-surface">${escapeHtml(acadYr)}</p>
            </div>
          </div>

          <div class="pt-4 border-t border-outline-variant flex items-center justify-between text-body-sm">
            <span class="text-on-surface-variant">QR Reference</span>
            <span class="font-mono text-mono-md text-on-surface">${escapeHtml(s.qr_reference)}</span>
          </div>
        </section>

        <div class="lg:col-span-8 flex flex-col gap-gutter-lg">
          <section aria-label="Quick statistics" class="grid grid-cols-2 md:grid-cols-4 gap-gutter-md">
            <a href="/student/attendance" class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm hover:border-primary/50 transition-colors duration-state-change">
              <p class="font-label text-label-sm text-on-surface-variant">Attendance</p>
              <p class="font-headline text-headline-md text-success tabular-nums mt-1">${stats.attendance_pct}%</p>
              <p class="font-body text-body-sm text-on-surface-variant mt-0.5">${stats.days_present} / ${stats.days_held} days</p>
            </a>
            <a href="/student/assignments" class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm hover:border-primary/50 transition-colors duration-state-change">
              <p class="font-label text-label-sm text-on-surface-variant">Homework</p>
              <p class="font-headline text-headline-md text-primary tabular-nums mt-1">${stats.assignments_done} / ${stats.assignments_total}</p>
              <p class="font-body text-body-sm text-on-surface-variant mt-0.5">${stats.assignments_total - stats.assignments_done} pending</p>
            </a>
            <a href="/student/academics" class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm hover:border-primary/50 transition-colors duration-state-change">
              <p class="font-label text-label-sm text-on-surface-variant">Exam Average</p>
              <p class="font-headline text-headline-md text-secondary tabular-nums mt-1">${stats.avg_marks_pct}%</p>
              <p class="font-body text-body-sm text-on-surface-variant mt-0.5">${escapeHtml(stats.overall_grade)}</p>
            </a>
            <a href="/student/announcements" class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm hover:border-primary/50 transition-colors duration-state-change">
              <p class="font-label text-label-sm text-on-surface-variant">Class Teacher</p>
              <p class="font-title text-title-md text-on-surface truncate mt-1.5">${escapeHtml(s.class_teacher || 'Office Assigned')}</p>
              <p class="font-body text-body-sm text-on-surface-variant mt-0.5">${escapeHtml(acadYr)}</p>
            </a>
          </section>

          <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
            <div class="flex items-center justify-between pb-3 border-b border-outline-variant">
              <h2 class="font-title text-title-lg text-on-surface">Personal, School &amp; Guardian Details</h2>
              <span class="font-label text-label-sm text-on-surface-variant">SRI SWAMY INTERNATIONAL SCHOOL</span>
            </div>

            <dl class="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Student Name</dt>
                <dd class="font-body text-body-lg text-on-surface">${escapeHtml(s.full_name)}</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Admission / Student ID</dt>
                <dd class="font-mono text-mono-md text-primary">${escapeHtml(s.admission_number || '—')} (${escapeHtml(s.register_number)})</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Class &amp; Section</dt>
                <dd class="font-body text-body-lg text-on-surface">${escapeHtml(clsName)} • ${escapeHtml(s.section)}</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Academic Year</dt>
                <dd class="font-body text-body-lg text-on-surface">${escapeHtml(acadYr)}</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Class Teacher</dt>
                <dd class="font-body text-body-lg text-on-surface">${escapeHtml(s.class_teacher || '—')}</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Admission Date</dt>
                <dd class="font-body text-body-lg text-on-surface">${escapeHtml(s.admission_date || '—')}</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Email</dt>
                <dd class="font-body text-body-lg text-on-surface">${escapeHtml(s.email)}</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Contact Number</dt>
                <dd class="font-mono text-mono-md text-on-surface">${escapeHtml(s.contact_number)}</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Date of Birth / Gender</dt>
                <dd class="font-body text-body-md text-on-surface">${escapeHtml(s.date_of_birth || '—')} • ${escapeHtml(s.gender || '—')}</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="font-label text-label-md text-on-surface-variant">Blood Group</dt>
                <dd class="font-mono text-mono-md text-on-surface">${escapeHtml(s.blood_group || '—')}</dd>
              </div>
              <div class="flex flex-col gap-1 sm:col-span-2">
                <dt class="font-label text-label-md text-on-surface-variant">Guardian (${escapeHtml(s.guardian_relationship || 'Parent')})</dt>
                <dd class="font-body text-body-md text-on-surface">${escapeHtml(s.guardian_name || '—')} • ${escapeHtml(s.guardian_contact || '—')}</dd>
              </div>
              <div class="flex flex-col gap-1 sm:col-span-2">
                <dt class="font-label text-label-md text-on-surface-variant">Residential Address</dt>
                <dd class="font-body text-body-md text-on-surface">${escapeHtml(s.address || '—')}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    `;
  });
}

export function renderStudentAttendancePage() {
  document.title = 'Attendance — SRI SWAMY INTERNATIONAL SCHOOL';
  loadPortalDataOrPrompt('/student/attendance', (data) => {
    const s = data.student;
    const att = data.attendance;
    const pct = att.overall_pct;
    const dashOffset = (314.16 * (1 - pct / 100)).toFixed(2);
    const standingLabel = pct >= 80 ? 'Good Attendance' : (pct >= 75 ? 'Low Attendance' : 'Critical Attendance');
    const standingBadge = pct >= 80
      ? 'bg-success-container text-on-success-container'
      : (pct >= 75 ? 'bg-warning-container text-on-warning-container' : 'bg-error-container text-on-error-container');

    const rowsHtml = (att.subjects || []).map((row) => {
      const badgeCls = row.percentage >= 80
        ? 'bg-success-container text-on-success-container'
        : (row.percentage >= 75 ? 'bg-warning-container text-on-warning-container' : 'bg-error-container text-on-error-container');
      const pctCls = row.percentage >= 80 ? 'text-success' : (row.percentage >= 75 ? 'text-warning' : 'text-error');
      return `
        <tr>
          <td class="px-4 py-3.5 font-body text-body-md text-on-surface">${escapeHtml(row.subject_name)}</td>
          <td class="px-4 py-3.5 font-body text-body-md text-on-surface-variant text-right tabular-nums">${row.held}</td>
          <td class="px-4 py-3.5 font-body text-body-md text-on-surface text-right tabular-nums">${row.present}</td>
          <td class="px-4 py-3.5 font-body text-body-md text-on-surface-variant text-right tabular-nums">${row.absent}</td>
          <td class="px-4 py-3.5 font-mono text-mono-md ${pctCls} text-right tabular-nums">${row.percentage}%</td>
          <td class="px-4 py-3.5"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full ${badgeCls} font-label text-label-sm">${row.status}</span></td>
        </tr>
      `;
    }).join('');

    const historyHtml = (att.history || []).map((h) => `
      <tr>
        <td class="px-4 py-2.5 font-body text-body-sm text-on-surface">${escapeHtml(h.attendance_date_display)}</td>
        <td class="px-4 py-2.5 font-body text-body-sm text-on-surface">${escapeHtml(h.subject_name)}</td>
        <td class="px-4 py-2.5 font-mono text-mono-sm text-on-surface-variant">${escapeHtml(h.attendance_time)}</td>
        <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded-full ${h.status === 'Present' ? 'bg-success-container text-on-success-container' : (h.status === 'Late' ? 'bg-warning-container text-on-warning-container' : 'bg-error-container text-on-error-container')} font-label text-label-sm">${escapeHtml(h.status)}</span></td>
      </tr>
    `).join('');

    return `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-headline text-headline-lg text-on-surface">Attendance Dashboard</h1>
          <p class="font-body text-body-md text-on-surface-variant mt-0.5">${escapeHtml(s.full_name)} (${escapeHtml(s.admission_number || s.register_number)}) • ${escapeHtml(s.class_name || s.year)} ${escapeHtml(s.section)} • ${escapeHtml(s.academic_year || s.batch)}</p>
        </div>
        <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full ${standingBadge} font-label text-label-md self-start">
          ${standingLabel}
        </span>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <section class="lg:col-span-4 bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col items-center text-center gap-4">
          <h2 class="font-title text-title-lg text-on-surface self-start">Overall Attendance</h2>
          <div class="relative w-44 h-44 flex items-center justify-center my-2">
            <svg class="w-44 h-44 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="50" fill="none" stroke="#EDEDF9" stroke-width="10"></circle>
              <circle cx="60" cy="60" r="50" fill="none" stroke="${pct >= 75 ? '#15803D' : '#BA1A1A'}" stroke-width="10" stroke-linecap="round" stroke-dasharray="314.16" stroke-dashoffset="${dashOffset}"></circle>
            </svg>
            <div class="absolute inset-0 flex flex-col items-center justify-center">
              <span class="font-display text-display-md text-on-surface tabular-nums">${pct}%</span>
              <span class="font-label text-label-sm text-success">${att.present} / ${att.held} Days</span>
            </div>
          </div>
          <div class="w-full grid grid-cols-3 gap-2 pt-3 border-t border-outline-variant">
            <div class="bg-surface-container-low rounded-DEFAULT p-2.5">
              <p class="font-label text-label-sm text-on-surface-variant">Held</p>
              <p class="font-title text-title-md text-on-surface tabular-nums">${att.held}</p>
            </div>
            <div class="bg-surface-container-low rounded-DEFAULT p-2.5">
              <p class="font-label text-label-sm text-on-surface-variant">Present</p>
              <p class="font-title text-title-md text-success tabular-nums">${att.present}</p>
            </div>
            <div class="bg-surface-container-low rounded-DEFAULT p-2.5">
              <p class="font-label text-label-sm text-on-surface-variant">Absent</p>
              <p class="font-title text-title-md text-error tabular-nums">${att.absent}</p>
            </div>
          </div>
        </section>

        <section class="lg:col-span-8 bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
          <div class="p-5 border-b border-outline-variant flex items-center justify-between">
            <h2 class="font-title text-title-lg text-on-surface">Subject-Wise Attendance</h2>
            <span class="font-body text-body-sm text-on-surface-variant">Minimum required: 75%</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead class="bg-surface-container-low border-b border-outline-variant">
                <tr>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Subject</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Sessions Held</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Present</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Absent</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Percentage</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-outline-variant">
                ${rowsHtml || '<tr><td colspan="6" class="px-4 py-6 text-center text-on-surface-variant">No attendance records yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
        <div class="p-5 border-b border-outline-variant">
          <h2 class="font-title text-title-lg text-on-surface">Recent Attendance History</h2>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead class="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Date</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Subject</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Time</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-outline-variant">
              ${historyHtml || '<tr><td colspan="4" class="px-4 py-6 text-center text-on-surface-variant">No attendance history yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;
  });
}

export function renderStudentAcademicsPage() {
  document.title = 'Examination Results — SRI SWAMY INTERNATIONAL SCHOOL';
  let selectedExam = 'All Examinations';

  const buildView = (data) => {
    const s = data.student;
    const allMarks = data.academics || [];
    const examNames = ['All Examinations', ...new Set(allMarks.map((m) => m.exam_name || m.exam_type || 'Annual Examination'))];
    const marks = selectedExam === 'All Examinations'
      ? allMarks
      : allMarks.filter((m) => (m.exam_name || m.exam_type || 'Annual Examination') === selectedExam);

    const totalObt = marks.reduce((acc, m) => acc + Number(m.obtained_marks ?? m.total_marks ?? 0), 0);
    const totalMax = marks.reduce((acc, m) => acc + Number(m.maximum_marks || 0), 0);
    const avgPct = totalMax > 0 ? ((totalObt / totalMax) * 100).toFixed(1) : '0.0';
    const overallGrade = Number(avgPct) >= 90
      ? 'Grade A+'
      : (Number(avgPct) >= 80 ? 'Grade A' : (Number(avgPct) >= 70 ? 'Grade B+' : (totalMax > 0 ? 'Grade B' : 'N/A')));

    const barColors = ['bg-primary', 'bg-secondary', 'bg-info', 'bg-tertiary', 'bg-primary/70'];
    const barsHtml = marks.map((m, idx) => {
      const obt = Number(m.obtained_marks ?? m.total_marks ?? 0);
      const pct = m.maximum_marks > 0 ? Math.min(100, Math.round((obt / m.maximum_marks) * 100)) : 0;
      const short = m.subject_name.slice(0, 4);
      return `
        <div class="flex flex-col items-center gap-2 h-full justify-end" title="${escapeHtml(m.subject_name)}: ${obt}/${m.maximum_marks}">
          <span class="font-mono text-mono-sm text-on-surface-variant tabular-nums">${obt}</span>
          <div class="w-full max-w-[40px] ${barColors[idx % barColors.length]} rounded-t-DEFAULT transition-all duration-state-change" style="height: ${Math.max(8, pct)}%;"></div>
          <span class="font-label text-label-sm text-on-surface-variant">${escapeHtml(short)}</span>
        </div>
      `;
    }).join('');

    const rowsHtml = marks.map((m) => {
      const badgeCls = String(m.grade || '').startsWith('A') ? 'bg-success-container text-on-success-container' : 'bg-secondary-container text-on-secondary-container';
      const statusCls = m.result_status === 'Needs Improvement'
        ? 'bg-warning-container text-on-warning-container'
        : 'bg-success-container text-on-success-container';
      const obt = m.obtained_marks ?? m.total_marks;
      const pct = m.percentage ?? (m.maximum_marks > 0 ? ((obt / m.maximum_marks) * 100).toFixed(1) : '0.0');
      return `
        <tr>
          <td class="px-4 py-3.5 font-body text-body-md text-on-surface">${escapeHtml(m.subject_name)}</td>
          <td class="px-4 py-3.5 font-body text-body-sm text-on-surface-variant">${escapeHtml(m.exam_name || m.exam_type || 'Annual Examination')}</td>
          <td class="px-4 py-3.5 font-mono text-mono-md text-on-surface font-semibold text-right tabular-nums">${obt}</td>
          <td class="px-4 py-3.5 font-mono text-mono-md text-on-surface-variant text-right tabular-nums">${m.maximum_marks}</td>
          <td class="px-4 py-3.5 font-mono text-mono-md text-primary text-right tabular-nums">${pct}%</td>
          <td class="px-4 py-3.5"><span class="px-2.5 py-0.5 rounded-full ${badgeCls} font-label text-label-sm">${escapeHtml(m.grade)}</span></td>
          <td class="px-4 py-3.5"><span class="px-2.5 py-0.5 rounded-full ${statusCls} font-label text-label-sm">${escapeHtml(m.result_status || 'Pass')}</span></td>
        </tr>
      `;
    }).join('');

    return `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-headline text-headline-lg text-on-surface">Examination Results &amp; Marks</h1>
          <p class="font-body text-body-md text-on-surface-variant mt-0.5">${escapeHtml(s.full_name)} (${escapeHtml(s.admission_number || s.register_number)}) • ${escapeHtml(s.class_name || s.year)} ${escapeHtml(s.section)} • ${escapeHtml(s.academic_year || s.batch)}</p>
        </div>
        <div class="flex items-center gap-2 self-start sm:self-auto">
          <label for="student-exam-filter" class="font-label text-label-sm text-on-surface-variant whitespace-nowrap">Examination:</label>
          <select id="student-exam-filter" class="rounded-DEFAULT border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-sm text-on-surface">
            ${examNames.map((ex) => `<option ${selectedExam === ex ? 'selected' : ''}>${escapeHtml(ex)}</option>`).join('')}
          </select>
        </div>
      </div>

      <section class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <article class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm">
          <p class="font-label text-label-md text-on-surface-variant">Overall Percentage</p>
          <p class="font-headline text-display-md text-primary tabular-nums mt-1">${avgPct}%</p>
          <p class="font-body text-body-sm text-success mt-1">SRI SWAMY INTERNATIONAL SCHOOL</p>
        </article>
        <article class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm">
          <p class="font-label text-label-md text-on-surface-variant">Examination Scope</p>
          <p class="font-headline text-headline-md text-on-surface mt-2 truncate">${escapeHtml(selectedExam)}</p>
          <p class="font-body text-body-sm text-on-surface-variant mt-1">Academic Year ${escapeHtml(s.academic_year || s.batch)}</p>
        </article>
        <article class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm">
          <p class="font-label text-label-md text-on-surface-variant">Overall Grade</p>
          <p class="font-headline text-display-md text-tertiary mt-1">${escapeHtml(overallGrade)}</p>
          <p class="font-body text-body-sm text-on-surface-variant mt-1">${totalObt} / ${totalMax} Marks</p>
        </article>
      </section>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <section class="lg:col-span-5 bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
          <div>
            <h2 class="font-title text-title-lg text-on-surface">Subject-Wise Score Chart</h2>
            <p class="font-body text-body-sm text-on-surface-variant">School examination marks overview</p>
          </div>
          <div class="grid grid-cols-5 gap-3 items-end h-52 pt-4 border-b border-outline-variant pb-2">
            ${barsHtml || '<p class="col-span-5 text-center text-on-surface-variant self-center">No examination marks entered yet.</p>'}
          </div>
        </section>

        <section class="lg:col-span-7 bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
          <div class="p-5 border-b border-outline-variant">
            <h2 class="font-title text-title-lg text-on-surface">Subject-Wise Examination Results</h2>
          </div>
          <div class="qs-table-scroll">
            <table class="w-full text-left border-collapse">
              <thead class="bg-surface-container-low border-b border-outline-variant">
                <tr>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Subject</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Examination</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Obtained</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Max</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">%</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Grade</th>
                  <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Result</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-outline-variant">
                ${rowsHtml || '<tr><td colspan="7" class="px-4 py-6 text-center text-on-surface-variant">No examination marks recorded yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  };

  const bindFilter = (data) => {
    document.getElementById('student-exam-filter')?.addEventListener('change', (e) => {
      selectedExam = e.target.value;
      const app = document.getElementById('app');
      app.innerHTML = renderStudentShell('/student/academics', buildView(data));
      bindStudentShellEvents();
      bindFilter(data);
    });
  };

  loadPortalDataOrPrompt('/student/academics', buildView, bindFilter);
}

export function renderStudentAssignmentsPage() {
  document.title = 'Homework & Tasks — SRI SWAMY INTERNATIONAL SCHOOL';
  loadPortalDataOrPrompt('/student/assignments', (data) => {
    const s = data.student;
    const stats = data.stats;
    const list = data.assignments || [];

    const rowsHtml = list.map((a) => {
      const badgeCls = (a.submission_status === 'Completed' || a.submission_status === 'Submitted')
        ? 'bg-success-container text-on-success-container'
        : (a.submission_status === 'Pending' ? 'bg-warning-container text-on-warning-container' : 'bg-error-container text-on-error-container');
      return `
        <tr>
          <td class="px-4 py-3.5"><span class="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">${escapeHtml(a.work_type || 'Homework')}</span></td>
          <td class="px-4 py-3.5 font-body text-body-md text-on-surface">${escapeHtml(a.subject_name)}</td>
          <td class="px-4 py-3.5">
            <p class="font-body text-body-md text-on-surface">${escapeHtml(a.title)}</p>
            <p class="font-body text-body-sm text-on-surface-variant">Issued ${escapeHtml(a.issue_date_display || '—')}</p>
          </td>
          <td class="px-4 py-3.5"><span class="px-2.5 py-0.5 rounded-full ${badgeCls} font-label text-label-sm">${escapeHtml(a.submission_status)}</span></td>
          <td class="px-4 py-3.5 font-mono text-mono-md text-on-surface text-right tabular-nums">${a.marks_obtained ?? '—'}</td>
          <td class="px-4 py-3.5 font-mono text-mono-md text-on-surface-variant text-right tabular-nums">${a.maximum_marks}</td>
          <td class="px-4 py-3.5 font-body text-body-sm text-on-surface-variant">${escapeHtml(a.submission_date_display)}</td>
        </tr>
      `;
    }).join('');

    return `
      <div>
        <h1 class="font-headline text-headline-lg text-on-surface">Homework &amp; Classwork Tasks</h1>
        <p class="font-body text-body-md text-on-surface-variant mt-0.5">${escapeHtml(s.full_name)} (${escapeHtml(s.admission_number || s.register_number)}) • ${escapeHtml(s.class_name || s.year)} ${escapeHtml(s.section)} • ${escapeHtml(s.academic_year || s.batch)}</p>
      </div>

      <section class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden shadow-sm">
        <div class="p-5 border-b border-outline-variant flex items-center justify-between">
          <h2 class="font-title text-title-lg text-on-surface">Homework &amp; Submissions</h2>
          <span class="font-label text-label-md text-on-surface-variant">${stats.assignments_done} Completed • ${stats.assignments_total - stats.assignments_done} Pending</span>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead class="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Type</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Subject</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Task Title</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Status</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Marks</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Max Marks</th>
                <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Submission / Due</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-outline-variant">
              ${rowsHtml || '<tr><td colspan="7" class="px-4 py-6 text-center text-on-surface-variant">No homework or tasks published yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;
  });
}

export async function renderStudentAnnouncementsPage() {
  stopActiveScanner();
  document.title = 'Announcements — SRI SWAMY INTERNATIONAL SCHOOL';
  const app = document.getElementById('app');
  app.innerHTML = renderStudentShell('/student/announcements', loadingSkeletonHtml('Loading school announcements...'));
  bindStudentShellEvents();

  try {
    const res = await api.portal.getAnnouncements();
    const list = res.announcements || [];
    const cardsHtml = list.map((item) => {
      const catCls = item.category === 'Examination Schedule'
        ? 'bg-secondary-container text-on-secondary-container'
        : (item.category === 'Homework Notice' || item.category === 'Assignment Deadline'
          ? 'bg-warning-container text-on-warning-container'
          : (item.category === 'Attendance Notice'
            ? 'bg-error-container text-on-error-container'
            : 'bg-info-container text-on-info-container'));
      const targetText = `${item.target_class || 'All Classes'}${item.target_section && item.target_section !== 'All Sections' ? ` • ${item.target_section}` : ''}`;
      return `
        <article class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-2.5 py-0.5 rounded-full ${catCls} font-label text-label-sm">${escapeHtml(item.category)}</span>
              <span class="px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label text-label-sm">${escapeHtml(targetText)}</span>
            </div>
            ${item.priority === 'Important' ? '<span class="px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm">Important</span>' : ''}
          </div>
          <h2 class="font-title text-title-lg text-on-surface">${escapeHtml(item.title)}</h2>
          <p class="font-body text-body-md text-on-surface-variant">${escapeHtml(item.description)}</p>
          <p class="font-mono text-mono-sm text-on-surface-variant pt-2 border-t border-outline-variant">${escapeHtml(item.published_date_display)}</p>
        </article>
      `;
    }).join('');

    app.innerHTML = renderStudentShell('/student/announcements', `
      <div>
        <h1 class="font-headline text-headline-lg text-on-surface">School Announcements</h1>
        <p class="font-body text-body-md text-on-surface-variant mt-0.5">Official circulars and notices published by SRI SWAMY INTERNATIONAL SCHOOL.</p>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
        ${cardsHtml || '<p class="text-on-surface-variant">No active announcements at this time.</p>'}
      </div>
    `);
    bindStudentShellEvents();
  } catch (err) {
    app.innerHTML = renderStudentShell('/student/announcements', `<p class="text-error">${escapeHtml(err.message)}</p>`);
    bindStudentShellEvents();
  }
}
