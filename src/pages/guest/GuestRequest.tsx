import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { GUEST_TYPES, fetchLocation, submitGuestRequest } from '../../services/guest'

type State = 'loading' | 'invalid' | 'form' | 'done'

export default function GuestRequest() {
  const { token = '' } = useParams()
  const [state, setState] = useState<State>('loading')
  const [loc, setLoc] = useState<{ unit_name: string; label: string } | null>(null)
  const [type, setType] = useState(GUEST_TYPES[0])
  const [message, setMessage] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchLocation(token).then(l => { setLoc(l); setState(l ? 'form' : 'invalid') })
  }, [token])
  useEffect(() => {
    if (!file) return setPreview('')
    const u = URL.createObjectURL(file); setPreview(u)
    return () => URL.revokeObjectURL(u)
  }, [file])

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    const err = await submitGuestRequest(token, type, message, file)
    setBusy(false)
    if (err) setError(err); else setState('done')
  }

  const shell = (children: React.ReactNode) => (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow">{children}</div>
    </div>
  )

  if (state === 'loading') return shell(<p className="text-center text-sm text-slate-500">Loading...</p>)
  if (state === 'invalid') return shell(<p className="text-center text-sm">This QR code is not valid or no longer active.<br />Kode QR tidak valid.</p>)
  if (state === 'done') {
    return shell(
      <div className="space-y-3 text-center">
        <div className="text-4xl">✅</div>
        <h1 className="text-lg font-semibold">Request sent</h1>
        <p className="text-sm text-slate-600">Our team has received your request and will assist you shortly.<br />Permintaan Anda sudah diterima.</p>
        <button onClick={() => { setMessage(''); setFile(null); setState('form') }} className="rounded-xl border px-4 py-2 text-sm">Send another request</button>
      </div>,
    )
  }

  const inp = 'w-full rounded-lg border p-2.5 text-sm'
  return shell(
    <form onSubmit={submit} className="space-y-3">
      <div>
        <div className="text-xs text-slate-500">{loc?.unit_name}</div>
        <h1 className="text-xl font-semibold">{loc?.label}</h1>
        <p className="text-sm text-slate-500">How can we help you? / Ada yang bisa kami bantu?</p>
      </div>
      <label className="block text-sm">Request type
        <select className={inp} value={type} onChange={e => setType(e.target.value)}>
          {GUEST_TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
      </label>
      <label className="block text-sm">Additional message (optional)
        <textarea className={inp} rows={3} maxLength={500} value={message} onChange={e => setMessage(e.target.value)} />
      </label>
      <label className="block text-sm">Photo (optional)
        <input type="file" accept="image/*" className="mt-1 block w-full text-sm" onChange={e => setFile(e.target.files?.[0] ?? null)} />
      </label>
      {preview && <img src={preview} alt="Preview" className="h-32 rounded-lg object-cover" />}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="w-full rounded-xl bg-emerald-600 p-3 font-medium text-white disabled:opacity-50">
        {busy ? 'Sending...' : 'Submit Request'}
      </button>
    </form>,
  )
}
