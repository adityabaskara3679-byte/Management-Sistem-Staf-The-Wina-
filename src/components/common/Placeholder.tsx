export default function Placeholder({ title, stage }: { title: string; stage: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{title}</h1>
      <div className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-slate-500">
        Halaman ini akan dibangun pada <b>{stage}</b>.
      </div>
    </div>
  )
}
