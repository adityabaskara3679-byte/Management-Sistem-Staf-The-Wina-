import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import PasswordInput from '../../components/common/PasswordInput'

export default function ResetPassword() {
  const nav = useNavigate()
  const [ready, setReady] = useState(false)
  const [checked, setChecked] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // Tautan email membawa sesi pemulihan; Supabase membacanya otomatis dari URL.
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') { setReady(true); setChecked(true) }
    })
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true)
      setChecked(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) return setError('Password minimal 8 karakter.')
    if (password !== confirm) return setError('Konfirmasi password tidak cocok.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(error.message)
    setDone(true)
    await supabase.auth.signOut()
    setTimeout(() => nav('/login'), 2000)
  }

  return (
    <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-6 shadow">
        <h1 className="text-xl font-semibold">Password Baru</h1>
        {done ? (
          <p className="text-sm text-emerald-700">Password berhasil diubah. Mengarahkan ke halaman masuk...</p>
        ) : !checked ? (
          <p className="text-sm text-slate-500">Memeriksa tautan...</p>
        ) : !ready ? (
          <p className="text-sm text-red-600">Tautan tidak valid atau sudah kedaluwarsa. <Link className="underline" to="/forgot-password">Minta tautan baru</Link>.</p>
        ) : (
          <>
            <PasswordInput placeholder="Password baru" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" />
            <PasswordInput placeholder="Konfirmasi password baru" value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button disabled={busy} className="w-full rounded-lg bg-emerald-600 p-2.5 font-medium text-white disabled:opacity-50">{busy ? 'Menyimpan...' : 'Simpan password'}</button>
          </>
        )}
      </form>
    </div>
  )
}
