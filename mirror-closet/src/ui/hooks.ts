import { useEffect, useState } from 'react';

export const ROUTES = ['today', 'closet', 'laundry', 'shop', 'history', 'mirror'] as const;
export type Route = (typeof ROUTES)[number];

const read = (): Route => {
  const h = location.hash.slice(1) as Route;
  return ROUTES.includes(h) ? h : 'today';
};

export function useRoute(): Route {
  const [route, set] = useState(read);
  useEffect(() => {
    const on = () => { set(read()); scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function useNow(every = 15000): Date {
  const [now, set] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => set(new Date()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
