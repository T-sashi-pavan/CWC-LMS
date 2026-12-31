import { Link } from 'react-router-dom'
import { activeGreeting } from '../data/greetings.js'

// Pure vector string-lights + celebratory ribbon garland (no images, crisp at any size).
export function FestiveGarland({ className = '' }) {
  return (
    <svg className={`ny-garland ${className}`} viewBox="0 0 600 92" fill="none" aria-hidden="true">
      {/* Left & right celebratory ribbons */}
      <path d="M18 10 C48 34, 28 60, 58 80" stroke="#F1AE49" strokeWidth="2.8" strokeLinecap="round" opacity="0.78" />
      <path d="M582 10 C552 34, 572 60, 542 80" stroke="#F1AE49" strokeWidth="2.8" strokeLinecap="round" opacity="0.78" />
      <path d="M40 4 C60 22, 46 44, 68 58" stroke="#FF8A3D" strokeWidth="2.2" strokeLinecap="round" opacity="0.82" />
      <path d="M560 4 C540 22, 554 44, 532 58" stroke="#FF8A3D" strokeWidth="2.2" strokeLinecap="round" opacity="0.82" />
      {/* Bold curved string-light wire */}
      <path d="M0 14 Q150 74 300 22 Q450 74 600 14" stroke="rgba(241,174,73,0.78)" strokeWidth="2.4" />
      {/* Larger twinkling festive bulbs */}
      {[
        [62, 34, '#F1AE49', '0s'],
        [125, 48, '#FFF6EA', '0.4s'],
        [190, 44, '#FF8A3D', '0.8s'],
        [250, 31, '#F1AE49', '0.2s'],
        [300, 22, '#FFF6EA', '0.6s'],
        [350, 31, '#F1AE49', '1.0s'],
        [410, 44, '#FF8A3D', '0.3s'],
        [475, 48, '#FFF6EA', '0.7s'],
        [538, 34, '#F1AE49', '0.5s'],
      ].map(([cx, cy, clr, delay], i) => (
        <g key={i} className="ny-bulb" style={{ animationDelay: delay }}>
          <circle cx={cx} cy={cy} r="12" fill={clr} opacity="0.22" />
          <circle cx={cx} cy={cy} r="5.6" fill={clr} />
        </g>
      ))}
    </svg>
  )
}

// Illustrated glowing Diya lamp SVG with animated waving flame.
export function DiyaIllustration({ size = 46, className = '' }) {
  return (
    <svg className={`ny-diya ${className}`} width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle className="ny-flame-halo" cx="32" cy="18" r="15" fill="#F1AE49" opacity="0.24" />
      <g className="ny-flame">
        <path d="M32 5 C37.5 13.5, 39.5 21, 35.2 26.2 C33.6 28, 30.4 28, 28.8 26.2 C24.5 21, 26.5 13.5, 32 5Z" fill="#F1AE49" />
        <path d="M32 12.5 C34.6 17.5, 35.2 21.5, 33 24.6 C32.3 25.5, 31.7 25.5, 31 24.6 C28.8 21.5, 29.4 17.5, 32 12.5Z" fill="#FFF6EA" />
      </g>
      <path d="M10 34 C10 34, 21 31, 32 31 C43 31, 54 34, 54 34 C53 45, 44 52, 32 52 C20 52, 11 45, 10 34Z" fill="#B74B0D" stroke="#F1AE49" strokeWidth="1.8" />
      <ellipse cx="32" cy="34" rx="22" ry="4" fill="#692B0C" stroke="#F1AE49" strokeWidth="1.4" />
      <path d="M22 52 L42 52 L45 56 L19 56 Z" fill="#8A380B" stroke="#F1AE49" strokeWidth="1.2" />
    </svg>
  )
}

export function FestiveHeroCrest({ compact = false }) {
  const g = activeGreeting()
  if (!g || g.kind !== 'newyear') return null
  return (
    <div className={`ny-crest ${compact ? 'ny-crest--compact' : ''}`}>
      <DiyaIllustration size={compact ? 26 : 30} />
      <span>HAPPY NEW YEAR <strong>{g.year}</strong> · CWC ECOSYSTEM</span>
    </div>
  )
}

// Subtle, grand EdTech New Year strip shown across all pages during the active greeting window.
export default function FestiveRibbon() {
  const g = activeGreeting()
  if (!g || g.kind !== 'newyear') return null

  return (
    <div className="ny-ribbon" role="banner" aria-label="New Year 2027 greeting from CWC Ecosystem">
      <div className="ny-ribbon__in">
        <span className="ny-ribbon__yr">{g.year}</span>
        <p className="ny-ribbon__txt">
          <strong>Happy New Year from CWC Ecosystem</strong>
          <span> — Stay consistent, build real projects &amp; land your next role.</span>
        </p>
        <Link className="ny-ribbon__cta" to={g.ctaTo || '/courses'}>
          Explore Courses →
        </Link>
      </div>
    </div>
  )
}
