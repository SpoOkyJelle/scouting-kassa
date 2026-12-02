import { useState, useEffect, useMemo } from 'react'
import {
  ShieldCheck, Users, Package, Receipt, HeartHandshake, X, ExternalLink,
  AlertTriangle, RefreshCw, Search, Building2,
} from 'lucide-react'
import { PLANS, getPlan } from '../plans'
import { adminWhoami, adminAccounts, adminAccount, adminSetPlan } from '../api'

// Internal owner tool — Dutch only, kept out of the i18n dictionaries.
const fmtDate  = (d) => d ? new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
const fmtMoney = (n) => `€${(Number(n) || 0).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const PLAN_COLORS = { free: '#8A8374', pro: '#2E6B4E', business: '#C77A1A' }
const BILLING = {
  none:     { label: 'Geen',        color: '#8A8374', bg: '#f1efea' },
  pending:  { label: 'In afwachting', color: '#9a6a12', bg: '#fbf0d9' },
  active:   { label: 'Actief',      color: '#2E6B4E', bg: '#e3f0e8' },
  comp:     { label: 'Gratis toegekend', color: '#6b3fa0', bg: '#efe6fb' },
  past_due: { label: 'Betaling mislukt', color: '#8a2020', bg: '#fdecec' },
  canceled: { label: 'Opgezegd',    color: '#9a6a12', bg: '#fbf0d9' },
}

function Badge({ text, color, bg }) {
  return (
    <span style={{
      display: 'inline-block', fontSize: '0.68rem', fontWeight: 700, padding: '2px 9px',
      borderRadius: 999, color, background: bg, whiteSpace: 'nowrap',
    }}>{text}</span>
  )
}

function PlanBadge({ plan }) {
  const c = PLAN_COLORS[plan] || '#8A8374'
  return <Badge text={getPlan(plan).name.nl} color="#fff" bg={c} />
}

function BillingBadge({ status }) {
  const b = BILLING[status] || BILLING.none
  return <Badge text={b.label} color={b.color} bg={b.bg} />
}

function Tile({ Icon, label, value, sub }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 16px', flex: '1 1 150px', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'var(--muted)', fontSize: '0.74rem', fontWeight: 600, marginBottom: 6 }}>
        <Icon size={14} /> {label}
      </div>
      <div style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: '1.5rem', color: 'var(--s900)', lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: 4 }}>{sub}</div>}
    </div>
  )
}

export default function AdminDashboard() {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('kassa_token') : null
  const [state, setState]   = useState('loading')   // loading | noauth | denied | ready | error
  const [accounts, setAccounts] = useState([])
  const [query, setQuery]   = useState('')
  const [selId, setSelId]   = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailBusy, setDetailBusy] = useState(false)
  const [planChoice, setPlanChoice] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')

  async function load() {
    try {
      const list = await adminAccounts()
      setAccounts(list)
      setState('ready')
    } catch (e) {
      setState(e.message === 'Geen toegang' ? 'denied' : 'error')
    }
  }

  useEffect(() => {
    if (!token) { setState('noauth'); return }
    adminWhoami()
      .then(r => { if (r.superadmin) load(); else setState('denied') })
      .catch(() => setState('denied'))
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps

  async function openDetail(id) {
    setSelId(id); setDetail(null); setDetailBusy(true); setNotice('')
    try {
      const d = await adminAccount(id)
      setDetail(d); setPlanChoice(d.plan)
    } catch { setNotice('Kon account niet laden') }
    setDetailBusy(false)
  }

  async function savePlan() {
    if (!detail || saving) return
    setSaving(true); setNotice('')
    try {
      await adminSetPlan(detail.id, planChoice)
      setNotice(`Plan "${getPlan(planChoice).name.nl}" toegewezen (zonder kosten).`)
      await openDetail(detail.id)   // refresh detail
      await load()                   // refresh list badges/metrics
    } catch (e) { setNotice(e.message || 'Opslaan mislukt') }
    setSaving(false)
  }

  const summary = useMemo(() => {
    const s = { total: accounts.length, free: 0, pro: 0, business: 0, products: 0, receipts: 0 }
    for (const a of accounts) {
      s[a.plan] = (s[a.plan] || 0) + 1
      s.products += a.metrics.products
      s.receipts += a.metrics.receipts
    }
    return s
  }, [accounts])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return accounts
    return accounts.filter(a => a.name.toLowerCase().includes(q) || String(a.id) === q)
  }, [accounts, query])

  // ── Gate screens ──────────────────────────────────────────────────────────
  const gate = (icon, title, body, cta) => (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', background: 'var(--bg, #f6f4ef)' }}>
      <div style={{ background: 'var(--surface)', borderRadius: 18, padding: '2.25rem 2rem', maxWidth: 400, textAlign: 'center', boxShadow: '0 20px 50px -20px rgba(12,30,20,0.4)' }}>
        {icon}
        <p style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: '1.15rem', color: 'var(--s900)', margin: '12px 0 6px' }}>{title}</p>
        <p style={{ fontSize: '0.88rem', color: 'var(--muted)', lineHeight: 1.5, marginBottom: cta ? '1.1rem' : 0 }}>{body}</p>
        {cta}
      </div>
    </div>
  )

  if (state === 'loading') return gate(<RefreshCw size={26} color="var(--primary)" className="spin" />, 'Laden…', 'Platformgegevens worden opgehaald.')
  if (state === 'noauth')  return gate(<ShieldCheck size={28} color="var(--primary)" />, 'Niet ingelogd', 'Log eerst in met je Tappy-account om het platformdashboard te openen.', <a href="/app?login=1" className="btn btn-primary btn-full">Naar inloggen</a>)
  if (state === 'denied')  return gate(<AlertTriangle size={28} color="var(--danger)" />, 'Geen toegang', 'Dit dashboard is alleen voor platformbeheerders van Tappy.', <a href="/app" className="btn btn-outline btn-full">Terug naar de app</a>)
  if (state === 'error')   return gate(<AlertTriangle size={28} color="var(--danger)" />, 'Er ging iets mis', 'Kon de accounts niet laden. Probeer het later opnieuw.', <button className="btn btn-primary btn-full" onClick={() => { setState('loading'); load() }}>Opnieuw proberen</button>)

  // ── Dashboard ───────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg, #f6f4ef)', padding: '1.25rem clamp(0.75rem, 4vw, 2.5rem) 3rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: '1.25rem' }}>
        <img src="/tappy-pos.png" alt="Tappy" style={{ height: 34 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontFamily: 'var(--display)', fontWeight: 800, fontSize: '1.15rem', color: 'var(--s900)' }}>
          <ShieldCheck size={18} color="var(--primary)" /> Platform admin
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button className="btn btn-outline" onClick={load} style={{ gap: 6 }}><RefreshCw size={14} /> Ververs</button>
          <a href="/app" className="btn btn-outline" style={{ gap: 6 }}><ExternalLink size={14} /> Naar de app</a>
        </div>
      </div>

      {/* Summary tiles */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: '1.25rem' }}>
        <Tile Icon={Building2} label="Accounts" value={summary.total} sub={`${summary.free || 0} gratis · ${summary.pro || 0} pro · ${summary.business || 0} business`} />
        <Tile Icon={Package} label="Producten" value={summary.products} sub="over alle accounts" />
        <Tile Icon={Receipt} label="Bonnen" value={summary.receipts} sub="over alle accounts" />
      </div>

      {/* Search */}
      <div style={{ position: 'relative', maxWidth: 320, marginBottom: 12 }}>
        <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--s400)' }} />
        <input className="form-input" style={{ paddingLeft: 36 }} placeholder="Zoek op naam of ID…" value={query} onChange={e => setQuery(e.target.value)} />
      </div>

      {/* Accounts table */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--muted)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                <th style={{ padding: '10px 14px' }}>Account</th>
                <th style={{ padding: '10px 14px' }}>Plan</th>
                <th style={{ padding: '10px 14px' }}>Facturatie</th>
                <th style={{ padding: '10px 14px', textAlign: 'right' }}>Leden</th>
                <th style={{ padding: '10px 14px', textAlign: 'right' }}>Producten</th>
                <th style={{ padding: '10px 14px', textAlign: 'right' }}>Bonnen</th>
                <th style={{ padding: '10px 14px' }}>Laatste activiteit</th>
                <th style={{ padding: '10px 14px' }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(a => (
                <tr key={a.id} style={{ borderTop: '1px solid var(--border)', cursor: 'pointer' }} onClick={() => openDetail(a.id)}>
                  <td style={{ padding: '10px 14px' }}>
                    <div style={{ fontWeight: 600, color: 'var(--s900)' }}>{a.name}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>#{a.id} · sinds {fmtDate(a.createdAt)}</div>
                  </td>
                  <td style={{ padding: '10px 14px' }}><PlanBadge plan={a.plan} /></td>
                  <td style={{ padding: '10px 14px' }}>
                    <BillingBadge status={a.billingStatus} />
                    {a.hasMollieSubscription && <div style={{ fontSize: '0.66rem', color: 'var(--muted)', marginTop: 3 }}>Mollie actief</div>}
                  </td>
                  <td style={{ padding: '10px 14px', textAlign: 'right' }}>{a.metrics.members}</td>
                  <td style={{ padding: '10px 14px', textAlign: 'right' }}>{a.metrics.products}</td>
                  <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                    {a.metrics.receipts}
                    <span style={{ color: 'var(--muted)', fontSize: '0.72rem' }}> ({a.metrics.paidReceipts} betaald)</span>
                  </td>
                  <td style={{ padding: '10px 14px', color: 'var(--s700)' }}>{fmtDate(a.metrics.lastActivity)}</td>
                  <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                    <button className="btn btn-outline" style={{ padding: '5px 11px', fontSize: '0.76rem' }} onClick={(e) => { e.stopPropagation(); openDetail(a.id) }}>Beheer</button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={8} style={{ padding: '24px 14px', textAlign: 'center', color: 'var(--muted)' }}>Geen accounts gevonden.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail drawer */}
      {selId != null && (
        <div onClick={() => setSelId(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(12,20,16,0.45)', display: 'flex', justifyContent: 'flex-end', zIndex: 50 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: 'min(440px, 100%)', background: 'var(--bg, #f6f4ef)', height: '100%', overflowY: 'auto', boxShadow: '-20px 0 50px -20px rgba(0,0,0,0.4)', padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: '1.1rem', color: 'var(--s900)', flex: 1 }}>
                {detail?.name || 'Account'} {detail && <span style={{ color: 'var(--muted)', fontWeight: 500 }}>#{detail.id}</span>}
              </div>
              <button className="btn btn-outline" style={{ padding: '6px 9px' }} onClick={() => setSelId(null)}><X size={15} /></button>
            </div>

            {detailBusy && <p style={{ color: 'var(--muted)' }}>Laden…</p>}

            {detail && (
              <>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                  <PlanBadge plan={detail.plan} />
                  <BillingBadge status={detail.billingStatus} />
                  {detail.renewsAt && <Badge text={`Verlengt ${fmtDate(detail.renewsAt)}`} color="var(--s700)" bg="var(--s100)" />}
                </div>

                {/* Assign plan without charge */}
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '13px 14px', marginBottom: 14 }}>
                  <div style={{ fontWeight: 700, color: 'var(--s900)', fontSize: '0.9rem', marginBottom: 4 }}>Abonnement toewijzen</div>
                  <p style={{ fontSize: '0.75rem', color: 'var(--muted)', margin: '0 0 10px', lineHeight: 1.45 }}>
                    Stelt het plan direct in zonder kosten. Een lopend Mollie-abonnement wordt niet aangepast.
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <select className="form-input" value={planChoice} onChange={e => setPlanChoice(e.target.value)} style={{ flex: 1 }}>
                      {PLANS.map(p => <option key={p.id} value={p.id}>{p.name.nl}</option>)}
                    </select>
                    <button className="btn btn-primary" onClick={savePlan} disabled={saving || planChoice === detail.plan} style={{ whiteSpace: 'nowrap' }}>
                      {saving ? 'Opslaan…' : 'Toewijzen'}
                    </button>
                  </div>
                  {detail.mollie.subscriptionId && (
                    <p style={{ fontSize: '0.7rem', color: '#9a6a12', marginTop: 8 }}>
                      ⚠ Dit account heeft een lopend Mollie-abonnement ({detail.mollie.subscriptionId}). Zeg dat zo nodig apart op.
                    </p>
                  )}
                  {notice && <p style={{ fontSize: '0.76rem', color: 'var(--s700)', marginTop: 8 }}>{notice}</p>}
                </div>

                {/* Metrics */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginBottom: 14 }}>
                  <Tile Icon={Package} label="Producten" value={detail.metrics.products} />
                  <Tile Icon={Receipt} label="Bonnen" value={`${detail.metrics.receipts}`} sub={`${detail.metrics.paidReceipts} betaald`} />
                  <Tile Icon={HeartHandshake} label="Donaties" value={fmtMoney(detail.metrics.donations)} />
                  <Tile Icon={Users} label="Leden" value={detail.members.length} />
                </div>
                <p style={{ fontSize: '0.74rem', color: 'var(--muted)', margin: '0 0 14px' }}>
                  Aangemaakt {fmtDate(detail.createdAt)} · Laatste bon {fmtDate(detail.metrics.lastActivity)}
                  {detail.metrics.inkoop ? ` · ${detail.metrics.inkoop} inkoopregels` : ''}
                </p>

                {/* Members */}
                <div style={{ fontWeight: 700, color: 'var(--s900)', fontSize: '0.9rem', marginBottom: 8 }}>Teamleden</div>
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
                  {detail.members.map((m, i) => (
                    <div key={m.userId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '0.82rem', color: 'var(--s900)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name || m.email}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.email}</div>
                      </div>
                      <Badge text={m.role} color="var(--s700)" bg="var(--s100)" />
                    </div>
                  ))}
                  {detail.members.length === 0 && <div style={{ padding: '12px', color: 'var(--muted)', fontSize: '0.8rem' }}>Geen teamleden.</div>}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
