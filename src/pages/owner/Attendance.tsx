import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../services/supabase'
import { STATUS_LABEL, addDays, fetchActiveStaff, fetchRange, fmtTime, todayStr } from '../../services/attendance'
import type { AttendanceRow, Profile } from '../../types'

export default function OwnerAttendance() {
  const t = todayStr()
  const [from, setFrom] = useState(t)
  const [to, setTo] = useState(t)
  const [rows, setRows] = useState<AttendanceRow[]>([])
  const [staff, setStaff] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const [r, s] = await Promise.all([fetchRange(from, to), fetchActiveStaff()])
    setRows(r); setStaff(s); setLoading(false)
  }, [from, to])
  useEffect(() => { load() }, [load])

  const openPhoto = async (path: string) => {
    const { data } = await supabase.storage.from('attendance-photos').createSignedUrl(path, 300)
    if (data) window.open(data.signedUrl, '_blank')
  }
  const name = useMemo(() => new Map(staff.map(s => [s.id, s.full_name])), [staff])
  const count = (f: (r: AttendanceRow) => boolean) => rows.filter(f).length
  const single = from === to
  const missing = single ? staff.filter(s => !rows.some(r => r.user_id === s.id)) : []

  const quick = (a: string, b: string) => () => { setFrom(a); setTo(b) }
  const q = 'rounded-lg border bg-white px-3 py-1.5 text-sm'
  const cards: [string, number][] = [
    ['Hadir', count(r => r.status === 'working')], ['Off', count(r => r.status === 'off')],
    ['Izin/Darurat', count(r => r.status === 'izin' || r.status === 'emergency')],
    ['Sakit', count(r => r.status === 'sick')], ['Terlambat', count(r => r.is_late)],
  ]

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Absensi</h1>
      <div className="flex flex-wrap items-center gap-2">
        <button className={q} onClick={quick(t, t)}>Hari ini</button>
        <button className={q} onClick={quick(addDays(t, -6), t)}>7 hari</button>
        <button className={q} onClick={quick(t.slice(0, 8) + '01', t)}>Bulan ini</button>
        <input type="date" className={q} value={from} onChange={e => setFrom(e.target.value)} />
        <span>-</span>
        <input type="date" className={q} value={to} onChange={e => setTo(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {cards.map(([l, v]) => (
          <div key={l} className="rounded-2xl bg-white p-3 shadow-sm"><div className="text-xl font-semibold">{v}</div><div className="text-xs text-slate-500">{l}</div></div>
        ))}
      </div>
      {single && (
        <div className="rounded-2xl bg-white p-4 text-sm shadow-sm">
          <b>Belum absensi ({missing.length}):</b> {missing.length ? missing.map(m => m.full_name).join(', ') : 'semua staf sudah absen'}
        </div>
      )}
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-slate-500"><tr><th className="p-3">Tanggal</th><th className="p-3">Staf</th><th className="p-3">Status</th><th className="p-3">Masuk</th><th className="p-3">Pulang</th><th className="p-3">Foto</th></tr></thead>
          <tbody className="divide-y">
            {loading && <tr><td className="p-3" colSpan={6}>Memuat...</td></tr>}
            {!loading && rows.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={6}>Tidak ada data pada rentang ini.</td></tr>}
            {rows.map(r => (
              <tr key={r.id}>
                <td className="p-3">{r.work_date}</td><td className="p-3">{name.get(r.user_id) ?? '-'}</td>
                <td className="p-3">{STATUS_LABEL[r.status]}{r.is_late ? ' ⚠️' : ''}</td>
                <td className="p-3">{fmtTime(r.check_in)}</td><td className="p-3">{fmtTime(r.check_out)}</td><td className="p-3">{r.photo_path ? <button className="text-emerald-700" onClick={() => openPhoto(r.photo_path!)}>📷</button> : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
