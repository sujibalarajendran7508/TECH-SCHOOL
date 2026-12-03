// Admin Profile & Settings Page (/admin/settings) connected to Flask Settings & Auth APIs
import { bindAdminShellEvents, renderAdminShell } from '../components/AdminLayout.js';
import { navigate } from '../router.js';
import { api, requireAdminSession, sessionState } from '../utils/api.js';
import { closeModal, escapeHtml, loadingSkeletonHtml, openModal, showToast } from '../utils/ui.js';

const ADMIN_AVATAR = 'https://lh3.googleusercontent.com/aida/ALJJyrCWQKJt2Qb5ugJT0quIZlPJKNf23oq6o_6yuObWV65K5KUBgsf-BMJkuxBSKo5Piho-DM4YhfXVeHxWiucP4DMImyCQALfKX8fjDslzpB6sbFmoopPs_HhD0FPykXJwaUycuiHO79eKfkCcqTOBrJLBKZA5GDrDMaBO5au8t0tZaNVBkDOd8PMbu7SU-Wj7FxP7X8D8ITIxDNn6nkagIE3KL9cZrTgaSlZArL-N2HdRWhcdN5Uo';

export async function renderAdminSettingsPage() {
  document.title = 'Admin Profile & Settings — QR Smart Student';
  const adminSession = await requireAdminSession();
  if (!adminSession) return;

  const app = document.getElementById('app');
  app.innerHTML = renderAdminShell('/admin/settings', loadingSkeletonHtml('Loading administrator settings...'), { maxWidthClass: 'max-w-5xl' });
  bindAdminShellEvents();

  try {
    const res = await api.settings.get();
    const admin = res.admin;
    const sys = res.system;

    const content = `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-headline text-headline-lg text-on-surface">Admin Profile &amp; Settings</h1>
          <p class="font-body text-body-md text-on-surface-variant mt-0.5">Manage your administrator profile, security preferences, and system notifications.</p>
        </div>
        <div class="flex items-center gap-3">
          <button type="button" id="btn-save-settings" class="px-5 py-2.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg shadow-sm hover:bg-primary-container transition-colors duration-state-change">Save Settings</button>
        </div>
      </div>

      <!-- Profile Section -->
      <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
        <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Administrator Profile</h2>
        <div class="flex flex-col sm:flex-row sm:items-center gap-4">
          <img src="${ADMIN_AVATAR}" alt="${escapeHtml(admin.full_name)}" class="w-16 h-16 rounded-full object-cover border border-outline-variant">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
            <label class="flex flex-col gap-1">
              <span class="font-label text-label-sm text-on-surface-variant">Full Name</span>
              <input id="set-admin-name" type="text" value="${escapeHtml(admin.full_name)}" class="rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-body text-body-md text-on-surface">
            </label>
            <div>
              <p class="font-label text-label-sm text-on-surface-variant">Email</p>
              <p class="font-body text-body-md text-on-surface mt-1.5">${escapeHtml(admin.email)}</p>
            </div>
            <div>
              <p class="font-label text-label-sm text-on-surface-variant">Role</p>
              <p class="font-label text-label-md text-primary mt-1.5">${escapeHtml(admin.role)}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- Security & System Settings -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
        <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
          <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">Security</h2>
          <label class="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <div>
              <p class="font-label text-label-md text-on-surface">Two-Factor Authentication</p>
              <p class="font-body text-body-sm text-on-surface-variant">Require verification code on new sign-ins</p>
            </div>
            <input id="set-2fa" type="checkbox" ${admin.two_factor_enabled ? 'checked' : ''} class="rounded-sm border-outline-variant text-primary focus:ring-primary">
          </label>
          <label class="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <div>
              <p class="font-label text-label-md text-on-surface">Require Student PIN on QR Scan</p>
              <p class="font-body text-body-sm text-on-surface-variant">Optional extra PIN check before showing student records</p>
            </div>
            <input id="set-student-pin" type="checkbox" ${sys.require_student_pin ? 'checked' : ''} class="rounded-sm border-outline-variant text-primary focus:ring-primary">
          </label>
          <div class="pt-2 border-t border-outline-variant">
            <p class="font-label text-label-md text-on-surface mb-1">Last Login</p>
            <p class="font-mono text-mono-sm text-on-surface-variant">${escapeHtml(admin.last_login || 'Current session')}</p>
          </div>
          <div class="flex flex-wrap items-center gap-3 pt-1">
            <button type="button" id="btn-change-password" class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-md hover:bg-secondary-container">Change Password</button>
            <button type="button" id="btn-settings-logout" class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-error font-label text-label-md hover:bg-error-container/50">Logout</button>
          </div>
        </section>

        <section class="bg-surface-container-lowest border border-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-4">
          <h2 class="font-title text-title-lg text-on-surface pb-2 border-b border-outline-variant">System &amp; Notifications</h2>
          <label class="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <div>
              <p class="font-label text-label-md text-on-surface">Low Attendance Alerts</p>
              <p class="font-body text-body-sm text-on-surface-variant">Notify when a student drops below threshold</p>
            </div>
            <input id="set-low-att" type="checkbox" ${admin.low_attendance_alerts ? 'checked' : ''} class="rounded-sm border-outline-variant text-primary focus:ring-primary">
          </label>
          <label class="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <div>
              <p class="font-label text-label-md text-on-surface">QR Regeneration Logs</p>
              <p class="font-body text-body-sm text-on-surface-variant">Alert principal when ID QR is reissued</p>
            </div>
            <input id="set-qr-logs" type="checkbox" ${admin.qr_regeneration_logs ? 'checked' : ''} class="rounded-sm border-outline-variant text-primary focus:ring-primary">
          </label>
          <label class="flex items-center justify-between gap-4 pt-2 border-t border-outline-variant">
            <div>
              <p class="font-label text-label-md text-on-surface">Low Attendance Threshold (%)</p>
              <p class="font-body text-body-sm text-on-surface-variant">Minimum attendance percentage required</p>
            </div>
            <input id="set-threshold" type="number" min="1" max="100" value="${sys.low_attendance_threshold}" class="w-20 rounded-DEFAULT border border-outline-variant px-3 py-1.5 font-mono text-mono-md text-right">
          </label>
        </section>
      </div>
    `;

    app.innerHTML = renderAdminShell('/admin/settings', content, { maxWidthClass: 'max-w-5xl' });
    bindAdminShellEvents();

    document.getElementById('btn-save-settings')?.addEventListener('click', async () => {
      const fullName = document.getElementById('set-admin-name')?.value.trim();
      if (!fullName) {
        showToast('Administrator name cannot be empty.', 'error');
        return;
      }
      try {
        const up = await api.settings.update({
          full_name: fullName,
          two_factor_enabled: Boolean(document.getElementById('set-2fa')?.checked),
          low_attendance_alerts: Boolean(document.getElementById('set-low-att')?.checked),
          qr_regeneration_logs: Boolean(document.getElementById('set-qr-logs')?.checked),
          require_student_pin: Boolean(document.getElementById('set-student-pin')?.checked),
          low_attendance_threshold: Number(document.getElementById('set-threshold')?.value || 75),
        });
        sessionState.admin = up.admin;
        showToast(up.message || 'Settings saved.', 'success');
      } catch (err) {
        showToast(err.message || 'Unable to save settings.', 'error');
      }
    });

    document.getElementById('btn-settings-logout')?.addEventListener('click', async () => {
      await api.auth.logout();
      showToast('Signed out of Admin Portal.', 'info');
      navigate('/admin/login');
    });

    document.getElementById('btn-change-password')?.addEventListener('click', () => {
      openModal(`
        <header class="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant">
          <div>
            <h2 class="font-title text-title-lg text-on-surface">Change Admin Password</h2>
            <p class="font-body text-body-sm text-on-surface-variant">Update your administrator portal credentials.</p>
          </div>
          <button type="button" data-modal-close aria-label="Close dialog" class="w-8 h-8 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </header>
        <form id="change-password-form" class="py-4 flex flex-col gap-4" novalidate>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Current Password</span>
            <input id="cp-current" type="password" placeholder="Enter current password" required class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">New Password (min 8 chars)</span>
            <input id="cp-new" type="password" placeholder="Enter new password" required class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="font-label text-label-md text-on-surface">Confirm New Password</span>
            <input id="cp-confirm" type="password" placeholder="Re-enter new password" required class="rounded-DEFAULT border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface">
          </label>
          <div class="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant">
            <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Cancel</button>
            <button type="submit" class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">Update Password</button>
          </div>
        </form>
      `);

      document.getElementById('change-password-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const cpRes = await api.auth.changePassword({
            current_password: document.getElementById('cp-current')?.value || '',
            new_password: document.getElementById('cp-new')?.value || '',
            confirm_password: document.getElementById('cp-confirm')?.value || '',
          });
          closeModal();
          showToast(cpRes.message || 'Password updated successfully.', 'success');
        } catch (err) {
          showToast(err.message || 'Failed to update password.', 'error');
        }
      });
    });
  } catch (err) {
    app.innerHTML = renderAdminShell('/admin/settings', `<p class="text-error">${escapeHtml(err.message)}</p>`);
    bindAdminShellEvents();
  }
}
