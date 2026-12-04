const color: Record<string, string> = {
  approved: 'bg-emerald-100 text-emerald-800', pending: 'bg-amber-100 text-amber-800',
  rejected: 'bg-red-100 text-red-800', suspended: 'bg-slate-200 text-slate-700',
}
export default function StatusBadge({ status }: { status: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs ${color[status] ?? 'bg-slate-100'}`}>{status}</span>
}
