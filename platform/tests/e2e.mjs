// Browser checks of the built app. Run `npm run build` first, then `npm run e2e`.
// Groups don't share state, so each runs in its own process at the same time. Pass a group number to run one.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const GROUPS = [['overview', 'context'], ['statements', 'variance'], ['planning'], ['scenarios', 'versions'], ['approvals', 'ledger'], ['permissions', 'audit'], ['shell'], ['responsive']]
if (process.argv[2] === undefined) {
  const { spawn } = await import('node:child_process')
  const r = await Promise.all(GROUPS.map((_, i) => new Promise(d => { let o = ''; const c = spawn(process.execPath, [fileURLToPath(import.meta.url), i]); c.stdout.on('data', x => (o += x)); c.stderr.on('data', x => (o += x)); c.on('close', code => { console.log(o.trim()); d(code) }) })))
  process.exit(r.some(Boolean) ? 1 : 0)
}
const MINE = GROUPS[+process.argv[2]]
const { chromium } = createRequire(import.meta.url)('playwright')
const url = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url))
const b = await chromium.launch(), cx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), p = await cx.newPage()
let fail = 0; const errs = []
p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.setDefaultTimeout(4000)
const ok = (c, n) => { if (!c) fail++; console.log(c ? 'ok  ' : 'FAIL', n) }
const test = async (n, f) => { if (!MINE.includes(n)) return; try { await f() } catch (e) { ok(false, `${n}: ${e.message.split('\n').slice(0, 4).join(' ')} ${e.stack.match(/e2e.mjs:\d+:\d+/g)?.pop()}`); await p.goto('about:blank'); } }
const go = async h => { await p.goto(url + '#' + h); await p.waitForSelector('.page') }
const st = () => p.evaluate(() => JSON.parse(localStorage.getItem('msf.platform.v1')))
const btn = (n, o = {}) => p.getByRole('button', { name: n, exact: true, ...o })
const item = n => p.getByRole('menuitem', { name: n }).first().click()
const as = async n => { await p.getByLabel(/Viewing as/).click(); await item(new RegExp('^' + n)) }
const toast = async t => ok(await p.locator('.toast', { hasText: t }).last().waitFor().then(() => true, () => false), `message: ${t}`)

await test('overview', async () => {
  await go('overview')
  ok(await p.locator('.lede').innerText().then(t => /EBITDA of/.test(t)), 'overview states a finding')
  await p.locator('.kpi', { hasText: 'EBITDA' }).first().click(); ok(await p.locator('.drawer h2').innerText() === 'EBITDA', 'headline figure opens its drill-down')
  await btn('Germany').last().click(); await p.getByRole('tab', { name: 'Components' }).click(); await btn('Gross profit').last().click()
  ok(await p.locator('.crumb button').count() === 2, 'drill path keeps two levels'); await p.getByRole('tab', { name: 'Entries' }).click()
  ok(await p.getByText(/entries agree to the balance/).count() === 1, 'gross profit entries agree to the balance')
  await p.getByRole('tab', { name: 'Trend' }).click(); await p.locator('.drawer .chart').hover(); ok(await p.locator('.drawer .tip').count() === 1, 'trend shows a tooltip')
  await p.keyboard.press('Escape'); ok(await p.locator('.drawer').count() === 0, 'Escape closes the drill-down')
  for (const m of ['Revenue', 'Free cash', 'Cash']) await btn(m).click()
  await btn('Show as table').first().click(); ok(await p.locator('.panel table').first().isVisible(), 'chart has a table view')
})
await test('context', async () => {
  await go('overview')
  for (const [l, v] of [['Entity', 'EMEA'], ['Entity', 'JP'], ['Basis', 'FY'], ['Compare with', 'PY'], ['Currency', 'EUR'], ['Show in', 'K'], ['Period', '30'], ['Period', '5'], ['Entity', 'GROUP'], ['Period', '22'], ['Basis', 'YTD'], ['Compare with', 'BUD'], ['Currency', 'USD'], ['Show in', 'M']]) { await p.getByLabel(l, { exact: true }).selectOption(v); ok(await p.locator('.lede').isVisible(), `context ${l}=${v}`) }
  ok(!(await p.locator('.page').innerText()).includes('NaN'), 'no NaN on screen')
})
await test('statements', async () => {
  await go('statements')
  for (const t of ['Balance sheet', 'Cash flow', 'Income']) for (const m of ['Months', 'Quarters', 'Entities', 'Compare']) { await btn(t).click(); await btn(m).click(); ok(await p.locator('.foot .good').count() === 1 && !/NaN|undefined/.test(await p.locator('.fin').innerText()), `${t} by ${m} balances`) }
  await btn('Expand all').click(); const n = await p.locator('.fin tbody tr').count(); await btn('Collapse all').click(); ok(await p.locator('.fin tbody tr').count() < n, 'expand and collapse')
  await p.getByLabel('Find a line').fill('licen'); ok(await p.locator('.fin td', { hasText: 'Software and licences' }).count() === 1, 'find a line')
  await p.getByLabel('Find a line').fill(''); await p.locator('.fin').focus(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); ok(await p.locator('.drawer').count() === 1, 'keyboard drill-down'); await btn('Close drill-down').click()
  await p.locator('.fin tbody tr').first().locator('td').nth(1).click({ button: 'right' }); await item('Analyse variance'); await p.waitForFunction(() => location.hash === '#variance'); ok(true, 'context menu leads to variance')
  await go('statements'); await btn('Export').click(); const [d] = await Promise.all([p.waitForEvent('download'), item('Export to Excel')]); const f = readFileSync(await d.path()); ok(f[0] === 0x50 && f.length > 5000, `Excel export ${d.suggestedFilename()}`); 
  await d.saveAs(process.env.XLSX_OUT || '/tmp/statement-export.xlsx')
  await btn('Export').click(); const [c] = await Promise.all([p.waitForEvent('download'), item('Export to CSV')]); ok(readFileSync(await c.path(), 'utf8').includes('4010 Product sales'), 'CSV export')
})
await test('variance', async () => {
  await go('variance'); for (const t of ['Material', 'Material and adverse', 'Needs commentary', 'All lines']) await btn(t).click()
  await p.locator('.fin tr', { hasText: 'Service contracts' }).locator('td').last().click(); await btn('Fill in from the figures').click(); const t = await p.locator('dialog textarea').inputValue(); ok(/Service contracts is \$/.test(t), 'commentary drafted from figures'); await btn('Save commentary').click(); await toast('Commentary saved')
  await btn('By entity').click(); ok(await p.locator('.fin tr', { hasText: 'Germany' }).count() === 1, 'by entity'); await p.getByLabel('Account').selectOption('REV'); await p.getByLabel('Amount threshold, USD millions').fill('9999'); await btn('Material').click(); ok(await p.getByText('No variance passes these limits').isVisible(), 'threshold filters')
})
await test('planning', async () => {
  await go('planning'); const g = p.locator('.plan'), cell = (r, c) => g.locator('tbody tr', { hasText: r }).first().locator('td').nth(c)
  await cell('Product sales', 1).click(); await p.keyboard.type('120000'); await p.keyboard.press('Enter'); ok((await cell('Product sales', 1).innerText()) === '120,000', 'typed value')
  await cell('Service contracts', 2).click(); await p.keyboard.type('+10%'); await p.keyboard.press('Enter'); ok((await st()).edits.FC11['US|R_SERV|25'] > 4.4e7, 'percentage entry')
  await cell('Software and licences', 13).dblclick(); await p.keyboard.press('Control+A'); await p.keyboard.type('300000'); await p.keyboard.press('Enter'); let e = (await st()).edits.FC11, s = 0; for (let m = 24; m < 36; m++) s += e['US|R_LIC|' + m]; ok(s === 3e8, 'annual total spreads exactly')
  await p.keyboard.press('Control+z'); ok(!('US|R_LIC|24' in (await st()).edits.FC11), 'undo'); await p.keyboard.press('Control+y'); ok('US|R_LIC|24' in (await st()).edits.FC11, 'redo')
  await cell('Materials', 1).click(); await cell('Materials', 4).click({ modifiers: ['Shift'] }); await p.keyboard.press('Control+r'); e = (await st()).edits.FC11; ok(e['US|C_MAT|25'] === e['US|C_MAT|27'], 'fill right')
  await cell('Direct labour', 1).click(); await p.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '100\t200\n300\t400'); document.querySelector('.plan').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }); e = (await st()).edits.FC11; ok(e['US|C_LAB|24'] === 1e5 && e['US|C_LOG|25'] === 4e5, 'paste a block')
  await cell('Gross profit', 3).click(); await p.keyboard.type('5'); await toast('calculated')
  await cell('Facilities', 1).click({ button: 'right' }); await item('Adjust by percentage'); await p.locator('dialog input').fill('10'); await btn('Apply').click(); ok('US|GA_FAC|24' in (await st()).edits.FC11, 'adjust by percentage')
  await cell('Facilities', 1).click({ button: 'right' }); await item('Restore original values'); ok(!('US|GA_FAC|24' in (await st()).edits.FC11), 'restore original')
  await p.locator('#formula').fill('=2000*2'); await p.locator('#formula').press('Enter'); ok((await st()).edits.FC11['US|GA_FAC|24'] === 4e6, 'formula bar')
  await p.locator('#formula').fill('abc'); await cell('Materials', 5).click(); await toast('isn’t a value'); ok(await p.locator('#formula').inputValue() !== 'abc', 'invalid entry does not follow the selection')
  await p.getByLabel('Year', { exact: true }).selectOption('2026'); await cell('Product sales', 3).click(); await p.keyboard.type('5'); await toast('actuals')
  await p.getByLabel('Version', { exact: true }).selectOption('BUD26'); ok(await p.getByText(/is approved, so this grid is read-only/).isVisible(), 'approved version is read-only')
  await btn('Create an editable copy').click(); ok((await st()).versions[0].name === 'Budget 2026 copy', 'editable copy')
  for (const x of ['JP', 'BR', 'DE']) await p.getByLabel('Entity', { exact: true }).selectOption(x); ok(await p.getByText(/Halvern Deutschland/).isVisible(), 'entity switch')
})
await test('scenarios', async () => {
  await go('scenarios'); const eb = () => p.locator('.kpi', { hasText: 'EBITDA' }).first().locator('strong').innerText(), a = await eb()
  await p.getByLabel('Selling price, %').fill('3'); await p.waitForTimeout(300); ok(a !== await eb(), 'lever changes the result'); await btn('Save').click(); await toast('saved')
  await btn('Create forecast version').click(); await p.locator('dialog input').fill('Downside forecast'); const want = await eb(); await btn('Create version').click(); await p.waitForFunction(() => location.hash === '#planning'); const v = (await st()).versions[0]; ok(v.name === 'Downside forecast', 'promoted to a version')
  await go('versions'); ok(('$' + await p.locator('tr', { hasText: 'Downside forecast' }).first().locator('td').nth(8).innerText() + 'M') === want, `promoted version reproduces the scenario (${want})`)
  await go('scenarios'); await btn('Scenario actions').click(); await item('New scenario'); await btn('Scenario actions').click(); await item('Save as a copy'); await p.locator('dialog input').fill('Flat'); await p.locator('dialog .btn.pri').click(); ok((await st()).scenarios.length === 4, 'new scenario saved')
  await btn('Scenario actions').click(); await item('Delete scenario'); await p.locator('dialog .btn.danger').click(); ok((await st()).scenarios.length === 3, 'scenario deleted')
})
await test('versions', async () => {
  await go('versions'); await btn('New version').click(); await p.locator('dialog input').fill('Forecast 11+1'); ok(await p.getByText('Another version already has this name.').isVisible(), 'duplicate name refused'); await p.locator('dialog input').fill('Working forecast'); await btn('Create version').click(); await toast('Working forecast created')
  const act = async i => { await btn('Actions for Working forecast').click(); await item(i) }
  await act('Lock'); ok((await st()).versions[0].locked, 'lock'); await act('Unlock'); await act('Set as current forecast'); await p.locator('dialog .btn.danger').click(); ok((await st()).currentFc === (await st()).versions[0].id, 'set as current')
  await act('Submit for approval'); await p.locator('dialog .btn.danger').click(); ok((await st()).versions[0].status === 'In review', 'submitted')
  await btn('Actions for Downside forecast').click(); await item('Delete'); await p.locator('dialog .btn.danger').click(); ok(!(await st()).versions.some(v => v.name === 'Downside forecast'), 'delete draft')
  await btn('Actions for Budget 2027').click(); await item('Use as comparison'); await p.getByLabel('Against').selectOption('BUD26'); ok(await p.getByText(/doesn’t cover 2027/).isVisible(), 'coverage explained')
})
await test('approvals', async () => {
  await go('approvals'); await btn(/^Awaiting you/).click(); await p.locator('.item', { hasText: 'Accrue unbilled' }).click(); await btn('Reject').click(); ok(await p.getByText('Add a comment so the preparer').isVisible(), 'reject needs a comment')
  await btn('Approve').click(); await toast('approved'); ok((await st()).journals.find(j => j.id === 'JE-2611-014').status === 'Posted', 'approval posts the journal')
  await p.locator('.item', { hasText: 'Stuttgart' }).click(); await p.locator('#approval-comment').fill('Resubmit after the January order review'); await btn('Return for changes').click(); ok((await st()).requests.find(r => r.id === 'REQ-112').status === 'Returned', 'returned')
  
  await btn('Capital request').click(); await p.getByLabel('Project').fill('Dock upgrade'); await p.getByLabel(/^Amount/).fill('9,000,000'); await p.getByLabel('Business case').fill('Safety'); await btn('Submit for approval').click(); ok((await st()).requests[0].title === 'Dock upgrade' && (await st()).requests[0].steps.length === 1, 'capital request routed past its preparer'); ok(await p.getByText('You prepared this request').isVisible() && await btn('Approve').count() === 0, 'own request can’t be decided')
  await as('Marcus'); await btn(/^Awaiting you/).click(); const n = await p.locator('.item input').count(); for (let i = 0; i < n; i++) await p.locator('.item input').nth(i).check(); await btn(`Approve selected (${n})`).click(); await p.locator('dialog .btn.danger').click(); ok(await p.locator('.item').count() === 0, `controller approved ${n} in bulk`)
})
await test('ledger', async () => {
  await go('ledger'); await btn('Views').click(); await item('Large German payables'); ok(await p.locator('.chip').count() === 3 && /of 13,2/.test(await p.locator('.foot').innerText()), 'saved view'); await btn('Clear all').click()
  await btn('Filter', { exact: true }).click(); await item('Account'); await p.locator('dialog select').nth(1).selectOption('Facilities'); await btn('Add filter').click(); ok(/Total/.test(await p.locator('.foot').innerText()), 'filter gives a total'); await btn('Views').click(); await item('Save current filters'); await p.locator('dialog input').fill('Rent'); await p.locator('dialog .btn.pri').click(); ok((await st()).views.some(v => v.name === 'Rent'), 'view saved')
  await p.getByLabel('Search entries').fill('energy brazil'); await p.waitForTimeout(200); ok((await p.locator('tbody').innerText()).includes('Brazil'), 'search'); await p.getByLabel('Search entries').fill('zzz'); await btn('Clear filters').click()
  await p.locator('.scroll').evaluate(e => (e.scrollTop = 150000)); await p.waitForTimeout(150); ok(await p.locator('tbody tr').count() > 20, 'long list scrolls'); await btn('Local amount').click()
  await btn('New journal').click(); await p.getByLabel('Description').fill('Accrue site energy'); await p.getByLabel('Line 1 debit').fill('90000'); ok(await btn('Submit for approval').isDisabled(), 'unbalanced journal refused'); await p.getByLabel('Line 2 credit').fill('90000'); await btn('Submit for approval').click(); await toast('submitted'); ok((await st()).requests[0].steps[0].role === 'cfo', 'controller journal goes to the CFO')
})
await test('permissions', async () => {
  await go('overview'); await as('Claire'); await go('planning'); ok(await p.getByText('Your role can view plans but not change them.').isVisible(), 'auditor can’t edit'); await go('access'); ok(await p.getByText('isn’t available to your role').isVisible(), 'auditor can’t open access')
  await go('approvals'); ok(await btn('Approve').count() === 0 && await p.locator('#approval-comment').count() === 0, 'auditor has no decisions')
  await as('Henrik'); await go('overview'); ok((await p.getByLabel('Entity').locator('option').allInnerTexts()).join() === 'EMEA, all,United Kingdom,Germany,France', 'scope limits entities'); await p.keyboard.press('Control+k'); await p.keyboard.type('japan'); ok(!(await p.locator('.pal').innerText()).includes('Halvern Japan'), 'palette respects scope'); await p.keyboard.press('Escape')
  await as('Eleanor'); await go('access'); await p.getByLabel('Export data for Internal Auditor').uncheck(); await p.locator('#limit-journal').fill('100000'); await p.locator('#limit-journal').press('Enter'); await p.getByLabel('Scope for Priya Raman').selectOption('NA'); const s = await st(); ok(!s.perms.auditor.includes('export') && s.policy.journal === 1e5 && s.users[2].scope === 'NA', 'access changes saved')
  await p.getByLabel('Manage access for Chief Financial Officer').click(); await toast('can’t remove your own')
  await as('Claire'); await go('audit'); await btn('Export').click(); ok(await p.getByRole('menuitem', { name: 'Export to CSV' }).isDisabled(), 'removed permission takes effect'); await p.keyboard.press('Escape'); await as('Eleanor')
})
await test('audit', async () => {
  await go('audit'); await btn('Verify integrity').click(); ok(await p.getByText(/entries match their recorded hashes/).isVisible(), 'audit chain verifies'); await p.locator('tbody tr').first().click(); ok(await p.getByText(/SHA-256/).isVisible(), 'entry detail')
  await p.evaluate(() => { const k = 'msf.platform.v1', s = JSON.parse(localStorage.getItem(k)); s.audit[10].changes[0].to = '$9'; localStorage.setItem(k, JSON.stringify(s)) }); await p.reload(); await btn('Verify integrity').click(); ok(await p.getByText('Entry 11 doesn’t match').isVisible(), 'tampering is detected')
})
await test('shell', async () => {
  await go('overview'); await p.keyboard.press('g'); await p.keyboard.press('t'); await p.waitForFunction(() => location.hash === '#treasury'); ok(true, 'g then t'); await p.getByLabel('Entity').selectOption('US'); ok(await p.getByText('reports only in US dollars').isVisible(), 'treasury single entity')
  await p.keyboard.press('Control+k'); await p.keyboard.type('5010'); await p.keyboard.press('Enter'); ok(await p.locator('.drawer h2').innerText().then(t => t.includes('Materials')), 'palette opens an account'); await p.keyboard.press('Escape')
  await p.keyboard.press('Control+k'); await p.keyboard.type('new adjusting'); await p.keyboard.press('Enter'); ok(await p.locator('dialog[open]').innerText().then(t => t.includes('New adjusting journal')), 'palette runs a command'); await p.locator('dialog button[aria-label=Close]').click()
  await btn('Collapse navigation').click(); ok(await p.locator('.app.slim').count() === 1, 'navigation collapses'); await btn('Expand navigation').click(); await btn('Use dark theme').click(); ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'dark theme')
  await go('preferences'); await btn('Comfortable').click(); await btn('Restore demonstration data').click(); await btn('Restore data').click(); ok((await st()).versions.length === 4, 'restore data')
})
await test('responsive', async () => {
  for (const w of [390, 760, 1050]) { await p.setViewportSize({ width: w, height: 840 }); for (const h of ['overview', 'statements', 'variance', 'planning', 'scenarios', 'versions', 'approvals', 'ledger', 'treasury', 'audit', 'access', 'preferences']) { await go(h); await p.waitForTimeout(60); const o = await p.evaluate(() => { const m = document.querySelector('.page'); return m.scrollWidth - m.clientWidth }); if (o > 1) ok(false, `${h} overflows by ${o}px at ${w}`) } } ok(true, 'responsive sweep')
})
ok(!errs.length, 'no script errors ' + [...new Set(errs)].slice(0, 5).join(' | ')); console.log(`${MINE.join(', ')}: ${fail ? fail + ' failed' : 'all passed'}`); await b.close(); process.exit(fail ? 1 : 0)
