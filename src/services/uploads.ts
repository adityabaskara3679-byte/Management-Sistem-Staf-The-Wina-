import { supabase } from './supabase'

const IMG = ['image/jpeg', 'image/png', 'image/webp']
const uuid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16) })

// Unggah ke bucket privat di bawah folder tertentu (folder pertama dipakai aturan Storage).
export async function uploadPrivate(bucket: string, folder: string, file: File, opts: { maxMb?: number; allowPdf?: boolean } = {}): Promise<{ path: string | null; error: string | null }> {
  const ok = opts.allowPdf ? [...IMG, 'application/pdf'] : IMG
  if (!ok.includes(file.type)) return { path: null, error: opts.allowPdf ? 'Format harus JPG, PNG, WebP, atau PDF.' : 'Format foto harus JPG, PNG, atau WebP.' }
  if (file.size > (opts.maxMb ?? 5) * 1024 * 1024) return { path: null, error: `Ukuran file maksimal ${opts.maxMb ?? 5} MB.` }
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type === 'application/pdf' ? 'pdf' : 'jpg'
  const path = `${folder}/${uuid()}.${ext}`
  const up = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type })
  return up.error ? { path: null, error: up.error.message } : { path, error: null }
}
