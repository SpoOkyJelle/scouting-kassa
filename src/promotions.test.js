// Unit tests for the pure promotions engine. No DOM or DB needed — this is the
// kind of logic-heavy module where unit tests pay off most.
import { describe, it, expect } from 'vitest'
import { computePromotions } from './promotions.js'

const items = [
  { product_id: 1, product_price: 2.5, quantity: 4 }, // €10 of product 1
  { product_id: 2, product_price: 1.0, quantity: 2 }, // €2  of product 2
]

describe('computePromotions', () => {
  it('gives no discount when there are no promotions', () => {
    expect(computePromotions(items, [], {})).toEqual({ discount: 0, lines: [] })
  })

  it('applies a percentage discount over the matching subtotal', () => {
    const promos = [{ id: 'p1', name: '10% korting', type: 'percent', percent: 10, scope: { kind: 'all' } }]
    const { discount, lines } = computePromotions(items, promos, {})
    expect(discount).toBe(1.2) // 10% of €12
    expect(lines).toEqual([{ promoId: 'p1', name: '10% korting', amount: 1.2 }])
  })

  it('makes the cheapest unit free for an nth-free promotion', () => {
    const only = [{ product_id: 1, product_price: 2, quantity: 5 }]
    const promos = [{ id: 'p2', name: 'Elke 5e gratis', type: 'nth_free', buyQty: 5, freeQty: 1, scope: { kind: 'all' } }]
    expect(computePromotions(only, promos, {}).discount).toBe(2)
  })

  it('ignores disabled promotions', () => {
    const promos = [{ id: 'p3', name: 'Uit', type: 'percent', percent: 50, enabled: false, scope: { kind: 'all' } }]
    expect(computePromotions(items, promos, {}).discount).toBe(0)
  })

  it('never discounts more than the subtotal', () => {
    const promos = [{ id: 'p4', name: '200%', type: 'percent', percent: 100, scope: { kind: 'all' } }]
    const { discount } = computePromotions(items, promos, {})
    expect(discount).toBe(12) // capped at the €12 subtotal
  })
})
