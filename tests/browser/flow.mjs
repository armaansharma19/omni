// Full first-use journey on an iPhone-sized screen: setup, program, workout with no signal, approval, injury.
// Run `npm run build` first, then `node tests/browser/flow.mjs [screenshot folder]`.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { serve } from './serve.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const out = process.argv[2]; if (out) mkdirSync(out, { recursive: true })
const site = await serve(), browser = await chromium.launch(), ctx = await browser.newContext({ ...devices['iPhone 14'], defaultBrowserType: undefined }), page = await ctx.newPage(), errors = []
page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text())); page.setDefaultTimeout(8000)
const shot = async (n, fullPage = true) => { if (out) { await page.waitForTimeout(260); await page.screenshot({ path: `${out}/${n}.png`, fullPage }) } }
const tap = (name, exact = false) => page.getByRole('button', { name, exact }).first().click(), radio = name => page.getByRole('radio', { name }).first().click(), next = () => tap('Continue')
const seen = async t => { await page.getByText(t).first().waitFor() }
const overflow = async n => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} scrolls sideways`)
const step = m => console.log('ok:', m)
try {
  await page.goto(site.url); await shot('01-hello', false); await tap('Set up my training')
  await page.getByLabel('Year of birth').fill('2015'); await seen('18 or over'); assert.ok(await page.getByRole('button', { name: 'Continue' }).isDisabled(), 'under 18 can continue')
  await page.getByLabel('Year of birth').fill('1994'); await page.getByLabel('Body weight').fill('78,5'); await shot('02-about'); await next()
  await radio('None of these'); await shot('03-health'); await next(); await radio('6 months to 3 years'); await shot('04-experience'); await next()
  await radio('Full gym'); await shot('05-equipment'); await next(); await radio('Yes, add an injury'); await shot('06-injury'); await radio('None'); await next()
  await page.reload(); await seen('Recent sets on your main lifts'); step('setup resumes after a reload')
  const bench = page.locator('.card', { hasText: 'Barbell bench press' }); await bench.getByLabel('Weight').fill('60'); await bench.getByLabel('Reps', { exact: true }).fill('6'); await bench.getByLabel('Reps left').fill('3'); await shot('07-lifts', false); await next()
  await radio('Muscle hypertrophy'); await shot('08-goal'); await next(); await tap('One day more'); await shot('09-days', false); await next(); await next(); await shot('10-split'); await next(); await radio('Static'); await shot('11-reps'); await next()
  await page.getByRole('group', { name: 'Focus for Chest' }).getByRole('button', { name: 'More' }).click(); await shot('12-focus'); await overflow('focus'); await next(); await shot('13-deload'); await next(); await tap('Create my program')
  await seen('Upper 1'); await shot('14-program'); await overflow('program'); await page.getByRole('button', { name: /Barbell Bench Press/ }).first().click(); await shot('15-edit-exercise', false); await tap('Close'); await tap('Use this program')
  await seen('Week 1 of 6'); await shot('16-workout'); step('a program is generated and saved')
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(async () => (await caches.keys()).length && !!navigator.serviceWorker.controller)
  await ctx.setOffline(true); site.close(); await page.reload(); await seen('Week 1 of 6'); step('the app opens with no signal')
  await tap('Start workout'); await shot('17-recovery', false); await tap('Good'); await seen('Warm up first'); await shot('18-live')
  const card = n => page.locator('section.card', { hasText: n }).first(), log = async (n, kg, reps, rir) => { const c = card(n), count = await c.getByRole('button', { name: /^Log set/ }).count(); for (let i = 0; i < count; i++) { const b = c.getByRole('button', { name: /^Log set/ }).first(), k = (await b.getAttribute('aria-label')).split(' ').pop(); if (kg) await c.getByLabel(`Weight, set ${k}`, { exact: true }).fill(String(kg)); await c.getByLabel(`Reps, set ${k}`, { exact: true }).fill(String(reps)); await c.getByLabel(`Reps left, set ${k}`, { exact: true }).fill(String(rir)); await b.click(); await c.getByRole('button', { name: `Undo set ${k}`, exact: true }).waitFor() } }
  await log('Barbell Bench Press', 60, 10, 3); await seen('rest'); await shot('19-live-logged', false)
  await page.reload(); await seen('4 of'); step('logged sets survive a reload')
  await tap('Finish workout'); await tap('Finish and save'); await seen('Workout saved'); await seen('62.5 kg'); await shot('20-summary'); step('60 kg to 62.5 kg is suggested')
  const anchor = () => page.evaluate(() => new Promise(r => { const q = indexedDB.open('omni'); q.onsuccess = () => { const g = q.result.transaction('exercise_states').objectStore('exercise_states').get('Barbell_Bench_Press_-_Medium_Grip'); g.onsuccess = () => r(g.result.anchor.kg) } }))
  assert.equal(await anchor(), 60, 'weight changed before approval'); await tap('Approve', true); await seen('Approved and updated'); await page.waitForTimeout(200); assert.equal(await anchor(), 62.5); step('nothing changed until it was approved')
  await tap('Done'); await seen('This week'); await shot('21-dashboard'); await overflow('dashboard')
  const go = async h => { await page.evaluate(x => { location.hash = x }, h); await page.waitForTimeout(80) }
  await go('/levels'); await seen('to 100'); await shot('22-levels'); await tap('Add', true); await shot('23-add', false); await tap('Log steps'); await page.getByLabel('Steps', { exact: true }).fill('8450'); await tap('Save'); await go('/body/steps'); await seen('8450'); await shot('24-steps')
  await go('/injuries'); await tap('Add an injury'); await page.getByRole('button', { name: 'Pressing or reaching overhead' }).click(); await page.getByRole('button', { name: 'Pushing or pressing', exact: true }).click(); await page.getByLabel(/Pain when/).fill('5'); await tap('Save injury'); await seen('Flagged in your program'); await shot('25-injuries'); await overflow('injuries')
  await go('/proposals'); await seen('without it'); await shot('26-proposals'); step('an injury suggests swaps instead of changing the program')
  for (const [h, n] of [['/exercise/Barbell_Bench_Press_-_Medium_Grip', '27-exercise'], ['/muscles', '28-muscles'], ['/muscles/chest', '29-muscle'], ['/library', '30-library'], ['/more', '31-more'], ['/account', '32-account'], ['/backup', '33-backup'], ['/profile', '34-profile'], ['/equipment', '35-equipment'], ['/history', '36-history'], ['/program/new', '37-manual'], ['/about', '38-about'], ['/exercise/new', '39-custom'], ['/programs', '40-programs'], ['/setup', '41-setup-again']]) { await go(h); await shot(n, !n.startsWith('30')); await overflow(n); assert.ok(!/\bsafe\b/i.test(await page.evaluate(() => document.body.innerText)), `${n} uses the word safe`) }
  const small = []; for (const h of ['/', '/workout', '/injuries', '/more', '/levels']) { await go(h); small.push(...await page.evaluate(h => [...document.querySelectorAll('button,a')].filter(e => e.offsetParent && (e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5)).map(e => `${h} ${e.textContent || e.ariaLabel}`), h)) }
  assert.deepEqual(small, [], 'tap targets under 44 points'); step('every screen fits, avoids "safe", and has 44-point tap targets')
  assert.deepEqual(errors.filter(e => !/ERR_INTERNET|ERR_CONN|Failed to load resource/.test(e)), []); step('no errors in the console')
} catch (e) { if (out) await page.screenshot({ path: `${out}/failed.png` }); console.log(errors); throw e } finally { await browser.close(); site.close() }
