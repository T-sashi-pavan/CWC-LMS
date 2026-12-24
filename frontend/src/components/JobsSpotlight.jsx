import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import Icon from './Icon.jsx'
import { api } from '../lib/api.js'
import { useApi } from '../lib/useApi.js'
import { useAuth } from '../context/AuthContext.jsx'
import { PLAYLISTS, TOTAL_VIDEOS } from '../data/courses.js'

const FALLBACK = ['Fresher openings', 'Python developer roles', 'Data analyst roles', 'Remote and hybrid jobs', 'Interview-ready? Apply now']

// Titles for the ticker/pop-up: real openings when the API answers, friendly generic lines otherwise.
function useHeadlines() {
  const { data } = useApi('/jobs/')
  const real = Array.isArray(data) ? data.filter((j) => !j.locked).slice(0, 5).map((j) => `${j.title} at ${j.company}`) : []
  return real.length >= 2 ? real : FALLBACK
}

// A slim, scrolling "news ticker" on the home pages. The whole bar is one link to the jobs page.
export default function JobsTicker() {
  const items = useHeadlines()
  const line = items.concat(items)
  return (
    <Link to="/jobs" className="jtick" aria-label="See the latest job openings">
      <span className="jtick__tag"><i className="jtick__dot" /> <Icon name="briefcase" size={15} /> Now hiring</span>
      <span className="jtick__view" aria-hidden="true">
        <span className="jtick__run">
          {line.map((t, i) => <span key={i} className="jtick__item">{t}<b>✦</b></span>)}
        </span>
      </span>
      <span className="jtick__go">View jobs <Icon name="arrow" size={14} /></span>
    </Link>
  )
}

const COURSE_ICONS = [
  {
    name: 'Python',
    bg: '#1F3A52',
    svg: (
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path fill="#3776AB" d="M11.9 2C7.8 2 8.1 3.8 8.1 3.8v1.9h3.9v.6H6.5S4 6 4 10c0 4 2.2 3.8 2.2 3.8h1.3v-1.8s-.1-2.2 2.2-2.2h3.8s2.1 0 2.1-2V4.1S15.9 2 11.9 2zm-2.1 1.2a.7.7 0 1 1 0 1.4.7.7 0 0 1 0-1.4z" />
        <path fill="#FFD43B" d="M12.1 22c4.1 0 3.8-1.8 3.8-1.8v-1.9H12v-.6h5.5S20 18 20 14c0-4-2.2-3.8-2.2-3.8h-1.3V12s.1 2.2-2.2 2.2h-3.8s-2.1 0-2.1 2v3.7S8.1 22 12.1 22zm2.1-1.2a.7.7 0 1 1 0-1.4.7.7 0 0 1 0 1.4z" />
      </svg>
    ),
  },
  {
    name: 'Java',
    bg: '#2A1D17',
    svg: (
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path fill="#F89820" d="M8.9 16.5s-.9.5.6.7c1.8.2 2.7.2 4.7-.2 0 0 .5.3 1.2.6-4.3 1.8-9.7-.1-6.5-1.1zm-.5-2.2s-1 .7.5.9c2 .2 3.6.2 6.3-.3 0 0 .4.4.9.6-5.2 1.5-11 .1-7.7-1.2z" />
        <path fill="#5382A1" d="M13.3 10.6c1.1 1.3-.3 2.5-.3 2.5s2.9-1.5 1.6-3.4c-1.2-1.7-2.2-2.6 3-5.6 0 0-8.2 2-4.3 6.5z" />
        <path fill="#F89820" d="M18.2 18.4s.7.6-.8 1c-2.8.8-11.6 1.1-14.1 0-.9-.4.8-.9 1.3-1 .5-.1.8-.1.8-.1-1-.7-6.2 1.3-2.7 1.9 9.7 1.6 17.7-.7 15.5-1.8zm-9-6.2s-4.2 1-1.5 1.4c1.1.1 3.4.1 5.5-.1 1.7-.1 3.4-.5 3.4-.5s-.6.3-1 .5c-4.2 1.1-12.3.6-10-.5 2-.9 3.6-.8 3.6-.8zm6.9 3.9c4.3-2.2 2.3-4.4.9-4.1-.3.1-.5.1-.5.1s.1-.2.4-.3c2.8-1 5 2.9-.9 4.5 0 0 .1-.1.1-.2z" />
      </svg>
    ),
  },
  {
    name: 'AI / ML',
    bg: '#2B1F16',
    svg: (
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#FF9442" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="6" y="6" width="12" height="12" rx="2.5" />
        <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
        <path d="M12 9l.9 2.1L15 12l-2.1.9L12 15l-.9-2.1L9 12l2.1-.9z" fill="#FF9442" stroke="none" />
      </svg>
    ),
  },
  {
    name: 'SQL / Data',
    bg: '#1E2D24',
    svg: (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#4ADE80" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <ellipse cx="12" cy="5.5" rx="7" ry="2.8" />
        <path d="M5 5.5v13c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-13" />
        <path d="M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8" />
      </svg>
    ),
  },
]

function useFreeCoursesSummary() {
  const { user } = useAuth()
  const { data } = useApi('/courses/sheet/')
  const [members, setMembers] = useState([])

  useEffect(() => {
    if (!user) { setMembers([]); return undefined }
    let live = true
    api('/courses/members/').then((d) => { if (live && Array.isArray(d)) setMembers(d) }).catch(() => {})
    return () => { live = false }
  }, [user])

  const sheetList = Array.isArray(data) ? data : []
  const totalCourses = PLAYLISTS.length + members.length + sheetList.length
  const memberLessons = members.reduce((sum, c) => sum + (c.videos || []).length, 0)
  const sheetLessons = sheetList.reduce(
    (sum, c) => sum + (c.videos || []).filter((v) => !v.coming_soon).length,
    0,
  )
  const totalLessons = TOTAL_VIDEOS + memberLessons + sheetLessons
  const featured = sheetList[0]?.label || PLAYLISTS[0]?.label || 'Python & AI'
  return { totalCourses, totalLessons, featured }
}

// Highlight banner below the home hero for both visitors and logged-in users, with real course/lesson counts.
export function CoursesHighlightBanner() {
  const { totalCourses, totalLessons } = useFreeCoursesSummary()

  return (
    <div className="cbanner" role="region" aria-label="Free courses highlight">
      <div className="cbanner__in">
        <div className="cbanner__left">
          <div className="cbanner__avas" aria-hidden="true">
            {COURSE_ICONS.map((c) => (
              <span key={c.name} className="cbanner__ava cbanner__ava--icon" style={{ background: c.bg }} title={c.name}>
                {c.svg}
              </span>
            ))}
          </div>
          <div className="cbanner__txt">
            <strong>{totalCourses} free courses · {totalLessons}+ lessons available</strong>
            <span>Start learning today. No payment needed.</span>
          </div>
        </div>
        <Link to="/courses" className="btn cbanner__btn">
          View free courses <Icon name="arrow" size={15} />
        </Link>
      </div>
    </div>
  )
}

const COURSES_NUDGE_KEY = 'cwc_courses_nudge'
const readCoursesNudge = () => { try { return sessionStorage.getItem(COURSES_NUDGE_KEY) === '1' } catch { return false } }
const writeCoursesNudge = () => { try { sessionStorage.setItem(COURSES_NUDGE_KEY, '1') } catch { /* ignore */ } }

// Immediate home-page pop-up alert for both logged-in and unlogged users highlighting free courses.
export function CoursesNudge() {
  const { pathname } = useLocation()
  const { totalCourses, featured } = useFreeCoursesSummary()
  const [open, setOpen] = useState(() => !readCoursesNudge())

  const close = () => { setOpen(false); writeCoursesNudge() }
  if (!open || pathname !== '/') return null

  return (
    <aside className="jnudge jnudge--courses" role="complementary" aria-label="Free courses available">
      <button className="jnudge__x" onClick={close} aria-label="Dismiss">×</button>
      <span className="jnudge__icon"><Icon name="sparkle" size={22} /></span>
      <div className="jnudge__txt">
        <strong>{totalCourses} free courses are live</strong>
        <span>Including {featured} · No payment needed</span>
      </div>
      <Link to="/courses" className="btn btn--sm" onClick={close}>Free courses <Icon name="arrow" size={14} /></Link>
    </aside>
  )
}

const KEY = 'cwc_jobs_nudge'
const read = () => { try { return sessionStorage.getItem(KEY) === '1' } catch { return false } }
const write = () => { try { sessionStorage.setItem(KEY, '1') } catch { /* shows again next page load */ } }
const QUIET = ['/jobs', '/login']

// A small card that slides in at the bottom-left a few seconds after arriving (like a cookie notice, but friendly).
// It is dismissible and shows once per visit; it also stays away from the jobs and login pages.
export function JobsNudge() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const items = useHeadlines()

  useEffect(() => {
    if (read() || QUIET.includes(pathname)) return undefined
    let t
    const tryShow = () => {
      if (document.querySelector('.greet')) {
        t = setTimeout(tryShow, 1000)
        return
      }
      setOpen(true)
    }
    t = setTimeout(tryShow, 1800)
    return () => clearTimeout(t)
  }, [pathname])

  const close = () => { setOpen(false); write() }
  if (!open || QUIET.includes(pathname)) return null
  return (
    <aside className="jnudge" role="complementary" aria-label="Job openings">
      <button className="jnudge__x" onClick={close} aria-label="Dismiss">×</button>
      <span className="jnudge__icon"><Icon name="briefcase" size={22} /></span>
      <div className="jnudge__txt">
        <strong>Fresh job openings are live</strong>
        <span>{items[0]}</span>
      </div>
      <Link to="/jobs" className="btn btn--sm" onClick={close}>See jobs <Icon name="arrow" size={14} /></Link>
    </aside>
  )
}

export function AlertNudges() {
  return (
    <div className="jnudge-stack">
      <CoursesNudge />
      <JobsNudge />
    </div>
  )
}
