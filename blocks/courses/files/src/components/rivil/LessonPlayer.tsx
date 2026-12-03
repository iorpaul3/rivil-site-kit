import { useEffect, useRef, useState } from 'react'
import { useLessonProgress } from '@rivil-solutions/site-kit/react'

import { Button, T } from './ui'
import '@/styles/rivil-courses.css'

type Props = { lang: string; lessonId: string; hasVideo: boolean; position: number; completed: boolean; tracked: boolean; hasQuiz: boolean; prevHref: string | null; nextHref: string | null }

/**
 * Video-ul lecției (HLS, redat de browser) și butoanele de sub el. O lecție neterminată reia de unde a rămas; progresul se salvează
 * doar pentru cine are cursul: la 10 secunde de redare, la pauză, la final și la plecarea din pagină.
 */
export default function LessonPlayer({ lang, lessonId, hasVideo, position, completed, tracked, hasQuiz, prevHref, nextHref }: Props) {
  const t = T(lang)
  const video = useRef<HTMLVideoElement>(null)
  const p = useLessonProgress({ lessonId, tracked, completed })
  const [broken, setBroken] = useState(false)
  const [busy, setBusy] = useState(false)
  const src = `/api/rivil-courses/media/${lessonId}`

  useEffect(() => {
    const el = video.current
    if (!el) return
    if (!el.canPlayType('application/vnd.apple.mpegurl')) return setBroken(true)
    let from = !completed && position > 3 ? position : 0
    let retried = 0
    const resume = () => from > 0 && from < el.duration - 5 && (el.currentTime = from)
    const tick = () => Math.abs(el.currentTime - p.lastSaved()) >= 10 && void p.save(el.currentTime)
    const pause = () => el.currentTime > 0 && void p.save(el.currentTime)
    const end = () => void p.save(el.duration, true)
    // linkurile din playlist expiră: după o pauză lungă cerem altele, o dată pe minut
    const fail = () => {
      if (Date.now() - retried < 60_000) return setBroken(true)
      retried = Date.now()
      from = el.currentTime || from
      el.src = `${src}/master.m3u8?t=${retried}`
      el.load()
    }
    el.addEventListener('loadedmetadata', resume)
    el.addEventListener('timeupdate', tick)
    el.addEventListener('pause', pause)
    el.addEventListener('ended', end)
    el.addEventListener('error', fail)
    window.addEventListener('pagehide', pause)
    el.src = `${src}/master.m3u8`
    return () => {
      el.removeEventListener('loadedmetadata', resume)
      el.removeEventListener('timeupdate', tick)
      el.removeEventListener('pause', pause)
      el.removeEventListener('ended', end)
      el.removeEventListener('error', fail)
      window.removeEventListener('pagehide', pause)
    }
  }, [lessonId, p.save])

  async function markDone() {
    setBusy(true)
    const ok = await p.save(video.current?.currentTime ?? 0, true)
    setBusy(false)
    if (ok && nextHref) window.location.assign(nextHref)
  }

  return (
    <div className="rv">
      {hasVideo && (broken ? (
        <p className="rv-msg rv-error" role="alert">{t('Video-ul nu a putut fi redat. Reîncarcă pagina sau încearcă un Chrome, Edge sau Safari la zi.', 'The video could not be played. Reload the page, or try an up to date Chrome, Edge or Safari.')}</p>
      ) : (
        <video className="lesson-video" controls controlsList="nodownload" playsInline poster={`${src}/thumb.jpg`} preload="metadata" ref={video} />
      ))}
      <nav aria-label={t('Între lecții', 'Between lessons')} className="rv-actions">
        {prevHref ? <a href={prevHref}>{t('Lecția anterioară', 'Previous lesson')}</a> : <span />}
        {tracked && !p.done && hasQuiz && <span className="rv-muted">{t('Treci quiz-ul de mai jos ca să închei lecția.', 'Pass the quiz below to complete the lesson.')}</span>}
        {tracked && !p.done && !hasQuiz && <Button busy={busy} onClick={() => void markDone()} type="button">{t('Am terminat lecția', 'Mark as completed')}</Button>}
        {tracked && p.done && <span className="rv-ok" role="status">{t('Lecție terminată', 'Lesson completed')}</span>}
        {nextHref ? <a href={nextHref}>{t('Lecția următoare', 'Next lesson')}</a> : <span />}
      </nav>
    </div>
  )
}
