import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { navFor } from './nav'

export default function AppLayout() {
  const { role, profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const items = navFor(role ?? 'staff')
  const bottom = items.length > 5 ? items.slice(0, 4) : items
  const more = items.length > 5 ? items.slice(4) : []

  const side = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${isActive ? 'bg-emerald-600 text-white' : 'text-slate-700 hover:bg-slate-100'}`
  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? 'text-emerald-700 font-semibold' : 'text-slate-500'}`

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r bg-white p-4 md:flex">
        <div className="mb-6 px-2">
          <div className="text-xs text-slate-500">The Wina</div>
          <div className="font-semibold">{role === 'owner' ? 'Owner Panel' : 'Staff Panel'}</div>
        </div>
        <nav className="flex-1 space-y-1">
          {items.map(i => (
            <NavLink key={i.to} to={i.to} end className={side}><span>{i.icon}</span>{i.label}</NavLink>
          ))}
        </nav>
        <div className="border-t pt-3 text-sm">
          <div className="truncate px-2 font-medium">{profile?.full_name}</div>
          <button onClick={signOut} className="mt-2 w-full rounded-lg border px-3 py-2">Keluar</button>
        </div>
      </aside>

      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-4 py-3 md:hidden">
        <div className="font-semibold">The Wina</div>
        <div className="truncate text-sm text-slate-600">{profile?.full_name}</div>
      </header>

      <main className="mx-auto max-w-5xl p-4 pb-24 md:ml-60 md:pb-8"><Outlet /></main>

      {open && (
        <div className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-x-0 bottom-14 space-y-1 rounded-t-2xl bg-white p-3" onClick={e => e.stopPropagation()}>
            {more.map(i => (
              <NavLink key={i.to} to={i.to} onClick={() => setOpen(false)} className={side}><span>{i.icon}</span>{i.label}</NavLink>
            ))}
            <button onClick={signOut} className="mt-2 w-full rounded-xl border px-3 py-2.5 text-sm">Keluar</button>
          </div>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-white md:hidden">
        {bottom.map(i => (
          <NavLink key={i.to} to={i.to} end className={tab}><span className="text-lg">{i.icon}</span>{i.label}</NavLink>
        ))}
        {more.length > 0 && (
          <button onClick={() => setOpen(o => !o)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] text-slate-500">
            <span className="text-lg">☰</span>Lainnya
          </button>
        )}
      </nav>
    </div>
  )
}
