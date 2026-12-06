// Shared Admin Portal layout shell — SaaS Sidebar, Breadcrumbs, Quick Search, Notifications & Profile Menu
import { navigate } from '../router.js';
import { api, sessionState } from '../utils/api.js';
import { escapeHtml, showToast } from '../utils/ui.js';

const ADMIN_NAV_ITEMS = [
  { path: '/admin/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { path: '/admin/students', label: 'Student Management', icon: 'groups', matchPrefix: '/admin/students' },
  { path: '/admin/qr-management', label: 'QR Management', icon: 'qr_code_2' },
  { path: '/admin/attendance', label: 'Attendance', icon: 'fact_check' },
  { path: '/admin/marks', label: 'Exams & Homework', icon: 'grading' },
  { path: '/admin/reports', label: 'Reports', icon: 'summarize' },
  { path: '/admin/settings', label: 'Settings', icon: 'settings' },
];

const DEFAULT_ADMIN_AVATAR = 'https://lh3.googleusercontent.com/aida/ALJJyrCWQKJt2Qb5ugJT0quIZlPJKNf23oq6o_6yuObWV65K5KUBgsf-BMJkuxBSKo5Piho-DM4YhfXVeHxWiucP4DMImyCQALfKX8fjDslzpB6sbFmoopPs_HhD0FPykXJwaUycuiHO79eKfkCcqTOBrJLBKZA5GDrDMaBO5au8t0tZaNVBkDOd8PMbu7SU-Wj7FxP7X8D8ITIxDNn6nkagIE3KL9cZrTgaSlZArL-N2HdRWhcdN5Uo';

function isNavActive(item, activePath) {
  if (item.matchPrefix) {
    return activePath === item.path || activePath.startsWith(item.matchPrefix + '/');
  }
  return activePath === item.path;
}

function getBreadcrumbTitle(activePath) {
  const item = ADMIN_NAV_ITEMS.find((i) => isNavActive(i, activePath));
  return item ? item.label : 'Dashboard';
}

function buildNavHtml(activePath) {
  return ADMIN_NAV_ITEMS.map((item) => {
    const active = isNavActive(item, activePath);
    const cls = active
      ? 'flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-DEFAULT bg-secondary-container text-on-secondary-container font-label text-label-lg border-l-4 border-primary'
      : 'flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface font-label text-label-lg transition-colors duration-state-change border-l-4 border-transparent';
    const iconStyle = active ? 'style="font-variation-settings: \'FILL\' 1;"' : '';
    return `
      <a href="${item.path}" class="${cls}" ${active ? 'aria-current="page"' : ''}>
        <span class="material-symbols-outlined text-[20px]" ${iconStyle} aria-hidden="true">${item.icon}</span>
        <span class="truncate">${item.label}</span>
      </a>
    `;
  }).join('');
}

export function renderAdminShell(activePath, contentHtml, { maxWidthClass = 'max-w-7xl', breadcrumbExtra = null } = {}) {
  const navHtml = buildNavHtml(activePath);
  const adminName = sessionState.admin?.full_name || 'Dr. Rajesh Menon';
  const adminRole = sessionState.admin?.role || 'School Principal';
  const currentSection = getBreadcrumbTitle(activePath);

  return `
    <div class="bg-surface text-on-surface font-body min-h-screen flex w-full">
      <!-- Persistent Admin Sidebar -->
      <aside class="hidden lg:flex w-64 shrink-0 min-h-screen bg-surface-container-lowest border-r border-outline-variant flex-col justify-between p-4 sticky top-0 h-screen">
        <div class="flex flex-col gap-6">
          <a href="/admin/dashboard" class="flex items-center gap-3 px-2 pt-1 rounded-DEFAULT hover:bg-surface-container-low py-1.5 transition-colors duration-state-change">
            <span class="w-9 h-9 rounded-DEFAULT bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-sm">
              <span class="material-symbols-outlined text-[20px]" aria-hidden="true">qr_code_2</span>
            </span>
            <div class="min-w-0">
              <p class="font-headline text-title-sm text-on-surface leading-tight truncate" title="SRI SWAMY INTERNATIONAL SCHOOL">SRI SWAMY INTERNATIONAL SCHOOL</p>
              <p class="font-label text-label-sm text-primary mt-0.5">Admin Portal</p>
            </div>
          </a>

          <nav aria-label="Admin navigation" class="flex flex-col gap-1">
            ${navHtml}
          </nav>
        </div>

        <div class="pt-4 border-t border-outline-variant">
          <a href="/admin/login" data-admin-logout class="flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-DEFAULT text-error hover:bg-error-container/50 font-label text-label-lg transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">logout</span>
            <span>Logout</span>
          </a>
        </div>
      </aside>

      <!-- Mobile Admin Sidebar Drawer -->
      <div id="admin-mobile-drawer-overlay" class="hidden lg:hidden fixed inset-0 z-40 bg-on-surface/40 backdrop-blur-[1px]">
        <aside class="w-64 h-full bg-surface-container-lowest border-r border-outline-variant flex flex-col justify-between p-4 shadow-lg">
          <div class="flex flex-col gap-6 overflow-y-auto">
            <div class="flex items-center justify-between gap-2 px-1 pt-1">
              <a href="/admin/dashboard" class="flex items-center gap-3 min-w-0">
                <span class="w-9 h-9 rounded-DEFAULT bg-primary text-on-primary flex items-center justify-center shrink-0">
                  <span class="material-symbols-outlined text-[20px]" aria-hidden="true">qr_code_2</span>
                </span>
                <div class="min-w-0">
                  <p class="font-headline text-title-sm text-on-surface leading-tight truncate" title="SRI SWAMY INTERNATIONAL SCHOOL">SRI SWAMY INTERNATIONAL SCHOOL</p>
                  <p class="font-label text-label-sm text-primary mt-0.5">Admin Portal</p>
                </div>
              </a>
              <button type="button" id="admin-mobile-close-btn" aria-label="Close Admin menu" class="w-9 h-9 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center">
                <span class="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <nav aria-label="Mobile admin navigation" class="flex flex-col gap-1">
              ${navHtml}
            </nav>
          </div>

          <div class="pt-4 border-t border-outline-variant">
            <a href="/admin/login" data-admin-logout class="flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-DEFAULT text-error hover:bg-error-container/50 font-label text-label-lg transition-colors duration-state-change">
              <span class="material-symbols-outlined text-[20px]" aria-hidden="true">logout</span>
              <span>Logout</span>
            </a>
          </div>
        </aside>
      </div>

      <!-- Main Workspace -->
      <div class="flex-1 flex flex-col min-w-0">
        <!-- Top Bar with Breadcrumbs, Quick Search, Notifications & Profile Menu -->
        <header class="sticky top-0 z-20 bg-surface-container-lowest/95 backdrop-blur-sm border-b border-outline-variant px-gutter-md lg:px-gutter-lg h-16 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <button type="button" id="admin-mobile-menu-btn" aria-label="Open Admin menu" class="lg:hidden w-10 h-10 rounded-DEFAULT border border-outline-variant text-on-surface flex items-center justify-center hover:bg-surface-container-low shrink-0">
              <span class="material-symbols-outlined text-[20px]">menu</span>
            </button>
            <nav aria-label="Breadcrumb" class="flex items-center gap-1.5 text-body-sm min-w-0">
              <a href="/admin/dashboard" class="hidden sm:inline font-label text-label-md text-on-surface-variant hover:text-primary whitespace-nowrap">Admin Portal</a>
              <span class="hidden sm:inline material-symbols-outlined text-[15px] text-outline" aria-hidden="true">chevron_right</span>
              <span class="font-label text-label-md text-on-surface truncate">${escapeHtml(currentSection)}</span>
              ${breadcrumbExtra ? `<span class="material-symbols-outlined text-[15px] text-outline" aria-hidden="true">chevron_right</span><span class="font-label text-label-md text-primary truncate">${escapeHtml(breadcrumbExtra)}</span>` : ''}
            </nav>
            <span class="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm shrink-0">
              <span class="material-symbols-outlined text-[14px]" aria-hidden="true">shield_person</span>
              Full Management Access
            </span>
          </div>

          <div class="flex items-center gap-2 sm:gap-3 relative shrink-0">
            <!-- Quick Student Search -->
            <form id="admin-quick-search-form" class="hidden md:flex items-center relative w-56 lg:w-64">
              <span class="material-symbols-outlined text-[17px] text-outline absolute left-3 pointer-events-none" aria-hidden="true">search</span>
              <input id="admin-quick-search-input" type="search" aria-label="Quick search students" placeholder="Quick find student..." class="w-full h-9 rounded-DEFAULT border border-outline-variant bg-surface pl-9 pr-3 font-body text-body-sm text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none">
            </form>

            <!-- Notifications Bell + Popover -->
            <div class="relative">
              <button type="button" id="admin-notif-btn" aria-label="Notifications" aria-expanded="false" class="relative w-10 h-10 rounded-DEFAULT hover:bg-surface-container-low flex items-center justify-center text-on-surface-variant transition-colors duration-state-change">
                <span class="material-symbols-outlined text-[22px]">notifications</span>
                <span id="admin-notif-dot" class="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-error ring-2 ring-surface-container-lowest"></span>
              </button>
              <div id="admin-notif-popover" class="hidden absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-surface-container-lowest border border-outline-variant rounded-md shadow-lg overflow-hidden z-30">
                <div class="px-4 py-3 border-b border-outline-variant flex items-center justify-between">
                  <span class="font-title text-title-md text-on-surface">Notifications</span>
                  <button type="button" id="admin-mark-read-btn" class="font-label text-label-sm text-primary hover:underline">Mark all read</button>
                </div>
                <div id="admin-notif-list" class="max-h-72 overflow-y-auto">
                  <p class="px-4 py-4 font-body text-body-sm text-on-surface-variant">Loading notifications...</p>
                </div>
              </div>
            </div>

            <!-- Admin Profile Dropdown -->
            <div class="relative pl-2 sm:pl-3 border-l border-outline-variant">
              <button type="button" id="admin-profile-btn" aria-expanded="false" class="flex items-center gap-2 rounded-DEFAULT hover:bg-surface-container-low px-1.5 sm:px-2 py-1 text-left transition-colors duration-state-change">
                <img src="${DEFAULT_ADMIN_AVATAR}" alt="Admin profile avatar" class="w-9 h-9 rounded-full object-cover border border-outline-variant">
                <div class="hidden sm:block">
                  <p class="font-label text-label-md text-on-surface leading-none">${escapeHtml(adminName)}</p>
                  <p class="font-body text-body-sm text-on-surface-variant leading-none mt-1 truncate max-w-[150px]">${escapeHtml(adminRole)}</p>
                </div>
                <span class="material-symbols-outlined text-[18px] text-on-surface-variant hidden sm:inline-block" aria-hidden="true">expand_more</span>
              </button>
              <div id="admin-profile-menu" class="hidden absolute right-0 mt-2 w-56 bg-surface-container-lowest border border-outline-variant rounded-md shadow-lg py-1.5 z-30">
                <a href="/admin/settings" class="flex items-center gap-2.5 px-4 py-2.5 font-body text-body-md text-on-surface hover:bg-surface-container-low">
                  <span class="material-symbols-outlined text-[18px] text-on-surface-variant">settings</span>
                  <span>Profile &amp; Settings</span>
                </a>
                <a href="/" class="flex items-center gap-2.5 px-4 py-2.5 font-body text-body-md text-on-surface hover:bg-surface-container-low">
                  <span class="material-symbols-outlined text-[18px] text-on-surface-variant">public</span>
                  <span>Public Home Page</span>
                </a>
                <a href="/student/scan" class="flex items-center gap-2.5 px-4 py-2.5 font-body text-body-md text-on-surface hover:bg-surface-container-low">
                  <span class="material-symbols-outlined text-[18px] text-on-surface-variant">qr_code_scanner</span>
                  <span>Student QR Access</span>
                </a>
                <div class="my-1 border-t border-outline-variant"></div>
                <a href="/admin/login" data-admin-logout class="flex items-center gap-2.5 px-4 py-2.5 font-label text-label-md text-error hover:bg-error-container/40">
                  <span class="material-symbols-outlined text-[18px]">logout</span>
                  <span>Logout</span>
                </a>
              </div>
            </div>
          </div>
        </header>

        <main class="flex-1 p-gutter-md lg:p-gutter-lg ${maxWidthClass} w-full mx-auto flex flex-col gap-gutter-lg page-enter">
          ${contentHtml}
        </main>
      </div>
    </div>
  `;
}

export function bindAdminShellEvents() {
  const mobileBtn = document.getElementById('admin-mobile-menu-btn');
  const mobileOverlay = document.getElementById('admin-mobile-drawer-overlay');
  const mobileClose = document.getElementById('admin-mobile-close-btn');

  if (mobileBtn && mobileOverlay) {
    mobileBtn.addEventListener('click', () => mobileOverlay.classList.remove('hidden'));
    mobileOverlay.addEventListener('click', (e) => {
      if (e.target === mobileOverlay) mobileOverlay.classList.add('hidden');
    });
    mobileOverlay.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => mobileOverlay.classList.add('hidden'));
    });
  }
  if (mobileClose && mobileOverlay) {
    mobileClose.addEventListener('click', () => mobileOverlay.classList.add('hidden'));
  }

  // Quick search jump to Student Management
  document.getElementById('admin-quick-search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('admin-quick-search-input')?.value.trim() || '';
    window.__pendingStudentSearch = q;
    navigate('/admin/students');
  });

  const notifBtn = document.getElementById('admin-notif-btn');
  const notifPopover = document.getElementById('admin-notif-popover');
  const profileBtn = document.getElementById('admin-profile-btn');
  const profileMenu = document.getElementById('admin-profile-menu');

  const closeDropdowns = () => {
    notifPopover?.classList.add('hidden');
    notifBtn?.setAttribute('aria-expanded', 'false');
    profileMenu?.classList.add('hidden');
    profileBtn?.setAttribute('aria-expanded', 'false');
  };

  if (notifBtn && notifPopover) {
    notifBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const willOpen = notifPopover.classList.contains('hidden');
      closeDropdowns();
      if (willOpen) {
        notifPopover.classList.remove('hidden');
        notifBtn.setAttribute('aria-expanded', 'true');
        const listEl = document.getElementById('admin-notif-list');
        try {
          const res = await api.admin.notifications();
          const items = res.notifications || [];
          if (!items.length) {
            listEl.innerHTML = '<p class="px-4 py-4 font-body text-body-sm text-on-surface-variant">No recent notifications.</p>';
          } else {
            listEl.innerHTML = items.map((n) => `
              <a href="${escapeHtml(n.link)}" class="block px-4 py-3 hover:bg-surface-container-low transition-colors duration-state-change border-b border-outline-variant last:border-b-0">
                <div class="flex items-start justify-between gap-2">
                  <p class="font-label text-label-md text-on-surface">${escapeHtml(n.title)}</p>
                  ${n.unread ? '<span class="w-2 h-2 rounded-full bg-primary mt-1.5 shrink-0"></span>' : ''}
                </div>
                <p class="font-body text-body-sm text-on-surface-variant mt-0.5">${escapeHtml(n.desc)}</p>
                <p class="font-mono text-mono-sm text-outline mt-1">${escapeHtml(n.time)}</p>
              </a>
            `).join('');
          }
        } catch {
          listEl.innerHTML = '<p class="px-4 py-4 font-body text-body-sm text-error">Unable to load notifications.</p>';
        }
      }
    });
  }

  if (profileBtn && profileMenu) {
    profileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = profileMenu.classList.contains('hidden');
      closeDropdowns();
      if (willOpen) {
        profileMenu.classList.remove('hidden');
        profileBtn.setAttribute('aria-expanded', 'true');
      }
    });
  }

  const markReadBtn = document.getElementById('admin-mark-read-btn');
  if (markReadBtn) {
    markReadBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('admin-notif-dot')?.remove();
      notifPopover?.querySelectorAll('.bg-primary.rounded-full').forEach((dot) => dot.remove());
      showToast('All notifications marked as read.', 'info');
    });
  }

  document.querySelectorAll('[data-admin-logout]').forEach((el) => {
    el.addEventListener('click', async (e) => {
      e.preventDefault();
      closeDropdowns();
      try {
        await api.auth.logout();
      } catch {
        // Ignore
      }
      showToast('Signed out of Admin Portal.', 'info');
      navigate('/admin/login');
    });
  });

  if (window.__adminDocClickHandler) {
    document.removeEventListener('click', window.__adminDocClickHandler);
  }
  const onDocClick = (e) => {
    if (!e.target.closest('#admin-notif-popover') && !e.target.closest('#admin-notif-btn') &&
        !e.target.closest('#admin-profile-menu') && !e.target.closest('#admin-profile-btn')) {
      closeDropdowns();
    }
  };
  window.__adminDocClickHandler = onDocClick;
  document.addEventListener('click', onDocClick);

  if (window.__adminEscHandler) {
    document.removeEventListener('keydown', window.__adminEscHandler);
  }
  const onEsc = (e) => {
    if (e.key === 'Escape') {
      closeDropdowns();
      mobileOverlay?.classList.add('hidden');
    }
  };
  window.__adminEscHandler = onEsc;
  document.addEventListener('keydown', onEsc);
}
