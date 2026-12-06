// Public Home Page (/, /about, /features, /how-it-works) — polished SaaS alignment, spacing, and visual hierarchy
import { renderQrSvg } from '../utils/ui.js';

const HERO_STUDENT_PHOTO = 'https://lh3.googleusercontent.com/aida/ALJJyrC170bdUtMUyTzbCmlqoaiqcxZt1BzltzPL1sWT7QEqSt2aqFbPB57spMoNBDGgCnxBKeQ4IwJmYWqVw7iOBzD7UR-AZkym_CjM5AvLTCBDNRaveIt0M82C4n9ssnM_fsKlvMf_R2ANuuMjUKbOqRawGUeLqt4SfsFwrtu3beccvPc9Rm9prkxf__-7rlTlgczhgspVfd4xZ04NJXgb0tGyqOpds1bIHl45wnDpt5Xmga9aviHMwsWE';

export function renderHomePage({ path }) {
  const app = document.getElementById('app');
  document.title = 'SRI SWAMY INTERNATIONAL SCHOOL — One Scan. Complete Student Information.';

  const navItems = [
    { href: '/', label: 'Home' },
    { href: '/about', label: 'About' },
    { href: '/features', label: 'Features' },
    { href: '/how-it-works', label: 'How It Works' },
    { href: '/student/scan', label: 'Student Access' },
  ];

  const desktopNavHtml = navItems.map((item) => {
    const active = path === item.href;
    const cls = active
      ? 'font-label text-label-lg text-primary border-b-2 border-primary py-1.5 whitespace-nowrap'
      : 'font-label text-label-lg text-on-surface-variant hover:text-on-surface py-1.5 border-b-2 border-transparent transition-colors duration-state-change whitespace-nowrap';
    return `<a href="${item.href}" class="${cls}" ${active ? 'aria-current="page"' : ''}>${item.label}</a>`;
  }).join('');

  const mobileNavHtml = navItems.map((item) => {
    const active = path === item.href;
    const cls = active
      ? 'px-3.5 py-2.5 min-h-[44px] flex items-center rounded-DEFAULT bg-secondary-container text-on-secondary-container font-label text-label-lg'
      : 'px-3.5 py-2.5 min-h-[44px] flex items-center rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface font-label text-label-lg transition-colors duration-state-change';
    return `<a href="${item.href}" class="${cls}">${item.label}</a>`;
  }).join('');

  const features = [
    {
      href: '/student/scan',
      icon: 'qr_code_2',
      iconCls: 'bg-secondary-container text-primary',
      title: 'Unique QR Identification',
      desc: 'Each student receives a single cryptographic QR reference printed on their physical ID card—never exposing raw personal data inside the QR payload.',
      cta: 'Open QR Scanner',
    },
    {
      href: '/student/attendance',
      icon: 'fact_check',
      iconCls: 'bg-tertiary-container text-on-tertiary-container',
      title: 'Smart Attendance',
      desc: 'Teachers and office staff scan student IDs by subject and date, preventing duplicate entries and flagging low-attendance thresholds automatically.',
      cta: 'View Attendance',
    },
    {
      href: '/student/academics',
      icon: 'analytics',
      iconCls: 'bg-secondary-container text-secondary',
      title: 'Examination & Marks',
      desc: 'Track Unit Test, Quarterly, Half-Yearly, and Annual examination marks, percentages, and school grades in one unified ledger.',
      cta: 'View Exam Results',
    },
    {
      href: '/student/profile',
      icon: 'badge',
      iconCls: 'bg-info-container text-on-info-container',
      title: 'Student Profiles',
      desc: 'Clean read-only dashboards give students and parents immediate access to verified profiles, attendance percentages, and school notices.',
      cta: 'View Student Profile',
    },
    {
      href: '/admin/dashboard',
      icon: 'manage_accounts',
      iconCls: 'bg-secondary-container text-primary',
      title: 'Admin Management',
      desc: 'Role-protected school office portal for student admissions, updating records, regenerating lost QR cards, and printing portrait or landscape ID cards.',
      cta: 'Open Admin Portal',
    },
    {
      href: '/admin/reports',
      icon: 'summarize',
      iconCls: 'bg-success-container text-on-success-container',
      title: 'Digital Reports',
      desc: 'Generate daily, weekly, monthly, class-wise, and section-wise attendance and examination reports ready for CSV export or printing.',
      cta: 'Open Reports',
    },
  ];

  const featuresHtml = features.map((f) => `
    <a href="${f.href}" class="h-full bg-surface border border-outline-variant rounded-md p-6 flex flex-col justify-between gap-4 hover:border-primary hover:bg-surface-container-lowest hover:shadow-sm transition-all duration-state-change group">
      <div class="flex flex-col gap-3">
        <span class="w-11 h-11 rounded-DEFAULT ${f.iconCls} flex items-center justify-center group-hover:scale-105 transition-transform duration-state-change">
          <span class="material-symbols-outlined text-[22px]" aria-hidden="true">${f.icon}</span>
        </span>
        <h3 class="font-title text-title-lg text-on-surface group-hover:text-primary transition-colors duration-state-change">${f.title}</h3>
        <p class="font-body text-body-md text-on-surface-variant">${f.desc}</p>
      </div>
      <span class="inline-flex items-center gap-1 font-label text-label-md text-primary pt-2 border-t border-outline-variant/60">
        <span>${f.cta}</span>
        <span class="material-symbols-outlined text-[16px] group-hover:translate-x-0.5 transition-transform duration-state-change" aria-hidden="true">arrow_forward</span>
      </span>
    </a>
  `).join('');

  app.innerHTML = `
    <div class="bg-surface text-on-surface font-body min-h-screen flex flex-col page-enter">
      <!-- Global Public Header -->
      <header class="sticky top-0 z-30 bg-surface-container-lowest/95 backdrop-blur-sm border-b border-outline-variant">
        <div class="max-w-7xl mx-auto px-gutter-md lg:px-gutter-lg xl:px-gutter-xl h-16 flex items-center justify-between gap-3 xl:gap-gutter-md">
          <div class="flex items-center gap-2.5 min-w-0 shrink">
            <button type="button" id="home-mobile-menu-btn" aria-label="Open navigation menu" aria-expanded="false" class="lg:hidden w-10 h-10 rounded-DEFAULT border border-outline-variant text-on-surface flex items-center justify-center hover:bg-surface-container-low shrink-0">
              <span class="material-symbols-outlined text-[20px]">menu</span>
            </button>
            <a href="/" class="flex items-center gap-2.5 min-w-0 shrink">
              <span class="w-10 h-10 rounded-DEFAULT bg-primary text-on-primary flex items-center justify-center shadow-sm shrink-0">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2"></rect>
                  <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2"></rect>
                  <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2"></rect>
                  <path d="M14 14h3v3h-3v-3zm4 4h3v3h-3v-3zm-4 3h3v-2m4-5h-2" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
                </svg>
              </span>
              <div class="flex flex-col min-w-0">
                <span class="font-headline text-title-sm sm:text-title-md lg:text-label-lg xl:text-title-md text-on-surface tracking-tight leading-tight truncate max-w-[185px] sm:max-w-[260px] lg:max-w-[220px] xl:max-w-[330px]" title="SRI SWAMY INTERNATIONAL SCHOOL">SRI SWAMY INTERNATIONAL SCHOOL</span>
                <span class="hidden sm:block font-body text-body-sm text-primary leading-none mt-1 truncate max-w-[240px] lg:max-w-[220px] xl:max-w-none">One Scan. Complete Student Information.</span>
              </div>
            </a>
          </div>

          <nav aria-label="Public navigation" class="hidden lg:flex items-center gap-3.5 xl:gap-6 shrink-0">
            ${desktopNavHtml}
          </nav>

          <div class="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <a href="/admin/login" data-component-id="button-secondary" data-component-type="button" data-component-variant="secondary" class="hidden sm:inline-flex qs-btn qs-btn-secondary whitespace-nowrap">
              <span>Admin Portal</span>
            </a>
            <a href="/student/scan" data-component-id="button-with-icon" data-component-type="button" data-component-variant="with-icon" class="qs-btn qs-btn-primary whitespace-nowrap">
              <span class="material-symbols-outlined text-[18px]" aria-hidden="true">qr_code_scanner</span>
              <span>Student Access</span>
            </a>
          </div>
        </div>

        <!-- Mobile Slide-Down Navigation -->
        <nav id="home-mobile-drawer" aria-label="Mobile public navigation" class="hidden lg:hidden border-t border-outline-variant bg-surface-container-lowest px-gutter-md py-3 flex flex-col gap-1 shadow-md">
          ${mobileNavHtml}
          <a href="/admin/login" class="px-3.5 py-2.5 min-h-[44px] flex items-center rounded-DEFAULT text-primary font-label text-label-lg hover:bg-secondary-container mt-1 border-t border-outline-variant">Admin Portal</a>
        </nav>
      </header>

      <main id="top" class="flex-1">
        <!-- Hero Section -->
        <section class="bg-surface border-b border-outline-variant py-10 lg:py-section">
          <div class="max-w-7xl mx-auto px-gutter-md lg:px-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            <div class="lg:col-span-6 flex flex-col gap-gutter-lg">
              <div class="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full bg-secondary-container text-on-secondary-container border border-outline-variant/60">
                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">verified_user</span>
                <span class="font-label text-label-md">One Scan. Complete Student Information.</span>
              </div>

              <h1 class="font-display text-display-lg-mobile lg:text-display-lg text-on-surface text-balance">
                SRI SWAMY INTERNATIONAL SCHOOL Smart Student System
              </h1>

              <p class="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
                Identify school students, manage daily attendance, track examination marks &amp; homework, and provide instant verified student information through one secure QR scan.
              </p>

              <div class="flex flex-wrap items-center gap-3.5 pt-1">
                <a href="/student/scan" class="qs-btn qs-btn-primary px-6 py-3">
                  <span class="material-symbols-outlined text-[20px]" aria-hidden="true">qr_code_scanner</span>
                  <span>Student Access</span>
                </a>
                <a href="/admin/login" class="qs-btn qs-btn-secondary px-6 py-3">
                  <span class="material-symbols-outlined text-[20px]" aria-hidden="true">admin_panel_settings</span>
                  <span>Admin Login</span>
                </a>
              </div>

              <div class="grid grid-cols-3 gap-4 pt-5 border-t border-outline-variant">
                <div>
                  <p class="font-headline text-headline-md text-primary tabular-nums">LKG–12</p>
                  <p class="font-body text-body-sm text-on-surface-variant">School Classes</p>
                </div>
                <div>
                  <p class="font-headline text-headline-md text-primary tabular-nums">100%</p>
                  <p class="font-body text-body-sm text-on-surface-variant">Read-Only Scans</p>
                </div>
                <div>
                  <p class="font-headline text-headline-md text-tertiary tabular-nums">&lt; 1.2s</p>
                  <p class="font-body text-body-sm text-on-surface-variant">Profile Lookup</p>
                </div>
              </div>
            </div>

            <!-- Hero Visual: Student ID Card -> QR Scanning -> Digital Student Profile -->
            <div class="lg:col-span-6 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center justify-center gap-4 lg:gap-5">
              <!-- Physical Student Identity Card -->
              <a href="/student/scan" class="w-full max-w-[290px] bg-surface-container-lowest border border-outline-variant rounded-lg shadow-md overflow-hidden hover:border-primary hover:shadow-lg transition-all duration-state-change block">
                <div class="bg-primary text-on-primary px-5 py-3.5 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <p class="font-headline text-label-md leading-tight tracking-wide truncate">SRI SWAMY INTERNATIONAL SCHOOL</p>
                    <p class="font-label text-[11px] opacity-90 mt-0.5">STUDENT IDENTITY CARD</p>
                  </div>
                  <span class="material-symbols-outlined text-[22px] shrink-0" aria-hidden="true">school</span>
                </div>
                <div class="p-5 flex flex-col items-center text-center gap-3">
                  <img src="${HERO_STUDENT_PHOTO}" alt="Student portrait of Ananya Krishnan" class="w-20 h-20 rounded-full object-cover border-2 border-secondary-container">
                  <div>
                    <h2 class="font-title text-title-lg text-on-surface">Ananya Krishnan</h2>
                    <p class="font-mono text-mono-md text-primary mt-0.5">SSIS-10A-042</p>
                    <p class="font-body text-body-sm text-on-surface-variant mt-1">Class 10 • Section A</p>
                  </div>
                  <div class="w-full pt-3 border-t border-outline-variant flex items-center justify-between gap-3">
                    <div class="text-left">
                      <p class="font-label text-label-sm text-on-surface-variant">QR REFERENCE</p>
                      <p class="font-mono text-mono-sm text-on-surface">SSIS-QR-9042</p>
                      <p class="font-body text-body-sm text-tertiary mt-1">Scan to verify</p>
                    </div>
                    <div class="p-2 rounded-DEFAULT bg-surface-container-low border border-outline-variant relative">
                      ${renderQrSvg('SSIS-10A-042', 64, 'Unique Student QR Code')}
                    </div>
                  </div>
                </div>
              </a>

              <!-- Scan Connector: ID Card -> QR Scan -> Profile -->
              <div class="flex flex-col items-center gap-1.5 text-primary shrink-0">
                <span class="w-10 h-10 rounded-full bg-secondary-container border border-outline-variant flex items-center justify-center">
                  <span class="material-symbols-outlined text-[22px] rotate-90 sm:rotate-0 lg:rotate-90 xl:rotate-0" aria-hidden="true">arrow_forward</span>
                </span>
                <span class="font-label text-label-sm bg-secondary-container text-on-secondary-container px-2.5 py-0.5 rounded-full whitespace-nowrap">QR Scan</span>
              </div>

              <!-- Digital Profile Preview Card -->
              <a href="/student/profile" class="w-full max-w-[270px] bg-surface-container-lowest border border-outline-variant rounded-lg shadow-md p-5 flex flex-col gap-4 hover:border-primary hover:shadow-lg transition-all duration-state-change block">
                <div class="flex items-center justify-between">
                  <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                    <span class="material-symbols-outlined text-[14px]" aria-hidden="true">check_circle</span>
                    Verified
                  </span>
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">
                    <span class="material-symbols-outlined text-[13px]" aria-hidden="true">visibility</span>
                    Read-Only
                  </span>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div class="bg-surface-container-low rounded-DEFAULT p-3">
                    <p class="font-label text-label-sm text-on-surface-variant">Attendance</p>
                    <p class="font-headline text-title-lg text-success tabular-nums mt-0.5">87.4%</p>
                  </div>
                  <div class="bg-surface-container-low rounded-DEFAULT p-3">
                    <p class="font-label text-label-sm text-on-surface-variant">Exam Avg</p>
                    <p class="font-headline text-title-lg text-primary tabular-nums mt-0.5">84.6%</p>
                  </div>
                </div>
                <div class="space-y-2 text-left pt-1 border-t border-outline-variant/60">
                  <div class="flex items-center justify-between text-body-sm">
                    <span class="text-on-surface-variant">Academic Year</span>
                    <span class="font-label text-on-surface">2026–27</span>
                  </div>
                  <div class="flex items-center justify-between text-body-sm">
                    <span class="text-on-surface-variant">Homework</span>
                    <span class="font-label text-on-surface tabular-nums">14 / 15 Done</span>
                  </div>
                </div>
              </a>
            </div>
          </div>
        </section>

        <!-- About & Features Section -->
        <section id="features" class="py-section bg-surface-container-lowest border-b border-outline-variant scroll-mt-16">
          <div id="about" class="scroll-mt-24 max-w-7xl mx-auto px-gutter-md lg:px-gutter-xl">
            <div class="max-w-2xl mb-gutter-xl">
              <span class="font-label text-label-md text-primary uppercase tracking-wider">Platform Capabilities</span>
              <h2 class="font-headline text-headline-lg text-on-surface mt-1">Built for SRI SWAMY INTERNATIONAL SCHOOL</h2>
              <p class="font-body text-body-lg text-on-surface-variant mt-2">
                Every student record lives in one central database—managed by authorized school administrators and instantly viewable via ID card scan.
              </p>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
              ${featuresHtml}
            </div>
          </div>
        </section>

        <!-- How It Works -->
        <section id="how-it-works" class="py-section bg-surface border-b border-outline-variant scroll-mt-16">
          <div class="max-w-7xl mx-auto px-gutter-md lg:px-gutter-xl">
            <div class="max-w-2xl mb-gutter-xl">
              <span class="font-label text-label-md text-primary uppercase tracking-wider">Workflow</span>
              <h2 class="font-headline text-headline-lg text-on-surface mt-1">How It Works</h2>
              <p class="font-body text-body-lg text-on-surface-variant mt-2">Four structured steps from student admission to instant read-only verification.</p>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
              <div class="bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex flex-col gap-3 shadow-sm">
                <div class="flex items-center justify-between gap-2">
                  <span class="w-9 h-9 rounded-full bg-primary text-on-primary font-label text-label-lg flex items-center justify-center tabular-nums shrink-0">1</span>
                  <span class="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">person_add</span>
                </div>
                <h3 class="font-title text-title-lg text-on-surface">Student Admission</h3>
                <p class="font-body text-body-md text-on-surface-variant">School office enters class, section, guardian, and academic details into the central student database.</p>
              </div>

              <div class="bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex flex-col gap-3 shadow-sm">
                <div class="flex items-center justify-between gap-2">
                  <span class="w-9 h-9 rounded-full bg-primary text-on-primary font-label text-label-lg flex items-center justify-center tabular-nums shrink-0">2</span>
                  <span class="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">qr_code_2</span>
                </div>
                <h3 class="font-title text-title-lg text-on-surface">Unique QR Generation</h3>
                <p class="font-body text-body-md text-on-surface-variant">System issues a unique cryptographic QR token linked to the student and prints it onto their school ID card.</p>
              </div>

              <div class="bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex flex-col gap-3 shadow-sm">
                <div class="flex items-center justify-between gap-2">
                  <span class="w-9 h-9 rounded-full bg-primary text-on-primary font-label text-label-lg flex items-center justify-center tabular-nums shrink-0">3</span>
                  <span class="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">qr_code_scanner</span>
                </div>
                <h3 class="font-title text-title-lg text-on-surface">QR Scanning</h3>
                <p class="font-body text-body-md text-on-surface-variant">Students, parents, or staff scan the ID card QR code using any smartphone camera or admin scanner.</p>
              </div>

              <div class="bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex flex-col gap-3 shadow-sm">
                <div class="flex items-center justify-between gap-2">
                  <span class="w-9 h-9 rounded-full bg-tertiary text-on-tertiary font-label text-label-lg flex items-center justify-center tabular-nums shrink-0">4</span>
                  <span class="material-symbols-outlined text-[20px] text-tertiary" aria-hidden="true">visibility</span>
                </div>
                <h3 class="font-title text-title-lg text-on-surface">Student Information Access</h3>
                <p class="font-body text-body-md text-on-surface-variant">Verified student profile, attendance, exam marks, homework, and school notices open in strict read-only mode.</p>
              </div>
            </div>
          </div>
        </section>

        <!-- Security & Access Control Section -->
        <section id="security" class="py-section bg-surface-container-lowest scroll-mt-16">
          <div class="max-w-7xl mx-auto px-gutter-md lg:px-gutter-xl">
            <div class="bg-surface-container-low border border-outline-variant rounded-lg p-gutter-lg lg:p-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
              <div class="lg:col-span-5 flex flex-col gap-3">
                <span class="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-surface-container-lowest border border-outline-variant font-label text-label-sm text-primary">
                  <span class="material-symbols-outlined text-[14px]" aria-hidden="true">verified_user</span>
                  Security Architecture
                </span>
                <h2 class="font-headline text-headline-lg text-on-surface">Strict Dual-Portal Separation</h2>
                <p class="font-body text-body-md text-on-surface-variant">
                  Student data is managed exclusively by authorized school administrators. Anyone scanning a QR code receives read-only visibility and can never edit, add, or delete records.
                </p>
              </div>
              <div class="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 flex items-start gap-3">
                  <span class="material-symbols-outlined text-primary text-[22px] shrink-0" aria-hidden="true">admin_panel_settings</span>
                  <div>
                    <h3 class="font-title text-title-md text-on-surface">Admin-Controlled Data</h3>
                    <p class="font-body text-body-sm text-on-surface-variant mt-0.5">Only authenticated school office staff can create, update, or archive records.</p>
                  </div>
                </div>
                <div class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 flex items-start gap-3">
                  <span class="material-symbols-outlined text-tertiary text-[22px] shrink-0" aria-hidden="true">visibility</span>
                  <div>
                    <h3 class="font-title text-title-md text-on-surface">Read-Only Student Access</h3>
                    <p class="font-body text-body-sm text-on-surface-variant mt-0.5">Enforced on both backend REST APIs and the Student Portal UI.</p>
                  </div>
                </div>
                <div class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 flex items-start gap-3">
                  <span class="material-symbols-outlined text-secondary text-[22px] shrink-0" aria-hidden="true">lock</span>
                  <div>
                    <h3 class="font-title text-title-md text-on-surface">Secure Authentication</h3>
                    <p class="font-body text-body-sm text-on-surface-variant mt-0.5">Session-protected admin portal with password hashing, CSRF, and audit logs.</p>
                  </div>
                </div>
                <div class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 flex items-start gap-3">
                  <span class="material-symbols-outlined text-info text-[22px] shrink-0" aria-hidden="true">database</span>
                  <div>
                    <h3 class="font-title text-title-md text-on-surface">Centralised Records</h3>
                    <p class="font-body text-body-sm text-on-surface-variant mt-0.5">Attendance, exam marks, homework, and ID status sync from one source of truth.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <!-- Footer -->
      <footer class="bg-surface-container-low border-t border-outline-variant py-gutter-xl">
        <div class="max-w-7xl mx-auto px-gutter-md lg:px-gutter-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div class="flex items-center gap-3">
            <span class="w-9 h-9 rounded-DEFAULT bg-primary text-on-primary flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined text-[20px]" aria-hidden="true">qr_code_2</span>
            </span>
            <div>
              <p class="font-headline text-title-md text-on-surface leading-none">SRI SWAMY INTERNATIONAL SCHOOL</p>
              <p class="font-body text-body-sm text-on-surface-variant mt-1">One Scan. Complete Student Information. • Smart School Management System</p>
            </div>
          </div>
          <nav aria-label="Footer navigation" class="flex flex-wrap items-center gap-x-6 gap-y-2 font-label text-label-md text-on-surface-variant">
            <a href="/" class="hover:text-primary transition-colors duration-state-change">Home</a>
            <a href="/features" class="hover:text-primary transition-colors duration-state-change">Features</a>
            <a href="/how-it-works" class="hover:text-primary transition-colors duration-state-change">How It Works</a>
            <a href="/student/scan" class="hover:text-primary transition-colors duration-state-change">Student Portal</a>
            <a href="/admin/login" class="hover:text-primary transition-colors duration-state-change">Admin Portal</a>
            <a href="#security" class="hover:text-primary transition-colors duration-state-change">Privacy &amp; Security</a>
            <span class="font-mono text-mono-sm text-on-surface-variant">office@sriswamyschool.edu</span>
          </nav>
        </div>
      </footer>
    </div>
  `;

  const menuBtn = document.getElementById('home-mobile-menu-btn');
  const drawer = document.getElementById('home-mobile-drawer');
  if (menuBtn && drawer) {
    const closeDrawer = () => {
      drawer.classList.add('hidden');
      menuBtn.setAttribute('aria-expanded', 'false');
      const icon = menuBtn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = 'menu';
    };
    menuBtn.addEventListener('click', () => {
      const opening = drawer.classList.contains('hidden');
      drawer.classList.toggle('hidden');
      menuBtn.setAttribute('aria-expanded', String(opening));
      const icon = menuBtn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = opening ? 'close' : 'menu';
    });
    drawer.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeDrawer));
  }

  requestAnimationFrame(() => {
    if (path === '/about') {
      document.getElementById('about')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (path === '/features') {
      document.getElementById('features')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (path === '/how-it-works') {
      document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  });
}
