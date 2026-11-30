import { useState, useEffect } from 'react'
import { CalendarClock, Copy, Check, ExternalLink, QrCode, Lock, Type } from 'lucide-react'
import { useLang } from '../LangContext'
import { fetchReservationLink, updateSettings } from '../api'
import { useToast } from './Toast'

// Admin page: hands the account its public reservation link + QR to share, and
// lets the admin pick which optional customer fields appear on that page.
// The link itself lives at /reserve?token=… (see ReservePage) and needs no login.
export default function ReservationLink() {
  const { t } = useLang()
  const showToast = useToast()
  const [token, setToken]   = useState(null)
  const [fields, setFields] = useState({ pickup: true, phone: true, note: true })
  const [texts, setTexts]   = useState({ intro: '', info: '', confirmation: '' })
  const [loading, setLoading] = useState(true)
  const [copied, setCopied]   = useState(false)
  const [savingTexts, setSavingTexts] = useState(false)

  useEffect(() => {
    fetchReservationLink()
      .then((d) => {
        setToken(d.token)
        if (d.fields) setFields(d.fields)
        if (d.texts)  setTexts({ intro: '', info: '', confirmation: '', ...d.texts })
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  async function saveTexts() {
    setSavingTexts(true)
    try { await updateSettings({ reservationTexts: texts }); showToast(t('saved')) }
    catch { showToast(t('error_generic'), 'error') }
    finally { setSavingTexts(false) }
  }

  const url = token ? `${window.location.origin}/reserve?token=${token}` : ''
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=12&data=${encodeURIComponent(url)}`

  async function copyUrl() {
    try { await navigator.clipboard.writeText(url) } catch {
      const el = document.createElement('textarea'); el.value = url
      document.body.appendChild(el); el.select(); document.execCommand('copy'); document.body.removeChild(el)
    }
    setCopied(true); setTimeout(() => setCopied(false), 2200)
  }

  async function toggleField(key) {
    const next = { ...fields, [key]: !fields[key] }
    setFields(next)
    try { await updateSettings({ reservationFields: next }); showToast(t('saved')) }
    catch { setFields(fields); showToast(t('error_generic') || 'Opslaan mislukt', 'error') }
  }

  const FIELD_ROWS = [
    { key: 'pickup', label: t('res_field_pickup') },
    { key: 'phone',  label: t('res_field_phone') },
    { key: 'note',   label: t('res_field_note') },
  ]

  const card = {
    background: 'var(--surface)', border: '1px solid var(--border)',
    borderRadius: 14, padding: '1.1rem 1.2rem', boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
  }

  if (loading) {
    return <div style={{ ...card, color: 'var(--muted)' }}>{t('loading')}</div>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: 560, margin: '0 auto' }}>
      {/* Intro */}
      <div style={{
        background: 'linear-gradient(135deg, #4C1D95 0%, #6D28D9 70%, #7C3AED 100%)',
        borderRadius: 14, padding: '1.1rem 1.2rem', color: '#fff',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <CalendarClock size={18} />
          <span style={{ fontWeight: 800, fontSize: '1rem' }}>{t('res_link_title')}</span>
        </div>
        <p style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.85)', lineHeight: 1.45, margin: 0 }}>
          {t('res_link_intro')}
        </p>
      </div>

      {/* Link + QR */}
      <div style={card}>
        <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <QrCode size={13} /> {t('res_link_label')}
        </label>
        <div style={{ display: 'flex', justifyContent: 'center', margin: '0.5rem 0 0.75rem' }}>
          <img src={qrSrc} alt="QR" width={200} height={200} style={{ borderRadius: 10, border: '1px solid var(--border)' }} />
        </div>
        <p style={{ fontSize: '0.78rem', color: 'var(--muted)', textAlign: 'center', wordBreak: 'break-all', marginBottom: '0.75rem' }}>{url}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <a href={url} target="_blank" rel="noopener noreferrer"
            className="btn btn-primary btn-full btn-lg"
            style={{ textDecoration: 'none', justifyContent: 'center', gap: 6 }}>
            <ExternalLink size={15} /> {t('res_link_open')}
          </a>
          <button className="btn btn-outline btn-full" onClick={copyUrl}>
            {copied ? <><Check size={14} /> {t('payment_copied')}</> : <><Copy size={14} /> {t('res_link_copy')}</>}
          </button>
        </div>
      </div>

      {/* Field settings */}
      <div style={card}>
        <label className="form-label">{t('res_fields_title')}</label>
        <p style={{ fontSize: '0.78rem', color: 'var(--muted)', margin: '0 0 0.75rem' }}>{t('res_fields_hint')}</p>

        {/* Name — always on */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
          <span style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--s800)' }}>{t('res_field_name')}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.74rem', color: 'var(--muted)' }}>
            <Lock size={12} /> {t('res_field_required')}
          </span>
        </div>

        {FIELD_ROWS.map(({ key, label }) => (
          <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--s800)' }}>{label}</span>
            <button
              onClick={() => toggleField(key)}
              aria-pressed={!!fields[key]}
              style={{
                position: 'relative', width: 42, height: 24, borderRadius: 20, border: 'none', cursor: 'pointer',
                background: fields[key] ? 'var(--primary)' : 'var(--s300)', transition: 'background 0.15s', flexShrink: 0,
              }}
            >
              <span style={{
                position: 'absolute', top: 3, left: fields[key] ? 21 : 3, width: 18, height: 18,
                borderRadius: '50%', background: '#fff', transition: 'left 0.15s', boxShadow: '0 1px 2px rgba(0,0,0,0.3)',
              }} />
            </button>
          </div>
        ))}
      </div>

      {/* Free text shown on the public page */}
      <div style={card}>
        <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Type size={13} /> {t('res_texts_title')}
        </label>
        <p style={{ fontSize: '0.78rem', color: 'var(--muted)', margin: '0 0 0.85rem' }}>{t('res_texts_hint')}</p>

        {[
          { key: 'intro',        label: t('res_text_intro'),        rows: 2, ph: t('res_text_intro_ph') },
          { key: 'info',         label: t('res_text_info'),         rows: 3, ph: t('res_text_info_ph') },
          { key: 'confirmation', label: t('res_text_confirmation'), rows: 2, ph: t('res_text_confirmation_ph') },
        ].map(({ key, label, rows, ph }) => (
          <div key={key} style={{ marginBottom: '0.75rem' }}>
            <label className="form-label">{label}</label>
            <textarea
              className="form-input"
              rows={rows}
              value={texts[key]}
              placeholder={ph}
              style={{ resize: 'vertical' }}
              onChange={(e) => setTexts((prev) => ({ ...prev, [key]: e.target.value }))}
            />
          </div>
        ))}

        <button className="btn btn-primary btn-full" disabled={savingTexts} onClick={saveTexts}>
          {savingTexts ? t('loading') : t('res_texts_save')}
        </button>
      </div>
    </div>
  )
}
