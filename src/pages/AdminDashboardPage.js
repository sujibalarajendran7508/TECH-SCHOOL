// Admin Dashboard Page (/admin/dashboard) connected to live SQLAlchemy KPIs, charts, and audit logs
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { api, requireAdminSession } from '../utils/api.js';
import { escapeHtml, loadingSkeletonHtml } from '../utils/ui.js';

export async function renderAdminDashboardPage() {
  document.title = 'Admin Dashboard — SRI SWAMY INTERNATIONAL SCHOOL';
  const admin = await requireAdminSession();
  if (!admin) return;

  const app = document.getElementById('app');
  app.innerHTML = renderAdminShell('/admin/dashboard', loadingSkeletonHtml('Loading live school dashboard analytics...'));
  bindAdminShellEvents();

  try {
    const data = await api.admin.dashboard();
    const k = data.kpis;
    const overview = data.attendance_overview || [];
    const sections = data.section_distribution || [];
    const classes = data.class_distribution || [];
    const perf = data.academic_performance || [];
    const recentResults = data.recent_exam_results || [];
    const activity = data.recent_activity || [];
    const announcements = data.recent_announcements || [];

    const barColors = ['bg-primary', 'bg-primary', 'bg-tertiary', 'bg-primary/70', 'bg-primary'];
    const barsHtml = overview.map((item, idx) => `
      <div class="flex flex-col items-center gap-2 h-full justify-end">
        <span class="font-mono text-mono-sm text-on-surface-variant tabular-nums">${item.percentage}%</span>
        <div class="w-full max-w-[44px] ${barColors[idx % barColors.length]} rounded-t-DEFAULT" style="height: ${Math.max(6, item.percentage)}%;"></div>
        <span class="font-label text-label-sm text-on-surface-variant">${escapeHtml(item.label)}</span>
      </div>
    `).join('');

    const secColors = [
      { text: 'text-primary', bar: 'bg-primary' },
      { text: 'text-secondary', bar: 'bg-secondary' },
      { text: 'text-tertiary', bar: 'bg-tertiary' },
      { text: 'text-on-surface-variant', bar: 'bg-info' },
    ];
    const sectionsHtml = sections.map((s, idx) => {
      const c = secColors[idx % secColors.length];
      return `
        <div>
          <div class="flex justify-between font-label text-label-md mb-1">
            <span>${escapeHtml(s.section)}</span>
            <span class="tabular-nums ${c.text}">${s.count} (${s.percentage}%)</span>
          </div>
          <div class="w-full h-2.5 bg-surface-container rounded-full overflow-hidden">
            <div class="h-full ${c.bar} rounded-full" style="width: ${Math.max(8, s.percentage)}%;"></div>
          </div>
        </div>
      `;
    }).join('');

    const perfHtml = perf.map((p) => {
      const barCls = p.average_pct >= 85 ? 'bg-success' : (p.average_pct >= 70 ? 'bg-primary' : 'bg-warning');
      return `
        <div>
          <div class="flex justify-between font-label text-label-md mb-1">
            <span class="text-on-surface">${escapeHtml(p.subject)}</span>
            <span class="font-mono text-mono-md text-primary tabular-nums">${p.average_pct}%</span>
          </div>
          <div class="w-full h-2.5 bg-surface-container rounded-full overflow-hidden">
            <div class="h-full ${barCls} rounded-full" style="width: ${Math.max(6, Math.min(100, p.average_pct))}%;"></div>
          </div>
        </div>
      `;
    }).join('');

    const recentResultsHtml = recentResults.map((r) => {
      const badgeCls = r.result_status === 'Needs Improvement'
        ? 'bg-warning-container text-on-warning-container'
        : 'bg-success-container text-on-success-container';
      return `
        <li class="py-2.5 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="font-label text-label-md text-on-surface truncate">${escapeHtml(r.student_name)} <span class="text-on-surface-variant font-body">(${escapeHtml(r.class_name)} • ${escapeHtml(r.subject_name)})</span></p>
            <p class="font-body text-body-sm text-on-surface-variant">${escapeHtml(r.exam_name)} • ${r.obtained_marks}/${r.maximum_marks} (${r.percentage}%)</p>
          </div>
          <span class="px-2.5 py-0.5 rounded-full ${badgeCls} font-label text-label-sm shrink-0">${escapeHtml(r.grade)}</span>
        </li>
      `;
    }).join('');

    const activityHtml = activity.map((act) => {
      let icon = 'history';
      let badgeCls = 'bg-secondary-container text-on-secondary-container';
      let href = '/admin/dashboard';
      if (act.module === 'QR') {
        icon = 'qr_code_2';
        badgeCls = 'bg-success-container text-on-success-container';
        href = '/admin/qr-management';
      } else if (act.module === 'Attendance') {
        icon = 'fact_check';
        badgeCls = 'bg-info-container text-on-info-container';
        href = '/admin/attendance';
      } else if (act.module === 'Marks') {
        icon = 'grading';
        badgeCls = 'bg-secondary-container text-on-secondary-container';
        href = '/admin/marks';
      } else if (act.module === 'Students') {
        icon = 'groups';
        badgeCls = 'bg-tertiary-container text-on-tertiary-container';
        href = '/admin/students';
      }
      return `
        <li>
          <a href="${href}" class="py-3 flex items-center justify-between gap-4 hover:bg-surface-container-low/50 rounded-DEFAULT px-2 -mx-2 transition-colors duration-state-change">
            <div class="flex items-center gap-3">
              <span class="w-8 h-8 rounded-full ${badgeCls} flex items-center justify-center shrink-0">
                <span class="material-symbols-outlined text-[18px]">${icon}</span>
              </span>
              <div>
                <p class="font-body text-body-md text-on-surface">${escapeHtml(act.details || act.action)}</p>
                <p class="font-body text-body-sm text-on-surface-variant">By ${escapeHtml(act.admin_name)}</p>
              </div>
            </div>
            <span class="font-mono text-mono-sm text-on-surface-variant shrink-0">${escapeHtml(act.time_display)}</span>
          </a>
        </li>
      `;
    }).join('');

    const content = `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-headline text-headline-lg text-on-surface">School Overview Dashboard</h1>
          <p class="font-body text-body-md text-on-surface-variant mt-0.5">SRI SWAMY INTERNATIONAL SCHOOL • Live Central Database Overview</p>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <a href="/admin/qr-management" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-surface-container-lowest border border-outline-variant text-primary font-label text-label-lg hover:bg-secondary-container transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">qr_code_2</span>
            <span>Manage QR Codes</span>
          </a>
          <a href="/admin/students/add" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg shadow-sm hover:bg-primary-container transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">person_add</span>
            <span>Add Student</span>
          </a>
        </div>
      </div>

      <!-- 6 Live School Database KPI Cards -->
      <section aria-label="Key metrics" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
        <a href="/admin/students" class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm flex items-start justify-between hover:border-primary/50 transition-colors duration-state-change">
          <div>
            <p class="font-label text-label-md text-on-surface-variant">Total Students</p>
            <p class="font-headline text-headline-lg text-on-surface tabular-nums mt-1">${k.total_students}</p>
            <p class="font-body text-body-sm text-success mt-1">Central school registry</p>
          </div>
          <span class="w-10 h-10 rounded-DEFAULT bg-secondary-container text-primary flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">groups</span>
          </span>
        </a>

        <a href="/admin/students" class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm flex items-start justify-between hover:border-primary/50 transition-colors duration-state-change">
          <div>
            <p class="font-label text-label-md text-on-surface-variant">Active Students</p>
            <p class="font-headline text-headline-lg text-on-surface tabular-nums mt-1">${k.active_students}</p>
            <p class="font-body text-body-sm text-on-surface-variant mt-1">Currently enrolled</p>
          </div>
          <span class="w-10 h-10 rounded-DEFAULT bg-success-container text-on-success-container flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">how_to_reg</span>
          </span>
        </a>

        <a href="/admin/attendance" class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm flex items-start justify-between hover:border-primary/50 transition-colors duration-state-change">
          <div>
            <p class="font-label text-label-md text-on-surface-variant">Today's Attendance</p>
            <p class="font-headline text-headline-lg text-tertiary tabular-nums mt-1">${k.todays_attendance_pct}%</p>
            <p class="font-body text-body-sm text-on-surface-variant mt-1">Present ${k.present_today ?? 0} • Absent ${k.absent_today ?? 0} • Late ${k.late_today ?? 0}</p>
          </div>
          <span class="w-10 h-10 rounded-DEFAULT bg-tertiary-container text-on-tertiary-container flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">fact_check</span>
          </span>
        </a>

        <a href="/admin/attendance" class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm flex items-start justify-between hover:border-primary/50 transition-colors duration-state-change">
          <div>
            <p class="font-label text-label-md text-on-surface-variant">Average Attendance</p>
            <p class="font-headline text-headline-lg text-on-surface tabular-nums mt-1">${k.average_attendance_pct}%</p>
            <p class="font-body text-body-sm text-on-surface-variant mt-0.5">School target: 75%</p>
          </div>
          <span class="w-10 h-10 rounded-DEFAULT bg-info-container text-on-info-container flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">monitoring</span>
          </span>
        </a>

        <a href="/admin/marks" class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm flex items-start justify-between hover:border-primary/50 transition-colors duration-state-change">
          <div>
            <p class="font-label text-label-md text-on-surface-variant">Pending Homework</p>
            <p class="font-headline text-headline-lg text-warning tabular-nums mt-1">${k.pending_assignments}</p>
            <p class="font-body text-body-sm text-on-surface-variant mt-0.5">Pending student tasks</p>
          </div>
          <span class="w-10 h-10 rounded-DEFAULT bg-warning-container text-on-warning-container flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">assignment_late</span>
          </span>
        </a>

        <a href="/admin/students" class="bg-surface-container-lowest border border-outline-variant rounded-md p-5 shadow-sm flex items-start justify-between hover:border-primary/50 transition-colors duration-state-change">
          <div>
            <p class="font-label text-label-md text-on-surface-variant">Active School Classes</p>
            <p class="font-headline text-headline-lg text-on-surface tabular-nums mt-1">${k.total_classes ?? classes.length}</p>
            <p class="font-body text-body-sm text-on-surface-variant mt-0.5">Classes with active students</p>
          </div>
          <span class="w-10 h-10 rounded-DEFAULT bg-secondary-container text-secondary flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">school</span>
          </span>
        </a>
      </section>

      <!-- Charts Row -->
      <section class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <div class="lg:col-span-7 bg-surface-container-lowest border border-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="font-title text-title-lg text-on-surface">Attendance Overview</h2>
              <p class="font-body text-body-sm text-on-surface-variant">Recent 5-day scan-verified attendance rate</p>
            </div>
            <a href="/admin/reports" class="font-mono text-mono-md text-primary bg-secondary-container px-2.5 py-1 rounded-DEFAULT hover:underline">Avg ${k.average_attendance_pct}%</a>
          </div>
          <div class="grid grid-cols-5 gap-4 items-end h-44 pt-4 border-b border-outline-variant pb-2">
            ${barsHtml}
          </div>
        </div>

        <div class="lg:col-span-5 bg-surface-container-lowest border border-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <div>
            <h2 class="font-title text-title-lg text-on-surface">Section-Wise Distribution</h2>
            <p class="font-body text-body-sm text-on-surface-variant">Active students grouped by section</p>
          </div>
          <div class="flex flex-col gap-3.5">
            ${sectionsHtml || '<p class="text-on-surface-variant">No section data.</p>'}
          </div>
        </div>
      </section>

      <!-- Subject Averages & Recent Examination Results -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <section class="lg:col-span-5 bg-surface-container-lowest border border-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="font-title text-title-lg text-on-surface">Subject-Wise Exam Average</h2>
              <p class="font-body text-body-sm text-on-surface-variant">Mean percentage across recorded school exams</p>
            </div>
            <a href="/admin/marks" class="font-label text-label-sm text-primary hover:underline">Manage Exams</a>
          </div>
          <div class="flex flex-col gap-3.5">${perfHtml || '<p class="text-on-surface-variant">No examination marks entered yet.</p>'}</div>
        </section>

        <section class="lg:col-span-7 bg-surface-container-lowest border border-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="font-title text-title-lg text-on-surface">Recent Examination Results</h2>
              <p class="font-body text-body-sm text-on-surface-variant">Latest evaluated student exam entries</p>
            </div>
            <a href="/admin/marks" class="font-label text-label-sm text-primary hover:underline">View All Marks</a>
          </div>
          <ul class="divide-y divide-outline-variant">
            ${recentResultsHtml || '<li class="py-3 text-on-surface-variant">No recent exam results entered.</li>'}
          </ul>
        </section>
      </div>

      <!-- Class-wise Count, Activity & Announcements -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <section class="lg:col-span-4 bg-surface-container-lowest border border-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="font-title text-title-lg text-on-surface">Class-Wise Student Count</h2>
              <p class="font-body text-body-sm text-on-surface-variant">Active enrollment by school class</p>
            </div>
            <a href="/admin/students" class="font-label text-label-sm text-primary hover:underline">Roster</a>
          </div>
          <div class="grid grid-cols-2 gap-3">
            ${classes.map((c) => `
              <div class="bg-surface-container-low border border-outline-variant/60 rounded-DEFAULT p-3 flex items-center justify-between">
                <span class="font-label text-label-md text-on-surface">${escapeHtml(c.class_name)}</span>
                <span class="font-headline text-title-md text-primary tabular-nums">${c.count}</span>
              </div>
            `).join('') || '<p class="text-on-surface-variant col-span-2">No active students.</p>'}
          </div>
        </section>

        <section class="lg:col-span-4 bg-surface-container-lowest border border-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <h2 class="font-title text-title-lg text-on-surface">Recent Activity</h2>
          <ul class="divide-y divide-outline-variant">
            ${activityHtml || '<li class="py-3 text-on-surface-variant">No recent activity logged.</li>'}
          </ul>
        </section>

        <section class="lg:col-span-4 bg-surface-container-lowest border border-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="font-title text-title-lg text-on-surface">Announcements</h2>
              <p class="font-body text-body-sm text-on-surface-variant">Published school notices</p>
            </div>
            <a href="/admin/announcements" class="font-label text-label-sm text-primary hover:underline">Manage</a>
          </div>
          <ul class="divide-y divide-outline-variant">
            ${announcements.map((a) => `
              <li class="py-2.5 flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <p class="font-label text-label-md text-on-surface truncate">${escapeHtml(a.title)}</p>
                  <p class="font-body text-body-sm text-on-surface-variant">${escapeHtml(a.target_class || 'All Classes')} • ${escapeHtml(a.target_section || 'All Sections')}</p>
                </div>
                <span class="font-mono text-mono-sm text-on-surface-variant shrink-0">${escapeHtml(a.published_date_display || '')}</span>
              </li>
            `).join('') || '<li class="py-3 text-on-surface-variant">No published announcements.</li>'}
          </ul>
        </section>
      </div>
    `;

    app.innerHTML = renderAdminShell('/admin/dashboard', content);
    bindAdminShellEvents();
  } catch (err) {
    app.innerHTML = renderAdminShell('/admin/dashboard', `<p class="text-error">${escapeHtml(err.message)}</p>`);
    bindAdminShellEvents();
  }
}
