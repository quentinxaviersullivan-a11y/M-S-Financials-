import { useEffect, useRef, useState } from 'react';
import { blocked, wornToday } from '../domain/actions';
import { day } from '../domain/dates';
import { findPiece, wearing } from '../domain/matching';
import { OCCASIONS, SLOTS, SLOT_NAME } from '../domain/types';
import { dressFor, resolve, shuffle, status, swipe, wearToday } from '../outfit';
import { useCloset } from '../store';
import { Figure } from '../ui/Figure';
import { useNow } from '../ui/hooks';
import { Icon } from '../ui/icons';
import { Segmented } from '../ui/parts';

/**
 * The display behind two-way glass. Black pixels read as mirror, so the ground is pure black in both
 * themes and only what matters is lit. Controls fade after a few seconds.
 */
export function Mirror() {
  const s = useCloset();
  const now = useNow(1000);
  const today = day(0, now);
  const [awake, setAwake] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const state = status(s, today);
  const worn = wornToday(s, today);

  useEffect(() => {
    const wake = () => {
      setAwake(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setAwake(false), 5000);
    };
    const key = (e: KeyboardEvent) => {
      wake();
      if (e.key === 'Escape') location.hash = 'today';
      if (e.key === 'ArrowRight' || e.key === ' ') { if ((e.target as Element).closest?.('button,a')) return; e.preventDefault(); shuffle(); }
    };
    wake();
    addEventListener('pointermove', wake);
    addEventListener('pointerdown', wake);
    addEventListener('keydown', key);
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const keepOn = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {});
    };
    keepOn();
    document.addEventListener('visibilitychange', keepOn);
    return () => {
      gone = true;
      clearTimeout(timer.current);
      removeEventListener('pointermove', wake);
      removeEventListener('pointerdown', wake);
      removeEventListener('keydown', key);
      document.removeEventListener('visibilitychange', keepOn);
      void lock?.release();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/, '');
  return (
    <main className={awake ? 'mirror awake' : 'mirror'}>
      <header>
        <div>
          <time>{time}</time>
          <p>{now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        </div>
        <div className="controls">
          <button className="round" aria-label="Full screen" onClick={() => {
            const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
            p?.catch(() => {});
          }}><Icon name="expand" /></button>
          <a className="round" href="#today" aria-label="Close mirror"><Icon name="close" /></a>
        </div>
      </header>
      <div className="mirror-figure"><Figure pieces={wearing(s)} onSwipe={swipe} /></div>
      <footer>
        <dl>
          {SLOTS.map((k) => {
            const p = findPiece(s, s.outfit[k]);
            return p && <div key={k}><dt>{SLOT_NAME[k]}</dt><dd>{p.name}</dd></div>;
          })}
        </dl>
        <p className={state.ok ? 'mirror-status' : 'mirror-status warn'} role="status">
          {state.text}{!state.ok && state.fixable && <button className="text" onClick={resolve}>Fix it</button>}
        </p>
        <div className="controls">
          <Segmented label="Occasion" options={OCCASIONS} value={s.occasion} onChange={dressFor} />
          <div className="actions">
            <button className="primary" disabled={worn || !!blocked(s)} onClick={wearToday}>{worn ? 'Wearing today' : 'Wear today'}</button>
            <button className="secondary" onClick={shuffle}><Icon name="shuffle" size={18} />Shuffle</button>
          </div>
        </div>
      </footer>
    </main>
  );
}
