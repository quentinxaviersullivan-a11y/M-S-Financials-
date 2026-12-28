/** Customer records. Every company and person is fictional. Amounts are US dollars. */
import { hash, rnd } from './seed'

export interface Stage { id: string; name: string; prob: number; cat: Forecast; closed?: 'won' | 'lost' }
export type Forecast = 'Pipeline' | 'Best case' | 'Commit' | 'Closed' | 'Omitted'
export const FCATS: Forecast[] = ['Closed', 'Commit', 'Best case', 'Pipeline']
export const REPS = [{ id: 'nadia', name: 'Nadia Farouk', quota: 21e6 }, { id: 'owen', name: 'Owen Castellane', quota: 17e6 }, { id: 'mei', name: 'Mei Tanaka', quota: 14e6 }, { id: 'rafael', name: 'Rafael Moura', quota: 9e6 }]
export const repName = (id: string) => REPS.find(r => r.id === id)?.name ?? id
export const LINES: { acct: string; prod: string; name: string }[] = [{ acct: 'R_PROD', prod: 'Drives and motion', name: 'Drives and motion' }, { acct: 'R_PROD', prod: 'Fluid control', name: 'Fluid control' }, { acct: 'R_PROD', prod: 'Sensing', name: 'Sensing' }, { acct: 'R_SERV', prod: 'Service', name: 'Service contract' }, { acct: 'R_LIC', prod: 'Platform software', name: 'Platform software' }]
export interface QLine { item: string; qty: number; price: number; disc: number; term: number }
export interface Activity { id: string; at: string; by: string; kind: 'Call' | 'Email' | 'Meeting' | 'Note' | 'Change'; text: string }
export type Custom = Record<string, string>
export interface Opp { id: string; name: string; acc: string; owner: string; stage: string; prob: number; cat: Forecast; close: string; ent: string; lines: QLine[]; next: string; log: Activity[]; contacts: string[]; custom: Custom; created: string; stageAt: string; loss?: string; discountOk?: number }
export interface Account { id: string; name: string; industry: string; ent: string; owner: string; tier: 'Strategic' | 'Key' | 'Standard'; site: string; custom: Custom }
export interface Contact { id: string; acc: string; name: string; title: string; email: string; phone: string }
export interface Lead { id: string; company: string; name: string; title: string; source: string; status: 'New' | 'Working' | 'Qualified' | 'Unqualified' | 'Converted'; score: number; owner: string; ent: string; interest: string; email: string; created: string }
export interface Task { id: string; text: string; due: string; owner: string; opp?: string; acc?: string; done?: string; pri: 'High' | 'Normal' }
export interface FieldDef { id: string; on: 'opp' | 'acc'; name: string; type: 'text' | 'number' | 'pick' | 'date' | 'check'; options?: string[]; required?: string }
export interface VRule { id: string; name: string; stage: string; field: string; op: 'empty' | 'gt' | 'lt'; value: string; msg: string; on: boolean }
export interface Flow { id: string; name: string; when: 'stage' | 'amount' | 'created'; stage?: string; min: number; act: 'task' | 'cat' | 'note'; text: string; days: number; cat?: Forecast; on: boolean; runs: number }
export interface CRM { stages: Stage[]; opps: Opp[]; accounts: Account[]; contacts: Contact[]; leads: Lead[]; tasks: Task[]; fields: FieldDef[]; rules: VRule[]; flows: Flow[]; discountLimit: number }

export const lineTotal = (l: QLine) => l.qty * l.price * (1 - l.disc / 100)
export const amount = (o: Opp) => o.lines.reduce((t, l) => t + lineTotal(l), 0)
export const listAmount = (o: Opp) => o.lines.reduce((t, l) => t + l.qty * l.price, 0)
export const discount = (o: Opp) => { const x = listAmount(o); return x ? (1 - amount(o) / x) * 100 : 0 }
export const lineAcct = (l: QLine) => LINES.find(x => x.name === l.item)?.acct ?? 'R_PROD'
export const monthOf = (iso: string) => (+iso.slice(0, 4) - 2025) * 12 + +iso.slice(5, 7) - 1
/** Revenue by account and month. Equipment is recognised on shipment two months after close; contracts evenly over their term. */
export function schedule(o: Opp): Record<string, number> {
  const out: Record<string, number> = {}, m0 = monthOf(o.close), put = (a: string, m: number, v: number) => { const k = `${a}|${m}`; out[k] = (out[k] ?? 0) + v }
  for (const l of o.lines) { const a = lineAcct(l), v = lineTotal(l); if (a === 'R_PROD') put(a, m0 + 2, v); else { const n = Math.max(1, l.term); for (let i = 1; i <= n; i++) put(a, m0 + i, v / n) } }
  return out
}
export function broken(c: CRM, o: Opp, stage: string): string[] {
  const order = (s: string) => c.stages.findIndex(x => x.id === s), to = c.stages[order(stage)], out: string[] = []
  const get = (f: string): string => (f === 'amount' ? String(amount(o)) : f === 'discount' ? String(discount(o)) : f === 'next' ? o.next : f === 'contacts' ? (o.contacts.length ? String(o.contacts.length) : '') : f === 'loss' ? o.loss ?? '' : o.custom[f] ?? '')
  for (const r of c.rules) {
    const rs = c.stages.find(x => x.id === r.stage)
    if (!r.on || !rs || !(r.stage === stage || (!rs.closed && to.closed !== 'lost' && order(stage) >= order(r.stage)))) continue
    const v = get(r.field), n = parseFloat(v)
    if (r.op === 'empty' ? !v.trim() : r.op === 'gt' ? n > +r.value : n < +r.value) out.push(r.msg)
  }
  for (const f of c.fields) if (f.on === 'opp' && f.required && !to.closed && order(stage) >= order(f.required) && !(o.custom[f.id] ?? '').trim()) out.push(`Fill in ${f.name}.`)
  if (to.closed === 'won' && discount(o) > c.discountLimit + .001 && (o.discountOk ?? 0) < discount(o) - .001) out.push(`A discount of ${discount(o).toFixed(1)}% needs approval before the deal closes.`)
  return out
}
export const oppFields: [string, string][] = [['next', 'Next step'], ['amount', 'Amount'], ['discount', 'Discount %'], ['contacts', 'Contacts'], ['loss', 'Reason lost']]

export function seedCRM(): CRM {
  const stages: Stage[] = [{ id: 'pros', name: 'Prospecting', prob: 10, cat: 'Pipeline' }, { id: 'qual', name: 'Qualification', prob: 25, cat: 'Pipeline' }, { id: 'prop', name: 'Proposal', prob: 50, cat: 'Best case' }, { id: 'nego', name: 'Negotiation', prob: 75, cat: 'Commit' }, { id: 'won', name: 'Closed won', prob: 100, cat: 'Closed', closed: 'won' }, { id: 'lost', name: 'Closed lost', prob: 0, cat: 'Omitted', closed: 'lost' }]
  const A: [string, string, string, string, Account['tier']][] = [['Northgate Rail', 'Transport', 'UK', 'owen', 'Strategic'], ['Ostrava Motive', 'Automotive', 'DE', 'owen', 'Strategic'], ['Pellworm Energy', 'Energy', 'DE', 'owen', 'Key'], ['Castellan Foods', 'Food', 'US', 'nadia', 'Key'], ['Brightwater Utilities', 'Utilities', 'US', 'nadia', 'Strategic'], ['Tessaro Aerospace', 'Aerospace', 'FR', 'owen', 'Key'], ['Kinfolk Medical', 'Healthcare', 'US', 'nadia', 'Key'], ['Ardmore Packaging', 'Packaging', 'CA', 'nadia', 'Standard'], ['Lumen Grid Services', 'Utilities', 'SG', 'mei', 'Strategic'], ['Sable Marine', 'Marine', 'JP', 'mei', 'Key'], ['Verdemar Mining', 'Mining', 'BR', 'rafael', 'Key'], ['Kitahara Robotics', 'Automation', 'JP', 'mei', 'Standard']]
  const accounts: Account[] = A.map(([name, industry, ent, owner, tier], i) => ({ id: `a${i + 1}`, name, industry, ent, owner, tier, site: name.toLowerCase().replace(/ /g, '') + '.example', custom: { credit: ['A', 'B', 'A', 'C'][i % 4] } }))
  const F = ['Ingrid', 'Tomas', 'Leila', 'Marek', 'Sofia', 'Kenji', 'Amara', 'Lucas', 'Hana', 'Piotr', 'Renata', 'Julian'], S = ['Halloran', 'Vesely', 'Brandt', 'Okafor', 'Lindgren', 'Moreau', 'Sato', 'Teixeira', 'Novak', 'Whitcombe', 'Ferreira', 'Aldous'], TT = ['Chief Procurement Officer', 'Plant Director', 'Head of Operations', 'Finance Director']
  const contacts: Contact[] = accounts.flatMap((a, i) => [0, 1].map(k => { const n = `${F[(i * 2 + k) % 12]} ${S[(i * 5 + k * 3) % 12]}`; return { id: `c${i * 2 + k + 1}`, acc: a.id, name: n, title: TT[(i + k) % 4], email: `${n.toLowerCase().replace(' ', '.')}@${a.site}`, phone: `+00 555 01${String(i * 2 + k + 10)}` } }))
  const O: [string, number, string, string, [string, number, number, number, number][], string][] = [
    ['Rolling stock drive upgrade', 1, 'nego', '2027-01-22', [['Drives and motion', 320, 14800, 8, 0], ['Service contract', 1, 940000, 0, 24]], 'Contract redlines back from legal'], ['Press line motion package', 2, 'prop', '2027-02-18', [['Drives and motion', 410, 15200, 12, 0]], 'Technical review at the plant'], ['Turbine sensing retrofit', 3, 'qual', '2027-04-09', [['Sensing', 900, 3100, 5, 0], ['Platform software', 1, 620000, 0, 12]], 'Confirm budget holder'],
    ['Filling line fluid control', 4, 'nego', '2027-01-15', [['Fluid control', 260, 11900, 6, 0]], 'Agree delivery slots'], ['Grid monitoring platform', 5, 'prop', '2027-03-12', [['Platform software', 1, 3900000, 10, 36], ['Sensing', 1400, 2900, 10, 0]], 'Security questionnaire'], ['Cabin actuation programme', 6, 'pros', '2027-06-25', [['Drives and motion', 520, 16100, 0, 0]], 'First workshop'],
    ['Sterile pump rollout', 7, 'prop', '2027-02-26', [['Fluid control', 190, 13400, 18, 0], ['Service contract', 1, 510000, 0, 12]], 'Discount approval for the proposal'], ['Conveyor service renewal', 8, 'nego', '2027-01-08', [['Service contract', 1, 780000, 4, 12]], 'Signature'], ['Substation analytics', 9, 'nego', '2027-01-29', [['Platform software', 1, 5200000, 9, 36]], 'Board paper submitted'],
    ['Vessel control refresh', 10, 'qual', '2027-05-14', [['Drives and motion', 180, 17200, 0, 0]], 'Site survey'], ['Slurry pump framework', 11, 'prop', '2027-03-30', [['Fluid control', 340, 9800, 14, 0]], 'Credit check with finance'], ['Robotics cell licences', 12, 'qual', '2027-04-22', [['Platform software', 1, 1150000, 0, 24]], 'Demo to engineering'],
    ['Depot sensing pilot', 1, 'pros', '2027-07-16', [['Sensing', 240, 3300, 0, 0]], 'Find a sponsor'], ['Battery hall drives', 2, 'won', '2026-12-11', [['Drives and motion', 290, 14900, 7, 0]], 'Handover to delivery'], ['Water network software', 5, 'won', '2026-11-26', [['Platform software', 1, 2700000, 5, 24]], 'Onboarding'], ['Wind farm service', 3, 'lost', '2026-11-19', [['Service contract', 1, 1300000, 3, 24]], ''], ['Smart port platform', 9, 'won', '2026-12-17', [['Platform software', 1, 1900000, 6, 24], ['Service contract', 1, 420000, 0, 24]], 'Kick-off in January'], ['Hydraulic press spares', 2, 'pros', '2027-05-28', [['Fluid control', 130, 8700, 0, 0]], 'Scope with maintenance team'],
  ]
  const opps: Opp[] = O.map(([name, ai, st, close, ls, next], i) => { const a = accounts[ai - 1], s = stages.find(x => x.id === st)!; return { id: `o${i + 1}`, name, acc: a.id, owner: a.owner, stage: st, prob: s.prob, cat: s.cat, close, ent: a.ent, next, contacts: [`c${ai * 2 - 1}`], custom: { comp: ['Voltaren Drives', 'Incumbent', 'None known'][i % 3], po: '' }, loss: st === 'lost' ? 'Price' : undefined, created: `2026-0${4 + i % 6}-1${i % 9}`, stageAt: `2026-1${1 + i % 2}-${String(3 + hash(name) % 22).padStart(2, '0')}`, lines: ls.map(([item, qty, price, disc, term]) => ({ item, qty, price, disc, term })), log: [{ id: `l${i}a`, at: `2026-12-${String(4 + i % 18).padStart(2, '0')}T10:${10 + i}:00Z`, by: a.owner, kind: (['Call', 'Meeting', 'Email'] as const)[i % 3], text: ['Walked through commercial terms.', 'Met the plant team and agreed scope.', 'Sent the revised proposal.'][i % 3] }] } })
  const L: [string, string, string, string, string, string][] = [['Marlowe Ceramics', 'Edith Garron', 'Works Manager', 'Trade show', 'UK', 'Sensing'], ['Solvane Chemicals', 'Hugo Pereira', 'Process Engineer', 'Website', 'BR', 'Fluid control'], ['Tarn Logistics', 'Bea Holloway', 'Operations Director', 'Referral', 'US', 'Platform software'], ['Isuzawa Foods', 'Rin Kobayashi', 'Plant Manager', 'Partner', 'JP', 'Drives and motion'], ['Copperline Transit', 'Dev Anand', 'Head of Fleet', 'Website', 'CA', 'Service contract'], ['Blackfen Water', 'Moira Tait', 'Asset Manager', 'Trade show', 'UK', 'Platform software'], ['Orsay Dynamics', 'Colette Faure', 'Buyer', 'Email campaign', 'FR', 'Drives and motion']]
  const own: Record<string, string> = { UK: 'owen', FR: 'owen', DE: 'owen', US: 'nadia', CA: 'nadia', JP: 'mei', SG: 'mei', BR: 'rafael' }
  return {
    stages, accounts, contacts, opps, discountLimit: 15,
    leads: L.map(([company, name, title, source, ent, interest], i) => ({ id: `d${i + 1}`, company, name, title, source, ent, interest, owner: own[ent], status: (['New', 'Working', 'Qualified'] as const)[i % 3], score: 35 + Math.floor(rnd(company) * 60), email: `${name.toLowerCase().replace(' ', '.')}@${company.toLowerCase().replace(' ', '')}.example`, created: `2026-12-${String(3 + i * 3).padStart(2, '0')}` })),
    tasks: [{ id: 'k1', text: 'Send final contract to Northgate legal', due: '2027-01-05', owner: 'owen', opp: 'o1', pri: 'High' }, { id: 'k2', text: 'Confirm December delivery slots', due: '2026-12-22', owner: 'nadia', opp: 'o4', pri: 'High' }, { id: 'k3', text: 'Prepare security questionnaire', due: '2027-01-12', owner: 'nadia', opp: 'o5', pri: 'Normal' }, { id: 'k4', text: 'Book site survey in Yokohama', due: '2027-01-19', owner: 'mei', opp: 'o10', pri: 'Normal' }, { id: 'k5', text: 'Quarterly account review', due: '2027-01-14', owner: 'mei', acc: 'a9', pri: 'Normal' }],
    fields: [{ id: 'comp', on: 'opp', name: 'Main competitor', type: 'text' }, { id: 'po', on: 'opp', name: 'Purchase order', type: 'text' }, { id: 'credit', on: 'acc', name: 'Credit grade', type: 'pick', options: ['A', 'B', 'C', 'D'] }],
    rules: [{ id: 'v1', name: 'Next step before proposal', stage: 'prop', field: 'next', op: 'empty', value: '', msg: 'Add a next step before moving to Proposal.', on: true }, { id: 'v2', name: 'Reason lost', stage: 'lost', field: 'loss', op: 'empty', value: '', msg: 'Record why the deal was lost.', on: true }, { id: 'v3', name: 'Purchase order to close', stage: 'won', field: 'po', op: 'empty', value: '', msg: 'Enter the purchase order number before closing as won.', on: true }],
    flows: [{ id: 'f1', name: 'Handover after a win', when: 'stage', stage: 'won', min: 0, act: 'task', text: 'Hand over to delivery and finance', days: 3, on: true, runs: 3 }, { id: 'f2', name: 'Large deal review', when: 'amount', min: 5e6, act: 'task', text: 'Review pricing with FP&A', days: 5, on: true, runs: 2 }],
  }
}
