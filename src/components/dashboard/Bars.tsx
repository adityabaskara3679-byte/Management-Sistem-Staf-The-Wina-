export default function Bars({ title, data }: { title: string; data: [string, number][] }) {
  const max = Math.max(1, ...data.map(d => d[1]))
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {data.length === 0 && <p className="text-sm text-slate-400">Tidak ada data.</p>}
      <ul className="space-y-1.5">
        {data.map(([l, v]) => (
          <li key={l} className="flex items-center gap-2 text-xs">
            <span className="w-28 shrink-0 truncate">{l}</span>
            <div className="h-3 flex-1 rounded bg-slate-100"><div className="h-3 rounded bg-emerald-500" style={{ width: `${(v / max) * 100}%` }} /></div>
            <span className="w-6 text-right">{v}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
