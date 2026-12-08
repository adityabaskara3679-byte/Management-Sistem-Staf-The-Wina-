import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import StatusBadge from '../../components/common/StatusBadge'
import type { AccountStatus, Profile, Role } from '../../types'

interface Account extends Profile { role: Role; start_date?: string | null }
interface RoleChange { id: number; target_name: string | null; old_role: Role; new_role: Role; changed_by_name: string | null; created_at: string }
type Filter = 'all' | 'owner' | 'staff' | 'pending'

const RoleBadge = ({ role }: { role: Role }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs ${role === 'owner' ? 'bg-violet-100 text-violet-800' : 'bg-slate-100 text-slate-700'}`}>{role === 'owner' ? 'Owner' : 'Staf'}</span>
)
const dt = (s: string) => new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function OwnerStaff() {
  const { session } = useAuth()
  const me = session?.user.id ?? ''
  const [rows, setRows] = useState<Account[]>([])
  const [changes, setChanges] = useState<RoleChange[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [p, r, c] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('user_roles').select('user_id,role'),
      supabase.from('role_changes').select('*').order('id', { ascending: false }).limit(20),
    ])
    setError(p.error?.message ?? r.error?.message ?? '')
    const roles = new Map(((r.data ?? []) as { user_id: string; role: Role }[]).map(x => [x.user_id, x.role]))
    setRows(((p.data ?? []) as Profile[]).map(x => ({ ...x, role: roles.get(x.id) ?? 'staff' })))
    setChanges((c.data as RoleChange[]) ?? [])
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const setStatus = async (id: string, status: AccountStatus) => {
    const { error } = await supabase.from('profiles').update({ status }).eq('id', id)
    setMsg(error ? error.message : ''); load()
  }
  const changeRole = async (a: Account, role: Role) => {
    if (busy) return
    const text = role === 'owner'
      ? `Jadikan ${a.full_name} OWNER?\n\nOwner dapat melihat dan mengubah semua data (termasuk penggajian) dan mengelola akun lain. Ia tidak lagi muncul di daftar staf (absensi dan penggajian).`
      : `Turunkan ${a.full_name} menjadi STAF?\n\nIa kehilangan akses owner. Atur akses unit kerjanya di menu Unit Usaha agar bisa mengambil misi.`
    if (!window.confirm(text)) return
    setBusy(true); setMsg('')
    const { error } = await supabase.rpc('set_user_role', { p_user: a.id, p_role: role })
    setBusy(false)
    setMsg(error ? error.message : `${a.full_name} sekarang ${role === 'owner' ? 'Owner' : 'Staf'}.`)
    load()
  }

  const count = (f: Filter) => rows.filter(a => (f === 'all' ? true : f === 'pending' ? a.status === 'pending' : a.role === f)).length
  const shown = useMemo(() => rows.filter(a =>
    (filter === 'all' ? true : filter === 'pending' ? a.status === 'pending' : a.role === filter) &&
    (a.full_name + ' ' + a.username).toLowerCase().includes(search.toLowerCase())), [rows, filter, search])

  const btn = 'rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50'
  const chip = (f: Filter, label: string) => (
    <button onClick={() => setFilter(f)} className={`rounded-lg px-3 py-1.5 text-sm ${filter === f ? 'bg-emerald-600 text-white' : 'border bg-white'}`}>{label} ({count(f)})</button>
  )

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Staf & Akun</h1>
      <p className="text-sm text-slate-500">Tentukan peran setiap akun. <b>Owner</b> mengelola seluruh sistem; <b>Staf</b> menjalankan pekerjaan. Hanya akun yang sudah disetujui yang bisa dijadikan Owner.</p>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Gagal memuat: {error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {chip('all', 'Semua')}{chip('owner', 'Owner')}{chip('staff', 'Staf')}{chip('pending', 'Menunggu persetujuan')}
        <input className="min-w-0 flex-1 rounded-lg border bg-white px-3 py-1.5 text-sm" placeholder="Cari nama atau username" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {loading && <p className="text-sm text-slate-500">Memuat...</p>}
      {!loading && shown.length === 0 && <p className="text-sm text-slate-500">Tidak ada akun.</p>}
      <ul className="divide-y rounded-2xl bg-white shadow-sm">
        {shown.map(a => {
          const self = a.id === me
          return (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 font-medium">{a.full_name} <RoleBadge role={a.role} /> <StatusBadge status={a.status} />{self && <span className="text-xs text-slate-400">(Anda)</span>}</div>
                <div className="text-slate-500">@{a.username} · {a.whatsapp ?? '-'}{a.start_date ? ` · mulai ${a.start_date}` : ''}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {a.role === 'staff' && <>
                  {a.status === 'pending' && <><button className={`${btn} bg-emerald-600 text-white`} onClick={() => setStatus(a.id, 'approved')}>Setujui</button><button className={btn} onClick={() => setStatus(a.id, 'rejected')}>Tolak</button></>}
                  {a.status === 'approved' && <button className={btn} onClick={() => window.confirm(`Suspend ${a.full_name}?`) && setStatus(a.id, 'suspended')}>Suspend</button>}
                  {(a.status === 'suspended' || a.status === 'rejected') && <button className={btn} onClick={() => setStatus(a.id, 'approved')}>Aktifkan</button>}
                  <button disabled={busy || a.status !== 'approved'} title={a.status !== 'approved' ? 'Setujui akun terlebih dahulu' : ''} className={`${btn} border-violet-400 text-violet-700`} onClick={() => changeRole(a, 'owner')}>Jadikan Owner</button>
                </>}
                {a.role === 'owner' && !self && <button disabled={busy} className={`${btn} text-red-600`} onClick={() => changeRole(a, 'staff')}>Jadikan Staf</button>}
              </div>
            </li>
          )
        })}
      </ul>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-semibold">Riwayat perubahan peran</h2>
        {changes.length === 0 && <p className="text-sm text-slate-400">Belum ada perubahan peran.</p>}
        <ul className="divide-y text-sm">
          {changes.map(c => (
            <li key={c.id} className="py-1.5"><b>{c.target_name ?? 'Akun'}</b>: {c.old_role === 'owner' ? 'Owner' : 'Staf'} → <b>{c.new_role === 'owner' ? 'Owner' : 'Staf'}</b>
              <span className="text-xs text-slate-500"> · oleh {c.changed_by_name ?? '-'} · {dt(c.created_at)}</span></li>
          ))}
        </ul>
      </section>
    </div>
  )
}
