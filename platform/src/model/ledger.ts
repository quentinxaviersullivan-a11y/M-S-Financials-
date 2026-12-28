/** Demonstration ledger entries. Each actual balance is split into entries that sum to it exactly. */
import { Ccy, isDebitNormal, entity, ENTITIES, INPUTS, LAST_ACTUAL } from './dims'
import { hash, rnd, seedGrid } from './seed'
import type { Journal } from './engine'

export interface SegValue { code: string; name: string; on: boolean }
const sv = (x: string): SegValue[] => x.split(', ').map(t => ({ code: t.slice(0, t.indexOf(' ')), name: t.slice(t.indexOf(' ') + 1), on: true }))
export const CC = sv('000 None, 110 Commercial, 120 Sales, 130 Marketing, 210 Manufacturing, 220 Supply chain, 230 Field service, 310 Engineering, 320 Digital, 410 Group finance, 420 Corporate, 430 IT, 440 Facilities')
export const PROD = sv('000 None, 100 Drives and motion, 200 Fluid control, 300 Sensing, 400 Service, 500 Platform software')
export const PROJ = sv('0000 None, 0409 Singapore automated warehouse, 0412 Stuttgart line 4 retrofit, 0420 ERP consolidation')

export interface Txn { id: string; date: string; month: number; ent: string; acct: string; ccy: Ccy; doc: string; party: string; desc: string; source: string; cc: string; amount: number }

const CUST = ['Northgate Rail', 'Ostrava Motive', 'Pellworm Energy', 'Castellan Foods', 'Brightwater Utilities', 'Tessaro Aerospace', 'Kinfolk Medical', 'Ardmore Packaging', 'Lumen Grid Services', 'Sable Marine']
const VEND = ['Corvane Metals', 'Duskfield Polymers', 'Irongate Castings', 'Falmouth Electronics', 'Quillon Fasteners', 'Rowanmere Bearings', 'Silverpine Coatings']
const META: Record<string, { src: string; cc: string; who: string[]; d: string[] }> = {
  R_PROD: { src: 'Billing', cc: 'Commercial', who: CUST, d: ['Equipment shipment', 'Spare parts order', 'Framework call-off'] },
  R_SERV: { src: 'Billing', cc: 'Field service', who: CUST, d: ['Maintenance contract', 'Field service visit', 'Service retainer'] },
  R_LIC: { src: 'Billing', cc: 'Digital', who: CUST, d: ['Platform subscription', 'Licence renewal', 'Seat expansion'] },
  C_MAT: { src: 'Payables', cc: 'Manufacturing', who: VEND, d: ['Raw material receipt', 'Component purchase', 'Price variance'] },
  C_LAB: { src: 'Payroll', cc: 'Manufacturing', who: ['Payroll run'], d: ['Production wages', 'Overtime', 'Social charges'] },
  C_LOG: { src: 'Payables', cc: 'Supply chain', who: ['Halden Freight', 'Portside Logistics', 'Averline Cargo'], d: ['Outbound freight', 'Customs and duty', 'Warehouse handling'] },
  SM_PER: { src: 'Payroll', cc: 'Sales', who: ['Payroll run'], d: ['Base salaries', 'Sales commission', 'Social charges'] },
  SM_PRG: { src: 'Payables', cc: 'Marketing', who: ['Fathom Media', 'Kestrel Events', 'Plainsong Agency'], d: ['Trade show', 'Media placement', 'Agency retainer'] },
  RD_PER: { src: 'Payroll', cc: 'Engineering', who: ['Payroll run'], d: ['Base salaries', 'Social charges', 'Contract engineers'] },
  RD_EXT: { src: 'Payables', cc: 'Engineering', who: ['Lindqvar Labs', 'Mercer Prototyping', 'Tolland Testing'], d: ['Prototype build', 'Certification testing', 'Research partnership'] },
  GA_PER: { src: 'Payroll', cc: 'Corporate', who: ['Payroll run'], d: ['Base salaries', 'Social charges', 'Benefits'] },
  GA_PRO: { src: 'Payables', cc: 'Corporate', who: ['Audit provider', 'External counsel', 'Tax adviser'], d: ['Audit fee', 'Legal advice', 'Advisory fee'] },
  GA_IT: { src: 'Payables', cc: 'IT', who: ['Cloud hosting', 'ERP support', 'Network services'], d: ['Hosting charge', 'Software subscription', 'Support contract'] },
  GA_FAC: { src: 'Payables', cc: 'Facilities', who: ['Property lease', 'Utilities', 'Site services'], d: ['Rent', 'Energy', 'Maintenance'] },
  DEP: { src: 'Fixed assets', cc: 'Corporate', who: ['Asset register'], d: ['Plant depreciation', 'Buildings depreciation', 'Equipment depreciation'] },
  AMO: { src: 'Fixed assets', cc: 'Corporate', who: ['Asset register'], d: ['Development amortisation', 'Licence amortisation'] },
}
/** Usual cost centre for an account */
export const defaultCC = (a: string) => (META[a] ? CC.find(x => x.name === META[a].cc)!.code : '000')
const p2 = (n: number) => String(n).padStart(2, '0')
export function cellTxns(ent: string, acct: string, m: number): Txn[] {
  const total = seedGrid('ACT')[ent][acct][m], me = META[acct], k = `${ent}${acct}${m}`
  const n = 3 + Math.floor(rnd('n' + k) * 4), w = Array.from({ length: n }, (_, i) => .35 + rnd(`w${k}${i}`)), ws = w.reduce((a, b) => a + b, 0)
  let left = total
  const y = 2025 + Math.floor(m / 12), mo = m % 12 + 1, last = new Date(y, mo, 0).getDate(), e = entity(ent)
  return w.map((x, i) => {
    const amount = i === n - 1 ? left : Math.round(total * x / ws); left -= amount
    const h = hash(`t${k}${i}`)
    return {
      id: `${k}-${i}`, month: m, ent, acct, ccy: e.ccy, amount, source: me.src, cc: me.cc,
      date: `${y}-${p2(mo)}-${p2(me.src === 'Fixed assets' ? last : 1 + h % last)}`,
      doc: `${me.src.slice(0, 2).toUpperCase()}-${e.iso}-${String(h % 1e6).padStart(6, '0')}`,
      party: me.who[(h >>> 5) % me.who.length], desc: me.d[(h >>> 9) % me.d.length],
    }
  }).sort((a, b) => (a.date < b.date ? -1 : 1))
}
/** Posted adjustments, signed like the account they hit. */
export function journalTxns(js: Journal[], ent?: string, acct?: string, m?: number): Txn[] {
  return js.filter(j => j.status === 'Posted' && (!ent || j.ent === ent) && (m === undefined || j.month === m)).flatMap(j => j.lines.filter(l => !acct || l.acct === acct).map((l, i) => {
    const y = 2025 + Math.floor(j.month / 12), mo = j.month % 12 + 1
    return { id: `${j.id}-${i}`, month: j.month, ent: j.ent, acct: l.acct, ccy: entity(j.ent).ccy, amount: isDebitNormal(l.acct) ? l.dr - l.cr : l.cr - l.dr, source: 'Manual journal', cc: CC.find(x => x.code === l.cc)?.name ?? 'None', date: `${y}-${p2(mo)}-${p2(new Date(y, mo, 0).getDate())}`, doc: j.id, party: '–', desc: j.desc }
  }))
}
let all: Txn[] | null = null
export function allTxns(): Txn[] {
  if (all) return all
  const out: Txn[] = []
  for (let m = LAST_ACTUAL; m >= 0; m--) for (const e of ENTITIES) for (const a of INPUTS) out.push(...cellTxns(e.id, a, m))
  return (all = out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)))
}
