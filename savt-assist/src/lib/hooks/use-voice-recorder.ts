'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

export function useVoiceRecorder(onFinish: (blob: Blob, duration: number) => void) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const pending = useRef<symbol | null>(null)
  const active = useRef<{
    recorder: MediaRecorder
    stream: MediaStream
    timer: ReturnType<typeof setInterval>
  } | null>(null)

  const release = useCallback(() => {
    pending.current = null
    const session = active.current
    active.current = null
    if (!session) return
    const { recorder, stream, timer } = session
    clearInterval(timer)
    recorder.onstop = null
    recorder.ondataavailable = null
    recorder.onerror = null
    if (recorder.state !== 'inactive') recorder.stop()
    stream.getTracks().forEach((track) => track.stop())
  }, [])

  useEffect(() => release, [release])

  const start = useCallback(async () => {
    if (active.current || pending.current) return
    const request = Symbol()
    pending.current = request
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (pending.current !== request) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const supportedMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
        ? 'audio/ogg;codecs=opus'
        : ''
      const recorder = new MediaRecorder(stream, supportedMime ? { mimeType: supportedMime } : undefined)
      const chunks: Blob[] = []
      const startedAt = Date.now()
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data) }
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: recorder.mimeType || supportedMime || 'audio/webm' })
        release()
        setSeconds(0)
        setRecording(false)
        if (blob.size) onFinish(blob, Math.round((Date.now() - startedAt) / 1000))
      }
      recorder.onerror = () => {
        release()
        setSeconds(0)
        setRecording(false)
        toast.error('Не удалось записать голосовое сообщение')
      }
      recorder.start(200)
      active.current = { recorder, stream, timer: setInterval(() => setSeconds((value) => value + 1), 1000) }
      setRecording(true)
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      if (pending.current === request) toast.error('Нет доступа к микрофону')
    } finally {
      if (pending.current === request) pending.current = null
    }
  }, [onFinish, release])

  const stop = useCallback(() => {
    const recorder = active.current?.recorder
    if (recorder?.state === 'recording') recorder.stop()
  }, [])

  const cancel = useCallback(() => {
    release()
    setRecording(false)
    setSeconds(0)
  }, [release])

  return { recording, seconds, start, stop, cancel }
}
