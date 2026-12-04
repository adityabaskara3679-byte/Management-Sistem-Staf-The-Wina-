import { STATUS_LABEL } from '../../services/missions'
const c: Record<string, string> = {
  available: 'bg-sky-100 text-sky-800', accepted: 'bg-indigo-100 text-indigo-800', in_progress: 'bg-amber-100 text-amber-800',
  paused: 'bg-slate-200 text-slate-700', completed: 'bg-emerald-100 text-emerald-800',
  revision_required: 'bg-red-100 text-red-800', cancelled: 'bg-slate-200 text-slate-500',
}
export default function MissionBadge({ status }: { status: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs ${c[status] ?? 'bg-slate-100'}`}>{STATUS_LABEL[status] ?? status}</span>
}
