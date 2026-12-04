import { useEffect, useRef } from 'react'
import { supabase } from '../services/supabase'

// Satu subscription per pemakaian, dibersihkan saat unmount; refresh di-debounce agar tidak berlebihan.
export function useRealtimeRefresh(table: string, onChange: () => void, filter?: string) {
  const cb = useRef(onChange)
  cb.current = onChange
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const channel = supabase
      .channel(`rt-${table}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, () => {
        clearTimeout(timer)
        timer = setTimeout(() => cb.current(), 600)
      })
      .subscribe()
    return () => { clearTimeout(timer); supabase.removeChannel(channel) }
  }, [table, filter])
}
