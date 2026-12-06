import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SectionHead } from './ui.jsx'
import Icon from './Icon.jsx'
import { Embed, PlayIcon, Thumb } from './VideoModal.jsx'
import { progress, useProgress } from '../lib/progress.js'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { FREE_PER_COURSE, PLAYLISTS, PUBLIC_COURSES, TOTAL_HOURS, TOTAL_VIDEOS, fmt, ytThumb } from '../data/courses.js'

// Course player: a course switcher, then the video on the left and its playlist on the right (same height).
//   track  = logged-in dashboard: all lessons, remembers progress and the last lesson
//   gated  = visitor: a few courses, FREE_PER_COURSE lessons each, then one "log in to see more" block
export default function CourseVideos({ track = false, gated = false }) {
  const p = useProgress()
  const { user } = useAuth()
  const navigate = useNavigate()
  // Members-only courses (LangGraph...) come from the API after login; visitors never receive them.
  const [members, setMembers] = useState([])
  const [sheetCourses, setSheetCourses] = useState([])
  useEffect(() => {
    if (!user || gated) { setMembers([]); return undefined }
    let live = true
    api('/courses/members/').then((d) => { if (live && Array.isArray(d)) setMembers(d) }).catch(() => {})
    return () => { live = false }
  }, [user, gated])
  useEffect(() => {
    let live = true
    api('/courses/sheet/').then((d) => { if (live && Array.isArray(d)) setSheetCourses(d) }).catch(() => {})
    return () => { live = false }
  }, [user])
  const ALL = gated ? PLAYLISTS : [...PLAYLISTS, ...members]
  const baseList = gated ? PLAYLISTS.filter((c) => PUBLIC_COURSES.includes(c.label)) : ALL
  const list = [...baseList, ...sheetCourses]
  const hidden = PLAYLISTS.length - baseList.length
  const [local, setLocal] = useState({ course: list[0].id, idx: 0 })
  const [playing, setPlaying] = useState(false)

  const pos = track ? p.last : local
  const course = list.find((c) => c.id === pos.course) || list[0]
  const isDrive = Boolean(course.drive_course)
  const visible = isDrive ? (course.videos || []) : (gated ? course.videos.slice(0, FREE_PER_COURSE) : course.videos)   // what a visitor can see at all
  const idx = Math.min(Math.max(pos.idx || 0, 0), Math.max(visible.length - 1, 0))
  const cur = visible[idx] || { id: '', title: 'Class 1', coming_soon: true }
  const more = isDrive ? 0 : (course.videos.length - visible.length)
  const watched = new Set(track ? p.watched[course.id] || [] : [])

  const playerBoxRef = useRef(null)
  const ytRef = useRef(null)
  const videoRef = useRef(null)
  const maxWatchedRef = useRef(0)
  const completedRef = useRef(false)

  const go = (c, i) => (track ? progress.select(c, i) : setLocal({ course: c, idx: i }))
  const play = (c, i) => { go(c, i); setPlaying(true) }
  const next = () => { if (idx + 1 < visible.length) play(course.id, idx + 1) }

  // Reset per-lesson strict watch tracker whenever the active course/lesson changes
  useEffect(() => {
    maxWatchedRef.current = 0
    completedRef.current = watched.has(idx)
  }, [course.id, idx]) // eslint-disable-line react-hooks/exhaustive-deps

  const markCompleted = () => {
    if (completedRef.current || !track) return
    completedRef.current = true
    progress.watch(course.id, idx)
  }

  const pauseActivePlayer = () => {
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause()
    }
    if (ytRef.current?.contentWindow) {
      ytRef.current.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }), '*')
    }
  }

  // Pause automatically when switching browser tabs or scrolling the player out of view
  useEffect(() => {
    if (!playing) return undefined
    const onVisibility = () => { if (document.hidden) pauseActivePlayer() }
    document.addEventListener('visibilitychange', onVisibility)

    let io
    if (playerBoxRef.current && 'IntersectionObserver' in window) {
      io = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) pauseActivePlayer()
      }, { threshold: 0.25 })
      io.observe(playerBoxRef.current)
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      io?.disconnect()
    }
  }, [playing])

  // YouTube iframe JS API listener: enforce no forward-seeking and mark watched at >= 90% or ended
  useEffect(() => {
    if (!playing || course.members) return undefined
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
          markCompleted()
        }
      }
      if (playerState === 0) markCompleted()
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [playing, course.id, course.members, idx, track]) // eslint-disable-line react-hooks/exhaustive-deps

  const subscribeYt = () => {
    const win = ytRef.current?.contentWindow
    if (!win) return
    win.postMessage(JSON.stringify({ event: 'listening', id: `${course.id}-${idx}` }), '*')
    win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*')
  }

  useEffect(() => { // "Resume" on the dashboard banner starts the last lesson
    if (track && p.wantPlay) { setPlaying(true); progress.consumePlay() }
  }, [track, p.wantPlay]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="section" id="videos">
      <SectionHead
        eyebrow="Video courses"
        title="Learn with our free video courses"
        sub={gated
          ? `Watch the first ${FREE_PER_COURSE} lessons of each course right now. Log in (it's free) to unlock more courses and every lesson.`
          : 'Full playlists with progress tracking, in Telugu and English.'}
      >
        <span className="badge">FREE</span>
      </SectionHead>

      <nav className="cnav" aria-label="Choose a course">
        <span className="cnav__label"><Icon name="route" size={16} /> Choose a course</span>
        <div className="cnav__list" role="tablist" style={{ '--cols': list.length + (hidden > 0 ? 1 : 0) <= 4 ? list.length + (hidden > 0 ? 1 : 0) : 3 }}>
          {list.map((c) => {
            const on = c.id === course.id
            const done = (p.watched[c.id] || []).length
            const thumb = c.drive_course
              ? (
                <span className="cnav__drive-thumb">
                  <span className="cnav__drive-play"><Icon name={c.locked ? 'lock' : 'sparkle'} size={14} /></span>
                  <span className="cnav__drive-tag">{c.locked ? 'LOGIN' : 'DRIVE'}</span>
                </span>
              )
              : (c.members && !c.videos[0]?.poster
                ? <span className="cnav__mem"><Icon name="sparkle" size={20} /></span>
                : <img src={c.videos[0].poster || ytThumb(c.videos[0].id)} alt={`${c.label} course preview`} loading="lazy" width="96" height="54" />)
            const sub = c.drive_course
              ? (c.locked ? 'Login now' : 'Class playlist')
              : (track ? `${c.members ? 'Members only' : `${done} watched`}` : 'Playlist')
            return (
              <button key={c.id} role="tab" aria-selected={on} className={`cnav__tab ${on ? 'is-on' : ''}`} onClick={() => { go(c.id, 0); setPlaying(false) }}>
                <span className="cnav__thumb">{thumb}</span>
                <span className="cnav__txt">
                  <strong>{c.label}</strong>
                  <small>{sub}{c.lang ? ` · ${c.lang}` : ''}</small>
                </span>
              </button>
            )
          })}
          {hidden > 0 && (
            <Link to="/login?mode=signup" className="cnav__tab cnav__tab--more">
              <span className="cnav__lock"><Icon name="lock" size={18} /></span>
              <span className="cnav__txt"><strong>More courses</strong><small>Log in, it's free</small></span>
            </Link>
          )}
        </div>
      </nav>

      <div className="cv2">
        <div className="cv2__main">
          <div className={`ratio cv__player ${isDrive ? 'cv__player--drive' : ''}`} ref={playerBoxRef}>
            {isDrive ? (
              <div className="vc__poster cv__drive">
                {course.locked || !user ? (
                  <div className="cv__drive-in">
                    <span className="eyebrow">Free Course · Login Required</span>
                    <h3>{course.label}</h3>
                    <p className="muted">Log in (it&apos;s free) to access {course.label} class videos on Google Drive.</p>
                    <Link to="/login?mode=signup" className="btn">Login now <Icon name="arrow" size={16} /></Link>
                  </div>
                ) : (
                  <div className="cv__drive-in">
                    <span className="eyebrow">Free Course · Google Drive</span>
                    <h3>{course.label}</h3>
                    {course.blurb && <p className="muted">{course.blurb}</p>}
                    {cur.coming_soon || !cur.drive_url ? (
                      <span className="chip">{cur.title} · Coming soon</span>
                    ) : (
                      <a href={cur.drive_url} target="_blank" rel="noopener noreferrer" className="btn">
                        Open {cur.title} on Drive <Icon name="arrow" size={16} />
                      </a>
                    )}
                  </div>
                )}
              </div>
            ) : !course.members ? (
              playing ? <Embed ref={ytRef} yt={cur.id} title={cur.title} jsApi onLoad={subscribeYt} /> : (
                <button className="vc__poster" onClick={() => play(course.id, idx)} aria-label={`Play: ${cur.title}`}>
                  <Thumb yt={cur.id} />
                  <span className="vc__shade" />
                  <PlayIcon size={64} />
                </button>
              )
            ) : !cur.src ? (
              <div className="vc__poster cv__soon"><span><strong>This lesson is being uploaded</strong><small>It will appear here soon. Please check back later.</small></span></div>
            ) : playing ? (
              <video
                ref={videoRef}
                className="cv__file"
                src={cur.src}
                poster={cur.poster || undefined}
                controls
                autoPlay
                playsInline
                controlsList="nodownload"
                onContextMenu={(e) => e.preventDefault()}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget
                  if (!completedRef.current && v.currentTime > maxWatchedRef.current + 1.5) {
                    v.currentTime = maxWatchedRef.current
                    return
                  }
                  if (v.currentTime > maxWatchedRef.current) maxWatchedRef.current = v.currentTime
                  if (v.duration > 0 && v.currentTime / v.duration >= 0.9) markCompleted()
                }}
                onSeeking={(e) => {
                  const v = e.currentTarget
                  if (!completedRef.current && v.currentTime > maxWatchedRef.current + 1.5) {
                    v.currentTime = maxWatchedRef.current
                  }
                }}
                onEnded={markCompleted}
              />
            ) : (
              <button className="vc__poster" onClick={() => play(course.id, idx)} aria-label={`Play: ${cur.title}`}>
                {cur.poster && <img className="cv__poster-img" src={cur.poster} alt={cur.title || 'Course video'} />}
                <span className="vc__shade" />
                <PlayIcon size={64} />
              </button>
            )}
          </div>
          <h3 className="cv__title">{cur.title}</h3>
          <div className="cv__meta2">
            {course.lang && <span className="chip">{course.lang}</span>}
            <span className="muted">Lesson {idx + 1}{cur.seconds ? ` · ${fmt(cur.seconds)}` : ''}</span>
            <button className="btn btn--sm btn--outline cv__next" onClick={next} disabled={idx + 1 >= visible.length}>
              Next lesson <Icon name="arrow" size={15} />
            </button>
          </div>
          {course.blurb && <p className="muted cv__blurb2">{course.blurb}</p>}
        </div>

        <div className="cv2__side">
          <aside className={`cvl ${gated ? 'cvl--short' : ''}`} aria-label={`${course.label} playlist`}>
            <div className="cvl__head">
              <strong>{course.label}</strong>
              <span className="muted">Course playlist</span>
            </div>
            <ol className="cvl__list">
              {visible.map((x, k) => {
                const on = k === idx
                if (isDrive) {
                  if (x.coming_soon) {
                    return (
                      <li key={x.id + k}>
                        <div className="cvl__item is-soon" aria-disabled="true">
                          <span className="cvl__no">{k + 1}</span>
                          <span className="cvl__thumb"><span className="cvl__nothumb"><Icon name="clock" size={18} /></span></span>
                          <span className="cvl__txt">
                            <strong>{x.title}</strong>
                            <small className="cvl__soon-tag">Coming soon</small>
                          </span>
                        </div>
                      </li>
                    )
                  }
                  const handleDriveClick = () => {
                    if (course.locked || !user) {
                      navigate('/login?mode=signup')
                      return
                    }
                    go(course.id, k)
                    if (x.drive_url) window.open(x.drive_url, '_blank', 'noopener,noreferrer')
                  }
                  return (
                    <li key={x.id + k}>
                      <button type="button" className={`cvl__item ${on ? 'is-on' : ''}`} onClick={handleDriveClick} aria-current={on}>
                        <span className="cvl__no">{k + 1}</span>
                        <span className="cvl__thumb">
                          <span className="cvl__nothumb"><Icon name={course.locked || !user ? 'lock' : 'sparkle'} size={18} /></span>
                        </span>
                        <span className="cvl__txt">
                          <strong>{x.title}</strong>
                          <small className="muted">{course.locked || !user ? 'Login now' : 'Open on Drive ↗'}</small>
                        </span>
                      </button>
                    </li>
                  )
                }
                return (
                  <li key={x.id + k}>
                    <button className={`cvl__item ${on ? 'is-on' : ''}`} onClick={() => play(course.id, k)} aria-current={on}>
                      <span className="cvl__no">{on ? <i className="eqbars"><b /><b /><b /></i> : k + 1}</span>
                      <span className="cvl__thumb">
                        {x.poster || !course.members ? <img src={x.poster || ytThumb(x.id)} alt={x.title || 'Course video'} loading="lazy" width="320" height="180" /> : <span className="cvl__nothumb"><Icon name="sparkle" size={20} /></span>}
                        {x.seconds ? <span className="cvl__dur">{fmt(x.seconds)}</span> : null}
                        {watched.has(k) && <span className="cv__done" aria-label="Watched">✓</span>}
                      </span>
                      <span className="cvl__txt"><strong>{x.title}</strong></span>
                    </button>
                  </li>
                )
              })}
            </ol>
            {more > 0 && (
              <Link to="/login?mode=signup" className="cvl__more">
                <span className="cvl__morelock"><Icon name="lock" size={20} /></span>
                <span className="cvl__moretxt">
                  <strong>See {more} more {more === 1 ? 'lesson' : 'lessons'}</strong>
                  <small>Log in, it's free, to watch the whole {course.label} course.</small>
                </span>
                <span className="btn btn--sm">Log in <Icon name="arrow" size={15} /></span>
              </Link>
            )}
          </aside>
        </div>
      </div>
    </section>
  )
}
