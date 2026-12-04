import type { ReactNode } from 'react'
import { useAuth } from '../../contexts/AuthContext'

export default function Shell({ title, children }: { title: string; children: ReactNode }) {
  const { profile, signOut } = useAuth()
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-4 py-3">
        <div>
          <div className="text-xs text-slate-500">The Wina</div>
          <h1 className="font-semibold">{title}</h1>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden sm:inline text-slate-600">{profile?.full_name}</span>
          <button onClick={signOut} className="rounded-lg border px-3 py-1.5">Keluar</button>
        </div>
      </header>
      <main className="mx-auto max-w-4xl p-4 space-y-4">{children}</main>
    </div>
  )
}
