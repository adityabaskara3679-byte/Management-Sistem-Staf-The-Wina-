import { useEffect, useState } from 'react'
import { STATUS_LABEL, TYPE_LABEL } from '../../services/missions'
import { downloadCsv, fetchMissionsReport, fmtDT, hoursBetween, isLate, type MissionRow, type ReportFilter } from '../../services/reports'
import type { Profile, Unit } from '../../types'
import { DataTable, ExportBtn, Stat } from './ui'

export default function MissionReport({ f, units, staff }: { f: ReportFilter; units: Unit[]; staff: Profile[] }) {
  const [field, setField] = useState<'created_at' | 'completed_at'>('created_at')
  const [status, setStatus] = useState('')
  const [rows, setRows] = useState<MissionRow[]>([])
  const [involved, setInvolved] = useState<(m: MissionRow) => string[]>(() => () => [])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancel = false
    setLoading(true)
    fetchMissionsReport(f, field).then(r => { if (!cancel) { setRows(r.rows); setInvolved(() => r.involved); setLoading(false) } })
    return () => { cancel = true }
  }, [f.from, f.to, f.unitId, f.staffId, field])

  const list = status ? rows.filter(m => m.status === status) : rows
  const done = list.filter(m => m.status === 'completed')
  const late = list.filter(isLate).length
  const durs = done.filter(m => m.started_at && m.completed_at).map(m => hoursBetween(m.started_at, m.completed_at) * 60)
  const avg = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0
  const uname = (id: string) => units.find(u => u.id === id)?.name ?? '-'
  const sname = (id: string | null) => staff.find(s => s.id === id)?.full_name ?? '-'

  const unitHeaders = ['Unit', 'Total misi', 'Selesai', 'Terlambat']
  const unitRows = units.filter(u => !f.unitId || u.id === f.unitId).map(u => {
    const m = list.filter(x => x.unit_id === u.id)
    return [u.name, m.length, m.filter(x => x.status === 'completed').length, m.filter(isLate).length]
  })
  const staffHeaders = ['Staf', 'Misi ditangani', 'Selesai', 'Terlambat']
  const staffRows = staff.filter(s => !f.staffId || s.id === f.staffId).map(s => {
    const m = list.filter(x => involved(x).includes(s.id))
    return [s.full_name, m.length, m.filter(x => x.status === 'completed').length, m.filter(isLate).length]
  })
  const detHeaders = ['Misi', 'Unit', 'Jenis', 'Prioritas', 'Status', 'Penanggung jawab', 'Dibuat', 'Deadline', 'Selesai', 'Durasi (menit)', 'Terlambat']
  const detRows = list.map(m => [m.title, uname(m.unit_id), TYPE_LABEL[m.mission_type], m.priority, STATUS_LABEL[m.status], sname(m.assigned_to),
    fmtDT(m.created_at), fmtDT(m.deadline), fmtDT(m.completed_at),
    m.started_at && m.completed_at ? Math.round(hoursBetween(m.started_at, m.completed_at) * 60) : '', isLate(m) ? 'Ya' : ''])
  const name = `${f.from}_${f.to}`
  const sel = 'rounded-lg border bg-white p-2 text-sm'

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap gap-2">
        <select className={sel} value={field} onChange={e => setField(e.target.value as 'created_at' | 'completed_at')}>
          <option value="created_at">Berdasarkan tanggal dibuat</option>
          <option value="completed_at">Berdasarkan tanggal selesai</option>
        </select>
        <select className={sel} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Semua status</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {loading ? <p className="text-sm text-slate-500">Memuat laporan...</p> : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Stat label="Total misi" value={list.length} />
            <Stat label="Selesai" value={done.length} />
            <Stat label="Sedang berjalan" value={list.filter(m => m.status === 'in_progress').length} />
            <Stat label="Terlambat" value={late} />
            <Stat label="Rata-rata durasi (menit)" value={avg} />
          </div>
          <div className="flex flex-wrap gap-2">
            <ExportBtn label="CSV detail misi" onClick={() => downloadCsv(`misi-detail-${name}.csv`, detHeaders, detRows)} />
            <ExportBtn label="CSV per unit" onClick={() => downloadCsv(`misi-per-unit-${name}.csv`, unitHeaders, unitRows)} />
            <ExportBtn label="CSV per staf" onClick={() => downloadCsv(`misi-per-staf-${name}.csv`, staffHeaders, staffRows)} />
          </div>
          <DataTable title="Per unit usaha" headers={unitHeaders} rows={unitRows} />
          <DataTable title="Per staf (anggota tim dihitung masing-masing)" headers={staffHeaders} rows={staffRows} />
          <DataTable title="Detail misi" headers={detHeaders} rows={detRows} />
        </>
      )}
    </div>
  )
}
