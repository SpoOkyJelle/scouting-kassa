import { useState, useEffect, useRef } from 'react'
import { ShoppingCart, Plus, Minus, Check, CalendarClock, Loader2, Tag } from 'lucide-react'
import { computePromotions } from '../promotions'

// Public, login-free reservation page. The account is identified by the opaque
// ?token=… in the URL (see server /reserve-data and /reserve). People pick menu
// items and leave their details; it lands in the dashboard as a reserved receipt.
// Payment happens on pickup, so no payment is taken here.

const fmt = (n) => `€ ${parseFloat(n ?? 0).toFixed(2)}`
const TOKEN = new URLSearchParams(window.location.search).get('token') || ''

export default function ReservePage() {
  const [data, setData]         = useState(null)
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState(null)
  const [cart, setCart]         = useState({})          // productId → { product, qty }
  const [form, setForm]         = useState({ name: '', phone: '', pickup: '', note: '' })
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone]         = useState(false)
  const [trap, setTrap]         = useState('')          // honeypot — stays empty for humans
  const [turnstileToken, setTurnstileToken] = useState('')
  const widgetRef   = useRef(null)
  const widgetIdRef = useRef(null)

  useEffect(() => {
    if (!TOKEN) { setError('Geen reserveringslink opgegeven.'); setLoading(false); return }
    fetch(`/reserve-data?token=${encodeURIComponent(TOKEN)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error('unavailable')
        return r.json()
      })
      .then((d) => { setData(d); setLoading(false) })
      .catch(() => { setError('Deze reserveringslink is niet (meer) beschikbaar.'); setLoading(false) })
  }, [])

  // Use the account's own logo/favicon as the browser-tab icon + title.
  useEffect(() => {
    const acc = data?.account
    if (!acc) return
    if (acc.name) document.title = `Reserveren · ${acc.name}`
    const icon = acc.faviconDataUrl
    if (!icon) return
    let link = document.querySelector("link[rel~='icon']")
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    link.href = icon
  }, [data])

  // Render the Cloudflare Turnstile widget when the server supplies a site key.
  const siteKey = data?.turnstileSiteKey
  useEffect(() => {
    if (!siteKey || done) return
    let cancelled = false
    function render() {
      if (cancelled || !window.turnstile || !widgetRef.current || widgetIdRef.current !== null) return
      widgetIdRef.current = window.turnstile.render(widgetRef.current, {
        sitekey: siteKey,
        callback: (tok) => setTurnstileToken(tok),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      })
    }
    if (window.turnstile) { render() }
    else {
      let s = document.getElementById('cf-turnstile-js')
      if (!s) {
        s = document.createElement('script')
        s.id = 'cf-turnstile-js'
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        s.async = true; s.defer = true
        document.head.appendChild(s)
      }
      s.addEventListener('load', render)
    }
    return () => { cancelled = true }
  }, [siteKey, done])

  function addProduct(p) {
    setCart((prev) => ({ ...prev, [p.id]: prev[p.id] ? { ...prev[p.id], qty: prev[p.id].qty + 1 } : { product: p, qty: 1 } }))
  }
  function setQty(id, qty) {
    setCart((prev) => {
      if (qty <= 0) { const n = { ...prev }; delete n[id]; return n }
      return { ...prev, [id]: { ...prev[id], qty } }
    })
  }

  const cartItems = Object.values(cart)
  const subtotal = cartItems.reduce((s, { product, qty }) => s + product.price * qty, 0)
  const fields = data?.fields || {}
  const required = data?.required || {}

  // Returns the label of the first missing required field, or null when the form
  // is complete. Name is always required; the others only when shown + flagged.
  function firstMissing() {
    if (!form.name.trim()) return 'Naam'
    if (fields.pickup && required.pickup && !form.pickup)        return 'Ophaalmoment'
    if (fields.phone  && required.phone  && !form.phone.trim())  return 'Telefoonnummer'
    if (fields.note   && required.note   && !form.note.trim())   return 'Opmerking'
    return null
  }
  const missing = firstMissing()

  // Live promotions ("acties") preview — mirrors the till. The server stores the
  // authoritative snapshot when the reservation is created.
  const productCatMap = Object.fromEntries((data?.products || []).map((p) => [p.id, p.category || 'overig']))
  const promoItems = cartItems.map(({ product, qty }) => ({ product_id: product.id, product_price: product.price, quantity: qty }))
  const { discount: promoDiscount, lines: promoLines } = computePromotions(promoItems, data?.promotions || [], productCatMap)
  const total = Math.max(0, subtotal - promoDiscount)

  async function submit() {
    if (cartItems.length === 0 || submitting) return
    const miss = firstMissing()
    if (miss) { setError(`${miss} is verplicht`); return }
    if (siteKey && !turnstileToken) { setError('Rond eerst de verificatie af.'); return }
    setSubmitting(true)
    setError(null)
    // Turn the datetime-local value into a readable NL string for the note.
    let pickup = ''
    if (fields.pickup && form.pickup) {
      const d = new Date(form.pickup)
      pickup = isNaN(d) ? form.pickup : d.toLocaleString('nl-NL', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    }
    try {
      const res = await fetch(`/reserve?token=${encodeURIComponent(TOKEN)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(),
          phone: fields.phone ? form.phone.trim() : '',
          pickup,
          note: fields.note ? form.note.trim() : '',
          hp: trap,
          turnstileToken,
          items: cartItems.map(({ product, qty }) => ({ product_id: product.id, quantity: qty })),
        }),
      })
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        throw new Error(e.error || 'Reserveren mislukt')
      }
      setDone(true)
    } catch (e) {
      setError(e.message || 'Reserveren mislukt')
    } finally {
      setSubmitting(false)
    }
  }

  // ── States ─────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={wrap}>
        <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 10, color: 'var(--muted)' }}>
          <Loader2 size={18} className="spin" /> Laden…
        </div>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div style={wrap}>
        <div style={{ ...card, textAlign: 'center' }}>
          <CalendarClock size={34} style={{ color: 'var(--s300)' }} />
          <p style={{ marginTop: 10, color: 'var(--s700)', fontWeight: 600 }}>{error}</p>
        </div>
      </div>
    )
  }

  if (done) {
    return (
      <div style={wrap}>
        <div style={{ ...card, textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--g100, #EDF4EF)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
            <Check size={32} color="#2E6B4E" strokeWidth={2.5} />
          </div>
          <h2 style={{ fontFamily: 'var(--display)', fontSize: '1.4rem', margin: '0 0 0.4rem', color: 'var(--s900)' }}>Bedankt, {form.name.trim()}!</h2>
          <p style={{ color: 'var(--muted)', fontSize: '0.9rem', lineHeight: 1.5 }}>
            Je reservering is ontvangen. Je betaalt bij het ophalen.
          </p>
          {data.texts?.confirmation && (
            <p style={{ color: 'var(--s700)', fontSize: '0.9rem', lineHeight: 1.5, marginTop: '0.75rem', whiteSpace: 'pre-wrap' }}>
              {data.texts.confirmation}
            </p>
          )}
          <button className="btn btn-outline" style={{ marginTop: '1.25rem' }}
            onClick={() => { setDone(false); setCart({}); setForm({ name: '', phone: '', pickup: '', note: '' }); setTrap(''); setTurnstileToken(''); widgetIdRef.current = null }}>
            Nog een reservering plaatsen
          </button>
        </div>
      </div>
    )
  }

  // Group products by the account's category order; unknown categories fall last.
  const cats = data.categories || []
  const groups = cats
    .map((c) => ({ cat: c, items: data.products.filter((p) => p.category === c.id) }))
    .filter((g) => g.items.length)
  const known = new Set(cats.map((c) => c.id))
  const leftovers = data.products.filter((p) => !known.has(p.category))
  if (leftovers.length) groups.push({ cat: { id: 'overig', label: 'Overig', color: '#8A8374' }, items: leftovers })

  return (
    <div style={wrap}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '1rem' }}>
        {data.account.logoDataUrl
          ? <img src={data.account.logoDataUrl} alt="" style={{ height: 44, maxWidth: 160, objectFit: 'contain', borderRadius: 6 }} />
          : <div style={{ width: 44, height: 44, borderRadius: 10, background: '#6D28D9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><CalendarClock size={22} color="#fff" /></div>}
        <div>
          <div style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: '1.25rem', color: 'var(--s900)', lineHeight: 1.1 }}>{data.account.name}</div>
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Reserveer je bestelling</div>
        </div>
      </div>

      {/* Admin-configurable intro + info text */}
      {data.texts?.intro && (
        <p style={{ fontSize: '0.92rem', color: 'var(--s800)', lineHeight: 1.5, margin: '0 0 1rem', whiteSpace: 'pre-wrap' }}>
          {data.texts.intro}
        </p>
      )}
      {data.texts?.info && (
        <div style={{ ...card, marginBottom: '1rem', background: '#F5F3FF', borderColor: '#DDD6FE' }}>
          <p style={{ fontSize: '0.86rem', color: '#4C1D95', lineHeight: 1.5, margin: 0, whiteSpace: 'pre-wrap' }}>
            {data.texts.info}
          </p>
        </div>
      )}

      {/* Menu */}
      {data.products.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', color: 'var(--muted)' }}>Er zijn nog geen producten beschikbaar.</div>
      ) : groups.map(({ cat, items }) => (
        <div key={cat.id} style={{ marginBottom: '1.1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: cat.color || 'var(--muted)', marginBottom: '0.5rem', letterSpacing: '0.4px' }}>{cat.label}</div>
          <div className="product-grid">
            {items.map((p) => {
              const inCart = cart[p.id]
              return (
                <div key={p.id} className={`product-tile ${inCart ? 'in-order' : ''}`}
                  style={{ borderTopColor: (cat.color || '#8A8374') + (inCart ? '' : '60') }}
                  onClick={() => addProduct(p)}>
                  {inCart && <span className="tile-qty" style={{ background: cat.color || '#8A8374' }}>{inCart.qty}</span>}
                  <div className="tile-name">{p.name}</div>
                  <div className="tile-price" style={{ color: cat.color || 'var(--muted)' }}>{fmt(p.price)}</div>
                </div>
              )
            })}
          </div>
        </div>
      ))}

      {/* Cart */}
      <div style={{ ...card, marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '0.6rem' }}>
          <ShoppingCart size={16} color="#6D28D9" />
          <span style={{ fontWeight: 700, color: 'var(--s800)' }}>Jouw reservering</span>
        </div>
        {cartItems.length === 0 ? (
          <p style={{ color: 'var(--muted)', fontSize: '0.85rem', textAlign: 'center', padding: '0.75rem 0' }}>Nog niets gekozen, selecteer een product.</p>
        ) : (
          <>
            {cartItems.map(({ product, qty }) => (
              <div key={product.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
                <span style={{ flex: 1, fontSize: '0.9rem', color: 'var(--s800)' }}>{product.name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button className="qty-btn" onClick={() => setQty(product.id, qty - 1)}><Minus size={13} /></button>
                  <span style={{ minWidth: 18, textAlign: 'center', fontWeight: 700 }}>{qty}</span>
                  <button className="qty-btn plus" onClick={() => setQty(product.id, qty + 1)}><Plus size={13} /></button>
                </div>
                <span style={{ minWidth: 64, textAlign: 'right', fontWeight: 700 }}>{fmt(product.price * qty)}</span>
              </div>
            ))}
            {promoLines.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border)', marginTop: 8, paddingTop: 8, fontSize: '0.84rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--muted)' }}>
                  <span>Subtotaal</span>
                  <span>{fmt(subtotal)}</span>
                </div>
                {promoLines.map((line, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', color: '#2E6B4E', fontWeight: 600, marginTop: 2 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Tag size={12} /> {line.name || 'Actie'}</span>
                    <span>−{fmt(line.amount)}</span>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1.5px solid var(--border)', marginTop: 8, paddingTop: 8, fontWeight: 800 }}>
              <span>Totaal <span style={{ fontWeight: 500, fontSize: '0.78rem', color: 'var(--muted)' }}>(betaal bij ophalen)</span></span>
              <span style={{ color: '#6D28D9' }}>{fmt(total)}</span>
            </div>
          </>
        )}
      </div>

      {/* Customer details */}
      <div style={{ ...card, marginBottom: '1rem' }}>
        <label className="form-label">Naam *</label>
        <input className="form-input" value={form.name} placeholder="Je naam"
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />

        {/* Honeypot — hidden from real users; bots that fill it are dropped server-side. */}
        <input
          type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true"
          value={trap} onChange={(e) => setTrap(e.target.value)}
          style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }}
        />

        {fields.pickup && (
          <div style={{ marginTop: '0.75rem' }}>
            <label className="form-label">Ophaalmoment{required.pickup ? ' *' : ''}</label>
            <input type="datetime-local" className="form-input" value={form.pickup}
              onChange={(e) => setForm((f) => ({ ...f, pickup: e.target.value }))} />
          </div>
        )}
        {fields.phone && (
          <div style={{ marginTop: '0.75rem' }}>
            <label className="form-label">Telefoonnummer{required.phone ? ' *' : ''}</label>
            <input type="tel" className="form-input" value={form.phone} placeholder="06…"
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          </div>
        )}
        {fields.note && (
          <div style={{ marginTop: '0.75rem' }}>
            <label className="form-label">Opmerking{required.note ? ' *' : ''}</label>
            <textarea className="form-input" rows={2} value={form.note} placeholder="Bijv. extra poedersuiker."
              style={{ resize: 'vertical', minHeight: 52 }}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
          </div>
        )}
      </div>

      {/* Cloudflare Turnstile anti-bot check (only when the server provides a key) */}
      {siteKey && (
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.9rem' }}>
          <div ref={widgetRef} />
        </div>
      )}

      {error && <p style={{ color: '#DC2626', fontSize: '0.85rem', textAlign: 'center', marginBottom: '0.75rem' }}>{error}</p>}

      <button className="btn btn-primary btn-full btn-lg"
        style={{ gap: 7, background: '#6D28D9' }}
        disabled={!!missing || cartItems.length === 0 || submitting || (!!siteKey && !turnstileToken)}
        onClick={submit}>
        {submitting ? <><Loader2 size={16} className="spin" /> Bezig…</> : <><CalendarClock size={16} /> Reservering plaatsen</>}
      </button>
      <p style={{ fontSize: '0.74rem', color: 'var(--muted)', textAlign: 'center', margin: '0.75rem 0 2rem' }}>
        Je betaalt bij het ophalen. Geen vooruitbetaling nodig.
      </p>
    </div>
  )
}

const wrap = {
  maxWidth: 560, margin: '0 auto', padding: '1.25rem 1rem',
  minHeight: '100vh', background: 'var(--bg, #F7F6F3)',
}
const card = {
  background: 'var(--surface, #fff)', border: '1px solid var(--border, #E5E1DA)',
  borderRadius: 14, padding: '1.1rem 1.2rem', boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
}
