import { useEffect, useState } from 'react'
import { fetchActiveStaff, fetchRange, todayStr } from '../../services/attendance'

export default function AttendanceCards() {
  const [c, setC] = useState<[string, number][]>([])
  useEffect(() => {
    const t = todayStr()
    Promise.all([fetchRange(t, t), fetchActiveStaff()]).then(([rows, staff]) => {
      const n = (f: (s: string) => boolean) => rows.filter(r => f(r.status)).length
      setC([
        ['Hadir', n(s => s === 'working')], ['Off', n(s => s === 'off')],
        ['Izin/Darurat', n(s => s === 'izin' || s === 'emergency')], ['Sakit', n(s => s === 'sick')],
        ['Terlambat', rows.filter(r => r.is_late).length],
        ['Belum absensi', staff.filter(s => !rows.some(r => r.user_id === s.id)).length],
      ])
    })
  }, [])
  return (
    <section>
      <h2 className="mb-2 font-semibold">Absensi hari ini</h2>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {c.map(([l, v]) => (
          <div key={l} className="rounded-2xl bg-white p-3 shadow-sm"><div className="text-xl font-semibold">{v}</div><div className="text-xs text-slate-500">{l}</div></div>
        ))}
      </div>
    </section>
  )
}
