// 404 Not Found Page styled after Stitch System States screen
import { escapeHtml } from '../utils/ui.js';

export function renderNotFoundPage({ path }) {
  document.title = '404 Page Not Found — SRI SWAMY INTERNATIONAL SCHOOL';
  const app = document.getElementById('app');

  app.innerHTML = `
    <div class="bg-surface text-on-surface font-body min-h-screen flex flex-col page-enter">
      <header class="bg-surface-container-lowest border-b border-outline-variant px-gutter-lg h-16 flex items-center justify-between">
        <a href="/" class="flex items-center gap-3 min-w-0">
          <span class="w-9 h-9 rounded-DEFAULT bg-primary text-on-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">qr_code_2</span>
          </span>
          <span class="font-headline text-title-md text-on-surface truncate">SRI SWAMY INTERNATIONAL SCHOOL</span>
        </a>
        <a href="/" class="font-label text-label-md text-primary hover:underline shrink-0">Back to Home</a>
      </header>

      <main class="flex-1 max-w-2xl mx-auto w-full p-gutter-lg flex items-center justify-center">
        <article class="w-full bg-surface-container-lowest border border-outline-variant rounded-lg p-8 shadow-sm flex flex-col items-center text-center gap-3">
          <span class="font-mono text-mono-md text-error px-3 py-1 rounded-full bg-error-container text-on-error-container">404</span>
          <h1 class="font-headline text-headline-lg text-on-surface mt-1">Page Not Found</h1>
          <p class="font-body text-body-md text-on-surface-variant">
            The requested portal route <span class="font-mono text-mono-sm text-on-surface">${escapeHtml(path)}</span> does not exist.
          </p>
          <div class="flex flex-wrap items-center justify-center gap-3 pt-4">
            <a href="/" class="px-5 py-2.5 rounded-DEFAULT bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container">Go to Home</a>
            <a href="/student/scan" class="px-5 py-2.5 rounded-DEFAULT border border-outline-variant text-primary font-label text-label-lg hover:bg-secondary-container">Student QR Scan</a>
            <a href="/admin/login" class="px-5 py-2.5 rounded-DEFAULT border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low">Admin Login</a>
          </div>
        </article>
      </main>
    </div>
  `;
}
