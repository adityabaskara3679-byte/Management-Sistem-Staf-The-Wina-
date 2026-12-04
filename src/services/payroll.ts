export type CommissionType = 'manual' | 'per_mission' | 'job_count'
export interface SalarySetting {
  user_id: string; daily_rate: number; commission_type: CommissionType; commission_per_mission: number
  job_count_target: number; job_count_amount: number; default_bonus: number; default_deduction: number; paid_statuses: string[]
}
export interface PayrollRun {
  id: string; user_id: string; period_start: string; period_end: string; period_type: 'weekly' | 'monthly' | 'custom'
  status: 'draft' | 'pending_payment' | 'paid' | 'cancelled'; attendance_days: number; attendance_dates: string[]
  daily_rate: number; base_salary: number; commission_total: number; bonus: number; bonus_note: string | null
  deduction: number; deduction_note: string | null; total: number; cancel_reason: string | null
  paid_at: string | null; paid_amount: number | null; payment_method: 'cash' | 'transfer' | null; payment_note: string | null
  proof_path: string | null; created_at: string
}
export interface PayrollCommission { id: string; user_id: string; run_id: string | null; source: CommissionType; amount: number; description: string | null; commission_date: string }
export interface Period { start: string; end: string; type: 'weekly' | 'monthly' | 'custom' }

const n = (x: unknown) => Number(x ?? 0)
export const rupiah = (v: number | null | undefined) => 'Rp' + Math.round(Number(v ?? 0)).toLocaleString('id-ID')
export const RUN_STATUS: Record<string, string> = { draft: 'Draft', pending_payment: 'Menunggu Pembayaran', paid: 'Sudah Dibayar', cancelled: 'Dibatalkan' }
export const RUN_COLOR: Record<string, string> = { draft: 'bg-slate-200 text-slate-700', pending_payment: 'bg-amber-100 text-amber-800', paid: 'bg-emerald-100 text-emerald-800', cancelled: 'bg-red-100 text-red-700' }
export const COMMISSION_LABEL: Record<string, string> = { manual: 'Manual per periode', per_mission: 'Per misi selesai', job_count: 'Target jumlah pekerjaan' }
export const ATT_LABEL: Record<string, string> = { working: 'Working', izin: 'Izin', sick: 'Sakit', off: 'Off', emergency: 'Darurat' }

export const normalizeRun = (r: Record<string, unknown>): PayrollRun => ({
  ...(r as unknown as PayrollRun),
  attendance_days: n(r.attendance_days), daily_rate: n(r.daily_rate), base_salary: n(r.base_salary), commission_total: n(r.commission_total),
  bonus: n(r.bonus), deduction: n(r.deduction), total: n(r.total), paid_amount: r.paid_amount == null ? null : n(r.paid_amount),
  attendance_dates: (r.attendance_dates as string[] | null) ?? [],
})
export const normalizeSetting = (r: Record<string, unknown>): SalarySetting => ({
  ...(r as unknown as SalarySetting),
  daily_rate: n(r.daily_rate), commission_per_mission: n(r.commission_per_mission), job_count_target: n(r.job_count_target),
  job_count_amount: n(r.job_count_amount), default_bonus: n(r.default_bonus), default_deduction: n(r.default_deduction),
})
export const normalizeCommission = (r: Record<string, unknown>): PayrollCommission => ({ ...(r as unknown as PayrollCommission), amount: n(r.amount) })

export const monthRange = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { start: `${ym}-01`, end: `${ym}-${String(last).padStart(2, '0')}` }
}
