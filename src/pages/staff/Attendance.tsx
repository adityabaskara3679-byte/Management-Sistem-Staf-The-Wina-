import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import {
  STATUS_LABEL, addDays, checkIn, checkOut, fetchRange, fmtTime, setDayStatus, todayStr,
} from '../../services/attendance'
import type { AttendanceRow, AttendanceStatus } from '../../types'

export default function StaffAttendance() {
  const { session } = useAuth()
  const uid = session?.user.id ?? ''
  const [units, setUnits] = useState<{ id: string; name: string }[]>([])
  const [unitId, setUnitId] = useState('')
  const [note, setNote] = useState('')
  const [today, setToday] = useState<AttendanceRow | null>(null)
  const [history, setHistory] = useState<AttendanceRow[]>([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [photo, setPhoto] = useState<File | null>(null)

  const load = useCallback(async () => {
    if (!uid) return
    const t = todayStr()
    const rows = await fetchRange(addDays(t, -30), t, uid)
    setHistory(rows)
    setToday(rows.find(r => r.work_date === t) ?? null)
  }, [uid])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!uid) return
    ;(async () => {
      const a = await supabase.from('staff_unit_access').select('unit_id').eq('user_id', uid)
      const ids = (a.data ?? []).map((r: { unit_id: string }) => r.unit_id)
      if (!ids.length) return
      const u = await supabase.from('units').select('id,name').in('id', ids)
      const list = (u.data ?? []) as { id: string; name: string }[]
      setUnits(list); setUnitId(list[0]?.id ?? '')
    })()
  }, [uid])

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setBusy(true); setMsg('')
    const { error } = await fn()
    setMsg(error ? error.message : ok)
    setBusy(false); load()
  }

  const doCheckIn = async () => {
    let path: string | null = null
    if (photo) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 5 * 1024 * 1024) return { error: { message: 'Foto: JPG/PNG/WebP, maksimal 5 MB.' } }
      const ext = photo.type === 'image/png' ? 'png' : photo.type === 'image/webp' ? 'webp' : 'jpg'
      path = `${uid}/${todayStr()}-${Date.now()}.${ext}`
      const up = await supabase.storage.from('attendance-photos').upload(path, photo, { contentType: photo.type })
      if (up.error) return { error: { message: up.error.message } }
    }
    const r = await checkIn(unitId, note, path)
    if (!r.error) setPhoto(null)
    return r
  }

  const checkedIn = !!today?.check_in
  const btn = 'rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-50'

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Absensi</h1>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <div className="text-sm text-slate-500">Hari ini ({todayStr()}, waktu Bali)</div>
        <div className="font-medium">
          {today ? STATUS_LABEL[today.status] : 'Belum absen'}
          {today?.is_late && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Terlambat</span>}
        </div>
        {today && <div className="text-sm text-slate-600">Masuk: {fmtTime(today.check_in)} · Pulang: {fmtTime(today.check_out)}</div>}

        {checkedIn && !today?.check_out && (
          <button disabled={busy} onClick={() => run(checkOut, 'Check-out berhasil.')} className={`${btn} w-full bg-slate-800 text-white`}>Check-out</button>
        )}

        {!checkedIn && (
          <>
            {units.length === 0 ? (
              <p className="text-sm text-amber-700">Anda belum punya akses unit kerja. Hubungi owner.</p>
            ) : (
              <div className="space-y-2">
                <select value={unitId} onChange={e => setUnitId(e.target.value)} className="w-full rounded-lg border p-2.5 text-sm">
                  {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                <input value={note} onChange={e => setNote(e.target.value)} placeholder="Catatan (opsional)" className="w-full rounded-lg border p-2.5 text-sm" />
                <label className="block text-xs text-slate-500">Foto (opsional)<input type="file" accept="image/*" className="mt-1 block w-full text-sm" onChange={e => setPhoto(e.target.files?.[0] ?? null)} /></label>
                <button disabled={busy || !unitId} onClick={() => run(doCheckIn, 'Check-in berhasil.')} className={`${btn} w-full bg-emerald-600 text-white`}>Check-in (Working)</button>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2 pt-1">
              {(['off', 'izin', 'sick'] as AttendanceStatus[]).map(s => (
                <button key={s} disabled={busy} onClick={() => run(() => setDayStatus(s, note), `Status: ${STATUS_LABEL[s]}`)} className={`${btn} border`}>{STATUS_LABEL[s]}</button>
              ))}
              <button disabled={busy} onClick={() => run(() => setDayStatus('emergency', note), 'Status: Emergency Leave')} className={`${btn} col-span-3 border`}>Emergency Leave</button>
            </div>
          </>
        )}
      </section>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-semibold">Riwayat 30 hari</h2>
        {history.length === 0 && <p className="text-sm text-slate-500">Belum ada riwayat.</p>}
        <ul className="divide-y text-sm">
          {history.map(r => (
            <li key={r.id} className="flex items-center justify-between py-2">
              <span>{r.work_date}</span>
              <span className="text-slate-600">{STATUS_LABEL[r.status]}{r.is_late ? ' (terlambat)' : ''}</span>
              <span className="text-slate-500">{fmtTime(r.check_in)} - {fmtTime(r.check_out)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
