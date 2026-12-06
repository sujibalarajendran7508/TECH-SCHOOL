// Shared Student Portal (Read-Only) layout shell — polished responsive header, drawer & 64px mobile bottom nav

const STUDENT_NAV_ITEMS = [
  { path: '/student/scan', label: 'QR Scan', shortLabel: 'Scan', icon: 'qr_code_scanner' },
  { path: '/student/profile', label: 'Student Profile', shortLabel: 'Profile', icon: 'person' },
  { path: '/student/attendance', label: 'Attendance', shortLabel: 'Attend', icon: 'fact_check' },
  { path: '/student/academics', label: 'Exam Results', shortLabel: 'Exams', icon: 'analytics' },
  { path: '/student/assignments', label: 'Homework & Tasks', shortLabel: 'Homework', icon: 'assignment' },
  { path: '/student/announcements', label: 'Announcements', shortLabel: 'Notices', icon: 'campaign' },
];

export function renderStudentShell(activePath, contentHtml, { mainClass = 'flex-1 max-w-7xl mx-auto w-full px-gutter-md lg:px-gutter-xl py-gutter-lg lg:py-gutter-xl pb-24 lg:pb-gutter-xl flex flex-col gap-gutter-lg page-enter' } = {}) {
  const desktopNav = STUDENT_NAV_ITEMS.map((item) => {
    const isActive = activePath === item.path;
    const cls = isActive
      ? 'font-label text-label-lg text-primary border-b-2 border-primary py-1.5 whitespace-nowrap'
      : 'font-label text-label-lg text-on-surface-variant hover:text-on-surface py-1.5 border-b-2 border-transparent transition-colors duration-state-change whitespace-nowrap';
    return `<a href="${item.path}" class="${cls}" ${isActive ? 'aria-current="page"' : ''}>${item.label}</a>`;
  }).join('');

  const mobileDrawerLinks = STUDENT_NAV_ITEMS.map((item) => {
    const isActive = activePath === item.path;
    const cls = isActive
      ? 'flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-DEFAULT bg-secondary-container text-on-secondary-container font-label text-label-lg'
      : 'flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface font-label text-label-lg transition-colors duration-state-change';
    return `
      <a href="${item.path}" class="${cls}" ${isActive ? 'aria-current="page"' : ''}>
        <span class="material-symbols-outlined text-[20px]" ${isActive ? 'style="font-variation-settings: \'FILL\' 1;"' : ''} aria-hidden="true">${item.icon}</span>
        <span>${item.label}</span>
      </a>
    `;
  }).join('');

  const bottomNavItems = STUDENT_NAV_ITEMS.map((item) => {
    const isActive = activePath === item.path;
    const cls = isActive
      ? 'relative flex-1 min-w-0 h-full flex flex-col items-center justify-center gap-0.5 text-primary font-label text-[10px] sm:text-label-sm'
      : 'relative flex-1 min-w-0 h-full flex flex-col items-center justify-center gap-0.5 text-on-surface-variant hover:text-on-surface font-label text-[10px] sm:text-label-sm transition-colors duration-state-change';
    return `
      <a href="${item.path}" class="${cls}" ${isActive ? 'aria-current="page"' : ''}>
        ${isActive ? '<span class="absolute top-0 inset-x-3 h-0.5 bg-primary rounded-full" aria-hidden="true"></span>' : ''}
        <span class="material-symbols-outlined text-[20px]" ${isActive ? 'style="font-variation-settings: \'FILL\' 1;"' : ''} aria-hidden="true">${item.icon}</span>
        <span class="truncate max-w-full px-0.5 leading-tight">${item.shortLabel}</span>
      </a>
    `;
  }).join('');

  return `
    <div class="min-h-screen flex flex-col bg-surface text-on-surface font-body">
      <!-- Web Application Student Portal Header -->
      <header class="sticky top-0 z-30 bg-surface-container-lowest/95 backdrop-blur-sm border-b border-outline-variant">
        <div class="max-w-7xl mx-auto px-gutter-md lg:px-gutter-xl h-16 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 shrink-0">
            <button type="button" id="student-mobile-menu-btn" aria-label="Open Student Portal menu" aria-expanded="false" class="lg:hidden w-10 h-10 rounded-DEFAULT border border-outline-variant text-on-surface flex items-center justify-center hover:bg-surface-container-low transition-colors duration-state-change">
              <span class="material-symbols-outlined text-[20px]">menu</span>
            </button>
            <a href="/" class="flex items-center gap-3 shrink-0">
              <span class="w-9 h-9 rounded-DEFAULT bg-primary text-on-primary flex items-center justify-center shadow-sm">
                <span class="material-symbols-outlined text-[20px]" aria-hidden="true">qr_code_2</span>
              </span>
              <div class="flex flex-col min-w-0">
                <span class="font-headline text-title-sm sm:text-title-md text-on-surface leading-tight truncate max-w-[200px] sm:max-w-xs" title="SRI SWAMY INTERNATIONAL SCHOOL">SRI SWAMY INTERNATIONAL SCHOOL</span>
                <span class="font-label text-label-sm text-primary leading-none mt-0.5">Student Portal</span>
              </div>
            </a>
          </div>

          <nav aria-label="Student portal navigation" class="hidden lg:flex items-center gap-5">
            ${desktopNav}
          </nav>

          <span data-component-id="badge-status" data-component-type="badge" data-component-variant="status" role="status" class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm shrink-0">
            <span class="material-symbols-outlined text-[14px]" aria-hidden="true">visibility</span>
            <span class="hidden sm:inline" data-design-text-token="label-sm">Read-Only Access</span>
            <span class="sm:hidden">View Only</span>
          </span>
        </div>

        <!-- Mobile Slide-Down Navigation -->
        <nav id="student-mobile-drawer" aria-label="Mobile student portal navigation" class="hidden lg:hidden border-t border-outline-variant bg-surface-container-lowest px-gutter-md py-3 flex flex-col gap-1 shadow-md">
          ${mobileDrawerLinks}
          <a href="/" class="flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] mt-1 border-t border-outline-variant text-primary font-label text-label-md hover:bg-surface-container-low rounded-DEFAULT">
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">home</span>
            <span>Back to Home</span>
          </a>
        </nav>
      </header>

      <main class="${mainClass}">
        ${contentHtml}
      </main>

      <!-- Mobile Bottom Navigation (64px) -->
      <nav aria-label="Mobile bottom navigation" class="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-surface-container-lowest border-t border-outline-variant flex items-center px-1 shadow-sm">
        ${bottomNavItems}
      </nav>
    </div>
  `;
}

export function bindStudentShellEvents() {
  const btn = document.getElementById('student-mobile-menu-btn');
  const drawer = document.getElementById('student-mobile-drawer');
  if (btn && drawer) {
    const closeDrawer = () => {
      drawer.classList.add('hidden');
      btn.setAttribute('aria-expanded', 'false');
      const icon = btn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = 'menu';
    };
    btn.addEventListener('click', () => {
      const isHidden = drawer.classList.contains('hidden');
      drawer.classList.toggle('hidden');
      btn.setAttribute('aria-expanded', String(isHidden));
      const icon = btn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = isHidden ? 'close' : 'menu';
    });
    drawer.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeDrawer));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !drawer.classList.contains('hidden')) closeDrawer();
    }, { once: true });
  }
}
