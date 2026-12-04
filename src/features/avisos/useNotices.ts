import { useCallback, useEffect, useRef, useState } from 'react'
import { NoticesManager, type NoticesState } from './noticesManager'
import type { Notice } from './types'

export function useNotices(enabled: boolean, online: boolean) {
  const [state, setState] = useState<NoticesState>({
    items: [],
    cursor: null,
    loaded: false,
    loading: false,
    loadingMore: false,
    listError: null,
    moreError: null,
    count: null,
    countStale: false,
    countError: null,
    countLoading: false,
    acknowledgmentError: null,
    listStale: false,
    gapPending: false,
    paginationBroken: false,
  })
  const manager = useRef<NoticesManager | null>(null)
  useEffect(() => {
    if (!enabled) return
    const instance = new NoticesManager(setState)
    manager.current = instance
    void instance.refresh(false)
    const timer = window.setInterval(() => void instance.refresh(), 30_000)
    return () => {
      window.clearInterval(timer)
      instance.dispose()
      if (manager.current === instance) manager.current = null
    }
  }, [enabled])
  const previousOnline = useRef(online)
  useEffect(() => {
    if (online && !previousOnline.current) void manager.current?.refresh()
    previousOnline.current = online
  }, [online])
  const open = useCallback(() => {
    manager.current?.setOpen(true)
    void manager.current?.refresh(true)
  }, [])
  const close = useCallback(() => {
    manager.current?.setOpen(false)
  }, [])
  const retryList = useCallback(() => {
    void manager.current?.retryList()
  }, [])
  const resetPagination = useCallback(() => {
    manager.current?.resetPagination()
  }, [])
  const loadMore = useCallback(() => {
    void manager.current?.loadMore()
  }, [])
  const acknowledge = useCallback(
    (notice: Notice) => {
      void manager.current?.acknowledge(notice, online)
    },
    [online],
  )
  return {
    ...state,
    open,
    close,
    loadMore,
    retryList,
    resetPagination,
    acknowledge,
  }
}
