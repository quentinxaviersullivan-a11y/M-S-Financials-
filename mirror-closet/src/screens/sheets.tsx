import { useEffect, useState, type FormEvent } from 'react';
import { addCandidate, addItem, putOn, removeItem, removeLayer, toWash, updateItem, washed, type Draft } from '../domain/actions';
import { lastWorn } from '../domain/dates';
import { colorName, pair, slotOf, wearing } from '../domain/matching';
import { DRESS_NAME, SLOT_NAME, TYPES, type Dress, type GarmentType, type Item, type Slot } from '../domain/types';
import { change, current, useCloset } from '../store';
import { Garment, Live } from '../ui/Figure';
import { Icon } from '../ui/icons';
import { Segmented, costPerWear, money } from '../ui/parts';
import { readPhoto } from '../ui/photo';
import { Sheet, useSheet, type SheetName } from '../ui/Sheet';

type Close = { onClose: () => void };

/* ---- choose a piece for a slot ---- */

function PickSheet({ slot, onClose }: { slot: Slot } & Close) {
  const s = useCloset();
  const open = useSheet();
  const rest = wearing(s).filter((p) => slotOf(p) !== slot);
  const all = s.items.filter((i) => slotOf(i) === slot);
  const fits = all.filter((i) => !i.wash && rest.every((p) => pair(p, i)));
  const other = all.filter((i) => !i.wash && !fits.includes(i));
  const wash = all.filter((i) => i.wash);
  return (
    <Sheet title={SLOT_NAME[slot]} onClose={onClose}>
      {(close) => {
        const group = (title: string, items: Item[], dim = false) =>
          items.length > 0 && (
            <section key={title}>
              <h3>{title}</h3>
              <ul className="grid three">
                {items.map((i) => (
                  <li key={i.id}>
                    <button className={dim ? 'tile dim' : 'tile'} disabled={dim} aria-pressed={s.outfit[slot] === i.id}
                      onClick={() => { change((c) => putOn(c, i)); close(); }}>
                      <span className="pic"><Garment piece={i} />{s.outfit[slot] === i.id && <span className="tick"><Icon name="check" size={14} /></span>}</span>
                      <strong>{i.name}</strong>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        return (
          <>
            {slot === 'outer' && s.outfit.outer && (
              <button className="secondary wide" onClick={() => { change(removeLayer); close(); }}>No layer</button>
            )}
            {group('Goes with this outfit', fits)}
            {group('Needs other changes', other)}
            {group('In the wash', wash, true)}
            {!all.length && <button className="primary wide" onClick={() => open({ kind: 'form', mode: 'add' })}>Add a piece</button>}
          </>
        );
      }}
    </Sheet>
  );
}

/* ---- one piece ---- */

function PieceSheet({ id, onClose }: { id: string } & Close) {
  const s = useCloset();
  const open = useSheet();
  const i = s.items.find((x) => x.id === id);
  useEffect(() => { if (!i) onClose(); }, [i, onClose]);
  if (!i) return null;
  return (
    <Sheet title={i.name} hideTitle onClose={onClose}>
      {(close) => (
        <div className="detail">
          <div className="pic big">{i.photo ? <Garment piece={i} /> : <Live solo pieces={[i]} label={i.name} />}</div>
          <h2>{i.name}</h2>
          <p className="soft">{DRESS_NAME[i.dress]} · {i.wash ? 'In the wash' : lastWorn(i.last)}</p>
          <dl className="stats">
            <div><dd>{i.wears}</dd><dt>{i.wears === 1 ? 'Wear' : 'Wears'}</dt></div>
            {i.price > 0 && <div><dd>{costPerWear(i.price, i.wears)}</dd><dt>Per wear</dt></div>}
            {i.price > 0 && <div><dd>{money(i.price)}</dd><dt>Paid</dt></div>}
          </dl>
          {i.wash ? (
            <button className="primary wide" onClick={() => { change((c) => washed(c, id), `${i.name} is back in the closet`); close(); }}>It’s clean</button>
          ) : (
            <button className="primary wide" onClick={() => { change((c) => putOn(c, i)); close(); location.hash = 'today'; }}>Put on</button>
          )}
          <div className="actions">
            {!i.wash && <button className="secondary" onClick={() => { change((c) => toWash(c, id), `${i.name} is in the wash`); close(); }}>Send to wash</button>}
            <button className="secondary" onClick={() => open({ kind: 'form', mode: 'edit', id })}>Edit</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/* ---- add, check or edit ---- */

const DRAFT = 'mirror-closet-draft';
interface FormState { name: string; type: GarmentType; color: string; dress: Dress; price: string; photo: string }
const blank: FormState = { name: '', type: 'tee', color: '#5b6040', dress: 1, price: '', photo: '' };

/** A form left open by a reload, so nothing typed is lost. */
export function savedForm(): (SheetName & { kind: 'form' }) | null {
  try { return JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null')?.sheet ?? null; } catch { return null; }
}
const clearForm = () => { try { sessionStorage.removeItem(DRAFT); } catch { /* storage is blocked */ } };

const USUAL: Partial<Record<GarmentType, Dress>> = { shirt: 3, polo: 2, knit: 2, blazer: 3, coat: 3, trousers: 3, jeans: 2, loafers: 3, boots: 2, jacket: 2 };
const suggestName = (f: FormState) => `${colorName(f.color)} ${TYPES[f.type][0].toLowerCase()}`;

function FormSheet({ sheet, onClose }: { sheet: SheetName & { kind: 'form' } } & Close) {
  const { mode, id } = sheet;
  const [f, setF] = useState<FormState>(() => {
    try {
      const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null');
      if (d?.sheet.mode === mode && d.sheet.id === id) return d.f;
    } catch { /* start blank */ }
    const i = current().items.find((x) => x.id === id);
    return i ? { name: i.name, type: i.type, color: i.color, dress: i.dress, price: i.price ? String(i.price) : '', photo: i.photo ?? '' } : blank;
  });
  const [note, setNote] = useState('');
  const set = (p: Partial<FormState>) => setF((x) => ({ ...x, ...p }));
  useEffect(() => {
    try { sessionStorage.setItem(DRAFT, JSON.stringify({ sheet, f })); } catch { /* too large or blocked */ }
  }, [sheet, f]);
  const shut = () => { clearForm(); onClose(); };

  const pickPhoto = async (file?: File) => {
    if (!file) return;
    try {
      set(await readPhoto(file));
      setNote('Color read from the photo. Adjust it if it looks off.');
    } catch {
      setNote('This photo could not be opened. Try a JPEG or PNG.');
    }
  };

  const title = mode === 'edit' ? 'Edit piece' : mode === 'check' ? 'Check a piece' : 'Add a piece';
  return (
    <Sheet title={title} onClose={shut}>
      {(close) => {
        const submit = (e: FormEvent) => {
          e.preventDefault();
          const draft: Draft = { name: f.name.trim() || suggestName(f), type: f.type, color: f.color, dress: f.dress, price: Math.max(0, Number(f.price) || 0), photo: f.photo || undefined };
          const next = 'u' + Date.now();
          change((s) => (mode === 'edit' ? updateItem(s, id!, draft) : mode === 'check' ? addCandidate(s, draft, next) : addItem(s, draft, next)), `${draft.name} saved`);
          close();
        };
        return (
          <form onSubmit={submit}>
            <div className="photo">
              {f.photo ? <Garment piece={{ type: f.type, color: f.color, photo: f.photo }} /> : <Live solo pieces={[{ id: 'draft', name: f.name || suggestName(f), type: f.type, color: f.color, dress: f.dress, price: 0 }]} />}
              <label className="photo-cta"><Icon name="camera" size={18} />{f.photo ? 'Change photo' : 'Add a photo'}
              <input id="piece-photo" type="file" accept="image/*" onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = ''; }} /></label>
            </div>
            <p className="soft center" role="status">{note || 'Lay it flat and fill the frame. The color fills in for you.'}</p>

            <fieldset className="types">
              <legend>Type</legend>
              {(Object.keys(TYPES) as GarmentType[]).map((t) => (
                <button type="button" key={t} aria-pressed={f.type === t} onClick={() => set({ type: t, ...(mode === 'edit' ? {} : { dress: USUAL[t] ?? 1 }) })}>
                  <span><Garment piece={{ type: t, color: '#9a9a9f' }} /></span>{TYPES[t][0]}
                </button>
              ))}
            </fieldset>

            <div className="fields">
              <label>Color<span className="color">{colorName(f.color)}<input id="piece-color" type="color" value={f.color} onChange={(e) => set({ color: e.target.value })} /></span></label>
              <label>Name<input id="piece-name" maxLength={40} placeholder={suggestName(f)} value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
              <label>Price<input id="piece-price" inputMode="decimal" type="number" min="0" step="any" placeholder="Optional" value={f.price} onChange={(e) => set({ price: e.target.value })} /></label>
            </div>
            <Segmented label="Dressiness" value={f.dress} onChange={(dress) => set({ dress })}
              options={([1, 2, 3] as Dress[]).map((value) => ({ value, name: DRESS_NAME[value] }))} />
            <button className="primary wide">{mode === 'check' ? 'See what it completes' : 'Save'}</button>
            {mode === 'edit' && (
              <button type="button" className="text danger" onClick={() => { change((s) => removeItem(s, id!), `${f.name} removed`); close(); }}>Remove from closet</button>
            )}
          </form>
        );
      }}
    </Sheet>
  );
}

/* ---- basics ---- */

function BasicSheet({ index, onClose }: { index?: number } & Close) {
  const old = index === undefined ? undefined : current().basics[index];
  const [name, setName] = useState(old?.name ?? '');
  const [total, setTotal] = useState(String(old?.total ?? 10));
  const [low, setLow] = useState(String(old?.low ?? 3));
  return (
    <Sheet title={old ? 'Edit basic' : 'Add a basic'} onClose={onClose}>
      {(close) => (
        <form onSubmit={(e) => {
          e.preventDefault();
          const t = Math.max(1, Math.round(Number(total)) || 1);
          const next = { name: name.trim(), total: t, low: Math.max(0, Math.min(t, Math.round(Number(low)) || 0)), clean: Math.min(t, old?.clean ?? t) };
          change((s) => ({ ...s, basics: old ? s.basics.map((b, i) => (i === index ? next : b)) : [...s.basics, next] }), `${next.name} saved`);
          close();
        }}>
          <div className="fields">
            <label>Name<input id="basic-name" required maxLength={24} placeholder="Socks" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label>How many you own<input id="basic-total" type="number" min="1" max="999" required value={total} onChange={(e) => setTotal(e.target.value)} /></label>
            <label>Running low at<input id="basic-low" type="number" min="0" max="999" required value={low} onChange={(e) => setLow(e.target.value)} /></label>
          </div>
          <button className="primary wide">Save</button>
          {old && <button type="button" className="text danger" onClick={() => { change((s) => ({ ...s, basics: s.basics.filter((_, i) => i !== index) }), `${old.name} removed`); close(); }}>Remove</button>}
        </form>
      )}
    </Sheet>
  );
}

export function Sheets({ sheet, onClose }: { sheet: SheetName } & Close) {
  switch (sheet.kind) {
    case 'pick': return <PickSheet slot={sheet.slot} onClose={onClose} />;
    case 'piece': return <PieceSheet id={sheet.id} onClose={onClose} />;
    case 'form': return <FormSheet sheet={sheet} onClose={onClose} />;
    case 'basic': return <BasicSheet index={sheet.index} onClose={onClose} />;
  }
}
