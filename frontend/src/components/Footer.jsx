import { Link } from 'react-router-dom'
import Logo, { Wordmark } from './Logo.jsx'
import SocialLinks from './SocialLinks.jsx'
import Icon from './Icon.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { activeGreeting } from '../data/greetings.js'

const MAP_URL = import.meta.env.VITE_OFFLINE_MAP_URL || ''
const MAP_LINK = import.meta.env.VITE_OFFLINE_MAP_LINK || ''

export default function Footer() {
  const { user } = useAuth()
  const g = activeGreeting()
  const isNY = g?.kind === 'newyear'
  return (
    <footer className="footer footer--full">
      <div className="footer__in">
        <div className="footer__brand">
          <Link to="/" className="brand" aria-label="Career with Chaitanya home"><Logo size={40} /><Wordmark /></Link>
          <p className="muted">Your next role starts here. Roadmaps, free courses and career guidance.</p>
          <SocialLinks />
        </div>
        <nav className="footer__col" aria-label="Explore">
          <strong>Explore</strong>
          <Link to="/open-mic">CWC Open Mic</Link>
          <Link to="/roadmaps">Roadmaps</Link>
          <Link to="/courses">Course videos</Link>
          <Link to="/testimonials">Testimonials</Link>
        </nav>
        <nav className="footer__col" aria-label="Company">
          <strong>Company</strong>
          <Link to="/about">About us</Link>
          {user ? (
            <Link to="/">My dashboard</Link>
          ) : (
            <>
              <Link to="/login">Log in</Link>
              <Link to="/login?mode=signup">Sign up free</Link>
            </>
          )}
        </nav>
      </div>

      <section className="footer__hub-wrap" aria-label="CWC Offline Training and Events Center">
        <div className="footer__hub">
          <div className="footer__hub-info">
            <span className="footer__hub-badge">Offline Hub · Events, Courses &amp; Training</span>
            <h3>Visit CWC Ecosystem in person</h3>
            <p className="muted">
              Our dedicated offline center in Hyderabad for classroom courses, hands-on training, career events, and in-person mentoring.
            </p>
            <ul className="footer__hub-meta">
              <li>
                <Icon name="pin" size={17} />
                <span>2nd floor, 201, opp. Rudra Nivas, Vivekananda Nagar, Kukatpally, Hyderabad, Telangana 500072</span>
              </li>
              <li>
                <Icon name="clock" size={17} />
                <span>Open every day · 7:00 AM – 10:00 PM</span>
              </li>
              <li>
                <Icon name="phone" size={17} />
                <a href="tel:+917801038682">+91 78010 38682</a>
              </li>
            </ul>
            <div className="footer__hub-actions">
              {MAP_LINK ? (
                <a href={MAP_LINK} target="_blank" rel="noopener noreferrer" className="btn btn--sm">
                  Offline events &amp; meetups →
                </a>
              ) : (
                <Link to="/open-mic" className="btn btn--sm">Offline events &amp; meetups →</Link>
              )}
            </div>
          </div>

          {MAP_URL && (
            <div className="footer__hub-map">
              <iframe
                src={MAP_URL}
                title="CWC Ecosystem Offline Center Location"
                loading="lazy"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
        </div>
      </section>

      {isNY && (
        <div className="ny-footer-wish">
          <Icon name="diya" size={15} /> Wishing every learner a focused, consistent &amp; successful <strong>{g.year}</strong> — <strong>CWC Ecosystem</strong>
        </div>
      )}
      <div className="footer__copy">© {new Date().getFullYear()} CWC Ecosystem (Career with Chaitanya). All rights reserved.</div>
    </footer>
  )
}
