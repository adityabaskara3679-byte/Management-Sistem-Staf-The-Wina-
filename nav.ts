import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './contexts/AuthContext'
import { isConfigured } from './services/supabase'
import type { Role } from './types'
import AppLayout from './components/layout/AppLayout'
import Placeholder from './components/common/Placeholder'
import Login from './pages/auth/Login'
import Register from './pages/auth/Register'
import OwnerDashboard from './pages/owner/Dashboard'
import OwnerStaff from './pages/owner/Staff'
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
      <Route path="/" element={<Root />} />
      <Route path="/owner" element={<Gate need="owner" />}>
        <Route index element={<OwnerDashboard />} />
        <Route path="staff" element={<OwnerStaff />} />
        <Route path="attendance" element={<Placeholder title="Absensi" stage="Tahap 5" />} />
        <Route path="missions" element={<Placeholder title="Misi" stage="Tahap 6" />} />
        <Route path="units" element={<Placeholder title="Unit Usaha" stage="Tahap 6" />} />
        <Route path="guests" element={<Placeholder title="Guest Request" stage="Tahap 7" />} />
        <Route path="reports" element={<Placeholder title="Laporan" stage="Tahap 9" />} />
        <Route path="settings" element={<Placeholder title="Pengaturan" stage="Tahap 5" />} />
      </Route>
      <Route path="/staff" element={<Gate need="staff" />}>
        <Route index element={<StaffHome />} />
        <Route path="attendance" element={<Placeholder title="Absensi" stage="Tahap 5" />} />
        <Route path="missions" element={<StaffMissions />} />
        <Route path="colleagues" element={<Placeholder title="Rekan Kerja" stage="Tahap 6" />} />
        <Route path="profile" element={<StaffProfile />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
