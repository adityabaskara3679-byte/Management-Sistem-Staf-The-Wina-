import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { fetchActiveStaff } from '../../services/attendance'
import { AREAS, JOB_TYPES, STATUS_LABEL, TYPE_LABEL } from '../../services/missions'
import MissionBadge from '../../components/missions/MissionBadge'
import type { MissionFull, Profile, Template, Unit } from '../../types'

interface Room { id: string; name: string; unit_id: string }
const empty = { title: '', description: '', unit_id: '', area: 'Guest Room', job_type: 'Room Cleaning', priority: 'normal', type: 'open', deadline: '', assigned_to: '', items: '', roomIds: [] as string[] }

export default function OwnerMissions() {
  const [list, setList] = useState<MissionFull[]>([])
  const [units, setUnits] = useState<Unit[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [staff, setStaff] = useState<Profile[]>([])
  const [tpls, setTpls] = useState<Template[]>([])
  const [filter, setFilter] = useState('')
  const [show, setShow] = useState(false)
  const [f, setF] = useState(empty)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [m, u, r, s, t] = await Promise.all([
      supabase.from('missions').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('units').select('*').eq('active', true).order('name'),
      supabase.from('rooms').select('id,name,unit_id'),
      fetchActiveStaff(),
      supabase.from('mission_templates').select('*').order('name'),
    ])
    setList((m.data as MissionFull[]) ?? [])
    const un = (u.data as Unit[]) ?? []
    setUnits(un); setStaff(s); setTpls((t.data as Template[]) ?? [])
    setRooms(((r.data as Room[]) ?? []).sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true })))
    setF(x => (x.unit_id || !un[0] ? x : { ...x, unit_id: un[0].id }))
  }, [])
  useEffect(() => { load() }, [load])

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  const unitRooms = rooms.filter(r => r.unit_id === f.unit_id)
  const toggleRoom = (id: string) => setF({ ...f, roomIds: f.roomIds.includes(id) ? f.roomIds.filter(x => x !== id) : [...f.roomIds, id] })
  const pickTemplate = (id: string) => {
    const t = tpls.find(x => x.id === id)
    if (t) setF({ ...f, job_type: JOB_TYPES.includes(t.job_type) ? t.job_type : f.job_type, items: t.items.join('\n'), title: f.title || t.name })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setMsg(''); setBusy(true)
    const items = f.items.split('\n').map(s => s.trim()).filter(Boolean)
    const targets: (string | null)[] = f.roomIds.length ? f.roomIds : [null]
    const errors: string[] = []
    for (const rid of targets) {
      const rn = rid ? rooms.find(r => r.id === rid)?.name : null
      const { error } = await supabase.rpc('create_mission', {
        p_title: rn ? `${f.title} - ${rn}` : f.title, p_description: f.description || null, p_unit_id: f.unit_id, p_area: f.area,
        p_job_type: f.job_type || null, p_priority: f.priority, p_type: f.type, p_deadline: f.deadline ? new Date(f.deadline).toISOString() : null,
        p_assigned_to: f.type === 'assigned' ? f.assigned_to || null : null, p_items: items, p_room_id: rid,
      })
      if (error) errors.push(`${rn ?? f.title}: ${error.message}`)
    }
    setBusy(false)
    const ok = targets.length - errors.length
    setMsg(`${ok} misi dibuat.${errors.length ? ' Gagal: ' + errors.join('; ') : ''}`)
    if (ok > 0) { setF({ ...empty, unit_id: f.unit_id }); setShow(false) }
    load()
  }

  const shown = list.filter(m => !filter || m.status === filter)
  const inp = 'w-full rounded-lg border p-2.5 text-sm'
  const unitName = (id: string) => units.find(u => u.id === id)?.name ?? ''
  const roomName = (id: string | null) => rooms.find(r => r.id === id)?.name

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Misi</h1>
        <button onClick={() => setShow(s => !s)} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white">{show ? 'Tutup' : '+ Buat Misi'}</button>
      </div>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}

      {show && (
        <form onSubmit={submit} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <select className={inp} defaultValue="" onChange={e => pickTemplate(e.target.value)}>
            <option value="">Template checklist (opsional)</option>{tpls.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <input className={inp} placeholder="Nama misi" value={f.title} onChange={set('title')} required />
          <textarea className={inp} placeholder="Deskripsi" rows={2} value={f.description} onChange={set('description')} />
          <div className="grid grid-cols-2 gap-2">
            <select className={inp} value={f.unit_id} onChange={e => setF({ ...f, unit_id: e.target.value, roomIds: [] })} required>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            <select className={inp} value={f.job_type} onChange={set('job_type')}>{JOB_TYPES.map(a => <option key={a}>{a}</option>)}</select>
            <select className={inp} value={f.area} onChange={set('area')}>{AREAS.map(a => <option key={a}>{a}</option>)}</select>
            <select className={inp} value={f.priority} onChange={set('priority')}>{['low', 'normal', 'high', 'urgent'].map(p => <option key={p}>{p}</option>)}</select>
            <input className={inp} type="datetime-local" value={f.deadline} onChange={set('deadline')} />
            <select className={inp} value={f.type} onChange={set('type')}>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v} Mission</option>)}</select>
            {f.type === 'assigned' && (
              <select className={inp} value={f.assigned_to} onChange={set('assigned_to')} required>
                <option value="">Pilih staf</option>{staff.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
              </select>
            )}
          </div>
          <div className="rounded-lg border p-2.5">
            <div className="mb-1 flex items-center justify-between text-sm">
              <b>Kamar (opsional; satu misi dibuat per kamar)</b>
              <button type="button" className="text-xs text-emerald-700" onClick={() => setF({ ...f, roomIds: f.roomIds.length === unitRooms.length ? [] : unitRooms.map(r => r.id) })}>
                {f.roomIds.length === unitRooms.length && unitRooms.length > 0 ? 'Kosongkan' : 'Pilih semua'}
              </button>
            </div>
            {unitRooms.length === 0 && <p className="text-xs text-slate-400">Unit ini belum punya kamar.</p>}
            <div className="flex flex-wrap gap-2">
              {unitRooms.map(r => (
                <label key={r.id} className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs ${f.roomIds.includes(r.id) ? 'border-emerald-500 bg-emerald-50' : ''}`}>
                  <input type="checkbox" className="mr-1" checked={f.roomIds.includes(r.id)} onChange={() => toggleRoom(r.id)} />{r.name}
                </label>
              ))}
            </div>
            {f.job_type === 'Room Cleaning' && <p className="mt-1 text-xs text-slate-500">Misi "Room Cleaning" dengan kamar akan tampil di Monitoring Kebersihan.</p>}
          </div>
          <textarea className={inp} rows={5} placeholder="Checklist (satu item per baris)" value={f.items} onChange={set('items')} />
          <button disabled={busy} className="w-full rounded-xl bg-emerald-600 p-2.5 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Menyimpan...' : 'Simpan Misi'}</button>
        </form>
      )}

      <select className="rounded-lg border bg-white p-2 text-sm" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">Semua status</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {shown.length === 0 && <p className="text-sm text-slate-500">Belum ada misi.</p>}
      {shown.map(m => (
        <Link key={m.id} to={`/owner/missions/${m.id}`} className="block rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2"><h3 className="truncate font-medium">{m.title}</h3><MissionBadge status={m.status} /></div>
          <div className="text-xs text-slate-500">{TYPE_LABEL[m.mission_type]} · {m.priority} · {unitName(m.unit_id)}{roomName((m as MissionFull & { room_id?: string | null }).room_id ?? null) ? ` · ${roomName((m as MissionFull & { room_id?: string | null }).room_id ?? null)}` : ''}</div>
          <div className="mt-2 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${m.progress}%` }} /></div>
        </Link>
      ))}
    </div>
  )
}
