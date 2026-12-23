const PATHS = {
  today: 'M12 3.5a2 2 0 1 1 2 2c-1.3.4-2 1-2 2.3l8.2 6c1.2.9.6 2.7-.9 2.7H4.7c-1.5 0-2.1-1.8-.9-2.7L12 7.8M8 16.5V20.5H16V16.5',
  closet: 'M5 3.5H19V19.5H5ZM12 3.5V19.5M9.8 10.5V12.5M14.2 10.5V12.5M7 19.5V21M17 19.5V21',
  laundry: 'M5 3.5H19V20.5H5ZM5 7.5H19M12 10a4 4 0 1 1 0 8a4 4 0 1 1 0-8M8.3 14.5C10 13 11 15.5 12.5 14.5S15 13.5 15.8 14.3M8 5.5H8.1',
  shop: 'M5.5 8H18.5L19.5 20.5H4.5ZM8.5 10.5V7a3.5 3.5 0 0 1 7 0V10.5',
  mirror: 'M7 18.5V8.5a5 5 0 0 1 10 0V18.5ZM4.5 21H19.5M10 11.5L12.8 8.7M10 15.5L14 11.5',
  expand: 'M14 4.5H19.5V10M19.5 4.5L13.5 10.5M10 19.5H4.5V14M4.5 19.5L10.5 13.5',
  plus: 'M12 5V19M5 12H19',
  minus: 'M5 12H19',
  check: 'M5 12.5L10 17.5L19 7',
  close: 'M6 6L18 18M18 6L6 18',
  right: 'M9.5 5.5L16 12L9.5 18.5',
  left: 'M14.5 5.5L8 12L14.5 18.5',
  search: 'M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 1 1 0-13M15.5 15.5L20 20',
  camera: 'M4 7.5H8L9.5 5H14.5L16 7.5H20V19H4ZM12 9.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7',
  shuffle: 'M3.5 7H7C12 7 12 17 17 17H20.5M3.5 17H7C8.7 17 9.8 15.8 10.7 14.3M13.3 9.7C14.2 8.2 15.3 7 17 7H20.5M18 4.5L20.5 7L18 9.5M18 14.5L20.5 17L18 19.5',
  alert: 'M12 3.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17M12 7.8V13M12 16.2V16.3',
} as const;

export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
