'use client'

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'

function subscribeToStorage(listener: () => void) {
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}

function emptySnapshot() {
  return null
}

/**
 * Состояние, синхронизируемое с localStorage.
 *
 * Первый рендер всегда отдаёт `defaultValue` (совпадает с SSR), а сохранённое
 * значение подтягивается из localStorage уже после монтирования — поэтому нет
 * hydration mismatch. Изменения сохраняются автоматически с лёгким дебаунсом,
 * чтобы частые апдейты (например, перетаскивание ширины панели) не писали в
 * storage на каждый кадр.
 */
export function usePersistentState<T>(
  key: string,
  defaultValue: T,
): [T, Dispatch<SetStateAction<T>>] {
  const getSnapshot = useCallback(() => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  }, [key])
  const raw = useSyncExternalStore(subscribeToStorage, getSnapshot, emptySnapshot)
  const savedValue = useMemo<T>(() => {
    try {
      return raw === null ? defaultValue : JSON.parse(raw) as T
    } catch {
      return defaultValue
    }
  }, [raw, defaultValue])

  const [draft, setDraft] = useState<{ key: string; value: T } | null>(null)
  const currentDraft = draft?.key === key ? draft : null
  const value = currentDraft ? currentDraft.value : savedValue
  const setValue: Dispatch<SetStateAction<T>> = useCallback((action) => {
    setDraft((previous) => {
      const current = previous?.key === key ? previous.value : savedValue
      const next = typeof action === 'function' ? (action as (value: T) => T)(current) : action
      return Object.is(current, next) ? previous : { key, value: next }
    })
  }, [key, savedValue])

  useEffect(() => {
    if (!currentDraft) return
    const t = setTimeout(() => {
      try { localStorage.setItem(currentDraft.key, JSON.stringify(currentDraft.value)) } catch { /* storage недоступен */ }
    }, 150)
    return () => clearTimeout(t)
  }, [currentDraft])

  return [value, setValue]
}
