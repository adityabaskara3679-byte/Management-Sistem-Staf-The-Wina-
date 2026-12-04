import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../services/supabase'
import { useRealtimeRefresh } from './useRealtimeRefresh'
import type { Notif } from '../types'

export interface NotifCtx { items: Notif[]; unread: number; markAll: () => Promise<void>; markOne: (id: string) => Promise<void> }

export function useNotifications(uid: string): NotifCtx {
  const [items, setItems] = useState<Notif[]>([])
  const load = useCallback(async () => {
    if (!uid) return
    const { data } = await supabase.from('notifications').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(50)
    setItems((data as Notif[]) ?? [])
  }, [uid])
  useEffect(() => { load() }, [load])
  useRealtimeRefresh('notifications', load, uid ? `user_id=eq.${uid}` : undefined)

  const markAll = async () => { await supabase.from('notifications').update({ read: true }).eq('user_id', uid).eq('read', false); load() }
  const markOne = async (id: string) => { await supabase.from('notifications').update({ read: true }).eq('id', id); load() }
  return { items, unread: items.filter(i => !i.read).length, markAll, markOne }
}
