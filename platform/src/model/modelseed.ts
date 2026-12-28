/** Starting model: product revenue, subscriptions and delivery capacity. Assumptions are fictional. */
import { ENTITIES, REGIONS } from './dims'
import { cellKey, Item, LineItem, Model, T0, T1 } from './modeler'
import { rnd } from './seed'

const PRODUCTS: Item[] = [{ id: 'HW', name: 'Hardware' }, { id: 'P1', name: 'Drives and motion', parent: 'HW' }, { id: 'P2', name: 'Fluid control', parent: 'HW' }, { id: 'P3', name: 'Sensing', parent: 'HW' }]
export function seedModel(): Model {
  const L = (id: string, name: string, fmt: LineItem['fmt'], summary: LineItem['summary'], formula?: string, note?: string): LineItem => ({ id, name, fmt, summary, formula, note })
  const cells: Record<string, number> = {}, mix = { P1: .46, P2: .33, P3: .21 }, growth = { P1: .01, P2: -.005, P3: .04 }
  for (const e of ENTITIES) {
    const sh = [mix.P1 + (rnd('mx' + e.id) - .5) * .1, mix.P2], s3 = 1 - Math.round(sh[0] * 100) / 100 - sh[1]
    ;['P1', 'P2', 'P3'].forEach((p, i) => { for (let m = T0; m <= T1; m++) { cells[cellKey('mix', [e.id, p], m)] = +[Math.round(sh[0] * 100) / 100, sh[1], s3][i].toFixed(4); if (m >= 24) { cells[cellKey('vol', [e.id, p], m)] = growth[p as 'P1']; cells[cellKey('prc', [e.id, p], m)] = .012 } } })
    for (let m = T0; m <= T1; m++) {
      cells[cellKey('snew', [e.id], m)] = Math.round(({ US: 46, CA: 9, UK: 12, DE: 8, FR: 6, JP: 10, SG: 15, BR: 5 } as any)[e.id] * (.8 + rnd(`sn${e.id}${m}`) * .4)); cells[cellKey('schurn', [e.id], m)] = .011; cells[cellKey('sarpu', [e.id], m)] = 5200
    }
    cells[cellKey('sopen0', [e.id], '-')] = ({ US: 4450, CA: 150, UK: 910, DE: 620, FR: 345, JP: 350, SG: 610, BR: 85 } as any)[e.id]
    cells[cellKey('cunit', [e.id], '-')] = 14500; cells[cellKey('ccap', [e.id], '-')] = ({ US: 10400, CA: 1150, UK: 2050, DE: 4900, FR: 1850, JP: 2700, SG: 1420, BR: 1700 } as any)[e.id]
  }
  return {
    source: 'BUD27', cells,
    lists: [
      { id: 'ENT', name: 'Entities', system: true, items: [...REGIONS.map(r => ({ id: r.id, name: r.name })), ...ENTITIES.map(e => ({ id: e.id, name: e.name, parent: e.region }))] },
      { id: 'PRD', name: 'Products', items: PRODUCTS },
    ],
    modules: [
      { id: 'M1', name: 'Product revenue', dims: ['ENT', 'PRD'], time: true, note: 'Splits product sales by line, then applies volume and price changes.', lines: [
        L('mix', 'Mix', 'pct', 'none', undefined, 'Share of product sales. Shares add to 100% for each entity.'), L('base', 'Baseline revenue', 'ccy', 'sum', "GL(\"4010\") * Mix"), L('vol', 'Volume change', 'pct', 'none'), L('prc', 'Price change', 'pct', 'none'),
        L('nrev', 'Net revenue', 'ccy', 'sum', "'Baseline revenue' * (1 + 'Volume change') * (1 + 'Price change')"), L('eff', 'Effect of changes', 'ccy', 'sum', "'Net revenue' - 'Baseline revenue'"), L('gr', 'Growth on baseline', 'pct', 'formula', "DIVIDE('Effect of changes', 'Baseline revenue')")] },
      { id: 'M2', name: 'Subscriptions', dims: ['ENT'], time: true, note: 'Customer roll-forward for platform software.', lines: [
        L('sopen', 'Opening customers', 'number', 'none', "IF MONTH() = 1 AND YEAR() = 2026 THEN 'Subscription start'.'Customers at start' ELSE PREVIOUS('Closing customers')"), L('snew', 'New customers', 'number', 'sum'), L('schurn', 'Monthly churn', 'pct', 'none'), L('slost', 'Lost customers', 'number', 'sum', "'Opening customers' * 'Monthly churn'"),
        L('sclose', 'Closing customers', 'number', 'last', "'Opening customers' + 'New customers' - 'Lost customers'"), L('sarpu', 'Monthly price', 'ccy', 'none', undefined, 'US dollars per customer'), L('srev', 'Subscription revenue', 'ccy', 'sum', "('Opening customers' + 'Closing customers') / 2 * 'Monthly price'"), L('sgap', 'Against plan', 'ccy', 'sum', "'Subscription revenue' - GL(\"4030\")")] },
      { id: 'M3', name: 'Subscription start', dims: ['ENT'], time: false, lines: [L('sopen0', 'Customers at start', 'number', 'sum')] },
      { id: 'M4', name: 'Delivery capacity', dims: ['ENT'], time: true, note: 'Units implied by revenue against plant capacity.', lines: [
        L('cun', 'Units needed', 'number', 'sum', "DIVIDE('Product revenue'.'Net revenue', 'Plant settings'.'Average unit price')"), L('cav', 'Units available', 'number', 'sum', "'Plant settings'.'Monthly capacity'"), L('cut', 'Utilisation', 'pct', 'formula', "DIVIDE('Units needed', 'Units available')"), L('csh', 'Shortfall', 'number', 'sum', "MAX(0, 'Units needed' - 'Units available')")] },
      { id: 'M5', name: 'Plant settings', dims: ['ENT'], time: false, lines: [L('cunit', 'Average unit price', 'ccy', 'avg'), L('ccap', 'Monthly capacity', 'number', 'sum')] },
    ],
    links: [{ id: 'k1', mod: 'M1', line: 'nrev', acct: 'R_PROD', ent: 'ENT' }, { id: 'k2', mod: 'M2', line: 'srev', acct: 'R_LIC', ent: 'ENT' }],
  }
}
