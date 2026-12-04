import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import { REPORT_STATUS, signedUrls, uploadPhoto, TYPE_LABEL } from '../../services/missions'
import MissionBadge from './MissionBadge'
import ReportModal from './ReportModal'
import type { ChecklistItem, HistoryRow, MissionFull, MissionPhoto, MissionReportRow } from '../../types'

export default function MissionDetail() {
  const { id = '' } = useParams()
  const { session, role } = useAuth()
  const uid = session?.user.id ?? ''
  const [m, setM] = useState<MissionFull | null>(null)
  const [items, setItems] = useState<ChecklistItem[]>([])
  const [members, setMembers] = useState<string[]>([])
  const [photos, setPhotos] = useState<MissionPhoto[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [hist, setHist] = useState<HistoryRow[]>([])
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [reports, setReports] = useState<MissionReportRow[]>([])
  const [guest, setGuest] = useState<{ message: string | null; photo_path: string | null; request_type: string } | null>(null)
  const [guestUrl, setGuestUrl] = useState('')

  const load = useCallback(async () => {
    const [mr, cl, as, ph, hi, pr] = await Promise.all([
      supabase.from('missions').select('*').eq('id', id).maybeSingle(),
      supabase.from('mission_checklists').select('*').eq('mission_id', id).order('sort_order'),
      supabase.from('mission_assignments').select('user_id').eq('mission_id', id),
      supabase.from('mission_photos').select('*').eq('mission_id', id).order('created_at'),
      supabase.from('mission_history').select('*').eq('mission_id', id).order('created_at', { ascending: false }),
      supabase.from('profiles').select('id,full_name'),
    ])
    if (!mr.data) { setMissing(true); return }
    const mm = mr.data as MissionFull
    setM(mm); setNote(n => n || mm.staff_note || '')
    setItems((cl.data as ChecklistItem[]) ?? [])
    setMembers((as.data ?? []).map((r: { user_id: string }) => r.user_id))
    const p = (ph.data as MissionPhoto[]) ?? []
    setPhotos(p); setUrls(await signedUrls(p.map(x => x.path)))
    setHist((hi.data as HistoryRow[]) ?? [])
    const gr = await supabase.from('guest_requests').select('message,photo_path,request_type').eq('mission_id', id).maybeSingle()
    setGuest(gr.data ?? null)
    if (gr.data?.photo_path) { const gu = await signedUrls([gr.data.photo_path], 'guest-photos'); setGuestUrl(gu[gr.data.photo_path] ?? '') }
    const rp = await supabase.from('mission_reports').select('*').eq('mission_id', id).order('created_at', { ascending: false })
    setReports((rp.data as MissionReportRow[]) ?? [])
    setNames(new Map((pr.data ?? []).map((r: { id: string; full_name: string }) => [r.id, r.full_name])))
  }, [id])
  useEffect(() => { load() }, [load])

  const act = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok = '') => {
    setBusy(true); setMsg('')
    const { error } = await fn()
    setMsg(error ? error.message : ok)
    setBusy(false); load()
  }
  const rpc = (fn: string, args: Record<string, unknown> = {}) => () => supabase.rpc(fn, { p_id: id, ...args })

  const onFile = async (kind: MissionPhoto['kind'], f?: File) => {
    if (!f) return
    setBusy(true); setMsg('Mengunggah foto...')
    const err = await uploadPhoto(id, kind, f, uid)
    setMsg(err ?? 'Foto terunggah.'); setBusy(false); load()
  }

  if (missing) return <p className="text-sm text-slate-500">Misi tidak ditemukan atau Anda tidak punya akses.</p>
  if (!m) return <p className="text-sm text-slate-500">Memuat...</p>

  const owner = role === 'owner'
  const member = m.assigned_to === uid || members.includes(uid)
  const hasRequired = items.some(i => i.required)
  const hasOptional = items.some(i => !i.required)
  const allRequiredDone = items.filter(i => i.required).every(i => i.done)
  const renderItem = (i: ChecklistItem) => (
    <li key={i.id}>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={i.done} disabled={busy || owner || !member || m!.status !== 'in_progress'}
          onChange={e => act(() => supabase.rpc('set_checklist', { p_item: i.id, p_done: e.target.checked }))} />
        <span className={i.done ? 'text-slate-400 line-through' : ''}>{i.label}</span>
        {i.done && i.done_by && <span className="text-xs text-slate-400">({names.get(i.done_by) ?? 'Staf'})</span>}
      </label>
    </li>
  )
  const back = owner ? '/owner/missions' : '/staff/missions'
  const btn = 'rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-50'
  const nm = (u: string | null) => (u ? names.get(u) ?? 'Staf' : '-')
  const dt = (s: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }) : '-')

  return (
    <div className="space-y-4">
      <Link to={back} className="text-sm text-emerald-700">← Kembali</Link>
      <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-lg font-semibold">{m.title}</h1><MissionBadge status={m.status} />
        </div>
        <p className="text-sm text-slate-600">{m.description}</p>
        <div className="text-xs text-slate-500">
          {TYPE_LABEL[m.mission_type]} · {m.priority} · {m.job_type ?? '-'} · {m.area_category ?? '-'} · Deadline: {dt(m.deadline)}
        </div>
        <div className="text-xs text-slate-500">
          Penanggung jawab: {nm(m.assigned_to)}{members.length > 0 && ` · Anggota: ${members.map(nm).join(', ')}`}
        </div>
        <div className="text-xs text-slate-500">Diambil: {dt(m.taken_at)} · Mulai: {dt(m.started_at)} · Selesai: {dt(m.completed_at)}</div>
        <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${m.progress}%` }} /></div>
        <div className="text-xs text-slate-500">Progres {m.progress}%</div>
        {m.revision_reason && m.status === 'revision_required' && (
          <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">Revisi: {m.revision_reason}</p>
        )}
      </div>

      {guest && (
        <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm">
          <b>Permintaan tamu: {guest.request_type}</b>
          {guest.message && <p>{guest.message}</p>}
          {guestUrl && <a href={guestUrl} target="_blank" rel="noreferrer"><img src={guestUrl} alt="" className="h-28 w-28 rounded-lg object-cover" /></a>}
        </div>
      )}

      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}

      {!owner && (
        <div className="flex flex-wrap gap-2">
          {m.status === 'available' && m.mission_type !== 'team' && (
            <button disabled={busy} className={`${btn} bg-emerald-600 text-white`} onClick={() => act(() => supabase.rpc('take_mission', { p_mission_id: id }), 'Misi diambil.')}>Take Mission</button>
          )}
          {m.mission_type === 'team' && !member && !['completed', 'cancelled'].includes(m.status) && (
            <button disabled={busy} className={`${btn} bg-emerald-600 text-white`} onClick={() => act(rpc('join_mission'), 'Anda bergabung.')}>Join Mission</button>
          )}
          {member && ['accepted', 'paused', 'revision_required'].includes(m.status) && (
            <button disabled={busy} className={`${btn} bg-emerald-600 text-white`} onClick={() => act(rpc('start_mission'), 'Misi dimulai.')}>
              {m.status === 'accepted' ? 'Start Mission' : m.status === 'paused' ? 'Lanjutkan' : 'Mulai Perbaikan'}
            </button>
          )}
          {member && m.status === 'in_progress' && <button disabled={busy} className={`${btn} border`} onClick={() => act(rpc('pause_mission'), 'Misi dijeda.')}>Jeda</button>}
          {member && ['accepted', 'in_progress', 'paused', 'revision_required'].includes(m.status) && (
            <button disabled={busy} className={`${btn} border border-amber-500 text-amber-700`} onClick={() => setShowReport(true)}>Laporkan</button>
          )}
          {member && m.status === 'in_progress' && (hasOptional || m.revision_reason) && (
            <button disabled={busy || !allRequiredDone} className={`${btn} bg-emerald-700 text-white`}
              onClick={() => window.confirm('Selesaikan misi ini? Checklist tambahan yang tidak dicentang tidak masalah.') && act(rpc('complete_mission'), m.revision_reason ? 'Perbaikan selesai.' : 'Misi selesai.')}>
              {m.revision_reason ? 'Selesaikan Perbaikan' : 'Selesaikan Misi'}
            </button>
          )}
        </div>
      )}
      {owner && (
        <div className="flex gap-2">
          {m.status === 'completed' && (
            <button disabled={busy} className={`${btn} bg-red-600 text-white`} onClick={() => {
              const r = window.prompt('Alasan revisi:'); if (r) act(rpc('request_revision', { p_reason: r }), 'Revisi diminta.')
            }}>Minta Revisi</button>
          )}
          {!['completed', 'cancelled'].includes(m.status) && (
            <button disabled={busy} className={`${btn} border`} onClick={() => window.confirm('Batalkan misi ini?') && act(rpc('cancel_mission'), 'Misi dibatalkan.')}>Batalkan Misi</button>
          )}
        </div>
      )}

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-semibold">Checklist</h2>
        {items.length === 0 && <p className="text-sm text-slate-500">Misi ini tanpa checklist.</p>}
        {items.some(i => i.required) && (
          <div>
            {hasOptional && <h3 className="mb-1 text-sm font-medium">Checklist Wajib</h3>}
            <ul className="space-y-1">{items.filter(i => i.required).map(renderItem)}</ul>
          </div>
        )}
        {hasOptional && (
          <div className="mt-4 space-y-1 rounded-xl border border-dashed p-3">
            <h3 className="text-sm font-semibold">Checklist Tambahan (Opsional)</h3>
            <p className="text-xs text-slate-500">Kegiatan berikut dilakukan sesuai kondisi kamar dan kebutuhan pembersihan. Setiap tugas memiliki kotak centang yang dapat dipilih secara mandiri oleh staf. Tidak wajib dicentang untuk menyelesaikan misi.</p>
            <ul className="space-y-1 pt-1">{items.filter(i => !i.required).map(renderItem)}</ul>
          </div>
        )}
        {!owner && member && m.status === 'in_progress' && hasOptional && allRequiredDone && (
          <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">Semua checklist wajib selesai. Centang checklist tambahan bila ada yang dikerjakan, lalu tekan "Selesaikan Misi".</p>
        )}
        {!owner && member && m.status === 'in_progress' && !hasRequired && (
          <div className="mt-3 flex gap-2">
            {[25, 50, 75, 100].map(p => (
              <button key={p} disabled={busy} className={`${btn} flex-1 border`} onClick={() => act(rpc('set_progress', { p_progress: p }))}>{p}%</button>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Foto</h2>
        {(['before', 'after'] as const).map(k => (
          <div key={k}>
            <div className="mb-1 flex items-center justify-between text-sm">
              <b>{k === 'before' ? 'Sebelum' : 'Sesudah'}</b>
              {(member || owner) && (
                <label className="cursor-pointer rounded-lg border px-3 py-1 text-xs">
                  + Foto<input type="file" accept="image/*" className="hidden" disabled={busy} onChange={e => { onFile(k, e.target.files?.[0]); e.target.value = '' }} />
                </label>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {photos.filter(p => p.kind === k).map(p => urls[p.path]
                ? <a key={p.id} href={urls[p.path]} target="_blank" rel="noreferrer"><img src={urls[p.path]} className="h-24 w-24 rounded-lg object-cover" /></a>
                : <div key={p.id} className="h-24 w-24 rounded-lg bg-slate-100" />)}
              {photos.filter(p => p.kind === k).length === 0 && <span className="text-xs text-slate-400">Belum ada foto.</span>}
            </div>
          </div>
        ))}
      </section>

      {showReport && <ReportModal mission={m} onClose={() => setShowReport(false)} onDone={() => { setMsg('Laporan terkirim ke Owner.'); load() }} />}
      {reports.length > 0 && (
        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="mb-2 font-semibold">Laporan ({reports.length})</h2>
          <ul className="divide-y text-sm">{reports.map(r => (
            <li key={r.id} className="space-y-0.5 py-2">
              <div className="flex justify-between gap-2"><b>{r.reason}</b><span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{REPORT_STATUS[r.status]}</span></div>
              {r.details && <div className="text-slate-600">{r.details}</div>}
              <div className="text-xs text-slate-500">{dt(r.created_at)} · {nm(r.reporter_id)} · progres saat itu {r.progress_snapshot}%</div>
              {r.owner_note && <div className="rounded bg-emerald-50 p-1.5 text-xs">Tindak lanjut Owner: {r.owner_note}</div>}
            </li>))}</ul>
        </section>
      )}

      {member && (
        <section className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-semibold">Catatan staf</h2>
          <textarea value={note} onChange={e => setNote(e.target.value)} className="w-full rounded-lg border p-2.5 text-sm" rows={3} />
          <button disabled={busy} className={`${btn} border`} onClick={() => act(rpc('set_note', { p_note: note }), 'Catatan tersimpan.')}>Simpan catatan</button>
        </section>
      )}
      {owner && m.staff_note && <section className="rounded-2xl bg-white p-4 text-sm shadow-sm"><b>Catatan staf:</b> {m.staff_note}</section>}

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-semibold">Riwayat</h2>
        <ul className="space-y-1 text-xs text-slate-600">
          {hist.map(h => (
            <li key={h.id}>{dt(h.created_at)} · <b>{h.action}</b> · {nm(h.user_id)}
              {h.old_status !== h.new_status && h.new_status ? ` · ${h.old_status ?? '-'} → ${h.new_status}` : ''}
              {h.old_progress !== h.new_progress && h.new_progress != null ? ` · ${h.old_progress}% → ${h.new_progress}%` : ''}
              {h.note ? ` · ${h.note}` : ''}</li>
          ))}
        </ul>
      </section>
    </div>
  )
}
