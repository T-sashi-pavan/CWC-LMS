import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'
import { SectionHead } from './ui.jsx'
import reels from '../data/instagram.json'

export default function InstagramReviews({
  title = 'Ecosystem Batch 1 on Instagram',
  sub = 'Unfiltered student reviews, feedback, and real-world progress from Batch 1.',
  seeAll = false,
}) {
  return (
    <section className="section">
      <SectionHead eyebrow="Batch 1 · Instagram" title={title} sub={sub}>
        {seeAll && (
          <Link to="/testimonials" className="btn btn--sm btn--outline">
            All testimonials <Icon name="arrow" size={14} />
          </Link>
        )}
      </SectionHead>

      <div className="iggrid">
        {reels.map((r) => (
          <article key={r.code} className="card igcard">
            <div className="igcard__frame">
              <iframe
                src={`https://www.instagram.com/reel/${r.code}/embed`}
                title={r.title}
                loading="lazy"
                allowFullScreen
                scrolling="no"
              />
            </div>
            <div className="igcard__body">
              <span className="badge">{r.tag}</span>
              <h3>{r.title}</h3>
              <p className="muted">{r.caption}</p>
              <a href={r.url} target="_blank" rel="noopener noreferrer" className="link igcard__link">
                Watch on Instagram ↗
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
