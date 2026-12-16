import { useRef, useState } from 'react'
import type { PrayerItem } from '@/features/prayers/hooks/usePrayers'
import { hapticTap } from '@/lib/haptics'

export function usePrayerReorder(
  prayers: PrayerItem[],
  onReorder: (orderedIds: string[]) => Promise<void>,
) {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [draftOrder, setDraftOrder] = useState<string[] | null>(null)
  const draftOrderRef = useRef<string[] | null>(null)
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const dragStateRef = useRef<{ id: string; pointerId: number } | null>(null)

  const displayed = draftOrder
    ? [
        ...draftOrder
          .map((id) => prayers.find((p) => p.id === id))
          .filter((p): p is PrayerItem => Boolean(p)),
        ...prayers.filter((p) => !draftOrder.includes(p.id)),
      ]
    : prayers

  const setRowRef = (id: string, el: HTMLDivElement | null) => {
    if (el) rowRefs.current.set(id, el)
    else rowRefs.current.delete(id)
  }

  const commitOrder = (nextOrder: string[]) => {
    if (!nextOrder.some((id, idx) => prayers[idx]?.id !== id)) return
    hapticTap()
    void onReorder(nextOrder).catch((err) => {
      console.error('Failed to reorder prayers:', err)
    })
  }

  const handleDragHandlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, id: string) => {
    if (!e.isPrimary) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    hapticTap()
    dragStateRef.current = { id, pointerId: e.pointerId }
    const initial = prayers.map((p) => p.id)
    draftOrderRef.current = initial
    setDraggingId(id)
    setDraftOrder(initial)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleDragHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== e.pointerId) return
    const prevOrder = draftOrderRef.current
    if (!prevOrder) return

    const currentIndex = prevOrder.indexOf(state.id)
    if (currentIndex === -1) return

    let targetIndex = currentIndex
    for (let i = 0; i < prevOrder.length; i++) {
      if (i === currentIndex) continue
      const el = rowRefs.current.get(prevOrder[i])
      if (!el) continue
      const rect = el.getBoundingClientRect()
      const midpoint = rect.top + rect.height / 2
      if (i < currentIndex && e.clientY < midpoint) {
        targetIndex = i
        break
      }
      if (i > currentIndex && e.clientY > midpoint) {
        targetIndex = i
      }
    }

    if (targetIndex === currentIndex) return
    const next = [...prevOrder]
    const [moved] = next.splice(currentIndex, 1)
    next.splice(targetIndex, 0, moved)
    draftOrderRef.current = next
    setDraftOrder(next)
  }

  const handleDragHandlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== e.pointerId) return
    dragStateRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    const finalOrder = draftOrderRef.current
    draftOrderRef.current = null
    setDraggingId(null)
    setDraftOrder(null)

    if (finalOrder) {
      commitOrder(finalOrder)
    }
  }

  const handleDragHandlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== e.pointerId) return
    dragStateRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    draftOrderRef.current = null
    setDraggingId(null)
    setDraftOrder(null)
  }

  const handleDragHandleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    const currentIndex = prayers.findIndex((p) => p.id === id)
    if (currentIndex === -1) return
    const nextIndex = e.key === 'ArrowUp' ? currentIndex - 1 : currentIndex + 1
    if (nextIndex < 0 || nextIndex >= prayers.length) return
    e.preventDefault()

    const button = e.currentTarget
    const next = prayers.map((p) => p.id)
    const [moved] = next.splice(currentIndex, 1)
    next.splice(nextIndex, 0, moved)
    commitOrder(next)
    window.requestAnimationFrame(() => {
      if (button.isConnected) {
        button.focus()
      }
    })
  }

  return {
    draggingId,
    displayed,
    setRowRef,
    handleDragHandlePointerDown,
    handleDragHandlePointerMove,
    handleDragHandlePointerEnd,
    handleDragHandlePointerCancel,
    handleDragHandleKeyDown,
  }
}
