import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import { REPORT_REASONS, REPORT_STATUS, STATUS_LABEL } from '../../services/missions'
import { uploadPrivate } from '../../services/uploads'

interface Props { mission: { id: string; title: string; unit_id: string; progress: number; status: string }; onClose: () => void; onDone: () => void }

export default function ReportModal({ mission, onClose, onDone }: Props) {
  const { session, profile } = useAuth()
  const [unitName, setUnitName] = useState('')
  const [reason, setReason] = useState(REPORT_REASONS[0])
  const [details, setDetails] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const now = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })

  useEffect(() => {
    supabase.from('units').select('name').eq('id', mission.unit_id).maybeSingle().then(({ data }) => setUnitName((data?.name as string) ?? ''))
  }, [mission.unit_id])

  const submit = async () => {
    if (busy) return
    if (!window.confirm('Kirim laporan ini ke Owner? Progres misi Anda tidak berubah.')) return
    setBusy(true); setError('')
    let path: string | null = null
    if (photo) {
      const up = await uploadPrivate('report-photos', session?.user.id ?? '', photo)
      if (up.error) { setBusy(false); return setError(up.error) }
      path = up.path
    }
    const { error } = await supabase.rpc('report_mission', { p_mission_id: mission.id, p_reason: reason, p_details: details || null, p_photo_path: path })
    setBusy(false)
    if (error) return setError(error.message)
    onDone(); onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 sm:rounded-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Laporkan Kendala</h2><button onClick={onClose} className="rounded-lg border px-2.5 py-1 text-sm">✕</button></div>
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
          <div>Staf: <b>{profile?.full_name}</b></div><div>Unit: <b>{unitName || '-'}</b></div>
          <div className="col-span-2">Misi: <b>{mission.title}</b> ({STATUS_LABEL[mission.status]}, {mission.progress}%)</div>
          <div className="col-span-2">Waktu: {now} WITA · Status: <b>{REPORT_STATUS.reported}</b></div>
        </div>
        <label className="block text-sm">Alasan laporan
          <select className="mt-1 w-full rounded-lg border p-2.5 text-sm" value={reason} onChange={e => setReason(e.target.value)}>{REPORT_REASONS.map(r => <option key={r}>{r}</option>)}</select></label>
        <label className="block text-sm">Keterangan tambahan
          <textarea className="mt-1 w-full rounded-lg border p-2.5 text-sm" rows={4} maxLength={1000} value={details} onChange={e => setDetails(e.target.value)} /></label>
        <label className="block text-sm">Foto bukti (opsional)
          <input type="file" accept="image/*" className="mt-1 block w-full text-sm" onChange={e => setPhoto(e.target.files?.[0] ?? null)} /></label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} onClick={submit} className="w-full rounded-xl bg-amber-600 p-3 font-medium text-white disabled:opacity-50">{busy ? 'Mengirim...' : 'Kirim Laporan'}</button>
        <p className="text-xs text-slate-500">Laporan langsung tersimpan tanpa menunggu persetujuan. Misi tetap berjalan dan progres Anda tidak hilang.</p>
      </div>
    </div>
  )
}
