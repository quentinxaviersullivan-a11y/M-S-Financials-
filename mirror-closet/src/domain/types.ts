export type Slot = 'outer' | 'top' | 'bottom' | 'shoes';
export type Dress = 1 | 2 | 3;

export const SLOTS: Slot[] = ['outer', 'top', 'bottom', 'shoes'];
export const REQUIRED: Slot[] = ['top', 'bottom', 'shoes'];
export const SLOT_NAME: Record<Slot, string> = { outer: 'Layer', top: 'Top', bottom: 'Bottom', shoes: 'Shoes' };
export const SLOT_PLURAL: Record<Slot, string> = { outer: 'Layers', top: 'Tops', bottom: 'Bottoms', shoes: 'Shoes' };

export const TYPES = {
  tee: ['T-shirt', 'top'],
  shirt: ['Shirt', 'top'],
  polo: ['Polo', 'top'],
  knit: ['Sweater', 'top'],
  hoodie: ['Hoodie', 'top'],
  blazer: ['Blazer', 'outer'],
  jacket: ['Jacket', 'outer'],
  coat: ['Coat', 'outer'],
  trousers: ['Trousers', 'bottom'],
  jeans: ['Jeans', 'bottom'],
  shorts: ['Shorts', 'bottom'],
  sneakers: ['Sneakers', 'shoes'],
  loafers: ['Dress shoes', 'shoes'],
  boots: ['Boots', 'shoes'],
} as const satisfies Record<string, readonly [string, Slot]>;
export type GarmentType = keyof typeof TYPES;

export const DRESS_NAME: Record<Dress, string> = { 1: 'Casual', 2: 'Smart casual', 3: 'Dressy' };
export const OCCASIONS: { value: Dress; name: string }[] = [
  { value: 3, name: 'Work' },
  { value: 1, name: 'Weekend' },
  { value: 2, name: 'Dinner' },
];

/** What a piece looks like and costs, whether or not it is owned. */
export interface Piece {
  id: string;
  name: string;
  type: GarmentType;
  /** Always #rrggbb. */
  color: string;
  dress: Dress;
  price: number;
  photo?: string;
}

export interface Item extends Piece {
  wears: number;
  /** Local date, YYYY-MM-DD, or '' if never worn. */
  last: string;
  /** Wears since it was last washed. */
  since: number;
  wash: boolean;
}

export interface Basic {
  name: string;
  clean: number;
  total: number;
  /** Running low at or below this many. */
  low: number;
}

export interface Worn {
  date: string;
  ids: string[];
  names: string[];
}

export type Outfit = Record<Slot, string>;

export interface State {
  version: 2;
  sample: boolean;
  items: Item[];
  candidates: Piece[];
  basics: Basic[];
  log: Worn[];
  outfit: Outfit;
  /** The piece the owner chose last. Fixing a clash keeps it. */
  keep: Slot;
  occasion: Dress;
}
