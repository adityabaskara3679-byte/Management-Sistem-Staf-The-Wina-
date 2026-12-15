import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import StatusBadge from '../../components/common/StatusBadge'

type Note = { ok: boolean; text: string }
const inp = 'w-full rounded-lg border p-2.5 text-sm'
const card = 'space-y-3 rounded-2xl bg-white p-4 shadow-sm'
const Msg = ({ n }: { n?: Note }) => (n ? <p className={`rounded-lg p-2 text-sm ${n.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{n.text}</p> : null)

// Halaman profil untuk semua pengguna (staf dan owner): pengguna mengelola data dirinya sendiri.
export default function StaffProfile() {
  const { profile, session, role, signOut, refreshProfile } = useAuth()
  const uid = session?.user.id ?? ''
  const currentEmail = session?.user.email ?? ''

  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [wa, setWa] = useState('')
  const [photoPath, setPhotoPath] = useState<string | null>(null)
  const [startDate, setStartDate] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [curPass, setCurPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [busy, setBusy] = useState('')
  const [notes, setNotes] = useState<Record<string, Note>>({})
  const note = (k: string, ok: boolean, text: string) => setNotes(n => ({ ...n, [k]: { ok, text } }))

  useEffect(() => { if (profile) { setName(profile.full_name); setUsername(profile.username); setWa(profile.whatsapp ?? '') } }, [profile])

  const loadPhoto = async (path: string | null) => {
    if (!path) return setUrl('')
    const { data } = await supabase.storage.from('profile-photos').createSignedUrl(path, 3600)
    setUrl(data?.signedUrl ?? '')
  }
  useEffect(() => {
    if (!uid) return
    supabase.from('profiles').select('photo_path,start_date').eq('id', uid).maybeSingle().then(({ data }) => {
      const p = (data?.photo_path as string | null) ?? null
      setPhotoPath(p); setStartDate((data?.start_date as string | null) ?? null); loadPhoto(p)
    })
  }, [uid])

  const uploadPhoto = async (f?: File) => {
    if (!f) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 2 * 1024 * 1024) return note('photo', false, 'Foto harus JPG/PNG/WebP dan maksimal 2 MB.')
    setBusy('photo')
    const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${uid}/avatar.${ext}`
    const up = await supabase.storage.from('profile-photos').upload(path, f, { contentType: f.type, upsert: true })
    if (up.error) { setBusy(''); return note('photo', false, up.error.message) }
    const { error } = await supabase.rpc('update_my_profile', { p_photo_path: path })
    setBusy('')
    if (error) return note('photo', false, error.message)
    note('photo', true, 'Foto profil diperbarui.'); setPhotoPath(path); loadPhoto(path)
  }

  const saveData = async (e: FormEvent) => {
    e.preventDefault()
    const un = username.trim().toLowerCase()
    if (name.trim().length < 2) return note('data', false, 'Nama lengkap minimal 2 karakter.')
    if (!/^[a-z0-9_.]{3,30}$/.test(un)) return note('data', false, 'Username 3-30 karakter: huruf, angka, titik, atau garis bawah.')
    if (!/^[0-9+()\s-]{8,20}$/.test(wa.trim())) return note('data', false, 'Nomor WhatsApp tidak valid (8-20 karakter: angka dan +).')
    setBusy('data')
    const { error } = await supabase.rpc('save_my_profile', { p_full_name: name, p_username: un, p_whatsapp: wa })
    setBusy('')
    if (error) return note('data', false, error.message.includes('save_my_profile') ? 'Fitur belum aktif: jalankan migrasi 012_profile_edit.sql di Supabase.' : error.message)
    await refreshProfile()
    note('data', true, 'Data diri disimpan.')
  }

  const saveEmail = async (e: FormEvent) => {
    e.preventDefault()
    const em = newEmail.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(em)) return note('email', false, 'Format email tidak valid.')
    if (em === currentEmail.toLowerCase()) return note('email', false, 'Email baru sama dengan email saat ini.')
    setBusy('email')
    const { error } = await supabase.auth.updateUser({ email: em }, { emailRedirectTo: `${window.location.origin}/auth/callback` })
    setBusy('')
    if (error) return note('email', false, error.message)
    note('email', true, `Tautan konfirmasi dikirim ke ${em}. Email baru berlaku setelah Anda mengklik tautan itu (jika Supabase meminta, konfirmasi juga di email lama). Sampai saat itu, login tetap memakai email lama.`)
    setNewEmail('')
  }

  const savePass = async (e: FormEvent) => {
    e.preventDefault()
    if (newPass.length < 8) return note('pass', false, 'Password baru minimal 8 karakter.')
    if (newPass !== confirmPass) return note('pass', false, 'Konfirmasi password tidak cocok.')
    if (newPass === curPass) return note('pass', false, 'Password baru harus berbeda dari password saat ini.')
    if (!currentEmail) return note('pass', false, 'Email akun tidak ditemukan. Masuk ulang lalu coba lagi.')
    setBusy('pass')
    const check = await supabase.auth.signInWithPassword({ email: currentEmail, password: curPass })
    if (check.error) { setBusy(''); return note('pass', false, 'Password saat ini salah.') }
    const { error } = await supabase.auth.updateUser({ password: newPass })
    setBusy('')
    if (error) return note('pass', false, error.message)
    setCurPass(''); setNewPass(''); setConfirmPass('')
    note('pass', true, 'Password berhasil diganti.')
  }

  const btn = 'rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50'
  const lbl = 'block text-xs text-slate-500'
  const pwType = showPass ? 'text' : 'password'

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-xl font-semibold">Profil Saya</h1>

      <section className={card}>
        <div className="flex items-center gap-3">
          {url ? <img src={url} alt="" className="h-20 w-20 rounded-full object-cover" /> : <div className="grid h-20 w-20 place-items-center rounded-full bg-slate-100 text-2xl">👤</div>}
          <div className="space-y-1">
            <label className="inline-block cursor-pointer rounded-lg border px-3 py-1.5 text-sm">{busy === 'photo' ? 'Mengunggah...' : photoPath ? 'Ganti foto' : 'Unggah foto'}
              <input type="file" accept="image/*" className="hidden" disabled={busy === 'photo'} onChange={e => { uploadPhoto(e.target.files?.[0]); e.target.value = '' }} /></label>
            <div className="text-xs text-slate-500">JPG, PNG, atau WebP, maksimal 2 MB.</div>
          </div>
        </div>
        <Msg n={notes.photo} />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-800">{role === 'owner' ? 'Owner' : 'Staf'}</span>
          {profile && <StatusBadge status={profile.status} />}
          {startDate && <span className="text-xs text-slate-500">Mulai bekerja: {startDate}</span>}
        </div>
      </section>

      <form onSubmit={saveData} className={card}>
        <h2 className="font-semibold">Data diri</h2>
        <label className={lbl}>Nama lengkap<input className={inp} value={name} onChange={e => setName(e.target.value)} maxLength={80} required /></label>
        <label className={lbl}>Username<input className={inp} value={username} onChange={e => setUsername(e.target.value)} autoCapitalize="none" maxLength={30} required />
          <span className="text-[11px]">Dipakai untuk login. Huruf kecil, angka, titik, atau garis bawah.</span></label>
        <label className={lbl}>Nomor WhatsApp<input className={inp} value={wa} onChange={e => setWa(e.target.value)} inputMode="tel" required /></label>
        <Msg n={notes.data} />
        <button disabled={busy === 'data'} className={btn}>{busy === 'data' ? 'Menyimpan...' : 'Simpan data diri'}</button>
      </form>

      <form onSubmit={saveEmail} className={card}>
        <h2 className="font-semibold">Email</h2>
        <p className="text-sm text-slate-600">Email saat ini: <b>{currentEmail || '-'}</b></p>
        <label className={lbl}>Email baru<input type="email" className={inp} value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="email-baru@contoh.com" required /></label>
        <Msg n={notes.email} />
        <button disabled={busy === 'email'} className={btn}>{busy === 'email' ? 'Mengirim...' : 'Kirim konfirmasi email baru'}</button>
      </form>

      <form onSubmit={savePass} className={card}>
        <h2 className="font-semibold">Ganti password</h2>
        <label className={lbl}>Password saat ini<input type={pwType} className={inp} value={curPass} onChange={e => setCurPass(e.target.value)} autoComplete="current-password" required /></label>
        <label className={lbl}>Password baru (minimal 8 karakter)<input type={pwType} className={inp} value={newPass} onChange={e => setNewPass(e.target.value)} autoComplete="new-password" required /></label>
        <label className={lbl}>Ulangi password baru<input type={pwType} className={inp} value={confirmPass} onChange={e => setConfirmPass(e.target.value)} autoComplete="new-password" required /></label>
        <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={showPass} onChange={e => setShowPass(e.target.checked)} /> Tampilkan password</label>
        <Msg n={notes.pass} />
        <button disabled={busy === 'pass'} className={btn}>{busy === 'pass' ? 'Memproses...' : 'Ganti password'}</button>
      </form>

      <button onClick={signOut} className="w-full rounded-xl border bg-white p-3 text-sm md:hidden">Keluar</button>
    </div>
  )
}
