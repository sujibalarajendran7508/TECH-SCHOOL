// Application Entry Point: Registers all routes and initializes the SPA router
import { renderAdminAttendancePage } from './pages/AdminAttendancePage.js';
import { renderAdminDashboardPage } from './pages/AdminDashboardPage.js';
import { renderAdminLoginPage } from './pages/AdminLoginPage.js';
import { renderAdminMarksPage } from './pages/AdminMarksPage.js';
import { renderAdminQrManagementPage } from './pages/AdminQrManagementPage.js';
import { renderAdminReportsPage } from './pages/AdminReportsPage.js';
import { renderAdminSettingsPage } from './pages/AdminSettingsPage.js';
import { renderAdminStudentDetailsPage } from './pages/AdminStudentDetailsPage.js';
import { renderAdminStudentFormPage } from './pages/AdminStudentFormPage.js';
import { renderAdminStudentsPage } from './pages/AdminStudentsPage.js';
import { renderHomePage } from './pages/HomePage.js';
import { renderNotFoundPage } from './pages/NotFoundPage.js';
import {
  renderStudentAcademicsPage,
  renderStudentAccessTokenPage,
  renderStudentAnnouncementsPage,
  renderStudentAssignmentsPage,
  renderStudentAttendancePage,
  renderStudentProfilePage,
  renderStudentScanPage,
} from './pages/StudentPages.js';
import { addRoute, initRouter, navigate, setAfterNavigate, setNotFound } from './router.js';
import { closeModal } from './utils/ui.js';

// Public Pages
addRoute('/', renderHomePage);
addRoute('/about', renderHomePage);
addRoute('/features', renderHomePage);
addRoute('/how-it-works', renderHomePage);

// Student Portal (Strictly Read-Only)
addRoute('/student', () => navigate('/student/scan', { replace: true }));
addRoute('/student/scan', renderStudentScanPage);
addRoute('/student/access/:token', renderStudentAccessTokenPage);
addRoute('/student/profile', renderStudentProfilePage);
addRoute('/student/attendance', renderStudentAttendancePage);
addRoute('/student/academics', renderStudentAcademicsPage);
addRoute('/student/assignments', renderStudentAssignmentsPage);
addRoute('/student/announcements', renderStudentAnnouncementsPage);

// Admin Portal
addRoute('/admin', () => navigate('/admin/login', { replace: true }));
addRoute('/admin/login', renderAdminLoginPage);
addRoute('/admin/dashboard', renderAdminDashboardPage);
addRoute('/admin/students', renderAdminStudentsPage);
addRoute('/admin/students/add', renderAdminStudentFormPage);
addRoute('/admin/students/edit/:id', renderAdminStudentFormPage);
addRoute('/admin/students/:id', renderAdminStudentDetailsPage);
addRoute('/admin/qr-management', renderAdminQrManagementPage);
addRoute('/admin/attendance', renderAdminAttendancePage);
addRoute('/admin/marks', renderAdminMarksPage);
addRoute('/admin/assignments', renderAdminMarksPage);
addRoute('/admin/announcements', renderAdminMarksPage);
addRoute('/admin/reports', renderAdminReportsPage);
addRoute('/admin/settings', renderAdminSettingsPage);

// Fallback 404
setNotFound(renderNotFoundPage);

// Close any open modal and reset scroll on route transitions
setAfterNavigate((path) => {
  closeModal();
  if (path !== '/about' && path !== '/features' && path !== '/how-it-works') {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
});

initRouter();
