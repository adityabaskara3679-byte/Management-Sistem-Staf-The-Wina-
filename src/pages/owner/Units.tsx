import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../services/supabase'
import { fetchActiveStaff } from '../../services/attendance'
import type { Profile, Unit } from '../../types'

interface Room { id: string; name: string; unit_id: string }

export default function OwnerUnits() {
  const [units, setUnits] = useState<Unit[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [staff, setStaff] = useState<Profile[]>([])
  const [access, setAccess] = useState<Set<string>>(new Set())
  const [name, setName] = useState('')
  const [roomUnit, setRoomUnit] = useState('')
  const [roomName, setRoomName] = useState('')
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const [u, r, s, a] = await Promise.all([
      supabase.from('units').select('*').order('name'),
      supabase.from('rooms').select('id,name,unit_id'),
      fetchActiveStaff(), supabase.from('staff_unit_access').select('*'),
    ])
    const un = (u.data as Unit[]) ?? []
    setUnits(un); setStaff(s); setRoomUnit(x => x || un[0]?.id || '')
    setRooms(((r.data as Room[]) ?? []).sort((x, y) => x.name.localeCompare(y.name, 'id', { numeric: true })))
    setAccess(new Set((a.data ?? []).map((x: { user_id: string; unit_id: string }) => `${x.user_id}|${x.unit_id}`)))
  }, [])
  useEffect(() => { load() }, [load])
  const report = (error: { message: string } | null, ok = '') => setMsg(error ? error.message : ok)

  const toggleAccess = async (uid: string, unit: string) => {
    const has = access.has(`${uid}|${unit}`)
    const { error } = has
      ? await supabase.from('staff_unit_access').delete().eq('user_id', uid).eq('unit_id', unit)
      : await supabase.from('staff_unit_access').insert({ user_id: uid, unit_id: unit })
    report(error); load()
  }
  const toggleActive = async (u: Unit) => { report((await supabase.from('units').update({ active: !u.active }).eq('id', u.id)).error); load() }
  const renameUnit = async (u: Unit) => {
    const n = window.prompt('Nama unit:', u.name); if (!n || n === u.name) return
    report((await supabase.from('units').update({ name: n.trim() }).eq('id', u.id)).error); load()
  }
  const delUnit = async (u: Unit) => {
    if (!window.confirm(`Hapus unit "${u.name}" beserta kamarnya? Unit yang sudah punya misi tidak bisa dihapus (nonaktifkan saja).`)) return
    report((await supabase.from('units').delete().eq('id', u.id)).error, 'Unit dihapus.'); load()
  }
  const addUnit = async (e: FormEvent) => {
    e.preventDefault()
    report((await supabase.from('units').insert({ name: name.trim() })).error, 'Unit ditambahkan.'); setName(''); load()
  }
  const addRoom = async (e: FormEvent) => {
    e.preventDefault()
    report((await supabase.from('rooms').insert({ unit_id: roomUnit, name: roomName.trim(), area_category: 'Guest Room' })).error, 'Kamar ditambahkan.'); setRoomName(''); load()
  }
  const renameRoom = async (r: Room) => {
    const n = window.prompt('Nama kamar:', r.name); if (!n || n === r.name) return
    report((await supabase.from('rooms').update({ name: n.trim() }).eq('id', r.id)).error); load()
  }
  const delRoom = async (r: Room) => {
    if (!window.confirm(`Hapus ${r.name}? Kamar yang sudah punya misi tidak bisa dihapus.`)) return
    report((await supabase.from('rooms').delete().eq('id', r.id)).error, 'Kamar dihapus.'); load()
  }

  const inp = 'rounded-lg border bg-white p-2 text-sm'
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Unit Usaha</h1>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <ul className="divide-y rounded-2xl bg-white shadow-sm">
        {units.map(u => (
          <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <div><div className="font-medium">{u.name}</div><div className="text-slate-500">{rooms.filter(r => r.unit_id === u.id).length} kamar</div></div>
            <div className="flex gap-2">
              <button onClick={() => renameUnit(u)} className="rounded-lg border px-3 py-1.5">Ubah nama</button>
              <button onClick={() => toggleActive(u)} className={`rounded-lg border px-3 py-1.5 ${u.active ? '' : 'bg-slate-100 text-slate-500'}`}>{u.active ? 'Aktif' : 'Nonaktif'}</button>
              <button onClick={() => delUnit(u)} className="rounded-lg border px-3 py-1.5 text-red-600">Hapus</button>
            </div>
          </li>
        ))}
      </ul>
      <form onSubmit={addUnit} className="flex gap-2 rounded-2xl bg-white p-3 shadow-sm">
        <input className={`${inp} min-w-0 flex-1`} placeholder="Nama unit baru" value={name} onChange={e => setName(e.target.value)} required />
        <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white">Tambah unit</button>
      </form>

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Kamar</h2>
        <div className="flex flex-wrap gap-2">
          <select className={inp} value={roomUnit} onChange={e => setRoomUnit(e.target.value)}>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
          <form onSubmit={addRoom} className="flex min-w-0 flex-1 gap-2">
            <input className={`${inp} min-w-0 flex-1`} placeholder="Nama kamar baru" value={roomName} onChange={e => setRoomName(e.target.value)} required />
            <button className="rounded-lg border px-4 py-2 text-sm">Tambah</button>
          </form>
        </div>
        <div className="flex flex-wrap gap-2">
          {rooms.filter(r => r.unit_id === roomUnit).map(r => (
            <span key={r.id} className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-sm">
              {r.name}
              <button onClick={() => renameRoom(r)} className="text-xs text-slate-500" title="Ubah nama">✎</button>
              <button onClick={() => delRoom(r)} className="text-xs text-red-600" title="Hapus">✕</button>
            </span>
          ))}
        </div>
      </section>

      <section className="overflow-x-auto rounded-2xl bg-white p-3 shadow-sm">
        <h2 className="mb-2 font-semibold">Akses staf ke unit (untuk mengambil misi dan absensi)</h2>
        <p className="mb-2 text-xs text-slate-500">Semua staf dapat memantau semua unit di Monitoring; akses ini hanya menentukan unit tempat staf mengambil misi.</p>
        {staff.length === 0 && <p className="text-sm text-slate-500">Belum ada staf yang disetujui.</p>}
        <table className="w-full text-left text-sm">
          <thead><tr><th className="p-2">Staf</th>{units.map(u => <th key={u.id} className="p-2 text-xs">{u.name.replace('The Wina ', '')}</th>)}</tr></thead>
          <tbody className="divide-y">
            {staff.map(s => (
              <tr key={s.id}><td className="p-2">{s.full_name}</td>
                {units.map(u => <td key={u.id} className="p-2"><input type="checkbox" checked={access.has(`${s.id}|${u.id}`)} onChange={() => toggleAccess(s.id, u.id)} /></td>)}</tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
