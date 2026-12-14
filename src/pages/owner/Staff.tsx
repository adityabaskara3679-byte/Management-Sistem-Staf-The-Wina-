import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import StatusBadge from '../../components/common/StatusBadge'
import type { AccountStatus, Role } from '../../types'

interface Account {
  id: string; email: string | null; full_name: string; username: string; whatsapp: string | null; status: AccountStatus
  start_date: string | null; role: Role; email_confirmed: boolean; created_at: string; last_sign_in_at: string | null
}
interface RoleChange { id: number; target_name: string | null; old_role: Role; new_role: Role; changed_by_name: string | null; created_at: string }
type Filter = 'all' | 'owner' | 'staff' | 'pending'

const RoleBadge = ({ role, primary }: { role: Role; primary?: boolean }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs ${role === 'owner' ? 'bg-violet-100 text-violet-800' : 'bg-slate-100 text-slate-700'}`}>
    {role === 'owner' ? (primary ? 'Owner Utama' : 'Owner') : 'Staf'}
  </span>
)
const dt = (s: string) => new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function OwnerStaff() {
  const { session } = useAuth()
  const me = session?.user.id ?? ''
  const [rows, setRows] = useState<Account[]>([])
  const [changes, setChanges] = useState<RoleChange[]>([])
  const [primaryEmail, setPrimaryEmail] = useState('')
  const [isPrimary, setIsPrimary] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [emailInput, setEmailInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [a, c, info] = await Promise.all([
      supabase.rpc('admin_list_accounts'),
      supabase.from('role_changes').select('*').order('id', { ascending: false }).limit(20),
      supabase.rpc('owner_console_info'),
    ])
    setError(a.error ? `${a.error.message}. Pastikan migrasi 011_primary_owner_and_user_delete.sql sudah dijalankan.` : '')
    setRows((a.data as Account[]) ?? [])
    setChanges((c.data as RoleChange[]) ?? [])
    const i = (info.data as { primary_email: string | null; is_primary: boolean }[] | null)?.[0]
    setPrimaryEmail(i?.primary_email ?? ''); setIsPrimary(!!i?.is_primary)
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
      ? `Jadikan ${a.full_name} (${a.email}) OWNER?\n\nOwner dapat melihat dan mengubah semua data (termasuk penggajian) dan mengelola akun lain. Ia tidak lagi muncul di daftar staf (absensi dan penggajian).`
      : `Turunkan ${a.full_name} (${a.email}) menjadi STAF?\n\nIa kehilangan akses owner. Atur akses unit kerjanya di menu Unit Usaha agar bisa mengambil misi.`
    if (!window.confirm(text)) return
    setBusy(true); setMsg('')
    const { error } = await supabase.rpc('set_user_role', { p_user: a.id, p_role: role })
    setBusy(false)
    setMsg(error ? error.message : `${a.full_name} sekarang ${role === 'owner' ? 'Owner' : 'Staf'}.`)
    load()
  }
  const promoteByEmail = () => {
    const e = emailInput.trim().toLowerCase()
    if (!e) return
    const a = rows.find(x => (x.email ?? '').toLowerCase() === e)
    if (!a) return setMsg('Email belum terdaftar. Minta orang tersebut mendaftar lebih dulu di halaman Daftar, lalu setujui akunnya.')
    if (a.role === 'owner') return setMsg('Akun ini sudah Owner.')
    if (a.status !== 'approved') return setMsg('Akun ditemukan tetapi belum disetujui. Klik "Setujui" pada daftar di bawah dulu.')
    changeRole(a, 'owner').then(() => setEmailInput(''))
  }

  const count = (f: Filter) => rows.filter(a => (f === 'all' ? true : f === 'pending' ? a.status === 'pending' : a.role === f)).length
  const shown = useMemo(() => rows.filter(a =>
    (filter === 'all' ? true : filter === 'pending' ? a.status === 'pending' : a.role === filter) &&
    `${a.full_name} ${a.username} ${a.email ?? ''}`.toLowerCase().includes(search.toLowerCase())), [rows, filter, search])

  const btn = 'rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50'
  const chip = (f: Filter, label: string) => (
    <button onClick={() => setFilter(f)} className={`rounded-lg px-3 py-1.5 text-sm ${filter === f ? 'bg-emerald-600 text-white' : 'border bg-white'}`}>{label} ({count(f)})</button>
  )

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Staf & Akun</h1>
      <p className="text-sm text-slate-500">Setiap orang yang mendaftar muncul di sini beserta emailnya. <b>Owner</b> mengelola seluruh sistem; <b>Staf</b> menjalankan pekerjaan.</p>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Gagal memuat: {error}</p>}

      {isPrimary ? (
        <section className="space-y-2 rounded-2xl border border-violet-200 bg-violet-50 p-3">
          <h2 className="text-sm font-semibold">Jadikan Owner berdasarkan email</h2>
          <p className="text-xs text-slate-600">Anda adalah Owner Utama. Hanya Anda yang dapat menentukan siapa yang menjadi Owner atau Staf. Orang tersebut harus sudah mendaftar dan disetujui.</p>
          <div className="flex gap-2">
            <input type="email" className="min-w-0 flex-1 rounded-lg border bg-white px-3 py-2 text-sm" placeholder="email@contoh.com" value={emailInput} onChange={e => setEmailInput(e.target.value)} />
            <button disabled={busy || !emailInput.trim()} onClick={promoteByEmail} className="rounded-lg bg-violet-600 px-4 py-2 text-sm text-white disabled:opacity-50">Jadikan Owner</button>
          </div>
        </section>
      ) : (
        !loading && !error && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Hanya Owner Utama{primaryEmail ? ` (${primaryEmail})` : ''} yang dapat mengubah peran akun. Anda tetap dapat menyetujui, menolak, dan men-suspend staf.</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {chip('all', 'Semua')}{chip('owner', 'Owner')}{chip('staff', 'Staf')}{chip('pending', 'Menunggu persetujuan')}
        <input className="min-w-0 flex-1 rounded-lg border bg-white px-3 py-1.5 text-sm" placeholder="Cari nama, username, atau email" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {loading && <p className="text-sm text-slate-500">Memuat...</p>}
      {!loading && shown.length === 0 && !error && <p className="text-sm text-slate-500">Tidak ada akun.</p>}
      <ul className="divide-y rounded-2xl bg-white shadow-sm">
        {shown.map(a => {
          const self = a.id === me
          const primary = (a.email ?? '').toLowerCase() === primaryEmail.toLowerCase() && primaryEmail !== ''
          return (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 font-medium">{a.full_name} <RoleBadge role={a.role} primary={primary} /> <StatusBadge status={a.status} />{self && <span className="text-xs text-slate-400">(Anda)</span>}</div>
                <div className="truncate text-slate-600">{a.email ?? '-'}{!a.email_confirmed && <span className="ml-1 text-xs text-amber-700">(email belum dikonfirmasi)</span>}</div>
                <div className="text-xs text-slate-500">@{a.username} · {a.whatsapp ?? '-'}{a.start_date ? ` · mulai ${a.start_date}` : ''}{a.last_sign_in_at ? ` · login terakhir ${dt(a.last_sign_in_at)}` : ''}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {a.role === 'staff' && <>
                  {a.status === 'pending' && <><button className={`${btn} bg-emerald-600 text-white`} onClick={() => setStatus(a.id, 'approved')}>Setujui</button><button className={btn} onClick={() => setStatus(a.id, 'rejected')}>Tolak</button></>}
                  {a.status === 'approved' && <button className={btn} onClick={() => window.confirm(`Suspend ${a.full_name}?`) && setStatus(a.id, 'suspended')}>Suspend</button>}
                  {(a.status === 'suspended' || a.status === 'rejected') && <button className={btn} onClick={() => setStatus(a.id, 'approved')}>Aktifkan</button>}
                  {isPrimary && <button disabled={busy || a.status !== 'approved'} title={a.status !== 'approved' ? 'Setujui akun terlebih dahulu' : ''} className={`${btn} border-violet-400 text-violet-700`} onClick={() => changeRole(a, 'owner')}>Jadikan Owner</button>}
                </>}
                {a.role === 'owner' && isPrimary && !self && !primary && <button disabled={busy} className={`${btn} text-red-600`} onClick={() => changeRole(a, 'staff')}>Jadikan Staf</button>}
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
