// Admin Portal Login Page (/admin/login) connected to Flask Session Authentication
import { navigate } from '../router.js';
import { api, refreshAdminSession } from '../utils/api.js';
import { closeModal, escapeHtml, openModal, showToast } from '../utils/ui.js';

export async function renderAdminLoginPage() {
  document.title = 'Admin Login — SRI SWAMY INTERNATIONAL SCHOOL';
  const app = document.getElementById('app');

  // If already authenticated, proceed cleanly to dashboard
  try {
    const st = await refreshAdminSession();
    if (st.authenticated) {
      navigate('/admin/dashboard', { replace: true });
      return;
    }
  } catch {
    // Render login form if session check fails
  }

  app.innerHTML = `
    <div class="bg-surface text-on-surface font-body min-h-screen flex flex-col page-enter">
      <header class="bg-surface-container-lowest border-b border-outline-variant px-gutter-lg h-16 flex items-center justify-between">
        <a href="/" class="flex items-center gap-3 min-w-0">
          <span class="w-9 h-9 rounded-DEFAULT bg-primary text-on-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">qr_code_2</span>
          </span>
          <div class="min-w-0">
            <span class="font-headline text-title-md text-on-surface block leading-tight truncate">SRI SWAMY INTERNATIONAL SCHOOL</span>
            <span class="font-label text-[11px] text-primary block leading-none mt-0.5">One Scan. Complete Student Information.</span>
          </div>
        </a>
        <a href="/" class="font-label text-label-md text-primary hover:underline shrink-0">Back to Home</a>
      </header>

      <main class="flex-1 flex items-center justify-center p-gutter-lg">
        <div class="w-full max-w-4xl bg-surface-container-lowest border border-outline-variant rounded-lg shadow-md overflow-hidden grid grid-cols-1 md:grid-cols-12">
          <!-- Left Institutional Security Panel -->
          <div class="md:col-span-5 bg-surface-container-low border-b md:border-b-0 md:border-r border-outline-variant p-8 flex flex-col justify-between gap-6">
            <div class="flex flex-col gap-4">
              <span class="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">
                <span class="material-symbols-outlined text-[15px]" aria-hidden="true">admin_panel_settings</span>
                School Admin / Office Portal
              </span>
              <h1 class="font-headline text-headline-md text-on-surface">Authorized Office Access</h1>
              <p class="font-body text-body-md text-on-surface-variant">
                Sign in to manage SRI SWAMY INTERNATIONAL SCHOOL student admissions, issue unique QR IDs, record daily attendance, and publish examination marks.
              </p>
            </div>

            <div class="bg-surface-container-lowest border border-outline-variant rounded-md p-4 flex items-start gap-3">
              <span class="material-symbols-outlined text-tertiary text-[22px] shrink-0" aria-hidden="true">verified_user</span>
              <div>
                <p class="font-label text-label-md text-on-surface">Role-Protected School Database</p>
                <p class="font-body text-body-sm text-on-surface-variant mt-0.5">All write operations are logged under your authenticated school administrator session.</p>
              </div>
            </div>
          </div>

          <!-- Right Sign-In Form -->
          <div class="md:col-span-7 p-8 flex flex-col justify-center gap-6">
            <div>
              <h2 class="font-headline text-headline-md text-on-surface">Sign In to Admin Portal</h2>
              <p class="font-body text-body-md text-on-surface-variant mt-1">Enter your school administrator credentials below.</p>
            </div>

            <div id="login-error-box" class="hidden rounded-DEFAULT p-3.5 bg-error-container text-on-error-container flex items-center gap-2.5">
              <span class="material-symbols-outlined text-[18px] shrink-0">error</span>
              <span id="login-error-text" class="font-label text-label-md"></span>
            </div>

            <form id="admin-login-form" class="flex flex-col gap-5" novalidate>
              <!-- COMPONENT: input-field-icon -->
              <label data-component-id="input-field-icon" data-component-type="input-field" data-component-variant="with-icon" class="flex flex-col gap-1.5">
                <span data-design-text-token="label-md" class="font-label text-label-md text-on-surface">Username / Email</span>
                <div class="relative flex items-center">
                  <span aria-hidden="true" class="material-symbols-outlined text-[18px] text-outline absolute left-3.5 pointer-events-none">mail</span>
                  <input id="admin-login-email" type="text" autocomplete="username" placeholder="principal" required class="w-full rounded-DEFAULT border border-outline-variant bg-surface-container-lowest pl-10 pr-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none">
                </div>
              </label>

              <!-- Password Field -->
              <label class="flex flex-col gap-1.5">
                <span class="font-label text-label-md text-on-surface">Password</span>
                <div class="relative flex items-center">
                  <span aria-hidden="true" class="material-symbols-outlined text-[18px] text-outline absolute left-3.5 pointer-events-none">lock</span>
                  <input id="admin-password" type="password" autocomplete="current-password" placeholder="Enter your password" required class="w-full rounded-DEFAULT border border-outline-variant bg-surface-container-lowest pl-10 pr-10 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none">
                  <button type="button" id="toggle-password-btn" aria-label="Toggle password visibility" class="absolute right-3 text-outline hover:text-on-surface">
                    <span id="toggle-password-icon" class="material-symbols-outlined text-[18px]">visibility</span>
                  </button>
                </div>
              </label>

              <div class="flex items-center justify-between gap-4">
                <label class="inline-flex items-center gap-2 cursor-pointer">
                  <input id="admin-remember" type="checkbox" checked class="rounded-sm border-outline-variant text-primary focus:ring-primary">
                  <span class="font-body text-body-sm text-on-surface-variant">Remember me</span>
                </label>
                <button type="button" id="forgot-password-btn" class="font-label text-label-md text-primary hover:underline">Forgot password?</button>
              </div>

              <!-- COMPONENT: button-primary -->
              <button id="login-submit-btn" type="submit" data-component-id="button-primary" data-component-type="button" data-component-variant="primary" class="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg shadow-sm hover:bg-primary-container transition-colors duration-state-change">
                <span data-design-text-token="label-lg">Sign In</span>
              </button>
            </form>

            <p class="font-body text-body-sm text-on-surface-variant text-center pt-2 border-t border-outline-variant">
              Looking for student records? <a href="/student/scan" class="text-primary font-label hover:underline">Open Student QR Access</a>
            </p>
          </div>
        </div>
      </main>
    </div>
  `;

  document.getElementById('toggle-password-btn')?.addEventListener('click', () => {
    const input = document.getElementById('admin-password');
    const icon = document.getElementById('toggle-password-icon');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    if (icon) icon.textContent = show ? 'visibility_off' : 'visibility';
  });

  document.getElementById('forgot-password-btn')?.addEventListener('click', () => {
    openModal(`
      <header class="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant">
        <div>
          <h2 class="font-title text-title-lg text-on-surface">Reset Admin Password</h2>
          <p class="font-body text-body-sm text-on-surface-variant">Contact your institution IT administrator or use the CLI seed/reset tool to rotate credentials securely.</p>
        </div>
        <button type="button" data-modal-close aria-label="Close dialog" class="w-8 h-8 rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center">
          <span class="material-symbols-outlined text-[20px]">close</span>
        </button>
      </header>
      <div class="py-4">
        <p class="font-body text-body-sm text-on-surface-variant">For security, password resets require verified institutional administration access or direct server CLI verification.</p>
      </div>
      <footer class="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant">
        <button type="button" data-modal-close class="px-4 py-2 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">Close</button>
      </footer>
    `);
  });

  document.getElementById('admin-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('login-error-box');
    const errText = document.getElementById('login-error-text');
    const btn = document.getElementById('login-submit-btn');

    const identifier = document.getElementById('admin-login-email')?.value.trim();
    const password = document.getElementById('admin-password')?.value || '';
    const remember = Boolean(document.getElementById('admin-remember')?.checked);

    if (!identifier || !password) {
      errText.textContent = 'Please enter both username/email and password.';
      errBox.classList.remove('hidden');
      return;
    }

    errBox.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      await api.auth.login({ identifier, password, remember });
      showToast('Signed in to Admin Portal.', 'success');
      navigate('/admin/dashboard');
    } catch (err) {
      errText.textContent = escapeHtml(err.message || 'Invalid credentials.');
      errBox.classList.remove('hidden');
      showToast(err.message || 'Sign in failed.', 'error');
      btn.disabled = false;
      btn.innerHTML = '<span data-design-text-token="label-lg">Sign In</span>';
    }
  });
}
