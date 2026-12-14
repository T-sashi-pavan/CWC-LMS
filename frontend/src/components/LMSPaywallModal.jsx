import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'
import { useAuth } from '../context/AuthContext.jsx'

const QR_SRC = import.meta.env.VITE_LMS_QR_URL || '/cwc-upi-qr.jpg'
const UPI_ID = '6304443883@axl'
const WA_NUMBER = '916304443883'

export default function LMSPaywallModal({ open, onClose, expired = false, deadline = '', reason = '' }) {
  const { user } = useAuth()
  const [showQr, setShowQr] = useState(false)
  const [qrMissing, setQrMissing] = useState(false)
  const [copied, setCopied] = useState(false)

  if (!open) return null

  const copyUpi = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(UPI_ID).then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }).catch(() => {})
    }
  }

  const waText = encodeURIComponent(
    `Hi CWC Team, I completed the UPI payment for LMS access.\nRegistered email: ${user?.email || '(enter your email)'}\nUTR / Transaction ID: \n(Attaching payment screenshot)`,
  )
  const waHref = `https://wa.me/${WA_NUMBER}?text=${waText}`

  const formattedDeadline = deadline
    ? new Date(`${deadline}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : ''

  const heading = expired
    ? 'Your LMS Access Has Expired'
    : reason === 'batch_restricted'
      ? 'Course Outside Your Batch'
      : 'Subscribed Students Only'

  const subtext = expired
    ? `Your batch deadline ended on ${formattedDeadline}. Renew below or contact your mentor to extend your deadline and unlock your courses again.`
    : reason === 'batch_restricted'
      ? 'This course is not part of your currently assigned batch. Upgrade or contact your mentor for access.'
      : 'Full access to CWC LMS recordings, study notes, and practice tasks is reserved for enrolled batch students.'

  return (
    <div className="fmodal" role="dialog" aria-modal="true" aria-label="Paid LMS Access" onClick={onClose}>
      <div className="fmodal__box lms-pay" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="jmodal__close" onClick={onClose} aria-label="Close">×</button>

        {!showQr ? (
          <div className="lms-pay__body">
            <span className="badge">{expired ? 'Deadline Expired' : 'CWC Paid LMS'}</span>
            <h2>{heading}</h2>
            <p className="muted">{subtext}</p>

            {user ? (
              <div className="lms-pay__acct">
                Signed in as <strong>{user.email}</strong>
                {expired
                  ? ' — ask your mentor to extend your Deadline date in the sheet.'
                  : ' — this email does not have active access for this course yet.'}
              </div>
            ) : (
              <div className="lms-pay__acct">
                Already a subscribed student?{' '}
                <Link to="/login" className="link" onClick={onClose}>Log in with your enrolled email →</Link>
              </div>
            )}

            <div className="lms-pay__acts">
              <button type="button" className="btn" onClick={() => setShowQr(true)}>
                Pay &amp; Unlock Access <Icon name="arrow" size={16} />
              </button>
              {!user && (
                <Link to="/login" className="btn btn--outline" onClick={onClose}>
                  Log in
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="lms-pay__body">
            <span className="badge">UPI / QR Payment</span>
            <h2>Scan &amp; Pay to Unlock LMS</h2>
            <p className="muted">
              Scan the QR code below using any UPI app. After payment, share your screenshot and registered email with our team to activate your account.
            </p>

            <div className="lms-qr">
              {QR_SRC && !qrMissing ? (
                <img
                  src={QR_SRC}
                  alt="CWC LMS Payment QR Code"
                  className="lms-qr__img"
                  onError={() => setQrMissing(true)}
                />
              ) : (
                <div className="lms-qr__placeholder" aria-label="QR Code placeholder">
                  <svg viewBox="0 0 120 120" width="140" height="140" aria-hidden="true">
                    <rect x="6" y="6" width="36" height="36" rx="4" fill="none" stroke="currentColor" strokeWidth="5" />
                    <rect x="16" y="16" width="16" height="16" rx="2" fill="currentColor" />
                    <rect x="78" y="6" width="36" height="36" rx="4" fill="none" stroke="currentColor" strokeWidth="5" />
                    <rect x="88" y="16" width="16" height="16" rx="2" fill="currentColor" />
                    <rect x="6" y="78" width="36" height="36" rx="4" fill="none" stroke="currentColor" strokeWidth="5" />
                    <rect x="16" y="88" width="16" height="16" rx="2" fill="currentColor" />
                    <path d="M54 14h12v12H54zM54 38h12v24H54zM14 54h24v12H14zM78 54h36v12H78zM54 78h24v12H54zM90 78h24v36H90zM54 102h24v12H54z" fill="currentColor" />
                  </svg>
                  <small>QR code slot ready (set VITE_LMS_QR_URL in .env)</small>
                </div>
              )}
            </div>

            <div className="lms-upi-box">
              <small className="muted">Facing any issue with the QR code? Pay using our official UPI ID:</small>
              <div className="lms-upi-row">
                <code>{UPI_ID}</code>
                <button type="button" className="btn btn--sm btn--outline" onClick={copyUpi}>
                  {copied ? 'Copied ✓' : 'Copy UPI ID'}
                </button>
              </div>
            </div>

            <div className="lms-pay__acts">
              <button type="button" className="btn btn--outline btn--sm" onClick={() => setShowQr(false)}>
                ← Back
              </button>
              <a href={waHref} target="_blank" rel="noopener noreferrer" className="btn btn--sm">
                Message on WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
