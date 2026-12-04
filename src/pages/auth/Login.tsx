import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import PasswordInput from '../../components/common/PasswordInput'

export default function Login() {
  const nav = useNavigate()
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    let email = id.trim()
    if (!email.includes('@')) {
      const { data } = await supabase.rpc('login_email', { p_username: email })
      if (!data) { setBusy(false); return setError('Username atau password salah.') }
      email = data as string
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setError(error.message); else nav('/')
  }

  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-6 shadow">
        <h1 className="text-xl font-semibold">Masuk</h1>
        <p className="text-sm text-slate-500">The Wina Staff & Mission System</p>
        <input className="w-full rounded-lg border p-2.5" placeholder="Email atau username" autoCapitalize="none" value={id} onChange={e => setId(e.target.value)} required />
        <PasswordInput value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-emerald-600 p-2.5 font-medium text-white disabled:opacity-50">{busy ? 'Memproses...' : 'Masuk'}</button>
        <p className="text-center text-sm"><Link className="text-emerald-700 underline" to="/forgot-password">Lupa password?</Link></p>
        <p className="text-center text-sm">Staf baru? <Link className="text-emerald-700 underline" to="/register">Daftar</Link></p>
      </form>
    </div>
  )
}
