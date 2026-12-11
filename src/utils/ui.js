// Shared UI utilities: HTML escaping, Toasts, Modals, Avatar fallback, Real QR image & Print helpers

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, type = 'success') {
  const region = document.getElementById('toast-region');
  if (!region) return;

  const iconMap = {
    success: { icon: 'check_circle', cls: 'text-success' },
    error: { icon: 'cancel', cls: 'text-error' },
    warning: { icon: 'warning', cls: 'text-warning' },
    info: { icon: 'info', cls: 'text-info' },
  };
  const meta = iconMap[type] || iconMap.info;

  const toast = document.createElement('div');
  toast.setAttribute('role', 'status');
  toast.className = 'pointer-events-auto bg-surface-container-lowest border border-outline-variant rounded-md p-4 shadow-lg flex items-center justify-between gap-3 transition-all duration-surface-enter';
  toast.innerHTML = `
    <div class="flex items-center gap-3 min-w-0">
      <span class="material-symbols-outlined ${meta.cls} text-[22px] shrink-0" aria-hidden="true">${meta.icon}</span>
      <span class="font-label text-label-md text-on-surface">${escapeHtml(message)}</span>
    </div>
    <button type="button" aria-label="Dismiss notification" class="w-7 h-7 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center shrink-0">
      <span class="material-symbols-outlined text-[16px]">close</span>
    </button>
  `;

  const closeBtn = toast.querySelector('button');
  const removeToast = () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    setTimeout(() => toast.remove(), 160);
  };
  closeBtn.addEventListener('click', removeToast);
  region.appendChild(toast);
  setTimeout(removeToast, 3600);
}

let activeKeydownHandler = null;

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  if (activeKeydownHandler) {
    document.removeEventListener('keydown', activeKeydownHandler);
    activeKeydownHandler = null;
  }
}

export function openModal(innerHtml, { maxWidthClass = 'max-w-md', printFriendly = false } = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return null;
  closeModal();

  root.innerHTML = `
    <div id="modal-backdrop" class="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-4 ${printFriendly ? 'print-only-modal' : ''}" role="dialog" aria-modal="true">
      <div class="w-full ${maxWidthClass} rounded-lg bg-surface-container-lowest border border-outline-variant p-6 shadow-lg ${printFriendly ? 'print-only-card' : ''}" data-modal-card>
        ${innerHtml}
      </div>
    </div>
  `;

  const backdrop = document.getElementById('modal-backdrop');
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });
  root.querySelectorAll('[data-modal-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal());
  });

  activeKeydownHandler = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', activeKeydownHandler);
  return root;
}

export function avatarInitials(name = 'Student') {
  return String(name)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'ST';
}

export function studentAvatarHtml(photoUrl, name, sizeClasses = 'w-9 h-9', extraClasses = '') {
  if (photoUrl) {
    return `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(name)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.style.display='none';this.nextElementSibling?.classList.remove('hidden');" class="${sizeClasses} rounded-full object-cover ${extraClasses}"><span class="hidden ${sizeClasses} rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm flex items-center justify-center shrink-0 ${extraClasses}">${escapeHtml(avatarInitials(name))}</span>`;
  }
  return `<span class="${sizeClasses} rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm flex items-center justify-center shrink-0 ${extraClasses}">${escapeHtml(avatarInitials(name))}</span>`;
}

// Canonical Stitch SVG for public Home hero preview; real student QRs use backend PNG via /api/qr/<id>/image
export function renderQrSvg(seedText = 'NPS-10A-042', size = 140, ariaLabel = 'Unique Student QR Code') {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-label="${escapeHtml(ariaLabel)}" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" fill="#FFFFFF"></rect>
      <path d="M2 2h9v9H2V2zm2 2v5h5V4H4zm2 2h1v1H6V6zM21 2h9v9h-9V2zm2 2v5h5V4h-5zm2 2h1v1h-1V6zM2 21h9v9H2v-9zm2 2v5h5v-5H4zm2 2h1v1H6v-1z" fill="#1A1B23"></path>
      <path d="M13 2h2v4h-2V2zm4 2h2v2h-2V4zm-4 4h4v2h-4V8zm6 0h2v4h-2V8zM2 13h4v2H2v-2zm6 0h3v3H8v-3zm5 1h4v2h-4v-2zm6-1h3v2h-3v-2zm5 0h6v2h-6v-2zM4 17h3v2H4v-2zm6 0h2v3h-2v-3zm4 1h5v2h-5v-2zm7 0h3v3h-3v-3zm5 1h4v2h-4v-2zM13 22h3v2h-3v-2zm5 0h2v4h-2v-4zm4 2h4v2h-4v-2zm6 0h2v6h-2v-6zm-15 2h3v4h-3v-4zm5 2h6v2h-6v-2z" fill="#1A1B23"></path>
    </svg>
  `;
}

export function renderBackendQrImg(qr, sizePx = 140, alt = 'Unique Student QR Code') {
  if (qr && qr.qr_image_url) {
    return `<img src="${escapeHtml(qr.qr_image_url)}" alt="${escapeHtml(alt)}" width="${sizePx}" height="${sizePx}" loading="lazy" decoding="async" class="block rounded-sm bg-white" style="width:${sizePx}px;height:${sizePx}px;object-fit:contain;">`;
  }
  return renderQrSvg('NPS-10A-042', sizePx, alt);
}

export function triggerBackendQrDownload(student) {
  if (!student || !student.qr || !student.qr.qr_image_url || student.qr.qr_status !== 'Active') {
    showToast('No active QR code exists for this student.', 'warning');
    return;
  }
  const a = document.createElement('a');
  a.href = `${student.qr.qr_image_url}?download=true`;
  a.download = `${student.register_number}-qr.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast(`Downloaded unique QR code for ${student.full_name} (${student.register_number}).`, 'success');
}

export function openPrintQrModal(student) {
  const qr = student?.qr;
  const qrRef = qr?.qr_reference || '—';
  const clsName = student?.class_name || student?.year || '—';
  openModal(`
    <header class="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant no-print">
      <div>
        <h2 class="font-title text-title-lg text-on-surface">Print Student QR Code</h2>
        <p class="font-body text-body-sm text-on-surface-variant">Official SRI SWAMY INTERNATIONAL SCHOOL ID QR Preview</p>
      </div>
      <button type="button" data-modal-close aria-label="Close dialog" class="w-8 h-8 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center">
        <span class="material-symbols-outlined text-[20px]">close</span>
      </button>
    </header>
    <div class="py-6 flex flex-col items-center text-center gap-3">
      <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm text-center">
        SRI SWAMY INTERNATIONAL SCHOOL
      </div>
      <h3 class="font-headline text-headline-md text-on-surface mt-1">${escapeHtml(student.full_name)}</h3>
      <p class="font-mono text-mono-md text-primary">${escapeHtml(student.admission_number || student.register_number)}</p>
      <p class="font-body text-body-sm text-on-surface-variant">${escapeHtml(clsName)} • ${escapeHtml(student.section || '')} • ${escapeHtml(student.academic_year || student.batch || '')}</p>
      <div class="p-4 rounded-md bg-surface-container-low border border-outline-variant mt-1">
        ${renderBackendQrImg(qr, 180, `${student.full_name} Printable QR`)}
      </div>
      <p class="font-mono text-mono-sm text-on-surface-variant">QR Ref: ${escapeHtml(qrRef)}</p>
    </div>
    <footer class="flex items-center justify-end gap-3 pt-4 border-t border-outline-variant no-print">
      <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Close</button>
      <button type="button" id="modal-print-qr-now" class="inline-flex items-center gap-2 px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">
        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
        <span>Print QR</span>
      </button>
    </footer>
  `, { maxWidthClass: 'max-w-md', printFriendly: true });

  document.getElementById('modal-print-qr-now')?.addEventListener('click', () => window.print());
}

export function loadingSkeletonHtml(title = 'Loading records...') {
  return `
    <div class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
      <p class="font-label text-label-md text-on-surface-variant">${escapeHtml(title)}</p>
      <div class="animate-pulse flex flex-col gap-3">
        <div class="h-5 bg-surface-container-high rounded-DEFAULT w-1/3"></div>
        <div class="h-10 bg-surface-container rounded-DEFAULT w-full"></div>
        <div class="h-10 bg-surface-container rounded-DEFAULT w-full"></div>
        <div class="h-10 bg-surface-container rounded-DEFAULT w-5/6"></div>
      </div>
    </div>
  `;
}
