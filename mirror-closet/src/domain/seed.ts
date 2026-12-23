import { day } from './dates';
import type { Dress, GarmentType, Item, State } from './types';

const item = (
  id: string, name: string, type: GarmentType, color: string, dress: Dress, price: number,
  wears: number, daysAgo: number, since = 0, wash = false,
): Item => ({ id, name, type, color, dress, price, wears, last: day(-daysAgo), since, wash });

/** An invented closet, so the app opens on something real-looking. */
export const sampleCloset = (): State => ({
  version: 2,
  sample: true,
  items: [
    item('a1', 'White oxford', 'shirt', '#f1f0ec', 3, 68, 31, 6),
    item('a2', 'Sky blue shirt', 'shirt', '#9dbbe0', 3, 72, 24, 1, 1, true),
    item('a3', 'Heather gray tee', 'tee', '#a5a6ab', 1, 24, 40, 3),
    item('a4', 'Black tee', 'tee', '#26252a', 1, 24, 52, 2, 1, true),
    item('a5', 'Navy polo', 'polo', '#22304f', 2, 55, 18, 9),
    item('a6', 'Burgundy sweater', 'knit', '#7a2136', 2, 90, 9, 14),
    item('a7', 'Camel sweater', 'knit', '#b98a58', 2, 110, 3, 41),
    item('a8', 'Charcoal hoodie', 'hoodie', '#46474f', 1, 65, 37, 5),
    item('b1', 'Navy blazer', 'blazer', '#25304c', 3, 240, 22, 6, 4),
    item('b2', 'Denim jacket', 'jacket', '#4a6b94', 1, 98, 15, 20, 3),
    item('b3', 'Gray overcoat', 'coat', '#6f7079', 3, 320, 12, 8, 5),
    item('c1', 'Charcoal trousers', 'trousers', '#45464d', 3, 95, 29, 6, 1),
    item('c2', 'Khaki chinos', 'trousers', '#b89c72', 2, 60, 33, 1, 2),
    item('c3', 'Dark jeans', 'jeans', '#2a3a5c', 2, 85, 61, 2, 1),
    item('c4', 'Olive shorts', 'shorts', '#6a6b45', 1, 45, 11, 96),
    item('d1', 'White sneakers', 'sneakers', '#f0eeea', 1, 90, 70, 2),
    item('d2', 'Brown dress shoes', 'loafers', '#6a3e24', 3, 180, 26, 1),
    item('d3', 'Black boots', 'boots', '#28242a', 2, 165, 14, 12),
  ],
  candidates: [
    { id: 's1', name: 'Rust overshirt', type: 'jacket', color: '#a9502f', dress: 2, price: 88 },
    { id: 's2', name: 'Light gray trousers', type: 'trousers', color: '#a9aab0', dress: 3, price: 95 },
    { id: 's3', name: 'Dark navy polo', type: 'polo', color: '#263555', dress: 2, price: 58 },
    { id: 's4', name: 'Tan suede boots', type: 'boots', color: '#ab8257', dress: 2, price: 170 },
  ],
  basics: [
    { name: 'Socks', clean: 5, total: 14, low: 4 },
    { name: 'Underwear', clean: 3, total: 12, low: 4 },
    { name: 'Undershirts', clean: 6, total: 8, low: 3 },
  ],
  log: [
    { date: day(-1), ids: ['a2', 'c2', 'd2'], names: ['Sky blue shirt', 'Khaki chinos', 'Brown dress shoes'] },
    { date: day(-2), ids: ['a4', 'c3', 'd1'], names: ['Black tee', 'Dark jeans', 'White sneakers'] },
    { date: day(-6), ids: ['b1', 'a1', 'c1', 'd2'], names: ['Navy blazer', 'White oxford', 'Charcoal trousers', 'Brown dress shoes'] },
  ],
  outfit: { outer: 'b1', top: 'a1', bottom: 'c1', shoes: 'd2' },
  keep: 'top',
  occasion: 3,
});

export const emptyCloset = (): State => ({
  version: 2,
  sample: false,
  items: [],
  candidates: [],
  basics: [],
  log: [],
  outfit: { outer: '', top: '', bottom: '', shoes: '' },
  keep: 'top',
  occasion: 3,
});
