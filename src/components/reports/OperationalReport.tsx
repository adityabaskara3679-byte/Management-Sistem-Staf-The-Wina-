import { useEffect, useState } from 'react'
import { downloadCsv, fetchAttendanceReport, fetchGuestReport, fetchMissionsReport, isLate, type GuestRow, type MissionRow, type ReportFilter } from '../../services/reports'
import type { AttendanceRow, Profile, Unit } from '../../types'
import { DataTable, ExportBtn, Stat } from './ui'

export default function OperationalReport({ f, units, staff }: { f: ReportFilter; units: Unit[]; staff: Profile[] }) {
  const [missions, setMissions] = useState<MissionRow[]>([])
  const [involved, setInvolved] = useState<(m: MissionRow) => string[]>(() => () => [])
  const [att, setAtt] = useState<AttendanceRow[]>([])
  const [guests, setGuests] = useState<GuestRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancel = false
    setLoading(true)
    Promise.all([fetchMissionsReport(f, 'created_at'), fetchAttendanceReport(f), fetchGuestReport(f)]).then(([m, a, g]) => {
      if (cancel) return
      setMissions(m.rows); setInvolved(() => m.involved); setAtt(a); setGuests(g); setLoading(false)
    })
    return () => { cancel = true }
  }, [f.from, f.to, f.unitId, f.staffId])

  const done = missions.filter(m => m.status === 'completed')
  const rate = missions.length ? Math.round((done.length / missions.length) * 100) : 0
  const worked = att.filter(a => a.status === 'working').length
  const attRate = att.length ? Math.round((worked / att.length) * 100) : 0

  const unitHeaders = ['Unit', 'Misi dibuat', 'Selesai', 'Terlambat', 'Kamar dibersihkan', 'Guest Request']
  const unitRows = units.filter(u => !f.unitId || u.id === f.unitId).map(u => {
    const m = missions.filter(x => x.unit_id === u.id)
    return [u.name, m.length, m.filter(x => x.status === 'completed').length, m.filter(isLate).length,
      m.filter(x => x.status === 'completed' && x.job_type === 'Room Cleaning').length, guests.filter(g => g.unit_id === u.id).length]
  })
  const staffHeaders = ['Staf', 'Hari hadir', 'Terlambat (absen)', 'Misi selesai']
  const staffRows = staff.filter(s => !f.staffId || s.id === f.staffId).map(s => [
    s.full_name,
    att.filter(a => a.user_id === s.id && a.status === 'working').length,
    att.filter(a => a.user_id === s.id && a.is_late).length,
    done.filter(m => involved(m).includes(s.id)).length,
  ]).sort((a, b) => Number(b[3]) - Number(a[3]))
  const name = `${f.from}_${f.to}`

  if (loading) return <p className="text-sm text-slate-500">Memuat laporan...</p>
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Misi dibuat" value={missions.length} />
        <Stat label="Tingkat penyelesaian" value={`${rate}%`} />
        <Stat label="Misi terlambat" value={missions.filter(isLate).length} />
        <Stat label="Guest Request" value={guests.length} />
        <Stat label="Hari kerja tercatat" value={worked} />
        <Stat label="Tingkat kehadiran" value={`${attRate}%`} />
        <Stat label="Terlambat absen" value={att.filter(a => a.is_late).length} />
        <Stat label="Kamar dibersihkan" value={done.filter(m => m.job_type === 'Room Cleaning').length} />
      </div>
      <div className="flex gap-2">
        <ExportBtn label="CSV per unit" onClick={() => downloadCsv(`operasional-unit-${name}.csv`, unitHeaders, unitRows)} />
        <ExportBtn label="CSV per staf" onClick={() => downloadCsv(`operasional-staf-${name}.csv`, staffHeaders, staffRows)} />
      </div>
      <DataTable title="Per unit usaha" headers={unitHeaders} rows={unitRows} />
      <DataTable title="Kinerja staf" headers={staffHeaders} rows={staffRows} />
      <p className="text-xs text-slate-500">"Misi dibuat" dihitung dari tanggal pembuatan misi dalam periode, dengan status terkini. Tingkat kehadiran = hari Working dibanding semua catatan absensi.</p>
    </div>
  )
}
