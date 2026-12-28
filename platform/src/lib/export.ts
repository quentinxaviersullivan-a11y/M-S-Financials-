/** CSV and native .xlsx output, without a spreadsheet dependency. */
export type Cell = string | number | null
export type Fmt = 'n0' | 'n1' | 'pct' | 'text'
export interface Sheet { name: string; title?: string[]; head: string[]; rows: Cell[][]; fmt?: Fmt[]; bold?: number[]; indent?: number[]; rowFmt?: Record<number, Fmt> }

const clean = (v: Cell) => (typeof v === 'number' && !Number.isFinite(v) ? null : v)
export function csv(s: Sheet): string {
  const q = (v: Cell) => {
    v = clean(v); if (v === null) return ''
    if (typeof v === 'number') return String(+v.toFixed(6))
    // text beginning with a formula character would execute when opened in a spreadsheet
    const t = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  return '\ufeff' + [...(s.title ?? []).map(t => [t]), s.head, ...s.rows].map(r => r.map(q).join(',')).join('\r\n')
}

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const colName = (i: number): string => (i < 26 ? '' : colName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + i % 26)
const FM: Fmt[] = ['text', 'n0', 'n1', 'pct']
export function xlsx(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const files: Record<string, string> = {}
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006'
  const used = new Set<string>()
  const names = sheets.map(s => { const b = s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28); let n = b, i = 2; while (used.has(n.toLowerCase())) n = `${b} ${i++}`; used.add(n.toLowerCase()); return n })
  files['[Content_Types].xml'] = `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`
  files['_rels/.rels'] = `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`
  files['xl/workbook.xml'] = `${X}<workbook xmlns="${NS}" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`
  files['xl/_rels/workbook.xml.rels'] = `${X}<Relationships xmlns="${P}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`
  // styles: 0-3 regular by format, 4-7 bold, 8 title, 9 header, 10+ indented text
  const xf = (n: number, font: number, extra = '') => `<xf numFmtId="${n}" fontId="${font}" fillId="${extra === 'h' ? 2 : 0}" borderId="${extra === 'h' ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${/^\d$/.test(extra) ? ` applyAlignment="1"><alignment indent="${extra}"/></xf>` : '/>'}`
  files['xl/styles.xml'] = `${X}<styleSheet xmlns="${NS}"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0_);\\(#,##0\\);&quot;–&quot;_)"/><numFmt numFmtId="165" formatCode="#,##0.0_);\\(#,##0.0\\);&quot;–&quot;_)"/><numFmt numFmtId="166" formatCode="0.0%_);\\(0.0%\\);&quot;–&quot;_)"/></numFmts><fonts count="3"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="13"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EDF2"/></patternFill></fill></fills><borders count="2"><border/><border><left/><right/><top/><bottom style="thin"><color rgb="FF8794A3"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="13">${[0, 164, 165, 166].map(n => xf(n, 0)).join('')}${[0, 164, 165, 166].map(n => xf(n, 1)).join('')}${xf(0, 2)}${xf(0, 1, 'h')}${xf(0, 0, '1')}${xf(0, 0, '2')}${xf(0, 0, '3')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  sheets.forEach((s, si) => {
    const out: string[] = []; let r = 0
    const cell = (c: number, v: Cell, st: number) => { v = clean(v); const ref = `${colName(c)}${r}`; return v === null ? `<c r="${ref}" s="${st}"/>` : typeof v === 'number' ? `<c r="${ref}" s="${st}"><v>${v}</v></c>` : `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>` }
    const row = (cs: string[]) => out.push(`<row r="${r}">${cs.join('')}</row>`)
    ;(s.title ?? []).forEach((t, i) => { r++; row([cell(0, t, i ? 0 : 8)]) })
    r++; row(s.head.map((h, c) => cell(c, h, 9))); const freeze = r
    s.rows.forEach((d, ri) => {
      r++; const b = s.bold?.includes(ri) ? 4 : 0
      row(d.map((v, c) => { const f = typeof v === 'number' ? s.rowFmt?.[ri] ?? s.fmt?.[c] ?? 'n1' : 'text'; const ind = Math.min(3, s.indent?.[ri] ?? 0); return cell(c, v, c === 0 && ind && !b ? 9 + ind : b + FM.indexOf(f)) }))
    })
    const w = s.head.map((h, c) => Math.min(46, Math.max(11, h.length + 2, ...s.rows.slice(0, 200).map(x => (typeof x[c] === 'string' ? (x[c] as string).length + 2 : 0)))))
    files[`xl/worksheets/sheet${si + 1}.xml`] = `${X}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="1" ySplit="${freeze}" topLeftCell="B${freeze + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols><sheetData>${out.join('')}</sheetData></worksheet>`
  })
  return zip(files)
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
const crc = (b: Uint8Array) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 }
function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const te = new TextEncoder(), parts: Uint8Array[] = [], dir: Uint8Array[] = []; let off = 0
  for (const [name, txt] of Object.entries(files)) {
    const n = te.encode(name), d = te.encode(txt), c = crc(d)
    const h = new DataView(new ArrayBuffer(30)), e = new DataView(new ArrayBuffer(46))
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(12, 0x21, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true)
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(14, 0x21, true); e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true); e.setUint16(28, n.length, true); e.setUint32(42, off, true)
    parts.push(new Uint8Array(h.buffer), n, d); dir.push(new Uint8Array(e.buffer), n); off += 30 + n.length + d.length
  }
  const dl = dir.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22)), k = Object.keys(files).length
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, k, true); end.setUint16(10, k, true); end.setUint32(12, dl, true); end.setUint32(16, off, true)
  const all = [...parts, ...dir, new Uint8Array(end.buffer)], out = new Uint8Array(off + dl + 22); let o = 0
  for (const a of all) { out.set(a, o); o += a.length }
  return out
}

/** Saves a file. Inside a hosted Claude page the browser blocks downloads, so its own channel is used. */
export async function saveFile(name: string, data: string | Uint8Array<ArrayBuffer>, type: string): Promise<boolean> {
  const blob = new Blob([data], { type }), host = (window as any).claude
  if (host?.use) {
    try { const d = await host.use('downloads'); if (d?.save) { await d.save({ filename: name, data: blob }); return true } } catch { return false }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return true
}
