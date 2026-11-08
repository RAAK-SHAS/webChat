import { useCallback, useEffect, useRef, useState } from 'react'

const LIST_PATH = '/chats'
const EXIT_WINDOW_MS = 2000

type ViewMarker = { app: 'list' } | { app: 'chat'; id: string }

function chatIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/chats\/([^/]+)\/?$/)
  return match ? decodeURIComponent(match[1]) : null
}

function chatPath(id: string): string {
  return `/chats/${encodeURIComponent(id)}`
}

function viewPath(id: string | null): string {
  return id ? chatPath(id) : LIST_PATH
}

function viewMarker(id: string | null): ViewMarker {
  return id ? { app: 'chat', id } : { app: 'list' }
}

export function useChatNavigation(callActive: boolean, overlayOpen: boolean) {
  const [selectedId, setSelectedId] = useState<string | null>(() => chatIdFromPath(window.location.pathname))
  const [exitHint, setExitHint] = useState(false)
  const [leaveCallPrompt, setLeaveCallPrompt] = useState(false)
  const selectedIdRef = useRef(selectedId)
  const callActiveRef = useRef(callActive)
  const overlayOpenRef = useRef(overlayOpen)
  const exitHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => { selectedIdRef.current = selectedId }, [selectedId])

  useEffect(() => {
    callActiveRef.current = callActive
    if (!callActive) setLeaveCallPrompt(false)
  }, [callActive])

  useEffect(() => { overlayOpenRef.current = overlayOpen }, [overlayOpen])

  // Entry layout: [outside app] [chat list] [open chat], so back from the list hits the trap instead of leaving.
  useEffect(() => {
    if (window.history.state?.app) return
    const initialId = chatIdFromPath(window.location.pathname)
    window.history.replaceState(null, '', LIST_PATH)
    window.history.pushState(viewMarker(null), '', LIST_PATH)
    if (initialId) window.history.pushState(viewMarker(initialId), '', chatPath(initialId))
  }, [])

  useEffect(() => {
    function restoreView() {
      window.history.pushState(viewMarker(selectedIdRef.current), '', viewPath(selectedIdRef.current))
    }

    function handlePop() {
      if (callActiveRef.current) {
        restoreView()
        setLeaveCallPrompt(true)
        return
      }

      const marker = window.history.state as ViewMarker | null
      if (marker?.app === 'chat') {
        setSelectedId(marker.id)
        return
      }
      if (marker?.app === 'list') {
        setSelectedId(null)
        return
      }

      if (selectedIdRef.current) {
        window.history.pushState(viewMarker(null), '', LIST_PATH)
        setSelectedId(null)
        return
      }

      setExitHint(true)
      if (exitHintTimerRef.current) clearTimeout(exitHintTimerRef.current)
      exitHintTimerRef.current = setTimeout(() => {
        exitHintTimerRef.current = null
        setExitHint(false)
        if (!window.history.state?.app && !selectedIdRef.current) restoreView()
      }, EXIT_WINDOW_MS)
    }

    window.addEventListener('popstate', handlePop)
    return () => {
      window.removeEventListener('popstate', handlePop)
      if (exitHintTimerRef.current) clearTimeout(exitHintTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!callActive) return
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [callActive])

  useEffect(() => {
    if (!selectedId) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || overlayOpenRef.current || callActiveRef.current) return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (window.history.state?.app === 'chat') window.history.back()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedId])

  const selectChat = useCallback((id: string) => {
    if (id === selectedIdRef.current) return
    window.history.pushState(viewMarker(id), '', chatPath(id))
    setSelectedId(id)
  }, [])

  const goBack = useCallback(() => {
    if (window.history.state?.app === 'chat') window.history.back()
  }, [])

  const dismissLeaveCall = useCallback(() => setLeaveCallPrompt(false), [])

  return { selectedId, selectChat, goBack, exitHint, leaveCallPrompt, dismissLeaveCall }
}
