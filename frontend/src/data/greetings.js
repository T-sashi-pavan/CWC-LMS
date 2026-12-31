// Festival / announcement pop-ups. Add an entry, drop the image in /public/greetings, done.
// The first enabled entry whose date window contains today is shown (once per visit), so list the one you want first. `from` / `to` are inclusive
// (YYYY-MM-DD, local time), so an old greeting switches itself off. Set `enabled: false` to hide one early.
export const GREETINGS = [
  {
    // New Year 2027 celebration from CWC Ecosystem (auto-expires after 01 Jan 2027).
    id: 'newyear-2027',
    kind: 'newyear',
    enabled: true,
    from: '2026-12-31',
    to: '2027-01-01',
    year: '2027',
    eyebrow: 'CWC ECOSYSTEM · CAREER WITH CHAITANYA',
    title: 'Happy New Year',
    message: 'Wishing you a year of focused learning, real-world projects, and your next breakthrough tech role.',
    ctaLabel: 'Explore Free Courses',
    ctaTo: '/courses',
    alt: 'Happy New Year 2027 from CWC Ecosystem — Career with Chaitanya',
  },
  {
    // Welcome pop-up: kept disabled so startup track picker stays hidden.
    id: 'welcome-features',
    kind: 'welcome',
    enabled: false,
    from: '2026-01-01',
    to: '2099-12-31',
    alt: 'Welcome to CWC Ecosystem',
  },
  {
    // Diwali 2026 greeting: switched off, kept for reuse.
    id: 'diwali-2026',
    enabled: false,
    from: '2026-11-06',
    to: '2026-11-12',
    image: '/greetings/diwali-2026.webp',
    alt: 'Wishing you a Happy Diwali from Career with Chaitanya: may the light of Diwali remove doubts and bring clarity, new opportunities and greater success in your learning, career and life.',
  },
]

const ymd = (d) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function activeGreeting(now = new Date()) {
  const today = ymd(now)
  return GREETINGS.find((g) => g.enabled && today >= g.from && today <= g.to) || null
}
