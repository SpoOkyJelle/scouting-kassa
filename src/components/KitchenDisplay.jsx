import { useState, useEffect, useRef, useCallback } from 'react'
import { Check, Clock, ChefHat, PackageCheck, ArrowLeft, CheckCircle2 } from 'lucide-react'

// Keukenscherm (Kitchen Display System). Los scherm op /kitchen?token=…
// Links "In de keuken" (nieuw binnen) — de keuken ziet wat gemaakt moet worden.
// Rechts "Klaar – inpakken" — het inpakstation ziet wat klaar is en kan afhandelen.
// Live via Server-Sent Events; tikken/afhandelen gaat via POST met hetzelfde token.

const ANIMS = `
  .kds *::-webkit-scrollbar { width: 10px }
  .kds *::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); border-radius: 6px }
  @keyframes kdsIn { from { opacity:0; transform: translateY(14px) } to { opacity:1; transform:none } }
  @keyframes kdsSpin { to { transform: rotate(360deg) } }
  .kds-card { animation: kdsIn .25s ease-out both }
  @media (max-width: 760px) { .kds-cols { grid-template-columns: 1fr !important } }
`

// ── SSE + optimistische lokale state ────────────────────────────────────────────
function useKitchen(token) {
  const [data, setData] = useState(null)
  const [online, setOnline] = useState(true)

  useEffect(() => {
    if (!token) { setData({ orders: [], settings: {} }); return }
    const qs = `?token=${encodeURIComponent(token)}`
    let es, retry

    function refetch() {
      fetch(`/kitchen-data${qs}`)
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d) setData(d) })
        .catch(() => {})
    }

    function connect() {
      es = new EventSource(`/kitchen-events${qs}`)
      es.onopen = () => setOnline(true)
      es.onmessage = e => { try { setData(JSON.parse(e.data)); setOnline(true) } catch {} }
      es.onerror = () => {
        setOnline(false)
        refetch()
        // EventSource reconnect zelf; harde fallback voor hardnekkige fouten
        clearTimeout(retry)
        retry = setTimeout(() => { try { es.close() } catch {} ; connect() }, 5000)
      }
    }

    connect()
    return () => { clearTimeout(retry); if (es) es.close() }
  }, [token])

  return { data, setData, online }
}

const post = (token, path, body) =>
  fetch(`${path}?token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

// ── Verstreken tijd ──────────────────────────────────────────────────────────────
function timeAgo(iso, now) {
  if (!iso) return ''
  const sec = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000))
  if (sec < 60) return 'zojuist'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return `${h} u ${min % 60} min`
}
// Hoe langer open, hoe "heter" de tijdkleur.
function ageColor(iso, now) {
  if (!iso) return 'rgba(255,255,255,0.5)'
  const min = (now - new Date(iso).getTime()) / 60000
  if (min >= 10) return '#f87171'
  if (min >= 5)  return '#fbbf24'
  return 'rgba(255,255,255,0.55)'
}

// ── Eén bestelkaart ───────────────────────────────────────────────────────────────
function OrderCard({ order, token, accent, onLocal, now }) {
  const total = order.items.length
  const done  = order.items.filter(i => i.prepared).length
  const allDone = total > 0 && done === total

  function toggleItem(item) {
    const prepared = !item.prepared
    onLocal(d => ({ ...d, orders: d.orders.map(o => o.id !== order.id ? o
      : { ...o, items: o.items.map(i => i.id === item.id ? { ...i, prepared } : i) }) }))
    post(token, '/kitchen-item', { itemId: item.id, prepared }).catch(() => {})
  }

  function setStatus(status) {
    // Meteen van het bord halen / verplaatsen; SSE bevestigt daarna.
    onLocal(d => ({ ...d, orders: status === 'done'
      ? d.orders.filter(o => o.id !== order.id)
      : d.orders.map(o => o.id === order.id ? { ...o, status } : o) }))
    post(token, '/kitchen-status', { receiptId: order.id, status }).catch(() => {})
  }

  const isNew = order.status === 'new'

  return (
    <div className="kds-card" style={{
      background: '#15232e', borderRadius: 16,
      border: `1px solid ${allDone ? accent + '88' : 'rgba(255,255,255,0.08)'}`,
      borderTop: `4px solid ${accent}`, overflow: 'hidden',
      display: 'flex', flexDirection: 'column',
    }}>
      {/* Kop */}
      <div style={{ padding: '0.85rem 1rem 0.6rem', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#fff', lineHeight: 1.1, wordBreak: 'break-word' }}>
            {order.name || `Bon #${order.id}`}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.8rem', fontWeight: 600, color: ageColor(order.created_at, now) }}>
              <Clock size={13} /> {timeAgo(order.created_at, now)}
            </span>
            {!order.name && <span style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.4)' }}>#{order.id}</span>}
            {!order.paid && (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#fbbf24', background: 'rgba(251,191,36,0.14)', padding: '2px 7px', borderRadius: 999 }}>
                ONBETAALD
              </span>
            )}
          </div>
        </div>
        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: accent, flexShrink: 0, whiteSpace: 'nowrap' }}>
          {done}/{total}
        </div>
      </div>

      {order.note && (
        <div style={{ margin: '0 1rem 0.5rem', fontSize: '0.82rem', color: '#fcd34d', background: 'rgba(252,211,77,0.1)', borderRadius: 8, padding: '5px 9px' }}>
          📝 {order.note}
        </div>
      )}

      {/* Regels */}
      <div style={{ padding: '0.25rem 0.6rem 0.4rem' }}>
        {order.items.map(item => (
          <button
            key={item.id}
            onClick={() => toggleItem(item)}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', gap: 12,
              padding: '0.6rem 0.5rem', background: 'none', border: 'none',
              borderRadius: 10, cursor: 'pointer', textAlign: 'left',
              transition: 'background .12s',
            }}
            onMouseDown={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
            onMouseUp={e => e.currentTarget.style.background = 'none'}
            onMouseLeave={e => e.currentTarget.style.background = 'none'}
          >
            <span style={{
              width: 28, height: 28, borderRadius: 8, flexShrink: 0,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              border: `2px solid ${item.prepared ? accent : 'rgba(255,255,255,0.25)'}`,
              background: item.prepared ? accent : 'transparent',
            }}>
              {item.prepared && <Check size={18} color="#0c1319" strokeWidth={3} />}
            </span>
            <span style={{
              flexShrink: 0, minWidth: 34, fontSize: '1.25rem', fontWeight: 800,
              color: item.prepared ? 'rgba(255,255,255,0.35)' : '#fff',
            }}>
              {item.qty}×
            </span>
            <span style={{
              flex: 1, fontSize: '1.1rem', fontWeight: 600,
              color: item.prepared ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.92)',
              textDecoration: item.prepared ? 'line-through' : 'none',
            }}>
              {item.name}
            </span>
          </button>
        ))}
        {total === 0 && (
          <div style={{ padding: '0.6rem 0.5rem', color: 'rgba(255,255,255,0.35)', fontSize: '0.9rem' }}>
            Geen artikelen
          </div>
        )}
      </div>

      {/* Actie */}
      <div style={{ padding: '0.5rem 0.75rem 0.85rem', display: 'flex', gap: 8 }}>
        {!isNew && (
          <button
            onClick={() => setStatus('new')}
            title="Terug naar de keuken"
            style={{
              flexShrink: 0, width: 46, borderRadius: 11, border: '1px solid rgba(255,255,255,0.16)',
              background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.8)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <button
          onClick={() => setStatus(isNew ? 'ready' : 'done')}
          style={{
            flex: 1, padding: '0.8rem', borderRadius: 11, border: 'none', cursor: 'pointer',
            fontSize: '1rem', fontWeight: 800, letterSpacing: '0.2px',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            color: '#0c1319',
            background: allDone || !isNew ? accent : 'rgba(255,255,255,0.12)',
            boxShadow: allDone || !isNew ? `0 4px 14px ${accent}55` : 'none',
            ...(isNew && !allDone ? { color: 'rgba(255,255,255,0.9)' } : {}),
          }}
        >
          {isNew ? <><PackageCheck size={18} /> Klaar</> : <><CheckCircle2 size={18} /> Afgehaald</>}
        </button>
      </div>
    </div>
  )
}

// ── Kolom ─────────────────────────────────────────────────────────────────────────
function Column({ title, Icon, accent, orders, token, onLocal, now }) {
  return (
    <section style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 9, padding: '0.5rem 0.2rem 0.9rem',
        position: 'sticky', top: 0, zIndex: 1,
      }}>
        <Icon size={20} color={accent} />
        <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#fff', letterSpacing: '0.3px' }}>{title}</h2>
        <span style={{
          marginLeft: 'auto', fontSize: '0.85rem', fontWeight: 800, color: accent,
          background: accent + '22', borderRadius: 999, padding: '2px 10px', minWidth: 28, textAlign: 'center',
        }}>
          {orders.length}
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {orders.length === 0 ? (
          <div style={{
            border: '1px dashed rgba(255,255,255,0.12)', borderRadius: 14, padding: '2rem 1rem',
            textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: '0.9rem',
          }}>
            Niets hier
          </div>
        ) : (
          orders.map(o => (
            <OrderCard key={o.id} order={o} token={token} accent={accent} onLocal={onLocal} now={now} />
          ))
        )}
      </div>
    </section>
  )
}

// ── Hoofdcomponent ─────────────────────────────────────────────────────────────────
export default function KitchenDisplay() {
  const token = new URLSearchParams(window.location.search).get('token')
  const { data, setData, online } = useKitchen(token)
  const [now, setNow] = useState(Date.now())

  // Ticker voor "x min geleden"
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(id)
  }, [])

  const onLocal = useCallback(fn => setData(d => d ? fn(d) : d), [setData])

  const bg = {
    minHeight: '100dvh', background: 'linear-gradient(170deg, #0c1319 0%, #121f29 100%)',
    fontFamily: 'Inter, system-ui, sans-serif', WebkitFontSmoothing: 'antialiased', color: '#fff',
  }

  if (!token) {
    return (
      <div className="kds" style={{ ...bg, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
        <div style={{ color: 'rgba(255,255,255,0.7)', maxWidth: 420 }}>
          <ChefHat size={48} style={{ opacity: 0.5, marginBottom: 12 }} />
          <h1 style={{ fontSize: '1.3rem', margin: '0 0 8px' }}>Keukenscherm</h1>
          <p style={{ fontSize: '0.92rem', color: 'rgba(255,255,255,0.5)' }}>
            Open dit scherm via de knop “Keuken” in de kassa-app om de juiste link met token te krijgen.
          </p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="kds" style={{ ...bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <style>{ANIMS}</style>
        <div style={{ width: 42, height: 42, border: '3px solid rgba(255,255,255,0.2)', borderTopColor: '#fff', borderRadius: '50%', animation: 'kdsSpin .8s linear infinite' }} />
      </div>
    )
  }

  const orders = data.orders || []
  const newOrders   = orders.filter(o => o.status === 'new')
  const readyOrders = orders.filter(o => o.status === 'ready')

  return (
    <div className="kds" style={bg}>
      <style>{ANIMS}</style>

      {/* Balk */}
      <header style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '0.9rem 1.25rem',
        borderBottom: '1px solid rgba(255,255,255,0.08)', position: 'sticky', top: 0, zIndex: 5,
        background: 'rgba(12,19,25,0.9)', backdropFilter: 'blur(8px)',
      }}>
        {data.settings?.logoDataUrl
          ? <img src={data.settings.logoDataUrl} alt="" style={{ height: 30, maxWidth: 120, objectFit: 'contain' }} />
          : <ChefHat size={24} color="#fbbf24" />}
        <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, letterSpacing: '0.3px' }}>Keuken</h1>
        <span style={{
          marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6,
          fontSize: '0.78rem', fontWeight: 600, color: online ? '#4ade80' : '#f87171',
        }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: online ? '#4ade80' : '#f87171' }} />
          {online ? 'Live' : 'Verbinden…'}
        </span>
      </header>

      <main style={{ maxWidth: 1400, margin: '0 auto', padding: '1.25rem' }}>
        <div className="kds-cols" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, alignItems: 'start' }}>
          <Column title="In de keuken" Icon={ChefHat}      accent="#fbbf24" orders={newOrders}   token={token} onLocal={onLocal} now={now} />
          <Column title="Klaar – inpakken" Icon={PackageCheck} accent="#4ade80" orders={readyOrders} token={token} onLocal={onLocal} now={now} />
        </div>
      </main>
    </div>
  )
}
