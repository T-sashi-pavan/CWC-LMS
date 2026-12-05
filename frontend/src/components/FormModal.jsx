import { useEffect, useState } from 'react'
import { CWC_FORMS } from '../data/forms.js'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import Icon from './Icon.jsx'

function buildInitial(schema, user) {
  if (!schema) return {}
  const init = {}
  const fullName = user?.name || user?.user_metadata?.full_name || ''
  const email = user?.email || ''
  for (const f of schema.fields) {
    if (f.type === 'checkbox') init[f.id] = []
    else if (f.prefill === 'name') init[f.id] = fullName
    else if (f.prefill === 'email') init[f.id] = email
    else init[f.id] = ''
  }
  return init
}

export default function FormModal({ formKey, contextNote = '', onClose }) {
  const schema = formKey ? CWC_FORMS[formKey] : null
  const { user } = useAuth()
  const [values, setValues] = useState(() => buildInitial(schema, user))
  const [otherText, setOtherText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    setValues(buildInitial(schema, user))
    setOtherText('')
    setError('')
    setBusy(false)
    setDone(false)
  }, [schema, user])

  useEffect(() => {
    if (!schema) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [schema, onClose])

  if (!schema) return null

  const setVal = (id, v) => {
    setValues((p) => ({ ...p, [id]: v }))
    if (error) setError('')
  }

  const toggleCheck = (id, opt) => {
    setValues((p) => {
      const cur = Array.isArray(p[id]) ? p[id] : []
      return { ...p, [id]: cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt] }
    })
    if (error) setError('')
  }

  const submit = async (e) => {
    e.preventDefault()
    setError('')

    const answers = {}
    const fields = {}

    for (const f of schema.fields) {
      let val = values[f.id]
      if (f.type === 'radio' && f.allowOther && val === '__other__') {
        val = otherText.trim()
      }
      if (f.type === 'checkbox') {
        const arr = Array.isArray(val) ? val : []
        if (f.required && arr.length === 0) {
          setError(`Please select at least one option for "${f.label}".`)
          return
        }
        if (arr.length > 0) {
          answers[f.id] = arr
          fields[f.label] = arr.join(', ')
        }
      } else {
        const str = String(val || '').trim()
        if (f.required && !str) {
          setError(`Please fill in "${f.label}".`)
          return
        }
        if (str) {
          answers[f.id] = str
          fields[f.label] = str
        }
      }
    }

    if (contextNote) {
      fields['Selected Context'] = contextNote
    }

    setBusy(true)
    try {
      await api('/forms/submit/', {
        method: 'POST',
        body: JSON.stringify({
          form_key: schema.key,
          form_title: schema.title,
          answers,
          fields,
        }),
      })
      setDone(true)
    } catch (err) {
      setError(err.message || 'Could not submit right now. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fmodal" role="dialog" aria-modal="true" aria-label={schema.title} onClick={onClose}>
      <div className="fmodal__box" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="jmodal__close" onClick={onClose} aria-label="Close">×</button>

        {done ? (
          <div className="fmodal__done">
            <div className="fmodal__check">
              <Icon name="check" size={28} />
            </div>
            <h2>{schema.doneTitle}</h2>
            <p className="muted">{schema.doneText}</p>
            <button type="button" className="btn" onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            <header className="fmodal__head">
              <span className="eyebrow">{schema.eyebrow}</span>
              <h2>{schema.title}</h2>
              <p className="muted">{contextNote || schema.subtitle}</p>
            </header>

            <form className="fmodal__fields" onSubmit={submit} noValidate>
              {schema.fields.map((f) => (
                <div key={f.id} className="fmodal__field">
                  <label className="fmodal__label" htmlFor={f.type === 'text' || f.type === 'email' || f.type === 'tel' || f.type === 'url' || f.type === 'textarea' ? f.id : undefined}>
                    {f.label}
                    {f.required && <span className="fmodal__req"> *</span>}
                  </label>

                  {f.type === 'textarea' ? (
                    <textarea
                      id={f.id}
                      rows={3}
                      value={values[f.id] || ''}
                      onChange={(e) => setVal(f.id, e.target.value)}
                      placeholder={f.placeholder || ''}
                      required={f.required}
                    />
                  ) : f.type === 'radio' || f.type === 'scale' ? (
                    <>
                      <div className={`fmodal__opts ${f.type === 'scale' ? 'fmodal__opts--scale' : ''}`} role="radiogroup" aria-label={f.label}>
                        {f.options.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            className={`fmodal__opt ${values[f.id] === opt ? 'is-on' : ''}`}
                            onClick={() => setVal(f.id, opt)}
                          >
                            {opt}
                          </button>
                        ))}
                        {f.allowOther && (
                          <button
                            type="button"
                            className={`fmodal__opt ${values[f.id] === '__other__' ? 'is-on' : ''}`}
                            onClick={() => setVal(f.id, '__other__')}
                          >
                            Other
                          </button>
                        )}
                      </div>
                      {f.allowOther && values[f.id] === '__other__' && (
                        <input
                          type="text"
                          value={otherText}
                          onChange={(e) => setOtherText(e.target.value)}
                          placeholder="Specify your course domain"
                          aria-label="Other course domain"
                        />
                      )}
                    </>
                  ) : f.type === 'checkbox' ? (
                    <div className="fmodal__opts" role="group" aria-label={f.label}>
                      {f.options.map((opt) => {
                        const checked = Array.isArray(values[f.id]) && values[f.id].includes(opt)
                        return (
                          <button
                            key={opt}
                            type="button"
                            className={`fmodal__opt ${checked ? 'is-on' : ''}`}
                            onClick={() => toggleCheck(f.id, opt)}
                          >
                            {checked && '✓ '}{opt}
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <input
                      id={f.id}
                      type={f.type}
                      value={values[f.id] || ''}
                      onChange={(e) => setVal(f.id, e.target.value)}
                      placeholder={f.placeholder || ''}
                      required={f.required}
                    />
                  )}
                </div>
              ))}

              {error && <p className="fmodal__err" role="alert">{error}</p>}

              <p className="fmodal__privacy">
                Your contact details are used solely by Career with Chaitanya for mentoring and session coordination.
              </p>

              <div className="fmodal__foot">
                <button type="button" className="btn btn--outline" onClick={onClose} disabled={busy}>
                  Cancel
                </button>
                <button type="submit" className="btn" disabled={busy}>
                  {busy ? 'Submitting…' : `${schema.submitLabel} →`}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
