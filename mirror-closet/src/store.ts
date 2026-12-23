import { useSyncExternalStore } from 'react';
import { KEY, load } from './domain/storage';
import type { State } from './domain/types';

interface Toast { text: string; undo?: State }
interface App { state: State; toast: Toast | null }

let app: App = { state: load(), toast: null };
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function publish(next: Partial<App>) {
  app = { ...app, ...next };
  listeners.forEach((l) => l());
}

function show(toast: Toast) {
  clearTimeout(timer);
  publish({ toast });
  timer = setTimeout(() => publish({ toast: null }), 6000);
}

function save(state: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Applies a change. With `done`, it also shows that message with an Undo button. */
export function change(f: (s: State) => State, done?: string) {
  const before = app.state;
  const state = f(before);
  if (state === before) return;
  // Any later change retires the Undo, so Undo can never discard work done after it was offered.
  publish({ state, toast: null });
  if (!save(state)) show({ text: 'This browser is out of space, so this change won’t be kept.', undo: before });
  else if (done) show({ text: done, undo: before });
}

export const say = (text: string) => show({ text });

export function undo() {
  const before = app.toast?.undo;
  if (!before) return;
  publish({ state: before, toast: null });
  save(before);
}

export const current = () => app.state;

// Another tab, such as the mirror, changed the closet.
addEventListener('storage', (e) => {
  if (e.key === KEY && e.newValue) publish({ state: load(), toast: null });
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useCloset = () => useSyncExternalStore(subscribe, () => app.state);
export const useToast = () => useSyncExternalStore(subscribe, () => app.toast);
