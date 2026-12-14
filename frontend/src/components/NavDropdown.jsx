import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import Icon from './Icon.jsx'

export const FREE_RESOURCES = [
  { to: '/open-mic', icon: 'mic', title: 'Open Mic', text: 'Online and offline meets to speak up and learn.' },
  { to: '/roadmaps', icon: 'route', title: 'Roadmaps', text: 'Step-by-step plans for fresher and experienced roles.' },
  { to: '/courses', icon: 'sparkle', title: 'Course videos', text: 'Free video playlists in Telugu and English.' },
  { to: '/crack-company', icon: 'briefcase', title: 'Crack the Company', text: 'How each company hires and how to prepare.' },
]

// "Courses Hub" menu: paid courses, LMS learning hub and the interview simulator.
export const COURSES_HUB = [
  { to: '/learn', icon: 'code', title: 'LMS Learning Hub', text: 'Paid SQL, Python, Aptitude, DSA & English classes, notes and tasks.' },
  { to: '/course-tracks', icon: 'sparkle', title: 'Courses', text: 'Job-ready courses for freshers. Experienced track coming soon.' },
  { to: '/interview-simulator', icon: 'bot', title: 'Interview Simulator', text: 'Five realistic rounds, from aptitude to a one-to-one review.' },
]

// One nav item that opens a menu. The tab strip scrolls sideways on small screens (which would clip a normal
// dropdown), so the menu is positioned with `fixed` from the button's own position.
export default function NavDropdown({ label = 'Free resources', items = FREE_RESOURCES }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ left: 0, top: 0 })
  const btn = useRef(null)
  const wrap = useRef(null)
  const { pathname } = useLocation()
  const active = items.some((i) => i.to && pathname === i.to || pathname.startsWith(`${i.to}/`))

  const place = () => {
    const r = btn.current?.getBoundingClientRect()
    if (!r) return
    const width = Math.min(340, window.innerWidth - 24)
    setPos({ left: Math.max(12, Math.min(r.left, window.innerWidth - width - 12)), top: r.bottom + 6, width })
  }
  // On devices with a mouse the menu opens on hover (with a short delay before closing so the pointer can
  // travel to it); touch devices keep tap-to-open.
  const timer = useRef(null)
  const canHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover)').matches
  const enter = () => { if (!canHover()) return; clearTimeout(timer.current); if (!open) place(); setOpen(true) }
  const leave = () => { if (!canHover()) return; clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 160) }
  useEffect(() => () => clearTimeout(timer.current), [])
  const toggle = () => { if (canHover()) { place(); setOpen(true); return } if (!open) place(); setOpen((o) => !o) }

  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    const close = () => setOpen(false)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [open])

  return (
    <div className="navdd" ref={wrap} onMouseEnter={enter} onMouseLeave={leave}>
      <button
        ref={btn}
        type="button"
        className={`tab navdd__btn ${active ? 'is-active' : ''} ${open ? 'is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        {label}
        <Icon name="chevron" size={15} className="navdd__chev" />
      </button>
      {open && (
        <div className="navdd__menu" role="menu" onMouseEnter={enter} onMouseLeave={leave} style={{ left: pos.left, top: pos.top, width: pos.width }}>
          {items.map((i) => i.soon ? (
            <div key={i.title} role="menuitem" aria-disabled="true" className="navdd__item navdd__item--soon">
              <span className="navdd__icon"><Icon name={i.icon} size={20} /></span>
              <span className="navdd__txt"><strong>{i.title}</strong><small>{i.text}</small></span>
              <span className="navdd__soon">Coming soon</span>
            </div>
          ) : (
            <Link key={i.to} to={i.to} role="menuitem" className={`navdd__item ${pathname.startsWith(i.to) ? 'is-active' : ''}`}>
              <span className="navdd__icon"><Icon name={i.icon} size={20} /></span>
              <span className="navdd__txt"><strong>{i.title}</strong><small>{i.text}</small></span>
              <Icon name="arrow" size={15} className="navdd__go" />
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
