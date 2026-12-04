import { useOutletContext } from 'react-router-dom'
import type { NotifCtx } from '../../hooks/useNotifications'

export default function Notifications() {
  const n = useOutletContext<NotifCtx>()
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Notifikasi</h1>
        {n.unread > 0 && <button onClick={n.markAll} className="rounded-lg border bg-white px-3 py-1.5 text-sm">Tandai semua dibaca</button>}
      </div>
      {n.items.length === 0 && <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">Belum ada notifikasi.</p>}
      <ul className="divide-y rounded-2xl bg-white shadow-sm">
        {n.items.map(i => (
          <li key={i.id} onClick={() => !i.read && n.markOne(i.id)} className={`cursor-pointer p-3 text-sm ${i.read ? 'text-slate-500' : 'bg-emerald-50'}`}>
            <div className="flex justify-between gap-2"><b>{i.title}</b>
              <span className="shrink-0 text-xs text-slate-400">{new Date(i.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></div>
            {i.body && <div>{i.body}</div>}
          </li>
        ))}
      </ul>
    </div>
  )
}
