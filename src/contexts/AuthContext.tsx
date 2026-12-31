import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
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
  'devo:bsb:day_cache:v2',
  'devo:reading_plan',
  'devo:margin_notes_open',
  'devo:study_panel_tab',
  'devo:margin_notes:v1',
  'devo:bible_history:v1',
  'devo:verse_image_configs:v1',
  'devo:prayers:local:v1',
  'devo:reflections:local:v1',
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
  const prevUidRef = useRef<string | null>(null)

  const clearUserSessionData = useCallback(() => {
    clearUserLocalStorage()
    queryClient.clear()
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('devo:signed-out'))
    }
  }, [queryClient])

  useEffect(() => {
    if (!auth) return
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      const nextUid = nextUser?.uid ?? null
      if (prevUidRef.current !== null && prevUidRef.current !== nextUid) {
        clearUserSessionData()
      }
      prevUidRef.current = nextUid
      setUser(nextUser)
      setLoading(false)
    })
    return unsubscribe
  }, [clearUserSessionData])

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

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!auth) throw new Error('Firebase is not configured.')
    const trimmed = email.trim()
    if (!trimmed) throw new Error('Please enter an email address.')
    await sendPasswordResetEmail(auth, trimmed)
  }, [])

  const signOut = useCallback(async () => {
    if (!auth) return
    prevUidRef.current = null
    await firebaseSignOut(auth)
    clearUserSessionData()
  }, [clearUserSessionData])

  const isPublicMode = isFirebaseConfigured && !user

  const value = useMemo(
    () => ({
      user,
      loading,
      isFirebaseConfigured,
      isPublicMode,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      signOut,
    }),
    [
      user,
      loading,
      isPublicMode,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      signOut,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
