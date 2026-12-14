import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Async, PageHead } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import LMSPaywallModal from '../components/LMSPaywallModal.jsx'
import LMSWelcomeModal from '../components/LMSWelcomeModal.jsx'
import { useApi } from '../lib/useApi.js'
import { useAuth } from '../context/AuthContext.jsx'

const fmtDate = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

export default function LearnHome() {
  const state = useApi('/lms/courses/')
  const { user } = useAuth()
  const [track, setTrack] = useState('All')
  const [payOpen, setPayOpen] = useState(false)

  const payload = state.data
  const hasAccess = Boolean(payload?.has_access)
  const expired = Boolean(payload?.expired)
  const deadline = payload?.deadline || ''
  const daysLeft = payload?.days_left
  const batches = payload?.batches || []
  const courses = Array.isArray(payload?.courses) ? payload.courses : (Array.isArray(payload) ? payload : [])
  const tracks = useMemo(() => ['All', ...new Set(courses.map((c) => c.track).filter(Boolean))], [courses])
  const filtered = track === 'All' ? courses : courses.filter((c) => c.track === track)

  useEffect(() => {
    if (payload && payload.has_access === false) {
      setPayOpen(true)
    }
  }, [payload])

  const timelinePct = typeof daysLeft === 'number' ? Math.max(4, Math.min(100, Math.round((daysLeft / 30) * 100))) : 100

  return (
    <>
      <LMSWelcomeModal payload={payload} />
      <LMSPaywallModal open={payOpen} onClose={() => setPayOpen(false)} expired={expired} deadline={deadline} reason={payload?.reason} />

      <PageHead eyebrow={hasAccess && batches.length ? `CWC LMS · ${batches.join(', ')}` : 'CWC Paid LMS'} title="LMS Learning Hub">
        Structured courses with recorded classes, study notes, and hands-on practice tasks for subscribed CWC students.
      </PageHead>

      <Async state={state} onRetry={state.reload}>
        {() => (
          <>
            {hasAccess && deadline && (
              <div className="lms-timeline" role="status">
                <div className="lms-timeline__top">
                  <span>
                    <Icon name="clock" size={15} /> <strong>Access Timeline:</strong> Valid until {fmtDate(deadline)}
                  </span>
                  <span className={`lms-timeline__days ${daysLeft <= 3 ? 'is-soon' : ''}`}>
                    {daysLeft === 0 ? 'Expires today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}
                  </span>
                </div>
                <div className="lms__bar"><span style={{ width: `${timelinePct}%` }} /></div>
              </div>
            )}

            {!hasAccess && (
              <div className="lms-callout">
                <div>
                  <strong>{expired ? `Access Expired on ${fmtDate(deadline)}` : 'Subscribed Students Only'}</strong>
                  <p className="muted">
                    {expired
                      ? 'Your LMS deadline has passed. Renew or contact your mentor to extend access.'
                      : user
                        ? `Signed in as ${user.email}. Activate your batch subscription to unlock your courses.`
                        : 'Log in with your subscribed email or pay via QR code to unlock your batch courses.'}
                  </p>
                </div>
                <button type="button" className="btn btn--sm" onClick={() => setPayOpen(true)}>
                  {expired ? 'Renew Access' : 'Unlock / Pay Now'} <Icon name="arrow" size={15} />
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
