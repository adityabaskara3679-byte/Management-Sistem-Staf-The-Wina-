import { useEffect, useState } from 'react'
import { STATUS_LABEL, fmtTime } from '../../services/attendance'
import { downloadCsv, fetchAttendanceReport, hoursBetween, type ReportFilter } from '../../services/reports'
import type { AttendanceRow, Profile, Unit } from '../../types'
import { DataTable, ExportBtn, Stat } from './ui'

export default function AttendanceReport({ f, units, staff }: { f: ReportFilter; units: Unit[]; staff: Profile[] }) {
  const [rows, setRows] = useState<AttendanceRow[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let cancel = false
    setLoading(true)
    fetchAttendanceReport(f).then(r => { if (!cancel) { setRows(r); setLoading(false) } })
    return () => { cancel = true }
  }, [f.from, f.to, f.unitId, f.staffId])

  const sname = (id: string) => staff.find(s => s.id === id)?.full_name ?? '-'
  const uname = (id: string | null) => units.find(u => u.id === id)?.name ?? '-'
  const hrs = (rs: AttendanceRow[]) => rs.reduce((a, r) => a + hoursBetween(r.check_in, r.check_out), 0)

  const sumHeaders = ['Staf', 'Hadir', 'Off', 'Izin', 'Sakit', 'Darurat', 'Terlambat', 'Total jam kerja']
  const sumRows = staff.filter(s => !f.staffId || s.id === f.staffId).map(s => {
    const m = rows.filter(r => r.user_id === s.id)
    const c = (st: string) => m.filter(r => r.status === st).length
    return [s.full_name, c('working'), c('off'), c('izin'), c('sick'), c('emergency'), m.filter(r => r.is_late).length, hrs(m).toFixed(1)]
  })
  const detHeaders = ['Tanggal', 'Staf', 'Status', 'Unit', 'Masuk', 'Pulang', 'Jam kerja', 'Terlambat', 'Catatan']
  const detRows = rows.map(r => [r.work_date, sname(r.user_id), STATUS_LABEL[r.status], uname(r.unit_id), fmtTime(r.check_in), fmtTime(r.check_out),
    hoursBetween(r.check_in, r.check_out).toFixed(1), r.is_late ? 'Ya' : '', r.note ?? ''])
  const name = `${f.from}_${f.to}`

  if (loading) return <p className="text-sm text-slate-500">Memuat laporan...</p>
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Total catatan" value={rows.length} />
        <Stat label="Hadir" value={rows.filter(r => r.status === 'working').length} />
        <Stat label="Izin/Sakit/Darurat" value={rows.filter(r => ['izin', 'sick', 'emergency'].includes(r.status)).length} />
        <Stat label="Terlambat" value={rows.filter(r => r.is_late).length} />
        <Stat label="Total jam kerja" value={hrs(rows).toFixed(1)} />
      </div>
      {f.unitId && <p className="text-xs text-slate-500">Filter unit hanya berlaku untuk hari kerja (Working); hari Off/Izin/Sakit tidak terkait unit.</p>}
      <div className="flex gap-2">
        <ExportBtn label="CSV ringkasan" onClick={() => downloadCsv(`absensi-ringkasan-${name}.csv`, sumHeaders, sumRows)} />
        <ExportBtn label="CSV detail" onClick={() => downloadCsv(`absensi-detail-${name}.csv`, detHeaders, detRows)} />
      </div>
      <DataTable title="Ringkasan per staf" headers={sumHeaders} rows={sumRows} />
      <DataTable title="Detail harian" headers={detHeaders} rows={detRows} />
    </div>
  )
}
