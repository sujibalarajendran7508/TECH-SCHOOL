// Admin QR Management & Portrait/Landscape ID Card Print Page (/admin/qr-management)
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { api, requireAdminSession } from '../utils/api.js';
import {
  closeModal,
  escapeHtml,
  loadingSkeletonHtml,
  openModal,
  openPrintQrModal,
  renderBackendQrImg,
  showToast,
  studentAvatarHtml,
  triggerBackendQrDownload,
} from '../utils/ui.js';

export async function renderAdminQrManagementPage() {
  document.title = 'QR Code Management — SRI SWAMY INTERNATIONAL SCHOOL';
  const admin = await requireAdminSession();
  if (!admin) return;

  const app = document.getElementById('app');
  let searchQ = '';
  let statusFilter = 'All';
  let previewStudentId = null;
  let cardLayout = 'portrait'; // 'portrait' | 'landscape'
  let recordsCache = [];

  function openQrModal(student, title = 'Student QR Code') {
    openModal(`
      <header class="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant">
        <div>
          <h2 class="font-title text-title-lg text-on-surface">${escapeHtml(title)}</h2>
          <p class="font-body text-body-sm text-on-surface-variant">Identifies only this individual student via secure random token.</p>
        </div>
        <button type="button" data-modal-close aria-label="Close dialog" class="w-8 h-8 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center">
          <span class="material-symbols-outlined text-[20px]">close</span>
        </button>
      </header>
      <div class="py-5 flex flex-col items-center text-center gap-3">
        <div class="flex items-center gap-3">
          ${studentAvatarHtml(student.profile_photo, student.full_name, 'w-12 h-12')}
          <div class="text-left">
            <p class="font-title text-title-md text-on-surface">${escapeHtml(student.full_name)}</p>
            <p class="font-mono text-mono-md text-primary">${escapeHtml(student.register_number)}</p>
          </div>
        </div>
        <div class="p-4 rounded-md bg-surface-container-low border border-outline-variant">
          ${renderBackendQrImg(student.qr, 160, 'Generated Student QR Code')}
        </div>
        <p class="font-mono text-mono-sm text-on-surface-variant">QR Ref: ${escapeHtml(student.qr?.qr_reference || '—')}</p>
        <p class="font-mono text-mono-sm text-primary break-all">${escapeHtml(student.qr?.access_path || '')}</p>
      </div>
      <footer class="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-outline-variant">
        <div class="flex items-center gap-2">
          <button type="button" id="qr-modal-regen-btn" class="px-3 py-2 rounded-DEFAULT border border-outline-variant text-warning font-label text-label-md hover:bg-warning-container/40">Regenerate</button>
          ${student.qr?.qr_status === 'Active' ? `<button type="button" id="qr-modal-revoke-btn" class="px-3 py-2 rounded-DEFAULT border border-outline-variant text-error font-label text-label-md hover:bg-error-container/40">Revoke</button>` : ''}
        </div>
        <div class="flex items-center gap-2">
          <button type="button" id="qr-modal-download-btn" class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Download QR</button>
          <button type="button" id="qr-modal-print-btn" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">Print QR</button>
        </div>
      </footer>
    `);

    document.getElementById('qr-modal-download-btn')?.addEventListener('click', () => triggerBackendQrDownload(student));
    document.getElementById('qr-modal-print-btn')?.addEventListener('click', () => openPrintQrModal(student));
    document.getElementById('qr-modal-regen-btn')?.addEventListener('click', async () => {
      try {
        const res = await api.qr.regenerate(student.id);
        showToast(res.message, 'success');
        closeModal();
        await loadAndRender();
        openQrModal(res.student, 'Replacement QR Code Generated');
      } catch (err) {
        showToast(err.message || 'Failed to regenerate QR.', 'error');
      }
    });
    document.getElementById('qr-modal-revoke-btn')?.addEventListener('click', async () => {
      try {
        await api.qr.revoke(student.qr.id);
        showToast('QR code revoked.', 'warning');
        closeModal();
        await loadAndRender();
      } catch (err) {
        showToast(err.message || 'Failed to revoke QR.', 'error');
      }
    });
  }

  function renderCardMarkup(student, orientation) {
    if (!student) return '';
    const clsName = student.class_name || student.year || '';
    const admOrReg = student.admission_number || student.register_number;
    if (orientation === 'landscape') {
      return `
        <div class="flex flex-col gap-4">
          <!-- Landscape Front -->
          <div class="border border-outline-variant rounded-md overflow-hidden bg-surface-container-lowest shadow-sm">
            <div class="bg-primary text-on-primary px-4 py-2 flex items-center justify-between gap-2">
              <span class="font-headline text-label-sm truncate">SRI SWAMY INTERNATIONAL SCHOOL • STUDENT ID</span>
              <span class="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">school</span>
            </div>
            <div class="p-4 flex items-center gap-4">
              ${studentAvatarHtml(student.profile_photo, student.full_name, 'w-16 h-16', 'border border-outline-variant shrink-0')}
              <div class="text-left min-w-0 flex-1">
                <p class="font-title text-title-md text-on-surface truncate">${escapeHtml(student.full_name)}</p>
                <p class="font-mono text-mono-sm text-primary">${escapeHtml(admOrReg)}</p>
                <p class="font-body text-body-sm text-on-surface-variant mt-0.5">${escapeHtml(clsName)} • ${escapeHtml(student.section || '')}</p>
                <p class="font-mono text-mono-sm text-outline mt-0.5">${escapeHtml(student.academic_year || student.batch || '')}</p>
              </div>
            </div>
          </div>
          <!-- Landscape Back -->
          <div class="border border-outline-variant rounded-md overflow-hidden bg-surface-container-lowest shadow-sm p-4 flex items-center justify-between gap-4">
            <div class="text-left space-y-1 flex-1">
              <p class="font-label text-label-sm text-on-surface">Emergency: ${escapeHtml(student.guardian_contact || '+91 98450 11223')}</p>
              ${student.class_teacher ? `<p class="font-body text-body-sm text-on-surface-variant">Class Teacher: ${escapeHtml(student.class_teacher)}</p>` : ''}
              <p class="font-body text-body-sm text-outline">Scan QR to view verified read-only profile. Return lost card to SRI SWAMY INTERNATIONAL SCHOOL Office.</p>
            </div>
            <div class="shrink-0">
              ${renderBackendQrImg(student.qr, 84, 'Student ID QR Code')}
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div class="border border-outline-variant rounded-md overflow-hidden bg-surface-container-lowest shadow-sm">
          <div class="bg-primary text-on-primary px-3 py-2.5 flex items-center justify-between gap-1.5">
            <span class="font-headline text-[11px] leading-tight truncate">SRI SWAMY INTERNATIONAL SCHOOL</span>
            <span class="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">school</span>
          </div>
          <div class="p-4 flex flex-col items-center text-center gap-2">
            ${studentAvatarHtml(student.profile_photo, student.full_name, 'w-14 h-14', 'border border-outline-variant')}
            <p class="font-title text-title-md text-on-surface">${escapeHtml(student.full_name)}</p>
            <p class="font-mono text-mono-sm text-primary">${escapeHtml(admOrReg)}</p>
            <p class="font-body text-body-sm text-on-surface-variant">${escapeHtml(clsName)} • ${escapeHtml(student.section || '')}</p>
            <p class="font-mono text-mono-sm text-outline">${escapeHtml(student.academic_year || student.batch || '')}</p>
          </div>
        </div>

        <div class="border border-outline-variant rounded-md overflow-hidden bg-surface-container-lowest shadow-sm p-4 flex flex-col items-center justify-between text-center gap-2">
          ${renderBackendQrImg(student.qr, 88, 'Student ID QR Code')}
          <div class="text-left w-full border-t border-outline-variant pt-2 space-y-0.5">
            <p class="font-label text-label-sm text-on-surface">Emergency: ${escapeHtml(student.guardian_contact || '+91 98450 11223')}</p>
            ${student.class_teacher ? `<p class="font-body text-body-sm text-on-surface-variant">Teacher: ${escapeHtml(student.class_teacher)}</p>` : ''}
            <p class="font-body text-body-sm text-outline">One Scan. Complete Student Information.</p>
          </div>
        </div>
      </div>
    `;
  }

  function openIdCardPrintModal(student) {
    openModal(`
      <header class="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant no-print">
        <div>
          <h2 class="font-title text-title-lg text-on-surface">Student ID Card Print Preview</h2>
          <p class="font-body text-body-sm text-on-surface-variant">Front &amp; Back • ${cardLayout === 'landscape' ? 'Landscape' : 'Portrait'} Layout for ${escapeHtml(student.full_name)}</p>
        </div>
        <button type="button" data-modal-close aria-label="Close dialog" class="w-8 h-8 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center">
          <span class="material-symbols-outlined text-[20px]">close</span>
        </button>
      </header>
      <div class="py-5">
        ${renderCardMarkup(student, cardLayout)}
      </div>
      <footer class="flex items-center justify-end gap-3 pt-4 border-t border-outline-variant no-print">
        <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Close</button>
        <button type="button" id="print-card-confirm-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">
          <span class="material-symbols-outlined text-[18px]">print</span>
          <span>Print Card</span>
        </button>
      </footer>
    `, { maxWidthClass: 'max-w-lg', printFriendly: true });

    document.getElementById('print-card-confirm-btn')?.addEventListener('click', () => window.print());
  }

  app.innerHTML = renderAdminShell('/admin/qr-management', loadingSkeletonHtml('Loading QR registry...'));
  bindAdminShellEvents();

  async function loadAndRender() {
    try {
      const res = await api.qr.list({ q: searchQ, status: statusFilter });
      const sum = res.summary;
      recordsCache = res.records || [];
      const previewStudent = recordsCache.find((r) => r.id === previewStudentId) || recordsCache[0];
      if (previewStudent) previewStudentId = previewStudent.id;

      const rowsHtml = recordsCache.map((st) => {
        let badgeHtml = '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">Active</span>';
        if (st.qr_registry_status === 'Pending') {
          badgeHtml = '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">Pending</span>';
        } else if (st.qr_registry_status === 'Regenerated') {
          badgeHtml = '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">Regenerated</span>';
        } else if (st.qr_registry_status === 'Revoked') {
          badgeHtml = '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm">Revoked</span>';
        }

        const actionsHtml = (st.qr_registry_status === 'Pending' || st.qr_registry_status === 'Revoked')
          ? `<button type="button" data-generate-qr="${st.id}" class="text-primary font-label text-label-md hover:underline">Generate</button>`
          : `<button type="button" data-view-qr="${st.id}" class="text-primary font-label text-label-md hover:underline">View QR</button>
             <button type="button" data-print-qr="${st.id}" class="text-on-surface-variant font-label text-label-md hover:text-on-surface">Print</button>`;

        return `
          <tr class="hover:bg-surface-container-low/50 cursor-pointer ${previewStudent?.id === st.id ? 'bg-surface-container-low/40' : ''}" data-select-preview="${st.id}">
            <td class="px-4 py-3.5 flex items-center gap-3">
              ${studentAvatarHtml(st.profile_photo, st.full_name, 'w-8 h-8')}
              <span class="font-body text-body-md text-on-surface">${escapeHtml(st.full_name)}</span>
            </td>
            <td class="px-4 py-3.5 font-mono text-mono-md text-on-surface-variant">${escapeHtml(st.register_number)}</td>
            <td class="px-4 py-3.5">${badgeHtml}</td>
            <td class="px-4 py-3.5 font-body text-body-sm text-on-surface-variant">${escapeHtml(st.qr?.generated_date || '—')}</td>
            <td class="px-4 py-3.5 text-right space-x-2 whitespace-nowrap">${actionsHtml}</td>
          </tr>
        `;
      }).join('');

      const content = `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="font-headline text-headline-lg text-on-surface">QR Code Management</h1>
            <p class="font-body text-body-md text-on-surface-variant mt-0.5">Generate, download, regenerate, revoke, and print unique student ID card QR codes.</p>
          </div>
          <button type="button" id="btn-generate-qr-batch" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg shadow-sm hover:bg-primary-container transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">qr_code_2</span>
            <span>Generate QR Batch</span>
          </button>
        </div>

        <!-- 4 QR Summary Cards -->
        <section class="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          <article class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm">
            <p class="font-label text-label-md text-on-surface-variant">Total Students</p>
            <p class="font-headline text-headline-lg text-on-surface tabular-nums mt-1">${sum.total_students}</p>
          </article>
          <article class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm">
            <p class="font-label text-label-md text-on-surface-variant">QR Codes Generated</p>
            <p class="font-headline text-headline-lg text-success tabular-nums mt-1">${sum.generated}</p>
          </article>
          <article class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm">
            <p class="font-label text-label-md text-on-surface-variant">QR Codes Pending</p>
            <p class="font-headline text-headline-lg text-warning tabular-nums mt-1">${sum.pending}</p>
          </article>
          <article class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm">
            <p class="font-label text-label-md text-on-surface-variant">QR Revoked</p>
            <p class="font-headline text-headline-lg text-secondary tabular-nums mt-1">${sum.revoked}</p>
          </article>
        </section>

        <!-- Search & Filter -->
        <section class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-sm flex flex-wrap gap-3">
          <div class="flex-1 min-w-[220px] relative flex items-center">
            <span class="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none">search</span>
            <input id="qr-search-input" type="search" value="${escapeHtml(searchQ)}" placeholder="Search student name or admission/ID..." class="w-full rounded-DEFAULT border border-outline-variant pl-9 pr-3 py-2 font-body text-body-md">
          </div>
          <select id="qr-status-filter" aria-label="Filter QR status" class="rounded-DEFAULT border border-outline-variant px-3 py-2 font-body text-body-md">
            ${['All', 'Active', 'Pending', 'Regenerated', 'Revoked'].map((st) => `<option ${statusFilter === st ? 'selected' : ''}>${st}</option>`).join('')}
          </select>
        </section>

        <!-- Student QR Table + Printable ID Card Preview -->
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
          <section class="xl:col-span-7 bg-surface-container-lowest border border-outline-variant rounded-md overflow-hidden shadow-sm">
            <div class="p-4 border-b border-outline-variant flex items-center justify-between gap-4">
              <h2 class="font-title text-title-lg text-on-surface">Student QR Registry</h2>
              <span class="font-body text-body-sm text-on-surface-variant">Showing ${recordsCache.length} record(s)</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead class="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Student</th>
                    <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Register No.</th>
                    <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">QR Status</th>
                    <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant">Generated Date</th>
                    <th scope="col" class="px-4 py-3 font-label text-label-md text-on-surface-variant text-right">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant">
                  ${rowsHtml || '<tr><td colspan="5" class="px-4 py-6 text-center text-on-surface-variant">No QR records found.</td></tr>'}
                </tbody>
              </table>
            </div>
          </section>

          <section class="xl:col-span-5 bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm flex flex-col gap-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="font-title text-title-lg text-on-surface">ID Card Print Preview</h2>
                <p class="font-body text-body-sm text-on-surface-variant">Front &amp; Back • ${cardLayout === 'landscape' ? 'Landscape' : 'Portrait'} Layout</p>
              </div>
              <div class="flex items-center gap-2">
                <div class="inline-flex bg-surface-container-low p-0.5 rounded-DEFAULT border border-outline-variant">
                  <button type="button" id="layout-portrait-btn" class="px-2.5 py-1 rounded-sm font-label text-label-sm ${cardLayout === 'portrait' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}">Portrait</button>
                  <button type="button" id="layout-landscape-btn" class="px-2.5 py-1 rounded-sm font-label text-label-sm ${cardLayout === 'landscape' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}">Landscape</button>
                </div>
                <button type="button" id="btn-print-id-card" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-md hover:bg-secondary-container">
                  <span class="material-symbols-outlined text-[16px]" aria-hidden="true">print</span>
                  <span>Print Card</span>
                </button>
              </div>
            </div>

            ${previewStudent ? renderCardMarkup(previewStudent, cardLayout) : '<p class="text-on-surface-variant">Select a student to preview ID card.</p>'}
          </section>
        </div>
      `;

      app.innerHTML = renderAdminShell('/admin/qr-management', content);
      bindAdminShellEvents();

      document.getElementById('qr-search-input')?.addEventListener('input', (e) => {
        searchQ = e.target.value;
        clearTimeout(window.__qrSearchTimer);
        window.__qrSearchTimer = setTimeout(loadAndRender, 200);
      });
      document.getElementById('qr-status-filter')?.addEventListener('change', (e) => {
        statusFilter = e.target.value;
        loadAndRender();
      });
      document.getElementById('layout-portrait-btn')?.addEventListener('click', () => {
        cardLayout = 'portrait';
        loadAndRender();
      });
      document.getElementById('layout-landscape-btn')?.addEventListener('click', () => {
        cardLayout = 'landscape';
        loadAndRender();
      });

      document.getElementById('btn-generate-qr-batch')?.addEventListener('click', () => {
        openModal(`
          <header class="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant">
            <div>
              <h2 class="font-title text-title-lg text-on-surface">Generate QR Batch</h2>
              <p class="font-body text-body-sm text-on-surface-variant">Issue unique QR tokens for students without an active QR code.</p>
            </div>
            <button type="button" data-modal-close aria-label="Close dialog" class="w-8 h-8 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center">
              <span class="material-symbols-outlined text-[20px]">close</span>
            </button>
          </header>
          <div class="py-4">
            <p class="font-body text-body-md text-on-surface-variant">
              ${sum.pending > 0
                ? `Generate unique cryptographic QR codes for <span class="font-label text-on-surface">${sum.pending} pending student(s)</span>?`
                : 'All active students already have valid QR codes. Confirm to run verification.'}
            </p>
          </div>
          <footer class="flex items-center justify-end gap-3 pt-4 border-t border-outline-variant">
            <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Cancel</button>
            <button type="button" id="confirm-batch-qr-btn" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">Confirm Batch Generate</button>
          </footer>
        `);

        document.getElementById('confirm-batch-qr-btn')?.addEventListener('click', async () => {
          try {
            const res = await api.qr.batch();
            closeModal();
            showToast(res.message, 'success');
            await loadAndRender();
          } catch (err) {
            showToast(err.message || 'Batch generation failed.', 'error');
          }
        });
      });

      document.querySelectorAll('[data-view-qr]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const st = recordsCache.find((r) => String(r.id) === btn.dataset.viewQr);
          if (st) {
            previewStudentId = st.id;
            openQrModal(st, 'Student QR Code Preview');
          }
        });
      });

      document.querySelectorAll('[data-generate-qr]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          try {
            const res = await api.qr.generate(btn.dataset.generateQr);
            previewStudentId = res.student.id;
            showToast(res.message, 'success');
            await loadAndRender();
            openQrModal(res.student, 'Unique QR Code Generated');
          } catch (err) {
            showToast(err.message || 'Failed to generate QR.', 'error');
          }
        });
      });

      document.querySelectorAll('[data-print-qr]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const st = recordsCache.find((r) => String(r.id) === btn.dataset.printQr);
          if (st) openPrintQrModal(st);
        });
      });

      document.querySelectorAll('[data-select-preview]').forEach((row) => {
        row.addEventListener('click', () => {
          previewStudentId = Number(row.dataset.selectPreview);
          loadAndRender();
        });
      });

      document.getElementById('btn-print-id-card')?.addEventListener('click', () => {
        if (previewStudent) openIdCardPrintModal(previewStudent);
      });
    } catch (err) {
      app.innerHTML = renderAdminShell('/admin/qr-management', `<p class="text-error">${escapeHtml(err.message)}</p>`);
      bindAdminShellEvents();
    }
  }

  loadAndRender();
}
