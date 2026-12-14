import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import { AuthContext } from '@/contexts/auth-context'
import { auth, googleProvider, isFirebaseConfigured } from '@/lib/firebase'

const USER_LOCAL_STORAGE_KEYS = [
  'devo:theme',
  'devo:reading_settings',
  'devo:timer_goal_minutes',
  'devo:onboarding_completed',
  'devo:bible_last_position:v1',
  'devo:bsb:day_cache:v1',
  'devo:reading_plan',
] as const

function clearUserLocalStorage(): void {
  if (typeof window === 'undefined') return
  try {
    for (const key of USER_LOCAL_STORAGE_KEYS) {
      window.localStorage.removeItem(key)
    }
    const prefixKeys: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (
        key?.startsWith('devo:daily_timers:') ||
        key?.startsWith('devo:reading_progress:')
      ) {
        prefixKeys.push(key)
      }
    }
    for (const key of prefixKeys) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage access errors
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured)

  useEffect(() => {
    if (!auth) return
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser)
      setLoading(false)
    })
    return unsubscribe
  }, [])

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!auth) throw new Error('Firebase is not configured.')
    await signInWithEmailAndPassword(auth, email, password)
  }, [])

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    if (!auth) throw new Error('Firebase is not configured.')
    await createUserWithEmailAndPassword(auth, email, password)
  }, [])

  const signInWithGoogle = useCallback(async () => {
    if (!auth || !googleProvider) throw new Error('Firebase is not configured.')
    await signInWithPopup(auth, googleProvider)
  }, [])

  const signOut = useCallback(async () => {
    if (!auth) return
    await firebaseSignOut(auth)
    clearUserLocalStorage()
    queryClient.clear()
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('devo:signed-out'))
    }
  }, [queryClient])

  const value = useMemo(
    () => ({
      user,
      loading,
      isFirebaseConfigured,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signOut,
    }),
    [user, loading, signInWithEmail, signUpWithEmail, signInWithGoogle, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
