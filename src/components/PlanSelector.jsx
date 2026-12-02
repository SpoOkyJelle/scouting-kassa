import { useState } from 'react'
import { Sparkles, Check } from 'lucide-react'
import { useLang } from '../LangContext'
import { updatePlan, subscribePlan } from '../api'
import { useToast } from './Toast'
import SettingsCard from './SettingsCard'
import { PLANS, getPlan } from '../plans'

export default function PlanSelector({ account, onChange }) {
  const { t, lang } = useLang()
  const showToast   = useToast()
  const [busy, setBusy] = useState(null)   // plan id being applied
  const currentId    = account?.plan || 'free'
  const billingState = account?.billingStatus || 'none'

  async function choose(id) {
    if (id === currentId || busy) return
    setBusy(id)
    try {
      if (getPlan(id).billing) {
        // Paid plan: either an in-place switch (existing mandate) or a Mollie
        // checkout the user is sent to.
        const res = await subscribePlan(id)
        if (res.switched) {
          onChange?.(res.account)
          showToast(t('plan_changed'))
          setBusy(null)
          return
        }
        if (res.checkoutUrl) { window.location.assign(res.checkoutUrl); return }
        throw new Error(t('toast_no_access'))
      }
      // Free plan: applied directly (also cancels any running subscription).
      const updated = await updatePlan(id)
      onChange?.(updated)
      showToast(t('plan_changed'))
    } catch (err) {
      showToast(err.message || t('toast_no_access'), 'error')
    }
    setBusy(null)
  }

  return (
    <SettingsCard Icon={Sparkles} label={t('plan_section')} color="#C77A1A">
      <p style={{ fontSize: '0.78rem', color: 'var(--muted)', marginBottom: '0.9rem', lineHeight: 1.5 }}>
        {t('plan_hint')}
      </p>

      {billingState === 'pending' && (
        <div style={{ fontSize: '0.74rem', background: 'var(--s50)', border: '1px solid var(--border)', borderRadius: 10, padding: '9px 11px', marginBottom: '0.8rem', color: 'var(--s700)' }}>
          {t('plan_status_pending')}
        </div>
      )}
      {billingState === 'past_due' && (
        <div style={{ fontSize: '0.74rem', background: '#fdecec', border: '1px solid #f3b4b4', borderRadius: 10, padding: '9px 11px', marginBottom: '0.8rem', color: '#8a2020' }}>
          {t('plan_status_past_due')}
        </div>
      )}
      {billingState === 'canceled' && account?.renewsAt && (
        <div style={{ fontSize: '0.74rem', background: 'var(--s50)', border: '1px solid var(--border)', borderRadius: 10, padding: '9px 11px', marginBottom: '0.8rem', color: 'var(--s700)' }}>
          {t('plan_status_canceled')} {new Date(account.renewsAt).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB')}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 10 }}>
        {PLANS.map(p => {
          const active = p.id === currentId
          return (
            <div key={p.id} style={{
              border: active ? '2px solid var(--primary, #2E6B4E)' : '1px solid var(--border)',
              borderRadius: 12, padding: '14px 13px', background: active ? 'var(--s50)' : 'var(--surface)',
              display: 'flex', flexDirection: 'column', position: 'relative', minWidth: 0,
            }}>
              {p.highlight && !active && (
                <span style={{
                  position: 'absolute', top: -9, right: 12, background: 'var(--accent)', color: '#fff',
                  fontSize: '0.62rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, textTransform: 'uppercase', letterSpacing: '0.04em',
                }}>{t('plan_popular')}</span>
              )}
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: '1rem', color: 'var(--s900)' }}>{p.name[lang]}</div>
              <div style={{ margin: '4px 0 2px' }}>
                <span style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--s900)' }}>{p.price[lang]}</span>
                <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}> {p.period[lang]}</span>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--muted)', lineHeight: 1.45, marginBottom: 10 }}>{p.tagline[lang]}</div>

              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 12px', display: 'flex', flexDirection: 'column', gap: 5, flex: 1 }}>
                {p.features[lang].map((f, i) => (
                  <li key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: '0.76rem', color: 'var(--s700)' }}>
                    <Check size={13} color="var(--primary, #2E6B4E)" style={{ marginTop: 2, flexShrink: 0 }} /> {f}
                  </li>
                ))}
              </ul>

              {active ? (
                <>
                  <div className="btn btn-outline btn-full" style={{ gap: 6, cursor: 'default', padding: '10px 14px', whiteSpace: 'normal', textAlign: 'center' }}>
                    <Check size={14} /> {t('plan_current')}
                  </div>
                  {p.billing && billingState === 'active' && account?.renewsAt && (
                    <div style={{ fontSize: '0.68rem', color: 'var(--muted)', marginTop: 6, textAlign: 'center' }}>
                      {t('plan_renews')} {new Date(account.renewsAt).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB')}
                    </div>
                  )}
                  {p.billing && billingState === 'canceled' && account?.renewsAt && (
                    <div style={{ fontSize: '0.68rem', color: 'var(--muted)', marginTop: 6, textAlign: 'center' }}>
                      {t('plan_ends')} {new Date(account.renewsAt).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB')}
                    </div>
                  )}
                  {p.billing && billingState === 'past_due' && (
                    <button className="btn btn-primary btn-full" onClick={() => choose(p.id)} disabled={busy === p.id}
                      style={{ marginTop: 6, padding: '8px 14px', whiteSpace: 'normal', textAlign: 'center' }}>
                      {busy === p.id ? t('loading') : t('plan_fix_payment')}
                    </button>
                  )}
                </>
              ) : (
                <button className="btn btn-primary btn-full" onClick={() => choose(p.id)} disabled={busy === p.id} style={{ padding: '10px 14px', whiteSpace: 'normal', textAlign: 'center' }}>
                  {busy === p.id ? t('loading') : (p.billing ? t('plan_subscribe') : t('plan_choose'))}
                </button>
              )}
            </div>
          )
        })}
      </div>

      <p style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: 10, textAlign: 'center' }}>
        {t('plan_billing_note')}
      </p>
    </SettingsCard>
  )
}
