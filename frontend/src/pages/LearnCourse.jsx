import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Async } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import LMSPaywallModal from '../components/LMSPaywallModal.jsx'
import { api } from '../lib/api.js'
import { useApi } from '../lib/useApi.js'
import { useAuth } from '../context/AuthContext.jsx'

function firstTabFor(lesson) {
  if (!lesson) return 'video'
  if (lesson.has_video) return 'video'
  if (lesson.has_notes) return 'notes'
  if (lesson.has_task) return 'task'
  return 'video'
}

export default function LearnCourse() {
  const { slug } = useParams()
  const state = useApi(`/lms/courses/${slug}/`)
  const { user } = useAuth()

  const [course, setCourse] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [tab, setTab] = useState('video')
  const [busyDone, setBusyDone] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [popVideo, setPopVideo] = useState(false)
  const [modalDoc, setModalDoc] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [openMods, setOpenMods] = useState({})
  const videoWrapRef = useRef(null)
  const docWrapRef = useRef(null)
  const ytRef = useRef(null)
  const videoRef = useRef(null)
  const maxWatchedRef = useRef(0)
  const completedRef = useRef(false)

  // Task submission state
  const [subUrl, setSubUrl] = useState('')
  const [subNotes, setSubNotes] = useState('')
  const [subBusy, setSubBusy] = useState(false)
  const [subMsg, setSubMsg] = useState('')
  const [subErr, setSubErr] = useState('')

  useEffect(() => {
    if (!state.data) return
    setCourse(state.data)
    if (state.data.has_access === false) {
      setPayOpen(true)
      return
    }
    const all = (state.data.modules || []).flatMap((m) => m.lessons || [])
    if (all.length > 0) {
      const nextOpen = all.find((l) => !l.completed) || all[0]
      setSelectedId(nextOpen.id)
      setTab(firstTabFor(nextOpen))
    }
  }, [state.data])

  const lessons = useMemo(
    () => (course?.modules || []).flatMap((m) => m.lessons || []),
    [course],
  )
  const curIdx = lessons.findIndex((l) => l.id === selectedId)
  const current = lessons[curIdx >= 0 ? curIdx : 0] || null
  const firstIncompleteIdx = lessons.findIndex((l) => !l.completed)
  const maxUnlockedIdx = firstIncompleteIdx === -1 ? lessons.length - 1 : firstIncompleteIdx

  useEffect(() => {
    if (!current?.module) return
    setOpenMods((prev) => ({ ...prev, [current.module]: true }))
  }, [current?.module])

  const toggleMod = (title) => setOpenMods((prev) => ({ ...prev, [title]: prev[title] === false }))

  useEffect(() => {
    if (!current) return
    setSubUrl(current.submission?.submission_url || '')
    setSubNotes(current.submission?.notes || '')
    setSubMsg('')
    setSubErr('')
    setPopVideo(false)
    setModalDoc(null)
    maxWatchedRef.current = 0
    completedRef.current = Boolean(current.completed)
  }, [current?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const isYtVideo = Boolean(current?.video_embed_url && current.video_embed_url.includes('youtube'))
  const isDirectVideo = Boolean(
    current?.video_embed_url &&
    (/\.(mp4|webm|ogg)(\?.*)?$/i.test(current.video_embed_url) || current.video_embed_url.includes('/video/')),
  )

  const isDriveVideo = Boolean(current?.has_video && current?.video_embed_url && !isYtVideo && !isDirectVideo)

  const markAutoComplete = async (target = current) => {
    if (!target || !user || !course?.has_access || target.completed) return
    if (target.id === current?.id) {
      if (completedRef.current) return
      completedRef.current = true
    }
    try {
      await api(`/lms/lessons/${target.id}/complete/`, {
        method: 'POST',
        body: JSON.stringify({ course_slug: course.slug, completed: true }),
      })
      setCourse((prev) => {
        if (!prev) return prev
        let done = 0
        const modules = prev.modules.map((m) => ({
          ...m,
          lessons: m.lessons.map((l) => {
            const c = l.id === target.id ? true : l.completed
            if (c) done += 1
            return { ...l, completed: c }
          }),
        }))
        return {
          ...prev,
          modules,
          completed_count: done,
          progress_pct: Math.round((done / (prev.lesson_count || 1)) * 100),
        }
      })
    } catch {
      if (target.id === current?.id) completedRef.current = false
    }
  }

  // Auto-track Google Drive /preview video lessons after 45s of active viewing (no manual button needed)
  useEffect(() => {
    if (!isDriveVideo || !course?.has_access || !user || current?.completed || tab !== 'video') return undefined
    let activeSeconds = 0
    const timer = setInterval(() => {
      if (document.hidden) return
      activeSeconds += 1
      if (activeSeconds >= 45) {
        clearInterval(timer)
        markAutoComplete(current)
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [isDriveVideo, course?.has_access, user?.id, current?.id, current?.completed, tab]) // eslint-disable-line react-hooks/exhaustive-deps

  const pauseActivePlayer = () => {
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause()
    }
    if (ytRef.current?.contentWindow) {
      ytRef.current.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }), '*')
    }
  }

  const subscribeYt = () => {
    const win = ytRef.current?.contentWindow
    if (!win || !current) return
    win.postMessage(JSON.stringify({ event: 'listening', id: `lms-${current.id}` }), '*')
    win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*')
  }

  // Pause automatically when switching browser tabs or scrolling the player out of view
  useEffect(() => {
    if (tab !== 'video' || !current?.has_video) return undefined
    const onVisibility = () => { if (document.hidden) pauseActivePlayer() }
    document.addEventListener('visibilitychange', onVisibility)

    let io
    if (videoWrapRef.current && 'IntersectionObserver' in window) {
      io = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) pauseActivePlayer()
      }, { threshold: 0.25 })
      io.observe(videoWrapRef.current)
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      io?.disconnect()
    }
  }, [tab, current?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // YouTube iframe JS API: block forward-seeking and auto-complete at >= 90% or ended
  useEffect(() => {
    if (!isYtVideo || tab !== 'video') return undefined
    const onMsg = (e) => {
      if (!ytRef.current || e.source !== ytRef.current.contentWindow) return
      let msg
      try { msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
      if (!msg || msg.event !== 'infoDelivery' || !msg.info) return
      const { currentTime, duration, playerState } = msg.info
      if (typeof currentTime === 'number') {
        if (!completedRef.current && currentTime > maxWatchedRef.current + 2.5) {
          ytRef.current.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: 'seekTo', args: [maxWatchedRef.current, true] }),
            '*',
          )
          return
        }
        if (currentTime > maxWatchedRef.current) maxWatchedRef.current = currentTime
        if (typeof duration === 'number' && duration > 0 && currentTime / duration >= 0.9) {
          markAutoComplete()
        }
      }
      if (playerState === 0) markAutoComplete()
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [isYtVideo, tab, current?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const pickLesson = (l) => {
    setSelectedId(l.id)
    setTab(firstTabFor(l))
  }

  const goFullscreen = (ref) => {
    const el = ref.current
    if (!el) return
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {})
    }
  }

  const blockCopy = (e) => e.preventDefault()

  const toggleComplete = async () => {
    if (!current || !user || busyDone) return
    const nextVal = !current.completed
    setBusyDone(true)
    try {
      await api(`/lms/lessons/${current.id}/complete/`, {
        method: 'POST',
        body: JSON.stringify({ course_slug: course.slug, completed: nextVal }),
      })
      setCourse((prev) => {
        if (!prev) return prev
        let done = 0
        const modules = prev.modules.map((m) => ({
          ...m,
          lessons: m.lessons.map((l) => {
            const c = l.id === current.id ? nextVal : l.completed
            if (c) done += 1
            return { ...l, completed: c }
          }),
        }))
        return {
          ...prev,
          modules,
          completed_count: done,
          progress_pct: Math.round((done / (prev.lesson_count || 1)) * 100),
        }
      })
    } catch {
      /* ignore transient error */
    } finally {
      setBusyDone(false)
    }
  }

  const submitTask = async (e) => {
    e.preventDefault()
    if (!current || !user) return
    setSubErr('')
    setSubMsg('')
    setSubBusy(true)
    try {
      const res = await api(`/lms/lessons/${current.id}/submit/`, {
        method: 'POST',
        body: JSON.stringify({
          course_slug: course.slug,
          submission_url: subUrl,
          notes: subNotes,
        }),
      })
      setCourse((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          modules: prev.modules.map((m) => ({
            ...m,
            lessons: m.lessons.map((l) => (l.id === current.id ? { ...l, submission: res.submission } : l)),
          })),
        }
      })
      setSubMsg('Task submitted! Your link and notes are saved.')
    } catch (err) {
      setSubErr(err.message || 'Could not save submission.')
    } finally {
      setSubBusy(false)
    }
  }

  return (
    <Async state={state} onRetry={state.reload}>
      {() => course && (
        <div
          className="lms-ws lms-protected"
          onContextMenu={blockCopy}
          onDragStart={blockCopy}
        >
          <LMSPaywallModal
            open={payOpen}
            onClose={() => setPayOpen(false)}
            expired={Boolean(course.expired)}
            deadline={course.deadline || ''}
            reason={course.reason || ''}
          />

          {popVideo && current?.video_embed_url && (
            <div className="fmodal" role="dialog" aria-modal="true" aria-label={current.title} onClick={() => setPopVideo(false)}>
              <div className="fmodal__box lms-popout" onClick={(e) => e.stopPropagation()} onContextMenu={blockCopy}>
                <div className="lms-popout__head">
                  <strong>{current.title}</strong>
                  <button type="button" className="jmodal__close" onClick={() => setPopVideo(false)} aria-label="Close">×</button>
                </div>
                <div className="ratio lms-media__frame">
                  {isDirectVideo ? (
                    <video
                      ref={videoRef}
                      src={current.video_embed_url}
                      controls
                      autoPlay
                      playsInline
                      controlsList="nodownload"
                      onContextMenu={blockCopy}
                      onTimeUpdate={(e) => {
                        const v = e.currentTarget
                        if (!completedRef.current && v.currentTime > maxWatchedRef.current + 1.5) {
                          v.currentTime = maxWatchedRef.current
                          return
                        }
                        if (v.currentTime > maxWatchedRef.current) maxWatchedRef.current = v.currentTime
                        if (v.duration > 0 && v.currentTime / v.duration >= 0.9) markAutoComplete()
                      }}
                      onSeeking={(e) => {
                        const v = e.currentTarget
                        if (!completedRef.current && v.currentTime > maxWatchedRef.current + 1.5) {
                          v.currentTime = maxWatchedRef.current
                        }
                      }}
                      onEnded={markAutoComplete}
                    />
                  ) : (
                    <iframe
                      ref={ytRef}
                      src={current.video_embed_url}
                      title={current.title}
                      allow="autoplay; fullscreen"
                      allowFullScreen
                      onLoad={isYtVideo ? subscribeYt : undefined}
                    />
                  )}
                  <div className="lms-shield" aria-hidden="true" />
                </div>
              </div>
            </div>
          )}

          {modalDoc && (
            <div className="fmodal" role="dialog" aria-modal="true" aria-label={modalDoc.label} onClick={() => setModalDoc(null)}>
              <div className="fmodal__box lms-popout" onClick={(e) => e.stopPropagation()} onContextMenu={blockCopy}>
                <div className="lms-popout__head">
                  <strong>{modalDoc.label}</strong>
                  <button type="button" className="jmodal__close" onClick={() => setModalDoc(null)} aria-label="Close">×</button>
                </div>
                <div className="lms-doc lms-doc--tall">
                  <iframe src={modalDoc.embed_url} title={modalDoc.label} />
                  <div className="lms-shield" aria-hidden="true" />
                </div>
              </div>
            </div>
          )}

          <div className="lms-ws__top">
            <div className="lms-ws__crumb">
              <Link to="/learn" className="lms-ws__back">
                <Icon name="back" size={16} /> All LMS Courses
              </Link>
              <span className="badge">{course.track}</span>
            </div>
            <div className="lms-ws__head">
              <div>
                <h1>{course.title}</h1>
              </div>
              {course.has_access ? (
                <div className="lms-ws__head-r">
                  <div className="lms-ws__prog">
                    <span>
                      {course.completed_count} / {course.lesson_count} classes ({course.progress_pct}%)
                      {typeof course.days_left === 'number' ? ` · ${course.days_left}d access left` : ''}
                    </span>
                    <div className="lms__bar"><span style={{ width: `${course.progress_pct}%` }} /></div>
                  </div>
                  <button
                    type="button"
                    className="btn btn--sm btn--outline lms-ws__toggle"
                    onClick={() => setSidebarOpen((v) => !v)}
                  >
                    {sidebarOpen ? 'Theater Mode' : 'Show Playlist'}
                  </button>
                </div>
              ) : (
                <button type="button" className="btn btn--sm" onClick={() => setPayOpen(true)}>
                  <Icon name="lock" size={14} /> Unlock Paid LMS
                </button>
              )}
            </div>
          </div>

          {!course.has_access ? (
            <div className="card lms-lock">
              <span className="lms-lock__ic"><Icon name="lock" size={28} /></span>
              <h2>{course.title} — Paid Access Required</h2>
              <p className="muted">{course.blurb}</p>
              <button type="button" className="btn" onClick={() => setPayOpen(true)}>
                Pay &amp; Unlock Access <Icon name="arrow" size={16} />
              </button>
            </div>
          ) : (
            <div className={`lms-ws__grid ${sidebarOpen ? '' : 'is-theater'}`}>
              <section className="lms-ws__main">
                {current && (
                  <div className="card lms-pane">
                    <header className="lms-pane__head">
                      <div>
                        <span className="eyebrow">{current.module}</span>
                        <h2>{current.title}</h2>
                        {current.topic && <p className="muted">{current.topic}</p>}
                      </div>
                      {!current.has_video ? (
                        <div className="lms-pane__acts">
                          <button
                            type="button"
                            className={`btn btn--sm ${current.completed ? '' : 'btn--outline'}`}
                            onClick={toggleComplete}
                            disabled={busyDone}
                          >
                            <Icon name="check" size={15} /> {current.completed ? 'Completed' : 'Mark complete'}
                          </button>
                        </div>
                      ) : current.completed ? (
                        <div className="lms-pane__acts">
                          <span className="badge"><Icon name="check" size={14} /> Completed</span>
                        </div>
                      ) : null}
                    </header>

                    <div className="lms-tabs" role="tablist">
                      {current.has_video && (
                        <button type="button" role="tab" aria-selected={tab === 'video'} className={`fmodal__opt ${tab === 'video' ? 'is-on' : ''}`} onClick={() => setTab('video')}>
                          Recording
                        </button>
                      )}
                      {current.has_notes && (
                        <button type="button" role="tab" aria-selected={tab === 'notes'} className={`fmodal__opt ${tab === 'notes' ? 'is-on' : ''}`} onClick={() => setTab('notes')}>
                          Notes &amp; Resources
                        </button>
                      )}
                      {current.has_task && (
                        <button type="button" role="tab" aria-selected={tab === 'task'} className={`fmodal__opt ${tab === 'task' ? 'is-on' : ''}`} onClick={() => setTab('task')}>
                          Practice Task {current.submission ? '✓' : ''}
                        </button>
                      )}
                    </div>

                    {tab === 'video' && current.has_video && (
                      <div className="lms-media">
                        <div className="ratio lms-media__frame" ref={videoWrapRef}>
                          {isDirectVideo ? (
                            <video
                              ref={videoRef}
                              src={current.video_embed_url}
                              controls
                              playsInline
                              controlsList="nodownload"
                              onContextMenu={blockCopy}
                              onTimeUpdate={(e) => {
                                const v = e.currentTarget
                                if (!completedRef.current && v.currentTime > maxWatchedRef.current + 1.5) {
                                  v.currentTime = maxWatchedRef.current
                                  return
                                }
                                if (v.currentTime > maxWatchedRef.current) maxWatchedRef.current = v.currentTime
                                if (v.duration > 0 && v.currentTime / v.duration >= 0.9) markAutoComplete()
                              }}
                              onSeeking={(e) => {
                                const v = e.currentTarget
                                if (!completedRef.current && v.currentTime > maxWatchedRef.current + 1.5) {
                                  v.currentTime = maxWatchedRef.current
                                }
                              }}
                              onEnded={markAutoComplete}
                            />
                          ) : (
                            <iframe
                              ref={ytRef}
                              src={current.video_embed_url}
                              title={current.title}
                              allow="autoplay; fullscreen"
                              allowFullScreen
                              onLoad={isYtVideo ? subscribeYt : undefined}
                            />
                          )}
                          <div className="lms-shield" aria-hidden="true" />
                        </div>
                        <div className="lms-media__bar">
                          <span className="muted">
                            {isYtVideo || isDirectVideo
                              ? 'Protected CWC Player · No forward-seeking · Auto-pauses on tab switch'
                              : 'Protected CWC Video Player'}
                          </span>
                          <div className="lms-media__btns">
                            <button type="button" className="btn btn--sm btn--outline" onClick={() => setPopVideo(true)}>
                              Pop-up Player
                            </button>
                            <button type="button" className="btn btn--sm btn--outline" onClick={() => goFullscreen(videoWrapRef)}>
                              Full Screen
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {tab === 'notes' && current.has_notes && (
                      <div className="lms-media">
                        <div className="lms-doc" ref={docWrapRef}>
                          <iframe src={current.notes_embed_url} title={`${current.title} Notes`} />
                          <div className="lms-shield" aria-hidden="true" />
                        </div>
                        <div className="lms-media__bar">
                          <span className="muted">Protected Study Notes</span>
                          <button type="button" className="btn btn--sm btn--outline" onClick={() => goFullscreen(docWrapRef)}>
                            Full Screen Notes
                          </button>
                        </div>
                      </div>
                    )}

                    {tab === 'task' && current.has_task && (
                      <div className="lms-task">
                        {current.task_text && (
                          <div className="lms-task__box">
                            <h3>Assignment &amp; Coding Plan</h3>
                            <pre className="lms-task__pre">{current.task_text}</pre>
                          </div>
                        )}

                        {current.task_links?.length > 0 && (
                          <div className="lms-task__links">
                            {current.task_links.map((tl, i) => (
                              <button
                                key={tl.label + i}
                                type="button"
                                className="lms-task__link"
                                onClick={() => {
                                  if (tl.embed_url) setModalDoc(tl)
                                }}
                                disabled={!tl.embed_url}
                              >
                                <Icon name="code" size={16} />
                                <span>{tl.label} {current.task_links.length > 1 ? `#${i + 1}` : ''}</span>
                                <small>{tl.embed_url ? 'View Inside LMS' : 'Practice'}</small>
                              </button>
                            ))}
                          </div>
                        )}

                        <form className="lms-sub" onSubmit={submitTask}>
                          <h3>Submit Your Solution</h3>
                          <input
                            type="url"
                            placeholder="Paste your GitHub repo or solution link (https://...)"
                            value={subUrl}
                            onChange={(e) => setSubUrl(e.target.value)}
                          />
                          <textarea
                            rows={3}
                            placeholder="Write your notes, SQL queries, or summary of what you completed..."
                            value={subNotes}
                            onChange={(e) => setSubNotes(e.target.value)}
                          />
                          {subErr && <p className="fmodal__err">{subErr}</p>}
                          {subMsg && <p className="lms-sub__ok">{subMsg}</p>}
                          <button type="submit" className="btn btn--sm" disabled={subBusy}>
                            {subBusy ? 'Saving…' : current.submission ? 'Update submission' : 'Submit task →'}
                          </button>
                        </form>
                      </div>
                    )}

                    <footer className="lms-pane__foot">
                      <button
                        type="button"
                        className="btn btn--sm btn--outline"
                        disabled={curIdx <= 0}
                        onClick={() => curIdx > 0 && pickLesson(lessons[curIdx - 1])}
                      >
                        ← Previous
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm"
                        disabled={curIdx < 0 || curIdx + 1 >= lessons.length || ((isYtVideo || isDirectVideo) && !current.completed)}
                        title={(isYtVideo || isDirectVideo) && !current.completed ? 'Watch >= 90% to unlock next' : 'Go to next lesson'}
                        onClick={() => {
                          if (curIdx + 1 >= lessons.length) return
                          if ((isYtVideo || isDirectVideo) && !current.completed) return
                          if (isDriveVideo && !current.completed) markAutoComplete(current)
                          pickLesson(lessons[curIdx + 1])
                        }}
                      >
                        {(isYtVideo || isDirectVideo) && !current.completed && curIdx + 1 < lessons.length ? (
                          <><Icon name="lock" size={13} /> Finish to unlock</>
                        ) : (
                          'Next lesson →'
                        )}
                      </button>
                    </footer>
                  </div>
                )}
              </section>

              {sidebarOpen && (
                <aside className="lms-ws__side" aria-label="Course curriculum">
                  <div className="lms-side__head">
                    <strong>Course Content</strong>
                    <span className="muted">{course.completed_count}/{course.lesson_count} done</span>
                  </div>
                  {course.modules.map((mod) => {
                    const modDone = mod.lessons.filter((l) => l.completed).length
                    const isOpen = openMods[mod.title] !== false
                    return (
                      <div key={mod.title} className="lms-mod">
                        <button
                          type="button"
                          className="lms-mod__btn"
                          aria-expanded={isOpen}
                          onClick={() => toggleMod(mod.title)}
                        >
                          <span className="lms-mod__title">{mod.title}</span>
                          <span className="lms-mod__meta">
                            {modDone}/{mod.lessons.length}
                            <span className={`lms-mod__chev ${isOpen ? 'is-open' : ''}`}>▾</span>
                          </span>
                        </button>
                        {isOpen && (
                          <ul className="lms-mod__list">
                            {mod.lessons.map((l) => {
                              const flatIdx = lessons.findIndex((x) => x.id === l.id)
                              const canTrackPrev = Boolean(
                                l.video_embed_url &&
                                (l.video_embed_url.includes('youtube') || /\.(mp4|webm|ogg)(\?.*)?$/i.test(l.video_embed_url) || l.video_embed_url.includes('/video/')),
                              )
                              const locked = canTrackPrev && flatIdx > maxUnlockedIdx
                              const active = current?.id === l.id
                              return (
                                <li key={l.id}>
                                  <button
                                    type="button"
                                    disabled={locked}
                                    title={locked ? 'Complete previous class to unlock' : l.title}
                                    className={`lms-les ${active ? 'is-on' : ''} ${locked ? 'is-locked' : ''}`}
                                    onClick={() => !locked && pickLesson(l)}
                                  >
                                    <span className={`lms-les__ic ${l.completed ? 'is-done' : active ? 'is-play' : ''}`}>
                                      {locked ? (
                                        <Icon name="lock" size={12} />
                                      ) : l.completed ? (
                                        <Icon name="check" size={14} />
                                      ) : active ? (
                                        '▶'
                                      ) : (
                                        l.index + 1
                                      )}
                                    </span>
                                    <span className="lms-les__txt">
                                      <strong>{l.title}</strong>
                                      {l.topic && <small>{l.topic}</small>}
                                      <span className="lms-les__tags">
                                        {l.has_video && <em>Video</em>}
                                        {l.has_notes && <em>Notes</em>}
                                        {l.has_task && <em>Task</em>}
                                        {active && <em className="is-live">Playing</em>}
                                      </span>
                                    </span>
                                  </button>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    )
                  })}
                </aside>
              )}
            </div>
          )}
        </div>
      )}
    </Async>
  )
}
