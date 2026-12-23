import type { ReactNode } from 'react';
import type { ResourceKey } from 'shared';
const I = ({ children, size = 20 }: { children: ReactNode; size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
const res: Record<ResourceKey | 'manpower' | 'points', ReactNode> = {
  rice: <><path d="M12 22c0-7 0-10 3-16" /><path d="M15 6c2-1 3-3 2-4-2 0-3 2-2 4zM13.500 10c3 0 4.500-1.500 4.500-3-2-.5-4 1-4.500 3zM12.500 14c3 .5 5-.7 5.500-2.500-2-.8-4.500 0-5.500 2.500zM13.800 9c-2-.8-3-2.700-2-4.300 1.800.5 2.700 2.300 2 4.300zM12.600 13c-2.500-.6-3.800-2.500-3-4.300 2 .2 3.400 2 3 4.300z" fill="currentColor" stroke="none" /></>,
  timber: <><ellipse cx="7" cy="15" rx="3" ry="4" /><path d="M7 11h11c1.700 0 3 1.800 3 4s-1.300 4-3 4H7" /><circle cx="7" cy="15" r="1" fill="currentColor" /><path d="M9 11c0-3 1.500-5 4-6" /></>,
  iron: <path d="M4 17l3-8h10l3 8zM7 9l2-4h10l-2 4M17 9l3 8 1.500-5L19 5" />,
  elephant: <path d="M5 19v-6c0-4 3-7 7-7 5 0 8 3 8 7 0 3-1 4-1 6h-3v-4h-5v4H8v-5c-2 0-3 1-3 3M8 10.500h.01M12 7c-1 3 0 5 2.500 5.500" />,
  gunpowder: <><path d="M6 9c0-2 12-2 12 0v9c0 2.500-12 2.500-12 0z" /><path d="M6 13c2 1.500 10 1.500 12 0M12 7.500c0-3 2-4 4-4M17 2l1 1.500M18.500 5l-1-1" /></>,
  forestGoods: <path d="M12 21V9M12 13c-5 0-7-3-7-7 5 0 7 3 7 7zM12 10c0-4 2-7 7-7 0 5-2 7-7 7zM7 21h10" />,
  coin: <><path d="M7 7c-3 3-3 9 1 11 3 1.500 6-.5 6-3" /><path d="M17 7c3 3 3 9-1 11-3 1.500-6-.5-6-3" /><path d="M7 7c1.500-2.500 8.500-2.500 10 0M9.500 10.500h5" /></>,
  manpower: <><circle cx="9" cy="7" r="3" /><path d="M3 20c0-5 2.500-8 6-8s6 3 6 8M15.500 4.500a3 3 0 010 5M17 12.500c2.500.8 4 3.500 4 7.500" /></>,
  points: <path d="M12 2c.4 4 1.200 6 2.800 8 1.200 1.700 1.700 3.500 1.800 5H19v3H5v-3h2.400c.1-1.500.6-3.300 1.800-5C10.800 8 11.600 6 12 2zM4 21h16" />,
};
export const Res = ({ k, size }: { k: keyof typeof res; size?: number }) => <I size={size}>{res[k]}</I>;
const nav = {
  guide: <><circle cx="12" cy="12" r="9" /><path d="M9.300 9.500a2.700 2.700 0 1 1 4 2.400c-.9.5-1.300 1-1.300 2.100M12 17v.3" /></>,
  research: <path d="M3 7l9-3 9 3v11l-9 3-9-3zM12 4v17M6 10l3 1M6 13.500l3 1M15 11l3-1M15 14.500l3-1" />,
  diplomacy: <path d="M4 5h11v9H9l-3 3v-3H4zM18 9h2v8h-2v3l-3-3h-4v-1" />,
  trade: <path d="M3 16h18l-2.500 4h-13zM11 16V3c4 1 6 5 6 9h-6M8.500 13c-1.500-2-1.500-5 0-8" />,
  spies: <><path d="M3 12c3-5 6-7 9-7s6 2 9 7c-3 5-6 7-9 7s-6-2-9-7z" /><circle cx="12" cy="12" r="3" /></>,
  news: <path d="M5 3h12v15c0 2 1 3 2 3H7c-1.500 0-2-1-2-2.500zM8.500 7h5M8.500 11h5M8.500 15h3M17 8h3v11c0 1-.5 2-1.500 2" />,
  rank: <path d="M4 21v-8h5v8M9.500 21V5h5v16M15 21v-11h5v11M3 21h18" />,
  settings: <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4" />,
  sound: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11" />, mute: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.500l5 5M21 9.500l-5 5" />,
  fold: <path d="M5 15l7-7 7 7" />, unfold: <path d="M5 9l7 7 7-7" />, menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  clear: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />, restore: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />, bell: <path d="M12 3c-3.500 0-5 3-5 6.500 0 4-1 5.500-2.500 7h15C18 15 17 13.500 17 9.500 17 6 15.500 3 12 3zM10 20c.5 1 3.500 1 4 0" />,
};
export const Nav = ({ k, size }: { k: keyof typeof nav; size?: number }) => <I size={size}>{nav[k]}</I>;
/** ช่อกนกเดียวที่หัวแผง */
export const Kanok = () => <svg className="kanok" viewBox="0 0 60 30" aria-hidden="true"><path d="M2 28c14 0 22-3 28-10 4-5 4-11 0-12-4 0-5 5-2 6-8 1-12-4-9-9 3-4 11-4 15 2 3 4 3 9 0 14 5-4 12-6 24-6-8 3-13 6-16 10 5-2 10-2 16 1-10-1-20 4-56 4z" fill="currentColor" /></svg>;
