export type Role = 'owner' | 'staff'
export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended'
export type MissionStatus =
  | 'available' | 'accepted' | 'in_progress' | 'paused'
  | 'completed' | 'revision_required' | 'cancelled'

export interface Profile {
  id: string
  full_name: string
  username: string
  whatsapp: string | null
  status: AccountStatus
}

export interface Mission {
  id: string
  title: string
  description: string | null
  priority: 'low' | 'normal' | 'high' | 'urgent'
  status: MissionStatus
  progress: number
  deadline: string | null
  unit_id: string
}

export type AttendanceStatus = 'working' | 'off' | 'izin' | 'sick' | 'emergency'
export interface AttendanceRow {
  id: string
  user_id: string
  work_date: string
  status: AttendanceStatus
  unit_id: string | null
  check_in: string | null
  check_out: string | null
  note: string | null
  is_late: boolean
  photo_path: string | null
}

export interface MissionFull extends Mission {
  mission_type: 'open' | 'assigned' | 'team'
  area_category: string | null
  job_type: string | null
  assigned_to: string | null
  staff_note: string | null
  revision_reason: string | null
  taken_at: string | null
  started_at: string | null
  completed_at: string | null
  created_at: string
}
export interface ChecklistItem { id: string; mission_id: string; label: string; required: boolean; done: boolean; done_by: string | null; done_at: string | null; sort_order: number }
export interface MissionPhoto { id: string; mission_id: string; kind: 'before' | 'after' | 'other'; path: string; uploaded_by: string | null; created_at: string }
export interface HistoryRow { id: number; mission_id: string; user_id: string | null; action: string; old_status: string | null; new_status: string | null; old_progress: number | null; new_progress: number | null; note: string | null; created_at: string }
export interface Unit { id: string; name: string; room_count: number; active: boolean }
export interface Template { id: string; name: string; job_type: string; items: string[] }

export interface HistoryItem {
  mission_id: string
  title: string
  job_type: string | null
  area_category: string | null
  mission_type: 'open' | 'assigned' | 'team'
  unit_id: string
  unit_name: string
  staff_id: string | null
  staff_name: string
  team_names: string
  started_at: string | null
  completed_at: string
  work_date: string
  staff_note: string | null
  photo_count: number
  room_id: string | null
  room_name: string | null
  is_reclean: boolean
  extras_done: string
  extras_count: number
}

export interface QrLocation { id: string; unit_id: string; room_id: string | null; label: string; area_category: string; token: string; active: boolean }
export interface GuestRequestRow {
  id: string; location_id: string | null; unit_id: string; request_type: string
  message: string | null; photo_path: string | null; mission_id: string | null; created_at: string
}

export interface Notif { id: string; user_id: string; title: string; body: string | null; read: boolean; created_at: string }

export interface MissionReportRow {
  id: string; mission_id: string; reporter_id: string; unit_id: string; reason: string; details: string | null
  photo_path: string | null; progress_snapshot: number; mission_status_snapshot: string
  status: 'reported' | 'in_progress' | 'resolved'; owner_note: string | null; handled_at: string | null; created_at: string
}
export interface CleaningRequestRow {
  id: string; room_id: string; unit_id: string; requested_by: string; requested_at: string; note: string | null; photo_path: string | null
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'completed'; owner_note: string | null; decided_at: string | null
  mission_id: string | null; completed_at: string | null
}
