/** Dimensions: time, entities, currencies, accounts. All company data is fictional demonstration data. */

export const N = 36 // Jan 2025 – Dec 2027
export const LAST_ACTUAL = 22 // Nov 2026: adjustments still open
export const COMPANY = 'Halvern Group'
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const yearOf = (m: number) => 2025 + Math.floor(m / 12)
export const monthLabel = (m: number) => `${MON[m % 12]} ${yearOf(m)}`
export const monthShort = (m: number) => `${MON[m % 12]}-${String(yearOf(m)).slice(2)}`
export const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i)
export const yearMonths = (y: number) => range((y - 2025) * 12, (y - 2025) * 12 + 11)

export type Basis = 'MTD' | 'QTD' | 'YTD' | 'FY'
export const BASES: { id: Basis; label: string }[] = [
  { id: 'MTD', label: 'Month' }, { id: 'QTD', label: 'Quarter to date' },
  { id: 'YTD', label: 'Year to date' }, { id: 'FY', label: 'Full year' },
]
export function basisMonths(b: Basis, p: number): number[] {
  const y0 = p - (p % 12)
  if (b === 'MTD') return [p]
  if (b === 'QTD') return range(p - (p % 3), p)
  if (b === 'YTD') return range(y0, p)
  return range(y0, y0 + 11)
}
export function basisLabel(b: Basis, p: number): string {
  if (b === 'MTD') return monthLabel(p)
  if (b === 'QTD') return `Q${Math.floor((p % 12) / 3) + 1} ${yearOf(p)} to ${MON[p % 12]}`
  if (b === 'YTD') return `YTD ${monthLabel(p)}`
  return `FY ${yearOf(p)}`
}

export type Ccy = 'USD' | 'CAD' | 'GBP' | 'EUR' | 'JPY' | 'SGD' | 'BRL'
export const CCYS: Ccy[] = ['USD', 'CAD', 'GBP', 'EUR', 'JPY', 'SGD', 'BRL']
export const REPORT_CCYS: Ccy[] = ['USD', 'EUR', 'GBP']
export const SYMBOL: Record<Ccy, string> = { USD: '$', CAD: 'C$', GBP: '£', EUR: '€', JPY: '¥', SGD: 'S$', BRL: 'R$' }

export type Region = 'NA' | 'EMEA' | 'APAC' | 'LATAM'
export const REGIONS: { id: Region; name: string }[] = [
  { id: 'NA', name: 'North America' }, { id: 'EMEA', name: 'EMEA' },
  { id: 'APAC', name: 'Asia Pacific' }, { id: 'LATAM', name: 'Latin America' },
]
export interface Entity { id: string; name: string; legal: string; ccy: Ccy; region: Region; iso: string }
export const ENTITIES: Entity[] = [
  { id: 'US', name: 'United States', legal: 'Halvern Inc.', ccy: 'USD', region: 'NA', iso: '1000' },
  { id: 'CA', name: 'Canada', legal: 'Halvern Canada ULC', ccy: 'CAD', region: 'NA', iso: '1100' },
  { id: 'UK', name: 'United Kingdom', legal: 'Halvern UK Ltd', ccy: 'GBP', region: 'EMEA', iso: '2000' },
  { id: 'DE', name: 'Germany', legal: 'Halvern Deutschland GmbH', ccy: 'EUR', region: 'EMEA', iso: '2100' },
  { id: 'FR', name: 'France', legal: 'Halvern France SAS', ccy: 'EUR', region: 'EMEA', iso: '2200' },
  { id: 'JP', name: 'Japan', legal: 'Halvern Japan KK', ccy: 'JPY', region: 'APAC', iso: '3000' },
  { id: 'SG', name: 'Singapore', legal: 'Halvern Asia Pte Ltd', ccy: 'SGD', region: 'APAC', iso: '3100' },
  { id: 'BR', name: 'Brazil', legal: 'Halvern Brasil Ltda', ccy: 'BRL', region: 'LATAM', iso: '4000' },
]
export const entity = (id: string) => ENTITIES.find(e => e.id === id)!
/** A selection is 'GROUP', a region id or an entity id. */
export function selEntities(sel: string, scope: string[] = ENTITIES.map(e => e.id)): string[] {
  return ENTITIES.filter(e => (sel === 'GROUP' || e.region === sel || e.id === sel) && scope.includes(e.id)).map(e => e.id)
}
export function selName(sel: string): string {
  return sel === 'GROUP' ? COMPANY : REGIONS.find(r => r.id === sel)?.name ?? entity(sel)?.name ?? sel
}

export type Stmt = 'IS' | 'BS' | 'CF'
export interface Acct {
  id: string; code?: string; name: string; stmt: Stmt; parent?: string
  /** 1: higher is favourable, -1: lower is favourable, 0: neutral */
  sign: 1 | -1 | 0
  /** Planned directly (as opposed to derived by the engine) */
  input?: boolean
  total?: boolean; stock?: boolean; variable?: boolean
  /** Components of a calculated line, with the sign they enter with */
  of?: [string, 1 | -1][]
}
const A: Acct[] = []
const add = (stmt: Stmt, id: string, name: string, sign: 1 | -1 | 0, o: Partial<Acct> = {}) => A.push({ id, name, stmt, sign, ...(stmt === 'BS' ? { stock: true } : {}), ...o })

add('IS', 'REV', 'Revenue', 1, { of: [['R_PROD', 1], ['R_SERV', 1], ['R_LIC', 1]], total: true })
add('IS', 'R_PROD', 'Product sales', 1, { code: '4010', parent: 'REV', input: true })
add('IS', 'R_SERV', 'Service contracts', 1, { code: '4020', parent: 'REV', input: true })
add('IS', 'R_LIC', 'Software and licences', 1, { code: '4030', parent: 'REV', input: true })
add('IS', 'COGS', 'Cost of sales', -1, { of: [['C_MAT', 1], ['C_LAB', 1], ['C_LOG', 1]] })
add('IS', 'C_MAT', 'Materials', -1, { code: '5010', parent: 'COGS', input: true, variable: true })
add('IS', 'C_LAB', 'Direct labour', -1, { code: '5020', parent: 'COGS', input: true, variable: true })
add('IS', 'C_LOG', 'Freight and logistics', -1, { code: '5030', parent: 'COGS', input: true, variable: true })
add('IS', 'GP', 'Gross profit', 1, { of: [['REV', 1], ['COGS', -1]], total: true })
add('IS', 'OPEX', 'Operating expenses', -1, { of: [['SM', 1], ['RD', 1], ['GA', 1]] })
add('IS', 'SM', 'Sales and marketing', -1, { parent: 'OPEX', of: [['SM_PER', 1], ['SM_PRG', 1]] })
add('IS', 'SM_PER', 'Sales personnel', -1, { code: '6110', parent: 'SM', input: true })
add('IS', 'SM_PRG', 'Marketing programmes', -1, { code: '6120', parent: 'SM', input: true })
add('IS', 'RD', 'Research and development', -1, { parent: 'OPEX', of: [['RD_PER', 1], ['RD_EXT', 1]] })
add('IS', 'RD_PER', 'Engineering personnel', -1, { code: '6210', parent: 'RD', input: true })
add('IS', 'RD_EXT', 'External development', -1, { code: '6220', parent: 'RD', input: true })
add('IS', 'GA', 'General and administrative', -1, { parent: 'OPEX', of: [['GA_PER', 1], ['GA_PRO', 1], ['GA_IT', 1], ['GA_FAC', 1]] })
add('IS', 'GA_PER', 'Administrative personnel', -1, { code: '6310', parent: 'GA', input: true })
add('IS', 'GA_PRO', 'Professional fees', -1, { code: '6320', parent: 'GA', input: true })
add('IS', 'GA_IT', 'IT and systems', -1, { code: '6330', parent: 'GA', input: true })
add('IS', 'GA_FAC', 'Facilities', -1, { code: '6340', parent: 'GA', input: true })
add('IS', 'EBITDA', 'EBITDA', 1, { of: [['GP', 1], ['OPEX', -1]], total: true })
add('IS', 'DA', 'Depreciation and amortisation', -1, { of: [['DEP', 1], ['AMO', 1]] })
add('IS', 'DEP', 'Depreciation', -1, { code: '7010', parent: 'DA', input: true })
add('IS', 'AMO', 'Amortisation', -1, { code: '7020', parent: 'DA', input: true })
add('IS', 'EBIT', 'Operating profit', 1, { of: [['EBITDA', 1], ['DA', -1]], total: true })
add('IS', 'FIN', 'Net finance costs', -1, { of: [['INT_EXP', 1], ['INT_INC', -1]] })
add('IS', 'INT_EXP', 'Interest expense', -1, { code: '8010', parent: 'FIN' })
add('IS', 'INT_INC', 'Interest income', 1, { code: '8020', parent: 'FIN' })
add('IS', 'PBT', 'Profit before tax', 1, { of: [['EBIT', 1], ['FIN', -1]], total: true })
add('IS', 'TAX', 'Income tax', -1, { code: '9010' })
add('IS', 'NI', 'Net income', 1, { of: [['PBT', 1], ['TAX', -1]], total: true })

add('BS', 'CA', 'Current assets', 0, { of: [['CASH', 1], ['AR', 1], ['INV', 1], ['PRE', 1]] })
add('BS', 'CASH', 'Cash and equivalents', 1, { code: '1010', parent: 'CA' })
add('BS', 'AR', 'Trade receivables', -1, { code: '1110', parent: 'CA' })
add('BS', 'INV', 'Inventories', -1, { code: '1210', parent: 'CA' })
add('BS', 'PRE', 'Prepaid expenses', 0, { code: '1310', parent: 'CA' })
add('BS', 'NCA', 'Non-current assets', 0, { of: [['PPE', 1], ['INTG', 1], ['GW', 1]] })
add('BS', 'PPE', 'Property, plant and equipment', 0, { code: '1510', parent: 'NCA' })
add('BS', 'INTG', 'Intangible assets', 0, { code: '1610', parent: 'NCA' })
add('BS', 'GW', 'Goodwill', 0, { code: '1620', parent: 'NCA' })
add('BS', 'TA', 'Total assets', 0, { of: [['CA', 1], ['NCA', 1]], total: true })
add('BS', 'CL', 'Current liabilities', 0, { of: [['AP', 1], ['ACC', 1], ['DEF', 1], ['STD', 1]] })
add('BS', 'AP', 'Trade payables', 0, { code: '2010', parent: 'CL' })
add('BS', 'ACC', 'Accrued liabilities', 0, { code: '2110', parent: 'CL' })
add('BS', 'DEF', 'Deferred revenue', 0, { code: '2210', parent: 'CL' })
add('BS', 'STD', 'Short-term borrowings', -1, { code: '2310', parent: 'CL' })
add('BS', 'NCL', 'Non-current liabilities', 0, { of: [['LTD', 1]] })
add('BS', 'LTD', 'Long-term borrowings', -1, { code: '2510', parent: 'NCL' })
add('BS', 'TL', 'Total liabilities', 0, { of: [['CL', 1], ['NCL', 1]], total: true })
add('BS', 'EQ', 'Shareholders’ equity', 1, { of: [['CAP', 1], ['RE', 1], ['CTA', 1]] })
add('BS', 'CAP', 'Share capital', 0, { code: '3010', parent: 'EQ' })
add('BS', 'RE', 'Retained earnings', 1, { code: '3110', parent: 'EQ' })
add('BS', 'CTA', 'Currency translation reserve', 0, { code: '3210', parent: 'EQ' })
add('BS', 'TLE', 'Total liabilities and equity', 0, { of: [['TL', 1], ['EQ', 1]], total: true })

add('CF', 'CFO', 'Cash from operations', 1, { of: [['X_NI', 1], ['X_DA', 1], ['X_AR', 1], ['X_INV', 1], ['X_PRE', 1], ['X_AP', 1], ['X_ACC', 1], ['X_DEF', 1]], total: true })
add('CF', 'X_NI', 'Net income', 1, { parent: 'CFO' })
add('CF', 'X_DA', 'Depreciation and amortisation', 0, { parent: 'CFO' })
add('CF', 'X_AR', 'Change in receivables', 1, { parent: 'CFO' })
add('CF', 'X_INV', 'Change in inventories', 1, { parent: 'CFO' })
add('CF', 'X_PRE', 'Change in prepaid expenses', 1, { parent: 'CFO' })
add('CF', 'X_AP', 'Change in payables', 1, { parent: 'CFO' })
add('CF', 'X_ACC', 'Change in accrued liabilities', 1, { parent: 'CFO' })
add('CF', 'X_DEF', 'Change in deferred revenue', 1, { parent: 'CFO' })
add('CF', 'CFI', 'Cash from investing', 1, { of: [['X_CPX', 1], ['X_INTG', 1]], total: true })
add('CF', 'X_CPX', 'Capital expenditure', 1, { parent: 'CFI' })
add('CF', 'X_INTG', 'Capitalised development', 1, { parent: 'CFI' })
add('CF', 'CFF', 'Cash from financing', 1, { of: [['X_DEBT', 1], ['X_EQ', 1], ['X_DIV', 1]], total: true })
add('CF', 'X_DEBT', 'Net borrowings', 0, { parent: 'CFF' })
add('CF', 'X_EQ', 'Share capital issued', 0, { parent: 'CFF' })
add('CF', 'X_DIV', 'Dividends paid', 0, { parent: 'CFF' })
add('CF', 'X_FX', 'Currency effect on cash', 0)
add('CF', 'NETC', 'Net change in cash', 1, { of: [['CFO', 1], ['CFI', 1], ['CFF', 1], ['X_FX', 1]], total: true })
add('CF', 'FCF', 'Free cash flow (memo)', 1, { of: [['CFO', 1], ['CFI', 1]] })

export const ACCOUNTS = A
export const ACCT: Record<string, Acct> = Object.fromEntries(A.map(a => [a.id, a]))
export const INPUTS = A.filter(a => a.input).map(a => a.id)
/** Working-capital balances driven by operating ratios; journals adjust them and carry forward. */
export const JE_BS = ['AR', 'INV', 'PRE', 'AP', 'ACC', 'DEF']
/** Every account a journal may post to. The translation reserve is calculated, so it is excluded. */
export const POSTABLE = A.filter(a => a.code && a.id !== 'CTA').map(a => a.id)
export const isDebitNormal = (id: string) => ACCT[id].stmt === 'BS' ? ['CASH', 'AR', 'INV', 'PRE', 'PPE', 'INTG', 'GW'].includes(id) : ACCT[id].sign === -1
export const byCode = (code: string) => A.find(a => a.code === code)
/** Input leaves beneath any income-statement line, with the sign each contributes. */
export function leavesOf(id: string, s: 1 | -1 = 1): [string, 1 | -1][] {
  const a = ACCT[id]
  if (!a.of) return [[id, s]]
  return a.of.flatMap(([c, cs]) => leavesOf(c, (s * cs) as 1 | -1))
}

export interface Ratio { id: string; name: string; stmt: Stmt; after: string; num: string; den: string }
export const RATIOS: Ratio[] = [
  { id: 'GM%', name: 'Gross margin', stmt: 'IS', after: 'GP', num: 'GP', den: 'REV' },
  { id: 'EBITDA%', name: 'EBITDA margin', stmt: 'IS', after: 'EBITDA', num: 'EBITDA', den: 'REV' },
  { id: 'EBIT%', name: 'Operating margin', stmt: 'IS', after: 'EBIT', num: 'EBIT', den: 'REV' },
  { id: 'NI%', name: 'Net margin', stmt: 'IS', after: 'NI', num: 'NI', den: 'REV' },
]
