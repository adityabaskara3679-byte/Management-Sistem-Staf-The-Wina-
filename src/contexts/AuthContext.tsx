import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../services/supabase'
import type { Profile, Role } from '../types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  role: Role | null
  loading: boolean
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const Ctx = createContext<AuthState>({
  session: null, profile: null, role: null, loading: true, signOut: async () => {}, refreshProfile: async () => {},
})
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [role, setRole] = useState<Role | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async (s: Session | null) => {
    setSession(s)
    if (!s) { setProfile(null); setRole(null); setLoading(false); return }
    const [p, r] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', s.user.id).maybeSingle(),
    ])
    setProfile((p.data as Profile) ?? null)
    setRole((r.data?.role as Role) ?? null)
    setLoading(false)
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => load(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { load(s) })
    return () => sub.subscription.unsubscribe()
  }, [])

  // Jika owner mengubah peran akun ini, aplikasi langsung menyesuaikan (tanpa login ulang)
  const uid = session?.user.id
  useEffect(() => {
    if (!uid) return
    const ch = supabase.channel(`role-${uid}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_roles', filter: `user_id=eq.${uid}` }, () => {
        supabase.from('user_roles').select('role').eq('user_id', uid).maybeSingle().then(({ data }) => setRole((data?.role as Role) ?? null))
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [uid])

  const signOut = async () => { await supabase.auth.signOut() }
  const refreshProfile = async () => { const { data } = await supabase.auth.getSession(); await load(data.session) }

  return <Ctx.Provider value={{ session, profile, role, loading, signOut, refreshProfile }}>{children}</Ctx.Provider>
}
