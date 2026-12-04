import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import PasswordInput from '../../components/common/PasswordInput'

export default function Register() {
  const [f, setF] = useState({ full_name: '', username: '', email: '', whatsapp: '', start_date: '', password: '', confirm: '' })
  const [photo, setPhoto] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (!/^[a-z0-9_.]{3,30}$/i.test(f.username)) return setError('Username 3-30 karakter: huruf, angka, titik, atau garis bawah.')
    if (f.password.length < 8) return setError('Password minimal 8 karakter.')
    if (f.password !== f.confirm) return setError('Konfirmasi password tidak cocok.')
    if (photo && (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 2 * 1024 * 1024)) return setError('Foto profil: JPG/PNG/WebP, maksimal 2 MB.')
    setBusy(true)
    const { data, error } = await supabase.auth.signUp({
      email: f.email, password: f.password,
      options: { data: { full_name: f.full_name, username: f.username.toLowerCase(), whatsapp: f.whatsapp, start_date: f.start_date } },
    })
    if (error) { setBusy(false); return setError(error.message.includes('profiles_username_key') ? 'Username sudah dipakai.' : error.message) }
    // Foto profil hanya bisa diunggah jika sesi langsung aktif; jika tidak, tambahkan nanti lewat menu Profil.
    if (photo && data.session && data.user) {
      const ext = photo.type === 'image/png' ? 'png' : photo.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${data.user.id}/avatar.${ext}`
      const up = await supabase.storage.from('profile-photos').upload(path, photo, { contentType: photo.type, upsert: true })
      if (!up.error) await supabase.rpc('update_my_profile', { p_photo_path: path })
    }
    setBusy(false); setDone(true)
  }

  if (done) {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-50 p-6">
        <div className="max-w-sm rounded-2xl bg-white p-6 text-center shadow">
          <h1 className="font-semibold">Pendaftaran terkirim</h1>
          <p className="mt-2 text-sm text-slate-600">Tunggu persetujuan owner sebelum bisa masuk.</p>
          <Link className="mt-4 inline-block text-emerald-700 underline" to="/login">Ke halaman masuk</Link>
        </div>
      </div>
    )
  }
  const inp = 'w-full rounded-lg border p-2.5'
  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-6 shadow">
        <h1 className="text-xl font-semibold">Daftar Staf</h1>
        <input className={inp} placeholder="Nama lengkap" value={f.full_name} onChange={set('full_name')} required />
        <input className={inp} placeholder="Username" autoCapitalize="none" value={f.username} onChange={set('username')} required />
        <input className={inp} type="email" placeholder="Email" value={f.email} onChange={set('email')} required />
        <input className={inp} placeholder="Nomor WhatsApp" value={f.whatsapp} onChange={set('whatsapp')} required />
        <label className="block text-sm text-slate-600">Tanggal mulai bekerja<input className={inp} type="date" value={f.start_date} onChange={set('start_date')} required /></label>
        <label className="block text-sm text-slate-600">Foto profil (opsional)<input className="mt-1 block w-full text-sm" type="file" accept="image/*" onChange={e => setPhoto(e.target.files?.[0] ?? null)} /></label>
        <PasswordInput value={f.password} onChange={set('password')} autoComplete="new-password" />
        <PasswordInput placeholder="Konfirmasi password" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-emerald-600 p-2.5 font-medium text-white disabled:opacity-50">{busy ? 'Memproses...' : 'Daftar'}</button>
        <p className="text-center text-sm">Sudah punya akun? <Link className="text-emerald-700 underline" to="/login">Masuk</Link></p>
      </form>
    </div>
  )
}
