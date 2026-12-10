import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Async, PageHead } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import LMSPaywallModal from '../components/LMSPaywallModal.jsx'
import { useApi } from '../lib/useApi.js'
import { useAuth } from '../context/AuthContext.jsx'

export default function LearnHome() {
  const state = useApi('/lms/courses/')
  const { user } = useAuth()
  const [track, setTrack] = useState('All')
  const [payOpen, setPayOpen] = useState(false)

  const payload = state.data
  const hasAccess = Boolean(payload?.has_access)
  const courses = Array.isArray(payload?.courses) ? payload.courses : (Array.isArray(payload) ? payload : [])
  const tracks = useMemo(() => ['All', ...new Set(courses.map((c) => c.track).filter(Boolean))], [courses])
  const filtered = track === 'All' ? courses : courses.filter((c) => c.track === track)

  useEffect(() => {
    if (payload && payload.has_access === false) {
      setPayOpen(true)
    }
  }, [payload])

  return (
    <>
      <LMSPaywallModal open={payOpen} onClose={() => setPayOpen(false)} />

      <PageHead eyebrow="CWC Paid LMS" title="LMS Learning Hub">
        Structured courses with recorded classes, study notes, and hands-on practice tasks for subscribed CWC students.
      </PageHead>

      <Async state={state} onRetry={state.reload}>
        {() => (
          <>
            {!hasAccess && (
              <div className="lms-callout">
                <div>
                  <strong>Subscribed Students Only</strong>
                  <p className="muted">
                    {user
                      ? `Signed in as ${user.email}. Activate your subscription to unlock all recordings, notes & tasks.`
                      : 'Log in with your subscribed email or pay via QR code to unlock full LMS access.'}
                  </p>
                </div>
                <button type="button" className="btn btn--sm" onClick={() => setPayOpen(true)}>
                  Unlock / Pay Now <Icon name="arrow" size={15} />
                </button>
              </div>
            )}

            {tracks.length > 2 && (
              <div className="lms__filters" role="tablist" aria-label="Filter by track">
                {tracks.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={track === t}
                    className={`fmodal__opt ${track === t ? 'is-on' : ''}`}
                    onClick={() => setTrack(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}

            <div className="lms__grid">
              {filtered.map((c) => (
                <article key={c.slug} className="card lms__card">
                  <div className="lms__card-top">
                    <span className="badge">{c.track}</span>
                    {hasAccess ? (
                      <span className="lms__pct">{c.progress_pct}% done</span>
                    ) : (
                      <span className="lms__locked-tag"><Icon name="lock" size={13} /> Paid</span>
                    )}
                  </div>
                  <h2>{c.title}</h2>
                  <p className="muted">{c.blurb}</p>

                  <div className="lms__stats">
                    <span className="chip">{c.lesson_count} classes</span>
                    {c.video_count > 0 && <span className="chip">{c.video_count} videos</span>}
                    {c.notes_count > 0 && <span className="chip">{c.notes_count} notes</span>}
                    {c.task_count > 0 && <span className="chip">{c.task_count} tasks</span>}
                  </div>

                  {hasAccess && (
                    <div className="lms__bar" aria-label={`${c.progress_pct}% completed`}>
                      <span style={{ width: `${c.progress_pct}%` }} />
                    </div>
                  )}

                  {hasAccess ? (
                    <Link to={`/learn/${c.slug}`} className="btn lms__go">
                      {c.completed_count > 0 ? 'Continue learning' : 'Start learning'} <Icon name="arrow" size={16} />
                    </Link>
                  ) : (
                    <button type="button" className="btn lms__go" onClick={() => setPayOpen(true)}>
                      <Icon name="lock" size={15} /> Unlock Course
                    </button>
                  )}
                </article>
              ))}
            </div>
          </>
        )}
      </Async>
    </>
  )
}
