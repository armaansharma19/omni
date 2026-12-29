// Loads a saved export and checks that what the screens show matches the logged data.
// node tests/browser/populated.mjs <export.json> [screenshot folder]
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { serve } from './serve.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright'), [, , file, out] = process.argv, T = JSON.parse(readFileSync(file, 'utf8')).tables
const site = await serve(), browser = await chromium.launch(), ctx = await browser.newContext({ ...devices['iPhone 14'], defaultBrowserType: undefined, serviceWorkers: 'block', deviceScaleFactor: 2 }), page = await ctx.newPage(), errors = []
page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(8000)
await page.clock.setFixedTime(new Date('2026-12-28T20:00:00'))
const go = async h => { await page.evaluate(x => { location.hash = x }, h); await page.waitForTimeout(200) }, shot = async (n, fullPage = true) => { if (out) { await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${n}.png`, fullPage }) } }
try {
  // Start from an app with a profile, then import through the real screen.
  await page.goto(site.url); await page.getByText('Set up my training').waitFor()
  await page.evaluate(t => new Promise((r, j) => { const q = indexedDB.open('omni'); q.onsuccess = () => { const x = q.result.transaction('profiles', 'readwrite'); x.objectStore('profiles').put({ ...t, updatedAt: '2020-01-01T00:00:00.000Z' }); x.oncomplete = r; x.onerror = j } }), T.profiles[0]); await page.reload()
  await page.getByRole('heading', { name: 'Dashboard' }).waitFor(); await go('/backup'); await page.locator('input[type=file]').setInputFiles(file); await page.getByText(/Imported \d+ items/).waitFor(); console.log('ok:', await page.getByRole('status').innerText())
  await go('/'); await page.getByText('Muscle groups').waitFor(); const text = await page.evaluate(() => document.body.innerText)
  const done = T.workouts.filter(w => w.endedAt && !w.deleted).sort((a, b) => a.startedAt.localeCompare(b.startedAt)), last = done.at(-1), week = new Date('2026-12-28T00:00:00').toISOString(), sets = T.set_logs.filter(s => !s.deleted && s.at >= week).length
  assert.ok(text.includes(`${T.set_logs.filter(s => s.workoutId === last.id).length} sets`), 'last workout sets'); assert.equal(await page.locator('.ring b').nth(1).innerText(), String(sets), 'sets ring')
  const weights = T.body_metrics.filter(m => m.kind === 'weight').sort((a, b) => a.date.localeCompare(b.date)); assert.ok(text.includes(`${weights.at(-1).value} kg`), 'latest weight')
  const steps = T.daily_steps.filter(s => s.date >= '2026-12-22' && s.date <= '2026-12-28').reduce((s, x) => s + x.count, 0); assert.ok(text.includes(`${steps.toLocaleString('en')} total`), 'steps total'); console.log('ok: dashboard numbers match the logged data')
  await shot('p1-dashboard'); await page.getByRole('button', { name: 'All workouts' }).click(); await shot('p2-all', false)
  await go('/levels'); await shot('p3-levels', false); await go('/exercise/Barbell_Bench_Press_-_Medium_Grip'); await shot('p4-exercise', false); await go('/muscles/chest'); await shot('p5-chest', false); await go('/muscles'); await shot('p6-muscles', false); await go('/body/weight'); await shot('p7-weight', false); await go('/workout'); await shot('p8-workout', false); await go(`/history/${done.at(-3).id}`); await shot('p9-history')
  await page.getByText('Edit').first().click(); await shot('p10-fix', false)
  assert.deepEqual(errors, []); console.log('ok: no errors')
} finally { await browser.close(); site.close() }
