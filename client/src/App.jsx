import { QueryClientProvider } from '@tanstack/react-query';
import { lazy, useState } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { ErrorState, Skeleton } from './components/States.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { DeskLayout } from './layouts/DeskLayout.jsx';
import { StudentLayout } from './layouts/StudentLayout.jsx';
import { createQueryClient, homeOf, useMe, UserContext } from './lib/auth.js';
import { AttendanceDataPage } from './pages/admin/AttendanceDataPage.jsx';
import { ClassDetailPage } from './pages/admin/ClassDetailPage.jsx';
import { ClassesPage } from './pages/admin/ClassesPage.jsx';
import { ReportsPage } from './pages/admin/ReportsPage.jsx';
import { SubjectsPage } from './pages/admin/SubjectsPage.jsx';
import { TimetablePage } from './pages/admin/TimetablePage.jsx';
import { UsersPage } from './pages/admin/UsersPage.jsx';
import { ChangePasswordPage } from './pages/auth/ChangePasswordPage.jsx';
import { LoginPage } from './pages/auth/LoginPage.jsx';
import { LogoutPage } from './pages/auth/LogoutPage.jsx';
import { ProfilePage } from './pages/auth/ProfilePage.jsx';
import { ClassDetailPage as LecturerClassPage } from './pages/lecturer/ClassDetailPage.jsx';
import { ClassesPage as LecturerClassesPage } from './pages/lecturer/ClassesPage.jsx';
import { HomePage as LecturerHomePage } from './pages/lecturer/HomePage.jsx';
import { LiveSessionPage } from './pages/lecturer/LiveSessionPage.jsx';
import { RecordsPage } from './pages/lecturer/RecordsPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { NotificationsPage } from './pages/NotificationsPage.jsx';
import { CheckinPage } from './pages/student/CheckinPage.jsx';
import { HistoryPage } from './pages/student/HistoryPage.jsx';
import { HomePage as StudentHomePage } from './pages/student/HomePage.jsx';
import { TimetablePage as StudentTimetablePage } from './pages/student/TimetablePage.jsx';

// The chart library is large, and students on phones never need it.
const AdminHomePage = lazy(async () => ({
  default: (await import('./pages/admin/HomePage.jsx')).HomePage,
}));
const StatsPage = lazy(async () => ({
  default: (await import('./pages/lecturer/StatsPage.jsx')).StatsPage,
}));

// Waits until it is known who is signed in, so guards never redirect too early.
function SessionGate() {
  const me = useMe();
  if (me.isError && !me.isFetching) return <ErrorState error={me.error} onRetry={me.refetch} />;
  if (me.data === undefined) {
    return (
      <div className="mx-auto max-w-2xl p-5">
        <Skeleton rows={5} />
      </div>
    );
  }
  return <Outlet />;
}

function RequireRole({ role }) {
  const { data: user } = useMe();
  const { pathname, search } = useLocation();
  const next = `?next=${encodeURIComponent(pathname + search)}`;
  if (user === false) return <Navigate to="/login" replace />;
  if (!user) return <Navigate to={`/login${next}`} replace />;
  if (user.mustChangePassword) return <Navigate to={`/change-password${next}`} replace />;
  if (user.role !== role) return <Navigate to={homeOf(user)} replace />;
  return (
    <UserContext value={user}>
      <Outlet />
    </UserContext>
  );
}

function GoTo({ page = '' }) {
  const { data: user } = useMe();
  return <Navigate to={user ? homeOf(user) + page : '/login'} replace />;
}

export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <Routes>
          <Route element={<SessionGate />}>
            <Route path="/" element={<GoTo />} />
            <Route path="/profile" element={<GoTo page="/profile" />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/logout" element={<LogoutPage />} />
            <Route path="/change-password" element={<ChangePasswordPage />} />

            <Route element={<RequireRole role="student" />}>
              <Route element={<StudentLayout />}>
                <Route path="/checkin" element={<CheckinPage />} />
                <Route path="/student">
                  <Route index element={<StudentHomePage />} />
                  <Route path="timetable" element={<StudentTimetablePage />} />
                  <Route path="history" element={<HistoryPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Route>
            </Route>

            <Route element={<RequireRole role="lecturer" />}>
              <Route path="/lecturer/sessions/:id" element={<LiveSessionPage />} />
              <Route path="/lecturer" element={<DeskLayout role="lecturer" />}>
                <Route index element={<LecturerHomePage />} />
                <Route path="classes" element={<LecturerClassesPage />} />
                <Route path="classes/:id" element={<LecturerClassPage />} />
                <Route path="meetings/:id/records" element={<RecordsPage />} />
                <Route path="stats" element={<StatsPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>

            <Route element={<RequireRole role="admin" />}>
              <Route path="/admin" element={<DeskLayout role="admin" />}>
                <Route index element={<AdminHomePage />} />
                <Route path="attendance" element={<AttendanceDataPage />} />
                <Route path="meetings/:id/records" element={<RecordsPage />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="reports/classes/:id" element={<LecturerClassPage />} />
                <Route path="users" element={<UsersPage />} />
                <Route path="subjects" element={<SubjectsPage />} />
                <Route path="timetable" element={<TimetablePage />} />
                <Route path="classes" element={<ClassesPage />} />
                <Route path="classes/:id" element={<ClassDetailPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </ToastProvider>
    </QueryClientProvider>
  );
}
