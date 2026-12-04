import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import { signedUrls } from '../../services/missions'
import { uploadPrivate } from '../../services/uploads'
import { ROOM_STATUS, durationText, fmtDT, type MissionDetail, type MonitorRoom, type RoomHistoryRow } from '../../services/monitoring'

export default function RoomDetailModal({ room, date, owner, onClose, onChanged }:
  { room: MonitorRoom; date: string; owner: boolean; onClose: () => void; onChanged: () => void }) {
  const { session, profile } = useAuth()
  const uid = session?.user.id ?? ''
  const [d, setD] = useState<MissionDetail | null>(null)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [hist, setHist] = useState<RoomHistoryRow[] | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [showReq, setShowReq] = useState(false)
  const [sent, setSent] = useState(false)
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const st = ROOM_STATUS[room.status]

  useEffect(() => {
    let cancel = false
    setD(null)
    if (!room.mission_id) return
    supabase.rpc('monitor_mission', { p_id: room.mission_id }).then(async ({ data }) => {
      if (cancel || !data) return
      const md = data as MissionDetail
      setD(md); setUrls(await signedUrls(md.photos.map(p => p.path)))
    })
    return () => { cancel = true }
  }, [room.mission_id, room.mission_status, room.progress])

  const loadHist = async () => {
    const { data, error } = await supabase.rpc('room_history', { p_room_id: room.room_id })
    if (error) setMsg(error.message); else setHist((data as RoomHistoryRow[]) ?? [])
  }
  const reclean = async () => {
    const reason = window.prompt('Alasan pembersihan ulang:')
    if (!reason) return
    setBusy(true)
    const { error } = await supabase.rpc('request_reclean', { p_room_id: room.room_id, p_reason: reason })
    setBusy(false)
    if (error) setMsg(error.message); else { onChanged(); onClose() }
  }
  const submitRequest = async () => {
    if (busy || !window.confirm(`Ajukan pembersihan ${room.room_name} ke Owner?`)) return
    setBusy(true); setMsg('')
    let path: string | null = null
    if (photo) {
      const up = await uploadPrivate('report-photos', uid, photo)
      if (up.error) { setBusy(false); return setMsg(up.error) }
      path = up.path
    }
    const { error } = await supabase.rpc('request_cleaning', { p_room_id: room.room_id, p_note: note || null, p_photo_path: path })
    setBusy(false)
    if (error) setMsg(error.message); else { setSent(true); setShowReq(false); setNote(''); setPhoto(null); onChanged() }
  }
  const cancelRequest = async () => {
    if (!room.request_id || !window.confirm('Batalkan pengajuan ini?')) return
    const { error } = await supabase.rpc('cancel_cleaning_request', { p_id: room.request_id })
    if (error) setMsg(error.message); else { onChanged(); onClose() }
  }

  const canRequest = !owner && (room.status === 'not_cleaned' || room.status === 'cleaned')
  const myRequest = room.status === 'cleaning_request' && room.request_staff === profile?.full_name

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 sm:rounded-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div><div className="text-xs text-slate-500">{room.unit_name}</div><h2 className="text-lg font-semibold">{room.room_name}</h2></div>
          <button onClick={onClose} className="rounded-lg border px-2.5 py-1 text-sm">✕</button>
        </div>
        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs ${st.chip}`}>{st.label}</span>
        {msg && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{msg}</p>}

        {room.last_cleaned_at && (
          <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
            Terakhir dibersihkan: <b>{room.last_cleaned_by ?? '-'}</b> · {fmtDT(room.last_cleaned_at)}
            {room.status === 'cleaned' && room.valid_until && <> · status reset otomatis {fmtDT(room.valid_until)}</>}
            {room.status === 'not_cleaned' && <> · sudah lewat batas waktu, status kembali Belum Dibersihkan</>}
          </p>
        )}
        {room.status === 'cleaning_request' && (
          <p className="rounded-lg bg-sky-50 p-2 text-sm">Diajukan oleh <b>{room.request_staff ?? '-'}</b>, menunggu konfirmasi Owner.</p>
        )}

        <div className="grid grid-cols-2 gap-2 text-sm">
          <div><span className="text-slate-500">Tanggal:</span> {date}</div>
          <div><span className="text-slate-500">Staf:</span> {room.staff_name ?? '-'}</div>
          <div><span className="text-slate-500">Mulai:</span> {fmtDT(room.started_at)}</div>
          <div><span className="text-slate-500">Selesai:</span> {fmtDT(room.completed_at)}</div>
          <div><span className="text-slate-500">Durasi:</span> {durationText(room.started_at, room.completed_at)}</div>
          <div><span className="text-slate-500">Progress:</span> {room.progress ?? 0}%</div>
        </div>
        {room.mission_id && <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${room.progress ?? 0}%` }} /></div>}
        {!room.mission_id && room.status !== 'cleaning_request' && <p className="text-sm text-slate-500">Tidak ada misi pembersihan yang berlaku saat ini.</p>}
        {d?.revision_reason && d.status === 'revision_required' && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">Revisi: {d.revision_reason}</p>}

        {d && d.checklist.length > 0 && (
          <div className="space-y-2">
            <div><h3 className="mb-1 text-sm font-semibold">Checklist</h3>
              <ul className="space-y-0.5 text-sm">{d.checklist.filter(c => c.required).map((c, i) => <li key={i} className={c.done ? 'text-slate-400 line-through' : ''}>{c.done ? '☑' : '☐'} {c.label}</li>)}</ul></div>
            {d.checklist.some(c => !c.required) && (
              <div className="rounded-lg border border-dashed p-2"><h3 className="text-sm font-semibold">Checklist Tambahan (Opsional)</h3>
                <p className="mb-1 text-xs text-slate-500">Dikerjakan sesuai kondisi kamar; tidak wajib.</p>
                <ul className="space-y-0.5 text-sm">{d.checklist.filter(c => !c.required).map((c, i) => <li key={i} className={c.done ? '' : 'text-slate-400'}>{c.done ? '☑' : '☐'} {c.label}</li>)}</ul></div>)}
          </div>
        )}
        {d && <div className="text-sm"><b>Catatan staf:</b> {d.staff_note || <span className="text-slate-400">Tidak ada catatan.</span>}</div>}
        {d && d.photos.length > 0 && (
          <div><h3 className="mb-1 text-sm font-semibold">Foto bukti</h3>
            <div className="flex flex-wrap gap-2">{d.photos.map(p => urls[p.path]
              ? <a key={p.path} href={urls[p.path]} target="_blank" rel="noreferrer"><img src={urls[p.path]} alt={p.kind} className="h-20 w-20 rounded-lg object-cover" /></a>
              : <div key={p.path} className="h-20 w-20 rounded-lg bg-slate-100" />)}</div></div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button onClick={loadHist} className="rounded-xl border px-3 py-2 text-sm">Lihat Histori Kamar</button>
          {owner && room.status !== 'cleaning_request' && <button disabled={busy} onClick={reclean} className="rounded-xl bg-red-600 px-3 py-2 text-sm text-white disabled:opacity-50">Minta Bersihkan Ulang</button>}
          {owner && room.status === 'cleaning_request' && <Link to="/owner/requests" className="rounded-xl bg-sky-600 px-3 py-2 text-sm text-white">Tinjau pengajuan →</Link>}
          {canRequest && <button onClick={() => setShowReq(s => !s)} className="rounded-xl bg-sky-600 px-3 py-2 text-sm text-white">Ajukan Pembersihan</button>}
          {myRequest && <button onClick={cancelRequest} className="rounded-xl border px-3 py-2 text-sm">Batalkan pengajuan</button>}
        </div>

        {sent && (
          <div className="space-y-2 rounded-xl bg-emerald-50 p-3 text-sm">
            <b>✅ Pengajuan terkirim ke Owner.</b>
            <div>Status kamar kini "Pengajuan Pembersihan". Pantau di menu Pengajuan.</div>
            <div className="flex gap-2"><Link to="/staff/requests" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-white">Lihat pengajuan saya</Link><button onClick={onClose} className="rounded-lg border px-3 py-1.5">Tutup</button></div>
          </div>
        )}

        {showReq && canRequest && !sent && (
          <div className="space-y-2 rounded-xl border p-3 text-sm">
            <b>Ajukan pembersihan {room.room_name}</b>
            <div className="text-xs text-slate-500">Pemohon: {profile?.full_name} · {room.unit_name} · {new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })} WITA</div>
            <textarea className="w-full rounded-lg border p-2" rows={3} maxLength={500} placeholder="Catatan (opsional)" value={note} onChange={e => setNote(e.target.value)} />
            <label className="block text-xs text-slate-500">Foto kondisi kamar sebelum dibersihkan (opsional)
              <input type="file" accept="image/*" className="mt-1 block w-full text-sm" onChange={e => setPhoto(e.target.files?.[0] ?? null)} /></label>
            <button disabled={busy} onClick={submitRequest} className="w-full rounded-xl bg-sky-600 p-2.5 text-white disabled:opacity-50">{busy ? 'Mengirim...' : 'Kirim Pengajuan'}</button>
            <p className="text-xs text-slate-500">Status kamar menjadi "Pengajuan Pembersihan" sampai Owner mengonfirmasi.</p>
          </div>
        )}

        {hist && (
          <div><h3 className="mb-1 text-sm font-semibold">Histori kamar ({hist.length})</h3>
            {hist.length === 0 && <p className="text-xs text-slate-400">Belum ada histori.</p>}
            <ul className="divide-y text-xs">{hist.map(h => (
              <li key={h.mission_id} className="space-y-0.5 py-2">
                <div className="flex justify-between gap-2"><b>{h.is_reclean ? 'Pembersihan ulang' : 'Pembersihan'}</b><span className="text-slate-500">{h.status}</span></div>
                <div>👤 {h.staff_name ?? '-'} · {fmtDT(h.started_at)} → {fmtDT(h.completed_at)} ({durationText(h.started_at, h.completed_at)})</div>
                {h.staff_note && <div className="text-slate-600">{h.staff_note}</div>}
                {h.extras_done && <div className="text-slate-600">Pekerjaan tambahan: {h.extras_done}</div>}
                {h.photo_count > 0 && <div>📷 {h.photo_count} foto</div>}
              </li>))}</ul></div>
        )}
      </div>
    </div>
  )
}
