import { useState, useEffect } from 'react'
import { PlusCircle, Trash2, Pencil, Check, X, ShoppingCart, TrendingDown, TrendingUp, User, Trophy, Wallet, RotateCcw, Archive } from 'lucide-react'
import { useLang } from '../LangContext'
import { fetchInkoop, createInkoop, updateInkoop, deleteInkoop, settleInkoop, fetchStats } from '../api'
import { useToast } from './Toast'
import { useConfirm } from './ConfirmModal'

const fmt = n => `€ ${parseFloat(n ?? 0).toFixed(2)}`

const PALETTE = ['#2E6B4E','#C77A1A','#3C7A86','#5C8A3C','#B0683A','#8A6D9B','#D9A741','#8A8374']

function today() {
  return new Date().toISOString().slice(0, 10)
}

function SectionHead({ Icon, label, color = 'var(--muted)' }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: '0.65rem' }}>
      <Icon size={13} color={color} strokeWidth={2.3} />
      <span style={{ fontSize: '0.69rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'none', letterSpacing: '0.6px' }}>
        {label}
      </span>
    </div>
  )
}

const EMPTY_FORM = { description: '', amount: '', date: today(), note: '', submitted_by: '' }

export default function InkoopBonnen() {
  const { t } = useLang()
  const { showToast } = useToast()
  const confirm       = useConfirm()

  const [bonnen, setBonnen]         = useState([])
  const [loading, setLoading]       = useState(true)
  const [showForm, setShowForm]     = useState(false)
  const [form, setForm]             = useState(EMPTY_FORM)
  const [saving, setSaving]         = useState(false)
  const [editId, setEditId]         = useState(null)
  const [topProducts, setTopProducts] = useState([])
  const [showTrends, setShowTrends]   = useState(false)
  const [view, setView]               = useState('bonnen')   // 'bonnen' | 'verrekenen'

  async function load() {
    setLoading(true)
    try {
      const [list, stats] = await Promise.all([
        fetchInkoop(),
        fetchStats().catch(() => null),
      ])
      setBonnen(list)
      setTopProducts(stats?.topProducts ?? [])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  function openNew() { setView('bonnen'); setEditId(null); setForm(EMPTY_FORM); setShowForm(true) }

  function openEdit(bon) {
    setEditId(bon.id)
    setForm({
      description:  bon.description,
      amount:       String(bon.amount),
      date:         bon.date || bon.created_at?.slice(0, 10) || today(),
      note:         bon.note || '',
      submitted_by: bon.submitted_by || '',
    })
    setShowForm(true)
  }

  function cancelForm() { setShowForm(false); setEditId(null); setForm(EMPTY_FORM) }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.description.trim() || !form.amount) return
    setSaving(true)
    try {
      const payload = {
        description:  form.description.trim(),
        amount:       parseFloat(form.amount),
        date:         form.date || today(),
        note:         form.note.trim() || null,
        submitted_by: form.submitted_by.trim() || null,
      }
      if (editId) {
        const updated = await updateInkoop(editId, payload)
        setBonnen(prev => prev.map(b => b.id === editId ? updated : b))
      } else {
        const created = await createInkoop(payload)
        setBonnen(prev => [created, ...prev])
      }
      showToast(t('toast_saved'))
      cancelForm()
    } catch {
      showToast('Fout bij opslaan', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(bon) {
    const ok = await confirm(t('confirm_delete'))
    if (!ok) return
    await deleteInkoop(bon.id)
    setBonnen(prev => prev.filter(b => b.id !== bon.id))
    showToast(t('toast_deleted'))
  }

  // Groepeer openstaande (nog niet verrekende) bonnen per persoon, zodat je per
  // persoon in één keer kunt terugbetalen en verrekenen.
  // Groepeer bonnen per persoon. Namen worden gecombineerd ongeacht
  // hoofdletters/spaties ("Jelle" == "jelle"); als weergavenaam kiezen we een
  // variant met hoofdletter als die voorkomt.
  function groupByPerson(list) {
    const map = {}
    for (const b of list) {
      const name = (b.submitted_by || '').trim()
      const key  = name.toLowerCase() || '__none__'
      const g = (map[key] ??= { key, name, ids: [], total: 0, count: 0, lastDate: null })
      if (name && (!g.name || (name[0] === name[0].toUpperCase() && g.name[0] !== g.name[0].toUpperCase()))) g.name = name
      g.ids.push(b.id)
      g.total += b.amount || 0
      g.count += 1
      const d = (b.settled_at || b.date || '').slice(0, 10)
      if (d && (!g.lastDate || d > g.lastDate)) g.lastDate = d
    }
    return Object.values(map).sort((a, b) => b.total - a.total)
  }
  const outstanding    = groupByPerson(bonnen.filter(b => !b.settled))
  const settledGroups  = groupByPerson(bonnen.filter(b => b.settled))
  const outstandingTotal = outstanding.reduce((s, g) => s + g.total, 0)
  const settledTotal     = settledGroups.reduce((s, g) => s + g.total, 0)

  async function settlePerson(group) {
    const label = group.name || t('inkoop_no_name')
    const ok = await confirm(`${t('inkoop_settle_q')} ${label} (${fmt(group.total)})?`)
    if (!ok) return
    try {
      await settleInkoop(group.ids, true)
      const when = new Date().toISOString()
      setBonnen(prev => prev.map(b => group.ids.includes(b.id) ? { ...b, settled: true, settled_at: when } : b))
      showToast(t('inkoop_settled_toast'))
    } catch {
      showToast('Fout bij verrekenen', 'error')
    }
  }

  async function undoSettle(bon) {
    try {
      await settleInkoop([bon.id], false)
      setBonnen(prev => prev.map(b => b.id === bon.id ? { ...b, settled: false, settled_at: null } : b))
    } catch {
      showToast('Fout bij bijwerken', 'error')
    }
  }

  async function unsettlePerson(group) {
    const label = group.name || t('inkoop_no_name')
    const ok = await confirm(`${t('inkoop_undo_settle')}: ${label} (${fmt(group.total)})?`)
    if (!ok) return
    try {
      await settleInkoop(group.ids, false)
      setBonnen(prev => prev.map(b => group.ids.includes(b.id) ? { ...b, settled: false, settled_at: null } : b))
      showToast(t('toast_saved'))
    } catch {
      showToast('Fout bij bijwerken', 'error')
    }
  }

  const totalKosten = bonnen.reduce((s, b) => s + (b.amount || 0), 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <div style={{
        background: 'linear-gradient(135deg, #450a0a 0%, #7f1d1d 60%, #991b1b 100%)',
        borderRadius: 14, padding: '1.1rem 1.25rem', color: '#fff',
        position: 'relative', overflow: 'hidden',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      }}>
        <div style={{ position: 'absolute', top: -20, right: -20, width: 100, height: 100, borderRadius: '50%', background: 'rgba(255,255,255,0.06)' }} />
        <div>
          <div style={{ fontSize: '0.65rem', fontWeight: 700, textTransform: 'none', letterSpacing: '0.5px', color: 'rgba(255,255,255,0.6)', marginBottom: 3 }}>
            {t('inkoop_total_label')}
          </div>
          <div style={{ fontSize: 'clamp(1.6rem, 5vw, 2.2rem)', fontWeight: 900, letterSpacing: '-0.5px', lineHeight: 1.1 }}>
            {fmt(totalKosten)}
          </div>
          <div style={{ fontSize: '0.7rem', color: '#fca5a5', marginTop: 2, fontWeight: 600 }}>
            {bonnen.length} {bonnen.length === 1 ? 'bonnetje' : 'bonnetjes'}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, position: 'relative' }}>
          <div style={{ background: 'rgba(255,255,255,0.12)', borderRadius: 9, padding: '8px 9px' }}>
            <TrendingDown size={18} color="rgba(255,255,255,0.8)" />
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className="btn btn-sm"
              onClick={() => { setView('bonnen'); setShowTrends(v => !v) }}
              style={{ background: showTrends ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.12)', color: '#fff', border: '1px solid rgba(255,255,255,0.25)', gap: 5 }}
            >
              <TrendingUp size={13} /> {t('inkoop_trends')}
            </button>
            <button
              className="btn btn-sm"
              onClick={openNew}
              style={{ background: 'rgba(255,255,255,0.18)', color: '#fff', border: '1px solid rgba(255,255,255,0.25)', gap: 5 }}
            >
              <PlusCircle size={13} /> {t('inkoop_add')}
            </button>
          </div>
        </div>
      </div>

      {/* ── Sub-tabs: Bonnen / Verrekenen ───────────────────────────────── */}
      <div style={{ display: 'flex', background: 'var(--s100)', borderRadius: 9, padding: 3, gap: 3 }}>
        {[
          { key: 'bonnen',     label: t('inkoop_tab_bonnen'),     Icon: ShoppingCart },
          { key: 'verrekenen', label: t('inkoop_tab_verrekenen'), Icon: Wallet, badge: outstanding.length || null },
        ].map(({ key, label, Icon, badge }) => (
          <button
            key={key}
            onClick={() => setView(key)}
            style={{
              flex: 1, border: 'none', borderRadius: 6, padding: '8px 12px',
              fontSize: '0.8rem', fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              background: view === key ? 'var(--surface)' : 'transparent',
              color: view === key ? 'var(--s800)' : 'var(--muted)',
              boxShadow: view === key ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.15s',
            }}
          >
            <Icon size={14} strokeWidth={2.2} /> {label}
            {badge ? (
              <span style={{
                background: '#2E6B4E', color: '#fff', fontSize: '0.64rem', fontWeight: 800,
                borderRadius: 999, minWidth: 16, height: 16, padding: '0 4px',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* ── Verrekenen: openstaand + archief, per persoon ───────────────── */}
      {view === 'verrekenen' && (loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton-row" style={{ animationDelay: `${i * 60}ms` }} />
          ))}
        </div>
      ) : outstanding.length === 0 && settledGroups.length === 0 ? (
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12,
          padding: '3rem 1rem', display: 'flex', flexDirection: 'column', alignItems: 'center',
          gap: '0.5rem', color: 'var(--muted)',
        }}>
          <Wallet size={36} strokeWidth={1.2} style={{ color: 'var(--s300)' }} />
          <p style={{ fontSize: '0.86rem' }}>{t('inkoop_empty')}</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Openstaand */}
          <div>
            <SectionHead Icon={Wallet} label={`${t('inkoop_outstanding')} · ${fmt(outstandingTotal)}`} color="#2E6B4E" />
            {outstanding.length === 0 ? (
              <div style={{
                background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12,
                padding: '1.5rem 1rem', textAlign: 'center', color: 'var(--muted)', fontSize: '0.84rem',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
              }}>
                <Check size={15} color="#2E6B4E" /> {t('inkoop_all_settled')}
              </div>
            ) : (
              <div style={{
                background: 'var(--surface)', border: '1px solid var(--border)',
                borderRadius: 12, overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
              }}>
                {outstanding.map((g, i) => (
                  <div key={g.key} style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '0.7rem 1rem',
                    borderTop: i > 0 ? '1px solid var(--s100)' : 'none',
                  }}>
                    <div style={{
                      width: 32, height: 32, borderRadius: 8, background: '#EDF4EF', flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <User size={15} color="#2E6B4E" strokeWidth={2.2} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--s800)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {g.name || <em style={{ color: 'var(--muted)' }}>{t('inkoop_no_name')}</em>}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
                        {g.count} {t('inkoop_bon_count')}
                      </div>
                    </div>
                    <div style={{ fontWeight: 800, fontSize: '1rem', color: '#2E6B4E', flexShrink: 0 }}>
                      {fmt(g.total)}
                    </div>
                    <button className="btn btn-primary btn-sm" onClick={() => settlePerson(g)} style={{ gap: 5, flexShrink: 0 }}>
                      <Check size={13} /> {t('inkoop_settle')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Archief: reeds verrekend */}
          {settledGroups.length > 0 && (
            <div>
              <SectionHead Icon={Archive} label={`${t('inkoop_archive')} · ${fmt(settledTotal)}`} color="var(--muted)" />
              <div style={{
                background: 'var(--surface)', border: '1px solid var(--border)',
                borderRadius: 12, overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
              }}>
                {settledGroups.map((g, i) => (
                  <div key={g.key} style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '0.7rem 1rem',
                    borderTop: i > 0 ? '1px solid var(--s100)' : 'none',
                  }}>
                    <div style={{
                      width: 32, height: 32, borderRadius: 8, background: 'var(--s100)', flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Check size={15} color="#2E6B4E" strokeWidth={2.4} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--s700)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {g.name || <em style={{ color: 'var(--muted)' }}>{t('inkoop_no_name')}</em>}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
                        {g.count} {t('inkoop_bon_count')}{g.lastDate ? ` · ${t('inkoop_settled')} ${g.lastDate}` : ''}
                      </div>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--muted)', flexShrink: 0 }}>
                      {fmt(g.total)}
                    </div>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => unsettlePerson(g)}
                      title={t('inkoop_undo_settle')}
                      style={{ gap: 5, flexShrink: 0, color: 'var(--muted)' }}
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}

      {/* ── Verkooptrends ───────────────────────────────────────────────── */}
      {view === 'bonnen' && showTrends && (
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 12, overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        }}>
          <div style={{
            background: 'var(--s50)', borderBottom: '1px solid var(--border)',
            padding: '0.65rem 1rem', display: 'flex', alignItems: 'center', gap: 7,
          }}>
            <Trophy size={13} color="#F59E0B" strokeWidth={2.3} />
            <span style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--s800)', flex: 1 }}>
              {t('inkoop_trends')}
            </span>
            <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>{t('inkoop_trends_hint')}</span>
          </div>
          {topProducts.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--muted)', fontSize: '0.84rem' }}>
              {t('stats_empty')}
            </div>
          ) : (
            topProducts.map((p, i) => {
              const maxQty = topProducts[0].quantity
              const barW   = maxQty > 0 ? (p.quantity / maxQty) * 100 : 0
              return (
                <div
                  key={p.name}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '0.6rem 1rem',
                    borderTop: i > 0 ? '1px solid var(--s100)' : 'none',
                    position: 'relative', overflow: 'hidden',
                  }}
                >
                  <div style={{
                    position: 'absolute', left: 0, top: 0, bottom: 0,
                    width: `${barW}%`, background: `${PALETTE[i % PALETTE.length]}12`,
                    transition: 'width 0.5s ease',
                  }} />
                  <span style={{
                    width: 20, height: 20, borderRadius: 6,
                    background: PALETTE[i % PALETTE.length],
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.65rem', fontWeight: 800, color: '#fff', flexShrink: 0, position: 'relative',
                  }}>
                    {i + 1}
                  </span>
                  <span style={{
                    flex: 1, fontSize: '0.84rem', fontWeight: 500, color: 'var(--s800)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', position: 'relative',
                  }}>
                    {p.name}
                  </span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--muted)', position: 'relative', flexShrink: 0 }}>
                    {p.quantity}×
                  </span>
                  <span style={{
                    fontWeight: 700, fontSize: '0.85rem', color: PALETTE[i % PALETTE.length],
                    minWidth: 56, textAlign: 'right', position: 'relative', flexShrink: 0,
                  }}>
                    {fmt(p.revenue)}
                  </span>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* ── Formulier ───────────────────────────────────────────────────── */}
      {view === 'bonnen' && showForm && (
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 12, overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        }}>
          <div style={{
            background: 'var(--s50)', borderBottom: '1px solid var(--border)',
            padding: '0.7rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--s800)' }}>
              {editId ? t('inkoop_edit') : t('inkoop_new')}
            </span>
            <button className="btn btn-ghost btn-sm" onClick={cancelForm} style={{ padding: '4px 6px' }}>
              <X size={14} />
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div className="form-group" style={{ flex: '2 1 180px', marginBottom: 0 }}>
                <label className="form-label">{t('inkoop_description')}</label>
                <input
                  className="form-input"
                  placeholder={t('inkoop_description_ph')}
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  required autoFocus
                />
              </div>
              <div className="form-group" style={{ flex: '1 1 100px', marginBottom: 0 }}>
                <label className="form-label">{t('inkoop_amount')}</label>
                <input
                  className="form-input"
                  type="number" min="0" step="0.01" placeholder="0.00"
                  value={form.amount}
                  onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group" style={{ flex: '1 1 130px', marginBottom: 0 }}>
                <label className="form-label">{t('inkoop_date')}</label>
                <input
                  className="form-input"
                  type="date"
                  value={form.date}
                  onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                />
              </div>
              <div className="form-group" style={{ flex: '1 1 140px', marginBottom: 0 }}>
                <label className="form-label">{t('inkoop_submitted_by')}</label>
                <input
                  className="form-input"
                  placeholder={t('inkoop_submitted_by_ph')}
                  value={form.submitted_by}
                  onChange={e => setForm(f => ({ ...f, submitted_by: e.target.value }))}
                />
              </div>
              <div className="form-group" style={{ flex: '2 1 180px', marginBottom: 0 }}>
                <label className="form-label">{t('note')} ({t('inkoop_optional')})</label>
                <input
                  className="form-input"
                  placeholder={t('inkoop_note_ph')}
                  value={form.note}
                  onChange={e => setForm(f => ({ ...f, note: e.target.value }))}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={cancelForm}>
                <X size={13} /> {t('cancel')}
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving} style={{ gap: 5 }}>
                <Check size={13} /> {saving ? t('loading') : t('save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Lijst ───────────────────────────────────────────────────────── */}
      {view === 'bonnen' && (loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton-row" style={{ animationDelay: `${i * 60}ms` }} />
          ))}
        </div>
      ) : bonnen.length === 0 ? (
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12,
          padding: '3rem 1rem', display: 'flex', flexDirection: 'column', alignItems: 'center',
          gap: '0.5rem', color: 'var(--muted)',
        }}>
          <ShoppingCart size={36} strokeWidth={1.2} style={{ color: 'var(--s300)' }} />
          <p style={{ fontSize: '0.86rem' }}>{t('inkoop_empty')}</p>
        </div>
      ) : (
        <div>
          <SectionHead Icon={ShoppingCart} label={t('inkoop_title')} color="#DC2626" />
          <div style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 12, overflow: 'hidden',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          }}>
            {bonnen.map((bon, idx) => (
              <div
                key={bon.id}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '0.75rem 1rem',
                  borderTop: idx > 0 ? '1px solid var(--s100)' : 'none',
                  transition: 'background 0.1s',
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--s50)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
              >
                <div style={{
                  width: 3, alignSelf: 'stretch',
                  background: bon.settled ? '#2E6B4E' : '#DC2626', borderRadius: 2, flexShrink: 0,
                }} />

                <div style={{ flex: 1, minWidth: 0, opacity: bon.settled ? 0.55 : 1 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--s800)', marginBottom: 1 }}>
                    {bon.description}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <span>{bon.date}</span>
                    {bon.submitted_by && (
                      <>
                        <span>·</span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <User size={10} />
                          {bon.submitted_by}
                        </span>
                      </>
                    )}
                    {bon.note && <><span>·</span><em>{bon.note}</em></>}
                  </div>
                </div>

                {bon.settled && (
                  <button
                    onClick={() => undoSettle(bon)}
                    title={t('inkoop_undo_settle')}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0,
                      border: '1px solid #BFE3CE', background: '#EDF4EF', color: '#2E6B4E',
                      borderRadius: 999, padding: '3px 8px', cursor: 'pointer',
                      fontSize: '0.68rem', fontWeight: 700, fontFamily: 'inherit',
                    }}
                  >
                    <Check size={11} /> {t('inkoop_settled')} <RotateCcw size={10} style={{ opacity: 0.7 }} />
                  </button>
                )}

                <div style={{ fontWeight: 800, fontSize: '0.95rem', color: bon.settled ? 'var(--muted)' : '#DC2626', flexShrink: 0, textDecoration: bon.settled ? 'line-through' : 'none' }}>
                  {fmt(bon.amount)}
                </div>

                <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '4px 6px' }}
                    onClick={() => openEdit(bon)}
                    title={t('edit')}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '4px 6px', color: '#DC2626' }}
                    onClick={() => handleDelete(bon)}
                    title={t('delete')}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
