import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../services/supabase'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setBusy(false)
    if (error) setError(error.message); else setSent(true)
  }

  return (
    <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-6 shadow">
        <h1 className="text-xl font-semibold">Lupa Password</h1>
        {sent ? (
          <p className="text-sm text-slate-600">Jika email terdaftar, tautan reset password sudah dikirim. Periksa inbox dan folder spam.</p>
        ) : (
          <>
            <p className="text-sm text-slate-500">Masukkan email akun Anda. Kami kirim tautan untuk membuat password baru.</p>
            <input className="w-full rounded-lg border p-2.5" type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button disabled={busy} className="w-full rounded-lg bg-emerald-600 p-2.5 font-medium text-white disabled:opacity-50">{busy ? 'Mengirim...' : 'Kirim tautan reset'}</button>
          </>
        )}
        <p className="text-center text-sm"><Link className="text-emerald-700 underline" to="/login">Kembali ke halaman masuk</Link></p>
      </form>
    </div>
  )
}
