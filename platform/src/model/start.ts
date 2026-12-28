import type { Version } from './engine'
export const seedVersions = (): Version[] => [
  { id: 'FC11', name: 'Forecast 11+1', kind: 'Forecast', seed: 'FC11', through: 22, from: 23, to: 35, status: 'Draft', locked: false, owner: 'priya', created: '2026-12-04T09:12:00Z', note: 'Rolling forecast on November actuals. Reflects weaker German demand and faster licence growth in the US.' },
  { id: 'BUD27', name: 'Budget 2027', kind: 'Budget', seed: 'BUD27', through: 22, from: 24, to: 35, status: 'In review', locked: true, owner: 'priya', created: '2026-10-19T08:30:00Z', note: 'First submission. Includes the operating expense efficiency programme.' },
  { id: 'FC08', name: 'Forecast 8+4', kind: 'Forecast', seed: 'FC08', through: 19, from: 20, to: 35, status: 'Superseded', locked: true, owner: 'priya', created: '2026-09-07T10:05:00Z', note: 'Third-quarter forecast on August actuals.' },
  { id: 'BUD26', name: 'Budget 2026', kind: 'Budget', seed: 'BUD26', through: 11, from: 12, to: 23, status: 'Approved', locked: true, owner: 'marcus', created: '2025-11-28T15:40:00Z', note: 'Board-approved budget.' },
]
