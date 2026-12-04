import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import StatusBadge from '../../components/common/StatusBadge'

export default function StaffProfile() {
  const { profile, session, signOut } = useAuth()
  const uid = session?.user.id ?? ''
  const [photoPath, setPhotoPath] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const [wa, setWa] = useState(profile?.whatsapp ?? '')
  const [msg, setMsg] = useState('')

  const loadPhoto = async (path: string | null) => {
    if (!path) return setUrl('')
    const { data } = await supabase.storage.from('profile-photos').createSignedUrl(path, 3600)
    setUrl(data?.signedUrl ?? '')
  }
  useEffect(() => {
    if (!uid) return
    supabase.from('profiles').select('photo_path').eq('id', uid).maybeSingle().then(({ data }) => {
      const p = (data?.photo_path as string | null) ?? null
      setPhotoPath(p); loadPhoto(p)
    })
  }, [uid])

  const upload = async (f?: File) => {
    if (!f) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 2 * 1024 * 1024) return setMsg('Foto: JPG/PNG/WebP, maksimal 2 MB.')
    const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${uid}/avatar.${ext}`
    const up = await supabase.storage.from('profile-photos').upload(path, f, { contentType: f.type, upsert: true })
    if (up.error) return setMsg(up.error.message)
    const { error } = await supabase.rpc('update_my_profile', { p_photo_path: path })
    setMsg(error ? error.message : 'Foto profil diperbarui.'); setPhotoPath(path); loadPhoto(path)
  }
  const saveWa = async () => {
    const { error } = await supabase.rpc('update_my_profile', { p_whatsapp: wa })
    setMsg(error ? error.message : 'Nomor WhatsApp disimpan.')
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Profil</h1>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="space-y-3 rounded-2xl bg-white p-4 text-sm shadow-sm">
        <div className="flex items-center gap-3">
          {url ? <img src={url} alt="" className="h-20 w-20 rounded-full object-cover" /> : <div className="grid h-20 w-20 place-items-center rounded-full bg-slate-100 text-2xl">👤</div>}
          <label className="cursor-pointer rounded-lg border px-3 py-1.5">{photoPath ? 'Ganti foto' : 'Unggah foto'}
            <input type="file" accept="image/*" className="hidden" onChange={e => { upload(e.target.files?.[0]); e.target.value = '' }} /></label>
        </div>
        <div><span className="text-slate-500">Nama:</span> {profile?.full_name}</div>
        <div><span className="text-slate-500">Username:</span> @{profile?.username}</div>
        <div><span className="text-slate-500">Email:</span> {session?.user.email}</div>
        <div className="flex items-center gap-2"><span className="text-slate-500">WhatsApp:</span>
          <input value={wa} onChange={e => setWa(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-1.5" />
          <button onClick={saveWa} className="rounded-lg border px-3 py-1.5">Simpan</button></div>
        <div className="flex items-center gap-2"><span className="text-slate-500">Status:</span> {profile && <StatusBadge status={profile.status} />}</div>
      </div>
      <button onClick={signOut} className="w-full rounded-xl border bg-white p-3 text-sm md:hidden">Keluar</button>
    </div>
  )
}
