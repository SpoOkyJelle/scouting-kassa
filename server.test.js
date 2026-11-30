// @vitest-environment node
//
// API test with Supertest. Imports the Express `app` (which no longer calls
// app.listen on import) and drives it in-process.
//
// This example hits the SPA fallback route, which does not touch the database,
// so it stays green without a test database. Routes under /api query Postgres;
// to test those, point DATABASE_URL at a disposable test database, run the
// migrations against it, and seed an account — then assert on /api responses.
import { describe, it, expect, afterAll } from 'vitest'
import request from 'supertest'
import app from './server.js'
import { db } from './db/index.js'

afterAll(async () => {
  // Close the Knex/pg pool so the test process can exit cleanly.
  await db.destroy()
})

describe('server', () => {
  it('serves the SPA shell for unknown (non-API) routes', async () => {
    const res = await request(app).get('/some/client/route')
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/html/)
    expect(res.text).toContain('<div id="root">')
  })
})
