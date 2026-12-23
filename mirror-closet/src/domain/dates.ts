/** Dates are local calendar days as YYYY-MM-DD, never UTC. */
export function day(offset = 0, from = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

const noon = (date: string) => new Date(date + 'T12:00');

export const daysBetween = (from: string, to: string) =>
  Math.round((noon(to).getTime() - noon(from).getTime()) / 864e5);

export function lastWorn(date: string, today = day()): string {
  if (!date) return 'Never worn';
  const n = daysBetween(date, today);
  return n < 1 ? 'Worn today' : n === 1 ? 'Worn yesterday' : `Worn ${n} days ago`;
}

export function dayName(date: string, today = day()): string {
  const n = daysBetween(date, today);
  if (n === 0) return 'Today';
  if (n === 1) return 'Yesterday';
  return noon(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
