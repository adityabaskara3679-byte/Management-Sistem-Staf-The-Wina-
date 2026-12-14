import type { Role } from '../../types'

export interface NavItem { to: string; label: string; icon: string }

const owner: NavItem[] = [
  { to: '/owner', label: 'Dashboard', icon: '🏠' },
  { to: '/owner/monitoring', label: 'Monitoring', icon: '🧼' },
  { to: '/owner/staff', label: 'Staf & Akun', icon: '👥' },
  { to: '/owner/attendance', label: 'Absensi', icon: '🕒' },
  { to: '/owner/missions', label: 'Misi', icon: '📋' },
  { to: '/owner/staff-reports', label: 'Laporan Staf', icon: '📝' },
  { to: '/owner/requests', label: 'Pengajuan', icon: '🙋' },
  { to: '/owner/history', label: 'Histori Kebersihan', icon: '🧹' },
  { to: '/owner/units', label: 'Unit Usaha', icon: '🏢' },
  { to: '/owner/guests', label: 'Guest Request', icon: '🛎️' },
  { to: '/owner/reports', label: 'Laporan', icon: '📊' },
  { to: '/owner/payroll', label: 'Penggajian', icon: '💰' },
  { to: '/owner/settings', label: 'Pengaturan', icon: '⚙️' },
]

const staff: NavItem[] = [
  { to: '/staff', label: 'Home', icon: '🏠' },
  { to: '/staff/monitoring', label: 'Monitoring', icon: '🧼' },
  { to: '/staff/attendance', label: 'Absensi', icon: '🕒' },
  { to: '/staff/missions', label: 'Misi', icon: '📋' },
  { to: '/staff/requests', label: 'Pengajuan', icon: '🙋' },
  { to: '/staff/history', label: 'Histori', icon: '🧹' },
  { to: '/staff/colleagues', label: 'Rekan Kerja', icon: '👥' },
  { to: '/staff/profile', label: 'Profil', icon: '👤' },
]

export const navFor = (role: Role): NavItem[] => (role === 'owner' ? owner : staff)
