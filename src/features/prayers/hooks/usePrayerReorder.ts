import { useRef, useState } from 'react'
import type { PrayerItem } from '@/features/prayers/hooks/usePrayers'
import { hapticTap } from '@/lib/haptics'

export function usePrayerReorder(
  prayers: PrayerItem[],
  onReorder: (orderedIds: string[]) => Promise<void>,
) {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [draftOrder, setDraftOrder] = useState<string[] | null>(null)
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const dragStateRef = useRef<{ id: string; pointerId: number } | null>(null)

  const displayed = draftOrder
    ? draftOrder
        .map((id) => prayers.find((p) => p.id === id))
        .filter((p): p is PrayerItem => Boolean(p))
    : prayers

  const setRowRef = (id: string, el: HTMLDivElement | null) => {
    if (el) rowRefs.current.set(id, el)
    else rowRefs.current.delete(id)
  }

  const handleDragHandlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, id: string) => {
    e.stopPropagation()
    e.preventDefault()
    hapticTap()
    dragStateRef.current = { id, pointerId: e.pointerId }
    setDraggingId(id)
    setDraftOrder(prayers.map((p) => p.id))
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleDragHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== e.pointerId) return

    setDraftOrder((prevOrder) => {
      if (!prevOrder) return prevOrder
      const currentIndex = prevOrder.indexOf(state.id)
      if (currentIndex === -1) return prevOrder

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

      if (targetIndex === currentIndex) return prevOrder
      const next = [...prevOrder]
      const [moved] = next.splice(currentIndex, 1)
      next.splice(targetIndex, 0, moved)
      return next
    })
  }

  const handleDragHandlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== e.pointerId) return
    dragStateRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    const finalOrder = draftOrder
    setDraggingId(null)
    setDraftOrder(null)

    if (finalOrder && finalOrder.some((id, idx) => prayers[idx]?.id !== id)) {
      hapticTap()
      void onReorder(finalOrder)
    }
  }

  return {
    draggingId,
    displayed,
    setRowRef,
    handleDragHandlePointerDown,
    handleDragHandlePointerMove,
    handleDragHandlePointerEnd,
  }
}
