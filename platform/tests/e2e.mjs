// Browser checks of the built app. Run `npm run build` first, then `npm run e2e`.
// Groups don't share state, so each runs in its own process at the same time. Pass a group number to run one.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const GROUPS = [['overview', 'context'], ['statements', 'variance'], ['planning'], ['scenarios', 'versions'], ['approvals', 'ledger'], ['permissions', 'audit'], ['shell'], ['responsive'], ['journals', 'recurring'], ['close', 'accounts'], ['models'], ['workforce', 'projects', 'predict'], ['pipeline'], ['customers', 'salessetup'], ['reports', 'dashboards'], ['roles']]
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
const test = async (n, f) => { if (!MINE.includes(n)) return; try { await f() } catch (e) { ok(false, `${n}: ${e.message.split('\n').slice(0, 9).join(' ')} ${e.stack.match(/e2e.mjs:\d+:\d+/g)?.pop()}`); await p.goto('about:blank'); } }
const go = async h => { await p.goto(url + '#' + h); await p.waitForSelector('.page') }
const st = () => p.evaluate(() => new Promise(r => { let n = 0; const f = () => { const x = localStorage.getItem('msf.platform.v1'); x || n++ > 40 ? r(JSON.parse(x)) : setTimeout(f, 50) }; f() }))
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
  await btn('By entity').click(); ok(await p.locator('.fin tr', { hasText: 'Germany' }).count() === 1, 'by entity'); await p.locator('.page').getByLabel('Account').selectOption('REV'); await p.getByLabel('Amount threshold, USD millions').fill('9999'); await btn('Material').click(); ok(await p.getByText('No variance passes these limits').isVisible(), 'threshold filters')
})
await test('planning', async () => {
  await go('planning'); const g = p.locator('.plan'), cell = (r, c) => g.locator('tbody tr', { hasText: r }).first().locator('td').nth(c)
  await cell('Product sales', 1).click(); await p.keyboard.type('120000'); await p.keyboard.press('Enter'); ok((await cell('Product sales', 1).innerText()) === '120,000', 'typed value')
  await cell('Service contracts', 2).click(); await p.keyboard.type('+10%'); await p.keyboard.press('Enter'); ok((await st()).edits.FC11['US|R_SERV|25'] > 4.4e7, 'percentage entry')
  await cell('Software and licences', 13).dblclick(); await p.keyboard.press('Control+A'); await p.keyboard.type('300000'); await p.keyboard.press('Enter'); let e = (await st()).edits.FC11, s = 0; for (let m = 24; m < 36; m++) s += e['US|R_LIC|' + m]; ok(s === 3e8, 'annual total spreads exactly'); ok((await st()).audit.slice(-3).map(a => a.action).join() === 'Edited plan,Edited plan,Spread annual total', 'one audit entry for each edit')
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
  
  await btn('Capital request').click(); await p.locator('dialog').getByLabel('Project').fill('Dock upgrade'); await p.getByLabel(/^Amount/).fill('9,000,000'); await p.getByLabel('Business case').fill('Safety'); await btn('Submit for approval').click(); ok((await st()).requests[0].title === 'Dock upgrade' && (await st()).requests[0].steps.length === 1, 'capital request routed past its preparer'); ok(await p.getByText('You prepared this request').isVisible() && await btn('Approve').count() === 0, 'own request can’t be decided')
  await as('Marcus'); await btn(/^Awaiting you/).click(); const n = await p.locator('.item input').count(); for (let i = 0; i < n; i++) await p.locator('.item input').nth(i).check(); await btn(`Approve selected (${n})`).click(); await p.locator('dialog .btn.danger').click(); ok(await p.locator('.item').count() === 0, `controller approved ${n} in bulk`)
})
await test('ledger', async () => {
  await go('ledger'); await btn('Views').click(); await item('Large German payables'); ok(await p.locator('.chip').count() === 3 && /of 13,2/.test(await p.locator('.foot').innerText()), 'saved view'); await btn('Clear all').click()
  await btn('Filter', { exact: true }).click(); await item('Account'); await p.locator('dialog select').nth(1).selectOption('Facilities'); await btn('Add filter').click(); ok(/Total/.test(await p.locator('.foot').innerText()), 'filter gives a total'); await btn('Views').click(); await item('Save current filters'); await p.locator('dialog input').fill('Rent'); await p.locator('dialog .btn.pri').click(); ok((await st()).views.some(v => v.name === 'Rent'), 'view saved')
  await p.getByLabel('Search entries').fill('energy brazil'); await p.waitForTimeout(200); ok((await p.locator('tbody').innerText()).includes('Brazil'), 'search'); await p.getByLabel('Search entries').fill('zzz'); await btn('Clear filters').click()
  await p.locator('.scroll').evaluate(e => (e.scrollTop = 150000)); await p.waitForTimeout(150); ok(await p.locator('tbody tr').count() > 20, 'long list scrolls'); await btn('Local amount').click()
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
  await p.keyboard.press('Control+k'); await p.keyboard.type('new journal'); await p.keyboard.press('Enter'); await p.getByLabel('Journal name').waitFor(); ok(true, 'palette starts a journal'); await go('overview')
  await btn('Accounting').click(); ok(await btn('Trial balance').count() === 0, 'navigation group closes'); await btn('Accounting').click()
  await btn('Collapse navigation').click(); ok(await p.locator('.app.slim').count() === 1, 'navigation collapses'); await btn('Expand navigation').click(); await btn('Use dark theme').click(); ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'dark theme')
  await go('preferences'); await btn('Comfortable').click(); await btn('Restore demonstration data').click(); await btn('Restore data').click(); ok((await st()).versions.length === 4, 'restore data')
})
await test('responsive', async () => {
  for (const w of [390, 760, 1050]) { await p.setViewportSize({ width: w, height: 840 }); for (const h of ['overview', 'statements', 'variance', 'planning', 'scenarios', 'versions', 'approvals', 'ledger', 'treasury', 'audit', 'access', 'preferences', 'dashboards', 'reports', 'models', 'workforce', 'projects', 'journals', 'recurring', 'trial', 'close', 'accounts', 'pipeline', 'customers', 'salessetup']) { await go(h); await p.waitForTimeout(60); const o = await p.evaluate(() => { const m = document.querySelector('.page'); return m.scrollWidth - m.clientWidth }); if (o > 1) ok(false, `${h} overflows by ${o}px at ${w}`) } } ok(true, 'responsive sweep')
})
const dlg = () => p.locator('dialog[open]').last(), save = n => dlg().getByRole('button', { name: n, exact: true }).click(), fld = (r, l) => r.locator(`.lab:has(> span:text-is("${l}")) :is(input, select, textarea)`).or(r.getByLabel(l, { exact: true })).first(), F = l => fld(dlg(), l), G = l => fld(p.locator('.page'), l), add = n => p.locator('.page .btn', { hasText: new RegExp(`^${n}$`) }).last().click(), row = t => p.locator('tr', { hasText: t }).first()
await test('journals', async () => {
  await go('overview'); await as('Marcus'); await go('journals'); await btn('New journal').click(); await G('Journal name').fill('Accrue site energy'); await G('Entity').selectOption('DE'); await G('Currency').selectOption('GBP')
  await p.getByLabel('Line 1 account').fill('6340'); await p.keyboard.press('Enter'); await p.keyboard.type('90,000'); await p.getByLabel('Line 2 account').fill('2110'); await p.keyboard.press('Enter')
  ok(await btn('Submit for approval').isDisabled(), 'unbalanced journal can’t be submitted'); await btn('Balance the journal').click(); ok(await p.getByLabel('Line 2 credit').inputValue() === '90,000', 'balancing amount filled'); await btn('Submit for approval').click(); await toast('submitted')
  let j = (await st()).journals[0], r = (await st()).requests[0]; const t = k => j.lines.reduce((a, l) => a + l[k], 0); ok(j.ccy === 'GBP' && j.ent === 'DE' && t('dr') === t('cr') && t('dr') > 95000 && j.lines[0].cc !== '000', `converted to ${t('dr')} EUR with a cost centre`); ok(r.ref === j.id && r.steps[0].role === 'cfo', 'controller journal goes to the CFO')
  await as('Eleanor'); await go('approvals'); await btn(/^Awaiting you/).click(); await p.locator('.item', { hasText: 'Accrue site energy' }).click(); ok(await p.getByText(/Entered in GBP/).isVisible(), 'approver sees the entered currency'); await btn('Approve').click(); await toast('approved'); ok((await st()).journals.find(x => x.id === j.id).status === 'Posted', 'posts on approval')
  await go('journals'); await btn(j.id).click(); await btn('Reverse').click(); await save('Create reversal'); await toast('approval'); ok((await st()).journals[0].revOf === j.id, 'reversal created')
  await go('trial'); await p.getByLabel('Company').selectOption('DE'); ok(await p.getByText('Debits equal credits').isVisible(), 'trial balance agrees'); await btn('Facilities').click(); await p.locator('.drawer').getByRole('tab', { name: 'Entries' }).click(); ok(/Accrue site energy/.test(await p.locator('.drawer').innerText()), 'posting reaches the ledger drill-down')
  // Paste a spreadsheet block, then a CSV file
  await go('journals'); await btn('New journal').click(); await G('Journal name').fill('Pasted'); await p.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '6320\t1,500\t\n2110\t\t1,500'); document.querySelector('.jgrid').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }); ok(await btn('Submit for approval').isEnabled(), 'pasted lines balance'); await btn('Save draft').click(); await toast('saved'); ok((await st()).journals[0].status === 'Draft' && (await st()).journals[0].lines.length === 2, 'draft keeps its lines')
  await btn('New journal').click(); await p.locator('input[type=file]').setInputFiles({ name: 'je.csv', mimeType: 'text/csv', buffer: Buffer.from('Account,Partner,Cost centre,Debit,Credit,Description\n1110,2000,,250000,,Recharge\n6330,2000,430,,250000,Recharge\n') }); await toast('2 lines added'); await G('Journal name').fill('Recharge UK')
  await p.getByRole('checkbox', { name: /United Kingdom/ }).check(); await btn('Preview United Kingdom’s journal').click(); ok(/Trade payables/.test(await dlg().innerText()), 'partner side previewed'); await save('Done'); await btn('Submit for approval').click(); await p.waitForTimeout(150); const js = (await st()).journals.slice(0, 2); ok(js[0].icRef === js[1].id && js[1].icRef === js[0].id, 'both intercompany sides created')
  await go('journals'); await btn(/^Drafts/).click(); await p.getByLabel('Select all journals').check(); await btn(/^Submit selected/).click(); await toast('submitted'); await btn('All', { exact: true }).click(); await p.getByPlaceholder('Find a journal').fill('Pasted'); ok(await p.locator('tbody tr').count() === 1, 'find a journal'); await btn(/^Actions for/).first().click(); await item('Copy to new journal'); ok(await G('Journal name').inputValue() !== '', 'copy opens a new draft'); await G('Journal name').fill('Changed')
  await btn('Journals').first().click(); await save('Leave'); ok(await p.locator('tbody tr').count() > 0, 'leaving asks first')
  await btn('New journal').click(); await G('Journal name').fill('Half done'); await p.getByRole('link', { name: 'Pipeline' }).click(); await dlg().getByRole('button', { name: 'Cancel' }).click(); ok(await G('Journal name').inputValue() === 'Half done' && await p.evaluate(() => location.hash) === '#journals', 'the menu keeps unsaved work'); await p.getByRole('link', { name: 'Pipeline' }).click(); await save('Leave'); await p.locator('.board').waitFor(); ok(await p.evaluate(() => location.hash) === '#pipeline', 'and leaves when told to')
  await go('journals'); await btn(j.id).click(); await p.getByRole('link', { name: 'Journals' }).click(); ok(await btn('New journal').isVisible(), 'the menu returns to the list')
})
await test('recurring', async () => {
  await go('recurring'); await as('Marcus'); await go('recurring'); const d0 = (await st()).journals.filter(j => j.status === 'Draft').length; await p.getByLabel('Select Warranty provision').check(); await p.getByLabel('Select Monthly audit fee accrual').check(); await btn('Create selected (2)').click(); await toast('2 drafts created')
  await btn('Actions for Group IT services recharge').click(); await item('Preview and create'); await save('Create draft journals'); await toast('8 drafts created'); ok((await st()).journals.filter(j => j.status === 'Draft').length === d0 + 10, 'ten drafts waiting')
  await btn('Recurring journal').click(); await F('Name').fill('Cloud hosting'); await F('Line 1 value').fill('500'); await F('Line 1 value').press('Tab'); await F('Line 2 value').fill('500'); await F('Line 2 value').press('Tab'); await save('Save recurring journal'); await toast('Cloud hosting saved')
  await btn('Actions for Cloud hosting').click(); await item('Delete'); await dlg().locator('.btn.danger').click(); ok((await st()).gl.templates.length === 3, 'recurring journal deleted')
  await add('Allocation'); await F('Name').fill('Legal share'); await dlg().getByRole('checkbox').first().check(); await save('Save allocation'); ok((await st()).gl.allocs.length === 2, 'allocation saved')
})
await test('close', async () => {
  await go('overview'); await as('Marcus'); await go('close'); await p.getByRole('button', { name: /^Canada/ }).first().click(); ok(await btn('Close Nov-26').isDisabled() || await p.getByText(/left before Canada can close/).isVisible(), 'close waits for its tasks')
  await p.getByRole('tab', { name: 'Reconciliations' }).click(); await row('Trade receivables').getByRole('button').first().click(); ok(/General ledger|Ledger balance/i.test(await dlg().innerText()), 'reconciliation opens'); await dlg().locator('button[aria-label=Close]').click()
  await p.evaluate(() => { const k = 'msf.platform.v1', s = JSON.parse(localStorage.getItem(k)); s.gl.tasks = s.gl.tasks.filter(t => t.ent !== 'CA' || !t.auto); localStorage.setItem(k, JSON.stringify(s)) }); await p.reload(); await p.waitForSelector('.page'); await p.getByRole('button', { name: /^Canada/ }).first().click()
  for (let i = 0; i < 9; i++) { const c = p.locator('tbody input[type=checkbox]:not(:checked):not(:disabled)'); if (!await c.count()) break; await c.first().click() }
  await btn('Close Nov-26').click(); await toast('closed for Canada'); ok((await st()).gl.periods['CA|22'] === 'Closed', 'period closed'); await go('journals'); await btn('New journal').click(); await G('Entity').selectOption('CA'); ok(await p.getByText(/Nov 2026 is closed for Canada/).first().isVisible(), 'journals stop at a closed period')
  await go('close'); await save('Leave'); await p.getByRole('button', { name: /^Canada/ }).first().click(); await btn('Reopen Nov-26').click(); await F('Reason').fill('Late freight invoice'); await save('Reopen period'); ok((await st()).gl.periods['CA|22'] === 'Open', 'reopened with a reason'); await p.getByRole('tab', { name: 'Periods' }).click(); await btn('Task').count()
  await p.getByRole('tab', { name: 'Checklist' }).click(); await add('Task'); await F('Task').fill('Confirm bank covenant'); await save('Add task'); ok(await row('Confirm bank covenant').isVisible(), 'task added'); await btn('Delete Confirm bank covenant').click(); await dlg().locator('.btn.danger').click()
})
await test('accounts', async () => {
  await go('overview'); await as('Marcus'); await go('accounts'); await p.getByRole('tab', { name: 'Cost centres' }).click(); await add('Cost centre'); await F('Code').fill('455'); await F('Name').fill('Data platform'); await save('Save'); await toast('455 saved'); ok((await st()).gl.values.cc.some(v => v.code === '455'), 'segment value added')
  await p.getByRole('tab', { name: 'Account rules' }).click(); await add('Rule'); await F('Name').fill('Freight needs a product'); await F('From account').fill('5030'); await F('To account').fill('5030'); await F('Segment').selectOption('prod'); await save('Save rule'); await toast('Rule saved')
  await p.getByRole('tab', { name: 'Aliases' }).click(); await add('Alias'); await F('Alias').fill('Rent'); await F('Account').selectOption('GA_FAC'); await save('Save alias'); await toast('Rent saved')
  await go('journals'); await btn('New journal').click(); await p.getByLabel('Line 1 account').fill('Rent'); await p.keyboard.press('Enter'); ok(/6340/.test(await p.getByLabel('Line 1 account').inputValue()), 'alias fills the account'); await p.getByLabel('Line 2 account').fill('5030'); await p.keyboard.press('Enter'); await p.keyboard.type('10'); ok(await p.getByText(/Rule: Freight needs a product/).first().isVisible(), 'rule is enforced')
})
await test('models', async () => {
  await go('models'); const cell = (r, c) => p.locator('.plan tbody tr', { hasText: r }).first().locator('td').nth(c); await p.getByLabel('Entities', { exact: true }).selectOption('US'); await p.getByLabel('Products', { exact: true }).selectOption({ index: 2 }); 
  const net = () => cell('Net revenue', 1).innerText(), a = await net(); await cell('Volume change', 1).click(); await p.keyboard.type('10%'); await p.keyboard.press('Enter'); ok(a !== await net() && a !== '', `driver recalculates (${a} to ${await net()})`); await btn('Undo').click(); ok(a === await net(), 'undo restores it'); await btn('Redo').click()
  await cell('Net revenue', 1).click({ button: 'right' }); await item('Explain this value'); ok(/Baseline/.test(await dlg().innerText()), 'value explains itself'); await save('Done')
  for (const v of ['Entities', 'Products']) { await p.getByLabel('Rows', { exact: true }).selectOption({ label: v }); ok(await p.locator('.plan tbody tr').count() > 2 && !/NaN|undefined/.test(await p.locator('.plan').innerText()), `pivot rows by ${v.toLowerCase()}`) }
  await btn('New module').click(); await F('Name').fill('Rebates'); await dlg().getByLabel(/^Entities/).check(); await dlg().getByLabel(/^Months/).check().catch(() => 0); await save('Save module'); await p.getByRole('tab', { name: 'Formulas' }).click(); await add('Line item')
  await G('Line item name').fill('Rate'); await G('Format').selectOption('pct'); await btn('Save line item').click(); await toast('Rate saved'); await add('Line item'); await G('Line item name').fill('Rebate'); const fx = G('Formula')
  await fx.fill("Rate * 'Product revenu'.'Net revenue'"); ok(/no module|isn’t|doesn’t/i.test(await p.locator('.bpe').innerText()), 'formula error shown while typing'); await fx.fill("Rate * 'Product revenue'.'Net revenue'"); await btn('Save line item').click(); await toast('Rebate saved')
  await p.getByRole('tab', { name: 'Values' }).click(); await p.getByLabel('Entities', { exact: true }).selectOption('US'); await cell('Rate', 1).click(); await p.keyboard.type('2%'); await p.keyboard.press('Enter'); ok(/\d/.test(await cell('Rebate', 1).innerText()) && (await cell('Rebate', 1).innerText()) !== '–', 'new formula reads another module')
  await p.getByRole('tab', { name: 'Dependencies' }).click(); ok(/Product revenue/.test(await p.locator('.flow').innerText()), 'dependencies drawn')
  await p.getByRole('tab', { name: 'Lists' }).click(); await add('List'); await F('Name').fill('Channels'); await save('Save'); await add('Item'); await F('Name').fill('Direct'); await save('Save'); ok((await st()).model.lists.some(l => l.name === 'Channels' && l.items.length === 1), 'list and item added')
  await p.getByRole('tab', { name: 'Publish to plan' }).click(); await btn(/^Publish to /).last().click(); await toast('Published to'); const e = (await st()).sources; ok(JSON.stringify(e ?? {}).includes('model') || Object.keys((await st()).edits.FC11).some(k => k.startsWith('US|R_')), 'results reach the forecast'); await btn(/^Remove from /).click(); await toast('removed')
})
await test('workforce', async () => {
  await go('workforce'); await add('Position'); await F('Position', { exact: true }).fill('Data analysts'); await F('People').fill('5'); await F('People').press('Tab'); await F('Annual pay').fill('90000'); await F('Annual pay').press('Tab'); await save('Save position'); await toast('Data analysts saved'); ok(await row('Data analysts').isVisible(), 'position listed')
  await btn('Add to plan').click(); await toast('Positions added'); ok(Object.keys((await st()).edits.FC11).some(k => /RD_ENG|SM_PER|RD_PER|S_/.test(k)), 'cost reaches the forecast'); await btn('Update plan').click(); await toast('already holds'); await btn('Remove from plan').click(); await toast('removed')
  await btn('Actions for Data analysts').click(); await item('Delete'); await dlg().locator('.btn.danger').click(); ok(await row('Data analysts').count() === 0, 'position deleted')
})
await test('projects', async () => {
  await go('projects'); const v = await row('ERP consolidation').innerText(); await p.getByLabel('Discount rate').fill('12'); await p.getByLabel('Discount rate').press('Tab'); ok(v !== await row('ERP consolidation').innerText(), 'discount rate changes the value')
  await add('Project'); await F('Project', { exact: true }).fill('Dock robots'); await F('Code').fill('0499'); await F('Cost').fill('3000000'); await F('Cost').press('Tab'); await F('Yearly benefit').fill('900000'); await F('Yearly benefit').press('Tab'); await dlg().locator('textarea').last().fill('Safer loading'); await save('Save project'); await toast('Dock robots saved')
  await btn('Actions for Dock robots').click(); await item('Request approval'); await toast('Capital request submitted'); const s = await st(), r = s.requests[0]; ok(r.title === 'Dock robots' && r.type === 'Capital', 'project sent for approval'); await btn('Add to plan').click(); await toast('Projects added')
})
await test('predict', async () => {
  await go('planning'); await p.locator('.plan tbody tr', { hasText: 'Service contracts' }).first().locator('td').nth(13).click({ button: 'right' }); await item('Predict from history'); ok((await dlg().innerText()).match(/% error/g).length >= 3, 'methods show their error'); await btn('Fill selection').click(); ok((await st()).edits.FC11['US|R_SERV|30'] > 1e7, 'prediction fills the plan')
})
await test('pipeline', async () => {
  await go('pipeline'); await p.getByLabel('Owner').selectOption('all'); await btn('Actions for Rolling stock drive upgrade').click(); await item(/Closed won/); await toast('purchase order'); ok(await F('Purchase order').isVisible(), 'blocked deal opens to be fixed'); await dlg().locator('button[aria-label=Close]').click()
  await p.locator('article', { hasText: 'Press line motion' }).dragTo(p.locator('.board > section').nth(3)); ok((await st()).crm.opps.find(o => o.id === 'o2').stage === 'nego', 'drag changes the stage'); ok((await st()).crm.opps.find(o => o.id === 'o1').stage === 'nego', 'rule blocks the win')
  await p.locator('article', { hasText: 'Rolling stock drive' }).getByRole('button').first().click(); await F('Purchase order').fill('PO-7781').catch(async () => dlg().getByLabel(/purchase order/i).fill('PO-7781')); await F('Line 1 discount').fill('30'); await F('Line 1 discount').press('Tab'); await save('Save opportunity'); await toast('saved')
  await p.locator('article', { hasText: 'Rolling stock drive' }).getByRole('button').first().click(); await dlg().getByRole('button', { name: 'Request discount approval' }).click(); await toast('Discount sent'); ok((await st()).requests[0].type === 'Discount', 'discount goes for approval')
  await dlg().getByRole('tab', { name: /^Activity/ }).click(); await F('Activity', { exact: true }).fill('Agreed delivery dates'); await btn('Log activity').click(); ok(/Agreed delivery dates/.test(await dlg().innerText()), 'activity logged'); await dlg().locator('button[aria-label=Close]').click()
  await as('Marcus'); await go('approvals'); await btn(/^Awaiting you/).click(); await p.locator('.item', { hasText: 'Rolling stock' }).click(); await btn('Open opportunity').click(); await p.waitForFunction(() => location.hash === '#pipeline'); await dlg().locator('button[aria-label=Close]').click(); await go('approvals'); await btn(/^Awaiting you/).click(); await p.locator('.item', { hasText: 'Rolling stock' }).click(); await btn('Approve').click(); await toast('approved'); await as('Priya'); await go('pipeline'); await btn('Actions for Rolling stock drive upgrade').click(); await item(/Closed won/); await toast('Closed won'); ok((await st()).crm.opps.find(o => o.id === 'o1').prob === 100, 'approved deal closes')
  await btn('Actions for Slurry pump framework').click(); await item(/Closed lost/); await F('Reason').selectOption({ index: 1 }); await save('Mark as lost'); await toast('Marked as lost')
  await btn('List').click(); ok(await p.locator('tbody tr').count() > 10, 'list view'); await btn('Forecast').click(); ok(/Commit/.test(await p.locator('.page').innerText()), 'forecast view'); await btn('Revenue plan').click(); await btn('Add to plan').click(); await toast('Pipeline revenue added'); await btn('Remove from plan').click(); await toast('removed')
  await add('Opportunity'); await F('Opportunity').fill('New line'); await F('Next step').fill('Call'); await save('Save opportunity'); await toast('New line saved')
})
await test('customers', async () => {
  await go('customers'); await btn('Tessaro Aerospace').click(); ok(/Cabin actuation/.test(await p.locator('.page, dialog[open]').allInnerTexts().then(x => x.join())), 'account shows its deals'); await p.keyboard.press('Escape'); await go('customers')
  await add('Account'); await F('Account name').fill('Orrin Glass'); await save('Save account'); await toast('Orrin Glass saved'); await p.getByRole('tab', { name: 'Contacts' }).click(); await add('Contact'); await F('Name').fill('Ada Lowe'); await save('Save contact'); await toast('Ada Lowe saved')
  await p.getByRole('tab', { name: 'Leads' }).click(); await btn('Convert').first().click(); await save('Convert lead'); await toast('Lead converted'); await go('customers'); await p.getByRole('tab', { name: 'Tasks' }).click(); const n = await p.locator('tbody input:not(:checked)').count(); await p.locator('tbody input:not(:checked)').first().click(); ok(await p.locator('tbody input:not(:checked)').count() === n - 1, 'task completed')
})
await test('salessetup', async () => {
  await go('salessetup'); await add('Field'); await F('Name').fill('Region lead'); await save('Save field'); await p.getByRole('tab', { name: 'Validation rules' }).click(); await add('Validation rule'); await F('Name').fill('Big deals need contacts'); await F('Check from stage').selectOption('prop'); await F('Field').selectOption('contacts'); await F('Message').fill('Add a contact first.'); await save('Save rule')
  await p.getByRole('tab', { name: 'Automation' }).click(); await add('Automation'); await F('Name').fill('Tell finance'); await F('Task').fill('Review credit'); await save('Save automation'); await p.getByRole('tab', { name: 'Stages and discounts' }).click(); await p.getByLabel('Discount limit').fill('5'); await p.getByLabel('Discount limit').press('Tab'); const c = (await st()).crm; ok(c.discountLimit === 5 && c.rules.some(r => r.name === 'Big deals need contacts') && c.fields.some(f => f.name === 'Region lead'), 'set-up saved')
  await go('pipeline'); await add('Opportunity'); ok(await dlg().getByLabel('Region lead').isVisible(), 'custom field appears on the deal')
})
await test('reports', async () => {
  await go('reports'); await p.locator('.cellb').first().click(); ok(await p.locator('.drawer h2').innerText() === 'Revenue', 'report drills down'); await btn('Close drill-down').click(); await btn('New report').click(); await G('Report name').fill('Plan check'); await add('Column'); await p.getByLabel('Column 2 version').selectOption('BUD26'); await add('Column'); await p.getByLabel('Column 3 type').selectOption('diff'); await p.getByLabel('Add a line').selectOption('CASH'); await btn('Move Revenue down').click(); await btn('Remove EBITDA').click(); await btn('Save report').click(); await toast('Plan check saved')
  const r = (await st()).reports.find(x => x.name === 'Plan check'); ok(r.cols.length === 3 && r.rows.join() === 'GP,REV,NI,CASH', 'report design kept'); const c = await p.locator('tr', { hasText: 'Revenue' }).first().locator('td').allInnerTexts(), n = x => parseFloat(x.replace(/,/g, '').replace(/^\((.*)\)$/, '-$1')); ok(Math.abs(n(c[1]) - n(c[2]) - n(c[3])) < .11, `difference adds up (${c.slice(1).join(' | ')})`)
  await btn('Export').click(); const [d] = await Promise.all([p.waitForEvent('download'), item('Export to CSV')]); ok(readFileSync(await d.path(), 'utf8').includes('Revenue'), 'report exports')
})
await test('dashboards', async () => {
  await go('dashboards'); await btn('New dashboard').click(); await F('Name').fill('My week'); await save('Save'); for (const k of ['kpi', 'trend', 'entities', 'variance', 'report', 'pipeline', 'close', 'text']) { await add('Tile'); await F('Shows').selectOption(k); if (k === 'text') await F('Text').fill('Ask about freight'); await save('Save tile') }
  ok(await p.locator('.tile').count() === 8 && !/NaN|undefined/.test(await p.locator('.dash').innerText()), 'all eight tile types'); await btn('Move later').first().click(); await btn('Tile actions').first().click(); await item('Full width'); const d = (await st()).dashes.find(x => x.name === 'My week'); ok(d.widgets[1].kind === 'kpi' && d.widgets[0].w === 4, 'move and resize'); await btn('Finish editing').click(); await p.getByLabel('Entity', { exact: true }).selectOption('DE'); ok(!/NaN/.test(await p.locator('.dash').innerText()), 'follows the entity')
  await btn('Dashboard actions').click(); await item('Delete'); await dlg().locator('.btn.danger').click(); ok((await st()).dashes.length === 1, 'dashboard deleted')
})
await test('roles', async () => {
  for (const [who, pages] of [['Claire', ['journals', 'recurring', 'trial', 'close', 'accounts', 'models', 'workforce', 'projects', 'pipeline', 'customers', 'salessetup', 'reports', 'dashboards']], ['Henrik', ['journals', 'recurring', 'trial', 'close', 'accounts', 'models', 'workforce', 'projects', 'pipeline', 'customers', 'salessetup', 'reports', 'dashboards']]]) { await go('overview'); await as(who); const n = (await st()).audit.length; for (const h of pages) { await go(h); const t = await p.locator('.page').innerText(); ok(!/NaN|undefined/.test(t) && t.length > 40, `${who} opens ${h}`); if (who === 'Henrik' && !['reports'].includes(h)) ok(!/Halvern Japan|\bBrazil\b|\bCanada\b/.test(t), `${h} hides other regions`) } if (who === 'Claire') { ok((await st()).audit.length === n, 'browsing changes nothing'); await go('journals'); ok(await btn('New journal').count() === 0 || await btn('New journal').isDisabled(), 'auditor can’t enter journals') } }
})
ok(!errs.length, 'no script errors ' + [...new Set(errs)].slice(0, 5).join(' | ')); console.log(`${MINE.join(', ')}: ${fail ? fail + ' failed' : 'all passed'}`); await b.close(); process.exit(fail ? 1 : 0)
