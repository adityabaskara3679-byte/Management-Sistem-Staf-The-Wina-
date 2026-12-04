export function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm">
      <div className="text-xl font-semibold">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  )
}

export function DataTable({ title, headers, rows, max = 200 }: { title?: string; headers: string[]; rows: (string | number)[][]; max?: number }) {
  return (
    <section className="space-y-2">
      {title && <h2 className="font-semibold">{title}</h2>}
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-slate-500"><tr>{headers.map(h => <th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y">
            {rows.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={headers.length}>Tidak ada data pada periode ini.</td></tr>}
            {rows.slice(0, max).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="whitespace-nowrap p-3">{c}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      {rows.length > max && <p className="text-xs text-slate-500">Menampilkan {max} dari {rows.length} baris. File CSV memuat semuanya.</p>}
    </section>
  )
}

export function ExportBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return <button onClick={onClick} className="no-print rounded-lg border bg-white px-3 py-1.5 text-sm">⬇ {label}</button>
}
