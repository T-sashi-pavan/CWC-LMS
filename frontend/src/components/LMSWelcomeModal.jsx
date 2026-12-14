import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import { useAuth } from '../context/AuthContext.jsx'

const COLORS = ['#B9500F', '#D9722A', '#E8A03A', '#F4EDE1', '#1B1815']

export default function LMSWelcomeModal({ payload }) {
  const { user } = useAuth()
  const [mode, setMode] = useState(null) // 'welcome' | 'welcome_back' | null

  useEffect(() => {
    if (!payload || !user?.id) return
    const key = `cwc_lms_welcome_${user.id}`
    let prev = null
    try { prev = JSON.parse(localStorage.getItem(key) || 'null') } catch { prev = null }

    if (payload.has_access === false && payload.expired) {
      try {
        localStorage.setItem(key, JSON.stringify({
          ...(prev || {}),
          wasExpired: true,
          lastDeadline: payload.deadline || null,
        }))
      } catch { /* ignore */ }
      return
    }

    if (payload.has_access) {
      if (!prev || !prev.welcomed) {
        setMode('welcome')
      } else if (prev.wasExpired || (payload.deadline && prev.lastDeadline && payload.deadline > prev.lastDeadline)) {
        setMode('welcome_back')
      }
      try {
        localStorage.setItem(key, JSON.stringify({
          welcomed: true,
          wasExpired: false,
          lastDeadline: payload.deadline || null,
        }))
      } catch { /* ignore */ }
    }
  }, [payload, user?.id])

  if (!mode) return null

  const name = payload?.student_name || user?.name || user?.email?.split('@')[0] || 'Learner'
  const batches = (payload?.batches || []).join(', ') || 'CWC LMS'
  const courses = payload?.courses || []

  return (
    <>
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 44 }, (_, i) => {
          const a = (i / 44) * Math.PI * 2 + (i % 3) * 0.15
          const d = 150 + (i % 5) * 45
          return (
            <i
              key={i}
              style={{
                '--x': `${Math.cos(a) * d}px`,
                '--y': `${Math.sin(a) * d - 120}px`,
                '--r': `${(i * 47) % 720 - 360}deg`,
                background: COLORS[i % COLORS.length],
                animationDelay: `${(i % 6) * 20}ms`,
              }}
            />
          )
        })}
      </div>

      <div className="fmodal" role="dialog" aria-modal="true" aria-label="Welcome to CWC LMS" onClick={() => setMode(null)}>
        <div className="fmodal__box lms-welcome" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="jmodal__close" onClick={() => setMode(null)} aria-label="Close">×</button>

          <span className="badge">{batches}</span>
          <h2>
            {mode === 'welcome_back'
              ? `Welcome back, ${name}!`
              : `Hello ${name}, let's start your journey!`}
          </h2>
          <p className="muted">
            {mode === 'welcome_back'
              ? 'Your LMS access has been renewed. Pick up right where you left off and keep building.'
              : 'Your subscribed courses, recorded sessions, study notes, and practice tasks are ready.'}
          </p>

          {courses.length > 0 && (
            <div className="lms-welcome__chips">
              {courses.map((c) => (
                <span key={c.slug} className="chip">{c.title}</span>
              ))}
            </div>
          )}

          <button type="button" className="btn" onClick={() => setMode(null)}>
            {mode === 'welcome_back' ? 'Continue Learning' : 'Start Learning'} <Icon name="arrow" size={16} />
          </button>
        </div>
      </div>
    </>
  )
}
