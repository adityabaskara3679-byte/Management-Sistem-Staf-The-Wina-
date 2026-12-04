import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { toDataURL } from 'qrcode'
import { supabase } from '../../services/supabase'
import { AREAS, signedUrls } from '../../services/missions'
import MissionBadge from '../../components/missions/MissionBadge'
import type { GuestRequestRow, QrLocation, Unit } from '../../types'

const BASE = (import.meta.env.VITE_PUBLIC_URL as string | undefined) || window.location.origin

export default function OwnerGuests() {
  const [tab, setTab] = useState<'req' | 'qr'>('req')
  const [units, setUnits] = useState<Unit[]>([])
  const [locs, setLocs] = useState<QrLocation[]>([])
  const [reqs, setReqs] = useState<GuestRequestRow[]>([])
  const [mstatus, setMstatus] = useState<Record<string, string>>({})
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [qrs, setQrs] = useState<Record<string, string>>({})
  const [unitId, setUnitId] = useState('')
  const [label, setLabel] = useState('')
  const [area, setArea] = useState('Common Area')
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const [u, l, r] = await Promise.all([
      supabase.from('units').select('*').order('name'),
      supabase.from('qr_locations').select('*').order('label'),
      supabase.from('guest_requests').select('*').order('created_at', { ascending: false }).limit(100),
    ])
    const un = (u.data as Unit[]) ?? []
    setUnits(un); setUnitId(x => x || un[0]?.id || '')
    setLocs((l.data as QrLocation[]) ?? [])
    const rq = (r.data as GuestRequestRow[]) ?? []
    setReqs(rq)
    const ids = rq.map(x => x.mission_id).filter(Boolean) as string[]
    if (ids.length) {
      const m = await supabase.from('missions').select('id,status').in('id', ids)
      setMstatus(Object.fromEntries((m.data ?? []).map((x: { id: string; status: string }) => [x.id, x.status])))
    }
    setPhotos(await signedUrls(rq.map(x => x.photo_path).filter(Boolean) as string[], 'guest-photos'))
  }, [])
  useEffect(() => { load() }, [load])

  useEffect(() => {
    locs.forEach(async l => {
      if (qrs[l.token]) return
      const url = await toDataURL(`${BASE}/guest/${l.token}`, { width: 280, margin: 1 })
      setQrs(q => ({ ...q, [l.token]: url }))
    })
  }, [locs, qrs])

  const unit = units.find(u => u.id === unitId)
  const unitLocs = locs.filter(l => l.unit_id === unitId)
  const label_of = (id: string | null) => { const l = locs.find(x => x.id === id); return l ? l.label : '-' }
  const unit_of = (id: string) => units.find(u => u.id === id)?.name ?? ''

  const genRooms = async () => {
    if (!unit) return
    const r = await supabase.from('rooms').select('id,name').eq('unit_id', unit.id)
    const haveRoom = new Set(unitLocs.map(l => l.room_id))
    const rows = (r.data ?? []).filter((x: { id: string }) => !haveRoom.has(x.id))
      .map((x: { id: string; name: string }) => ({ unit_id: unit.id, room_id: x.id, label: x.name, area_category: 'Guest Room' }))
    if (!rows.length) setMsg('QR semua kamar sudah ada.')
    else { const { error } = await supabase.from('qr_locations').insert(rows); setMsg(error ? error.message : `${rows.length} QR dibuat.`) }
    load()
  }
  const addArea = async (e: FormEvent) => {
    e.preventDefault()
    const { error } = await supabase.from('qr_locations').insert({ unit_id: unitId, label: label.trim(), area_category: area })
    setMsg(error ? error.message : 'QR area dibuat.'); setLabel(''); load()
  }
  const toggle = async (l: QrLocation) => { await supabase.from('qr_locations').update({ active: !l.active }).eq('id', l.id); load() }

  const tabBtn = (k: 'req' | 'qr', t: string) => (
    <button onClick={() => setTab(k)} className={`rounded-lg px-4 py-2 text-sm ${tab === k ? 'bg-emerald-600 text-white' : 'border bg-white'}`}>{t}</button>
  )
  const inp = 'rounded-lg border bg-white p-2.5 text-sm'

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Guest Request</h1>
      <div className="flex gap-2">{tabBtn('req', `Permintaan (${reqs.length})`)}{tabBtn('qr', 'QR Code')}</div>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}

      {tab === 'req' && (
        <>
          {reqs.length === 0 && <p className="text-sm text-slate-500">Belum ada permintaan tamu.</p>}
          {reqs.map(r => (
            <div key={r.id} className="space-y-1 rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-medium">{r.request_type}</div><div className="text-sm text-slate-600">{unit_of(r.unit_id)} · {label_of(r.location_id)}</div></div>
                {r.mission_id && mstatus[r.mission_id] && <MissionBadge status={mstatus[r.mission_id]} />}
              </div>
              {r.message && <p className="text-sm">{r.message}</p>}
              {r.photo_path && photos[r.photo_path] && <a href={photos[r.photo_path]} target="_blank" rel="noreferrer"><img src={photos[r.photo_path]} alt="" className="h-24 w-24 rounded-lg object-cover" /></a>}
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{new Date(r.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })} WITA</span>
                {r.mission_id && <Link className="text-emerald-700" to={`/owner/missions/${r.mission_id}`}>Lihat misi →</Link>}
              </div>
            </div>
          ))}
        </>
      )}

      {tab === 'qr' && (
        <>
          <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            Alamat di QR: <b>{BASE}</b>. Agar bisa dipindai dari HP tamu, aplikasi harus online (Tahap 10) atau isi VITE_PUBLIC_URL di .env.
          </p>
          <div className="flex flex-wrap gap-2">
            <select className={inp} value={unitId} onChange={e => setUnitId(e.target.value)}>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            <button onClick={genRooms} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white">Buat QR semua kamar ({unit?.room_count ?? 0})</button>
          </div>
          <form onSubmit={addArea} className="flex flex-wrap gap-2 rounded-2xl bg-white p-3 shadow-sm">
            <input className={`${inp} min-w-0 flex-1`} placeholder="Area bersama (mis. Lobby, Kolam)" value={label} onChange={e => setLabel(e.target.value)} required />
            <select className={inp} value={area} onChange={e => setArea(e.target.value)}>{AREAS.map(a => <option key={a}>{a}</option>)}</select>
            <button className="rounded-lg border px-4 py-2 text-sm">Tambah QR area</button>
          </form>
          {unitLocs.length === 0 && <p className="text-sm text-slate-500">Belum ada QR untuk unit ini.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {unitLocs.map(l => (
              <div key={l.id} className={`space-y-2 rounded-2xl bg-white p-3 text-center shadow-sm ${l.active ? '' : 'opacity-50'}`}>
                {qrs[l.token] ? <img src={qrs[l.token]} alt={`QR ${l.label}`} className="mx-auto h-36 w-36" /> : <div className="mx-auto h-36 w-36 bg-slate-100" />}
                <div className="text-sm font-medium">{l.label}</div>
                <div className="flex justify-center gap-2 text-xs">
                  {qrs[l.token] && <a className="rounded-lg border px-2 py-1" href={qrs[l.token]} download={`QR-${unit?.name ?? 'unit'}-${l.label}.png`}>Unduh</a>}
                  <button className="rounded-lg border px-2 py-1" onClick={() => toggle(l)}>{l.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
