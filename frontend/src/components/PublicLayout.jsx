import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import Logo, { Wordmark } from './Logo.jsx'
import Icon from './Icon.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import PushAlerts from './PushAlerts.jsx'
import Footer from './Footer.jsx'
import NavDropdown, { COURSES_HUB } from './NavDropdown.jsx'
import FestiveRibbon from './FestiveRibbon.jsx'
import useReveal from './useReveal.js'
import { useAuth } from '../context/AuthContext.jsx'
import AppLayout from './AppLayout.jsx'

const NAV = [
  { to: '/', label: 'Home', end: true },
  { dropdown: true },
  { dropdown: 'hub' },
  { to: '/jobs', label: 'Jobs' },
  { to: '/testimonials', label: 'Testimonials' },
  { to: '/about', label: 'About us' },
]

// Header + footer for logged-out visitors.
export function PublicLayout({ children }) {
  useReveal()
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => { setMenuOpen(false) }, [pathname])

  return (
    <div className="shell land">
      <header className="topbar">
        <div className="topbar__in">
          <Link to="/" className="brand" aria-label="Career with Chaitanya home">
            <Logo size={46} />
            <Wordmark />
          </Link>
          <nav className={`tabs land__nav ${menuOpen ? 'is-open' : ''}`} aria-label="Main">
            {NAV.map((t) => (t.dropdown ? (
              t.dropdown === 'hub'
                ? <NavDropdown key="hub" label="Courses Hub" items={COURSES_HUB} />
                : <NavDropdown key="free" />
            ) : (
              <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `tab ${isActive ? 'is-active' : ''}`} onClick={() => setMenuOpen(false)}>
                {t.label}
              </NavLink>
            )))}
          </nav>
          <div className="user">
            <PushAlerts />
            <ThemeToggle />
            <Link to="/login" className="btn btn--ghost btn--sm">Log in</Link>
            <Link to="/login?mode=signup" className="btn btn--sm land__signup">Sign up free</Link>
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
      <main className="land__main">{children}</main>
      <Footer />
    </div>
  )
}

// Pages anyone can open: use the dashboard shell when logged in, the public one otherwise.
export default function SiteLayout({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="splash">Loading…</div>
  return user ? <AppLayout>{children}</AppLayout> : <PublicLayout>{children}</PublicLayout>
}
