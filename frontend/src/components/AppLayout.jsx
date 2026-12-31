import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import Logo, { Wordmark } from './Logo.jsx'
import Icon from './Icon.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import PushAlerts from './PushAlerts.jsx'
import ProfileMenu from './ProfileMenu.jsx'
import Footer from './Footer.jsx'
import NavDropdown, { COURSES_HUB } from './NavDropdown.jsx'
import FestiveRibbon from './FestiveRibbon.jsx'
import useReveal from './useReveal.js'
import { useAuth } from '../context/AuthContext.jsx'

const TABS = [
  { to: '/', label: 'Home', end: true },
  { dropdown: true },
  { dropdown: 'hub' },
  { to: '/interviews', label: 'Interviews' },
  { to: '/jobs', label: 'Jobs' },
  { to: '/testimonials', label: 'Testimonials' },
  { to: '/about', label: 'About us' },
]

export default function AppLayout({ children }) {
  const { demo } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => { setMenuOpen(false) }, [pathname])
  useReveal()

  return (
    <div className="shell">
      {demo && (
        <div className="demo-bar">Demo mode: Supabase keys not set, so any login works. Nothing is saved.</div>
      )}
      <header className="topbar">
        <div className="topbar__in">
          <NavLink to="/" className="brand" aria-label="Career with Chaitanya home">
            <Logo size={46} />
            <Wordmark />
          </NavLink>

          <nav className={`tabs ${menuOpen ? 'is-open' : ''}`} aria-label="Main">
            {TABS.map((t) => (t.dropdown ? (
              t.dropdown === 'hub'
                ? <NavDropdown key="hub" label="Courses Hub" items={COURSES_HUB} />
                : <NavDropdown key="free" />
            ) : (
              <NavLink
                key={t.to}
                to={t.to}
                end={t.end}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) => `tab ${t.pro ? 'tab--pro' : ''} ${isActive ? 'is-active' : ''}`}
              >
                {t.pro && <Icon name="sparkle" size={14} />}
                {t.label}
              </NavLink>
            )))}
          </nav>

          <div className="user">
            <PushAlerts />
            <ThemeToggle />
            <ProfileMenu />
            <button
              type="button"
              className="nav-burger"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? '×' : <Icon name="menu" size={18} />}
            </button>
          </div>
        </div>
      </header>
      <FestiveRibbon />

      <main className={`main`}>
        {children ?? <Outlet />}
      </main>

      <Footer />
    </div>
  )
}
