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
  const videoWrapRef = useRef(null)
  const docWrapRef = useRef(null)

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

  useEffect(() => {
    if (!current) return
    setSubUrl(current.submission?.submission_url || '')
    setSubNotes(current.submission?.notes || '')
    setSubMsg('')
    setSubErr('')
    setPopVideo(false)
    setModalDoc(null)
  }, [current?.id]) // eslint-disable-line react-hooks/exhaustive-deps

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
          <LMSPaywallModal open={payOpen} onClose={() => setPayOpen(false)} />

          {popVideo && current?.video_embed_url && (
            <div className="fmodal" role="dialog" aria-modal="true" aria-label={current.title} onClick={() => setPopVideo(false)}>
              <div className="fmodal__box lms-popout" onClick={(e) => e.stopPropagation()} onContextMenu={blockCopy}>
                <div className="lms-popout__head">
                  <strong>{current.title}</strong>
                  <button type="button" className="jmodal__close" onClick={() => setPopVideo(false)} aria-label="Close">×</button>
                </div>
                <div className="ratio lms-media__frame">
                  <iframe src={current.video_embed_url} title={current.title} allow="autoplay; fullscreen" allowFullScreen />
                  <div className="lms-shield" aria-hidden="true" />
                  {user?.email && <span className="lms-watermark">{user.email}</span>}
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
            <Link to="/learn" className="lms-ws__back">
              <Icon name="back" size={16} /> All LMS Courses
            </Link>
            <div className="lms-ws__head">
              <div>
                <span className="badge">{course.track}</span>
                <h1>{course.title}</h1>
              </div>
              {course.has_access ? (
                <div className="lms-ws__prog">
                  <span>{course.completed_count} / {course.lesson_count} classes ({course.progress_pct}%)</span>
                  <div className="lms__bar"><span style={{ width: `${course.progress_pct}%` }} /></div>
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
            <div className="lms-ws__grid">
              <aside className="lms-ws__side" aria-label="Course curriculum">
                {course.modules.map((mod) => (
                  <div key={mod.title} className="lms-mod">
                    <h2 className="lms-mod__title">{mod.title}</h2>
                    <ul className="lms-mod__list">
                      {mod.lessons.map((l) => {
                        const active = current?.id === l.id
                        return (
                          <li key={l.id}>
                            <button
                              type="button"
                              className={`lms-les ${active ? 'is-on' : ''}`}
                              onClick={() => pickLesson(l)}
                            >
                              <span className={`lms-les__ic ${l.completed ? 'is-done' : ''}`}>
                                {l.completed ? <Icon name="check" size={14} /> : (l.index + 1)}
                              </span>
                              <span className="lms-les__txt">
                                <strong>{l.title}</strong>
                                {l.topic && <small>{l.topic}</small>}
                                <span className="lms-les__tags">
                                  {l.has_video && <em>Video</em>}
                                  {l.has_notes && <em>Notes</em>}
                                  {l.has_task && <em>Task</em>}
                                </span>
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
              </aside>

              <section className="lms-ws__main">
                {current && (
                  <div className="card lms-pane">
                    <header className="lms-pane__head">
                      <div>
                        <span className="eyebrow">{current.module}</span>
                        <h2>{current.title}</h2>
                        {current.topic && <p className="muted">{current.topic}</p>}
                      </div>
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
                          <iframe
                            src={current.video_embed_url}
                            title={current.title}
                            allow="autoplay; fullscreen"
                            allowFullScreen
                          />
                          <div className="lms-shield" aria-hidden="true" />
                          {user?.email && <span className="lms-watermark">{user.email}</span>}
                        </div>
                        <div className="lms-media__bar">
                          <span className="muted">Protected CWC Video Player</span>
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
                        disabled={curIdx < 0 || curIdx + 1 >= lessons.length}
                        onClick={() => curIdx + 1 < lessons.length && pickLesson(lessons[curIdx + 1])}
                      >
                        Next lesson →
                      </button>
                    </footer>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </Async>
  )
}
