import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './contexts/AuthContext'
import { isConfigured } from './services/supabase'
import type { Role } from './types'
import AppLayout from './components/layout/AppLayout'
import Placeholder from './components/common/Placeholder'
import Login from './pages/auth/Login'
import Register from './pages/auth/Register'
import ForgotPassword from './pages/auth/ForgotPassword'
import ResetPassword from './pages/auth/ResetPassword'
import OwnerDashboard from './pages/owner/Dashboard'
import OwnerStaff from './pages/owner/Staff'
import OwnerAttendance from './pages/owner/Attendance'
import OwnerSettings from './pages/owner/Settings'
import StaffAttendance from './pages/staff/Attendance'
import OwnerMissions from './pages/owner/Missions'
import OwnerUnits from './pages/owner/Units'
import MissionDetail from './components/missions/MissionDetail'
import Colleagues from './pages/staff/Colleagues'
import History from './pages/shared/History'
import OwnerGuests from './pages/owner/Guests'
import GuestRequest from './pages/guest/GuestRequest'
import OwnerReports from './pages/owner/Reports'
import Monitoring from './pages/shared/Monitoring'
import Notifications from './pages/shared/Notifications'
import OwnerStaffReports from './pages/owner/StaffReports'
import OwnerRequests from './pages/owner/Requests'
import OwnerPayroll from './pages/owner/Payroll'
import StaffRequests from './pages/staff/Requests'
import StaffHome from './pages/staff/Home'
import StaffMissions from './pages/staff/Missions'
import StaffProfile from './pages/staff/Profile'

function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <div className="max-w-md rounded-2xl bg-white p-6 text-center shadow">
        <h1 className="text-lg font-semibold">{title}</h1>
        <div className="mt-2 text-sm text-slate-600">{children}</div>
      </div>
    </div>
  )
}

function Root() {
  const { session, role, loading } = useAuth()
  if (loading) return <Notice title="Memuat..." />
  if (!session) return <Navigate to="/login" replace />
  if (!role) return <Notice title="Akun belum siap">Profil belum ditemukan. Hubungi owner.</Notice>
  return <Navigate to={role === 'owner' ? '/owner' : '/staff'} replace />
}

function Gate({ need }: { need: Role }) {
  const { session, profile, role, loading, signOut } = useAuth()
  if (loading) return <Notice title="Memuat..." />
  if (!session) return <Navigate to="/login" replace />
  if (!profile || !role) return <Notice title="Akun belum siap">Profil belum ditemukan. Hubungi owner.</Notice>
  if (role !== 'owner' && profile.status !== 'approved') {
    return (
      <Notice title="Menunggu persetujuan">
        Status akun Anda: <b>{profile.status}</b>. Akun harus disetujui owner.
        <div><button onClick={signOut} className="mt-4 rounded-lg border px-4 py-2">Keluar</button></div>
      </Notice>
    )
  }
  if (role !== need) return <Navigate to={role === 'owner' ? '/owner' : '/staff'} replace />
  return <AppLayout />
}

export default function App() {
  if (!isConfigured) {
    return <Notice title="Supabase belum dikonfigurasi">Salin .env.example menjadi .env, isi URL dan anon key, lalu restart npm run dev.</Notice>
  }
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/guest/:token" element={<GuestRequest />} />
      <Route path="/" element={<Root />} />
      <Route path="/owner" element={<Gate need="owner" />}>
        <Route index element={<OwnerDashboard />} />
        <Route path="monitoring" element={<Monitoring />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="staff" element={<OwnerStaff />} />
        <Route path="attendance" element={<OwnerAttendance />} />
        <Route path="missions" element={<OwnerMissions />} />
        <Route path="missions/:id" element={<MissionDetail />} />
        <Route path="history" element={<History />} />
        <Route path="staff-reports" element={<OwnerStaffReports />} />
        <Route path="requests" element={<OwnerRequests />} />
        <Route path="payroll" element={<OwnerPayroll />} />
        <Route path="units" element={<OwnerUnits />} />
        <Route path="guests" element={<OwnerGuests />} />
        <Route path="reports" element={<OwnerReports />} />
        <Route path="settings" element={<OwnerSettings />} />
      </Route>
      <Route path="/staff" element={<Gate need="staff" />}>
        <Route index element={<StaffHome />} />
        <Route path="monitoring" element={<Monitoring />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="attendance" element={<StaffAttendance />} />
        <Route path="missions" element={<StaffMissions />} />
        <Route path="missions/:id" element={<MissionDetail />} />
        <Route path="history" element={<History />} />
        <Route path="requests" element={<StaffRequests />} />
        <Route path="colleagues" element={<Colleagues />} />
        <Route path="profile" element={<StaffProfile />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
