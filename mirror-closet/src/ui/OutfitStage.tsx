import { useState } from 'react';
import { findPiece, wearing } from '../domain/matching';
import { SLOT_NAME, type Slot } from '../domain/types';
import { swipe } from '../outfit';
import { useCloset } from '../store';
import { Live } from './Figure';
import { Icon } from './icons';
import { useSheet } from './Sheet';

/** The dressed figure. Drag to turn it. Tap a piece to move in close and change it. */
export function OutfitStage({ dark = false, choose = true }: { dark?: boolean; choose?: boolean }) {
  const s = useCloset();
  const open = useSheet();
  const [focus, setFocus] = useState<Slot | null>(null);
  const piece = focus && findPiece(s, s.outfit[focus]);
  const slot = piece ? focus : null;
  const name = slot && SLOT_NAME[slot].toLowerCase();
  return (
    <div className="outfit-stage" onKeyDown={(e) => { if (e.key === 'Escape' && slot) { e.stopPropagation(); setFocus(null); } }}>
      <Live pieces={wearing(s)} focus={slot} dark={dark} onTap={setFocus} />
      {slot && piece ? (
        <div className="changer" key={slot}>
          <button aria-label={`Previous ${name}`} onClick={() => swipe(slot, -1)}><Icon name="left" size={20} /></button>
          {choose ? (
            <button className="changer-name" onClick={() => open({ kind: 'pick', slot })}><strong>{piece.name}</strong><small>See all</small></button>
          ) : (
            <span className="changer-name"><strong>{piece.name}</strong></span>
          )}
          <button aria-label={`Next ${name}`} onClick={() => swipe(slot, 1)}><Icon name="right" size={20} /></button>
          <button className="changer-out" aria-label="Show the whole outfit" onClick={() => setFocus(null)}><Icon name="close" size={16} /></button>
        </div>
      ) : (
        <p className="hint">Drag to turn. Tap a piece to change it.</p>
      )}
    </div>
  );
}
