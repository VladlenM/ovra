import { ReactNode } from 'react';

/** Stroke icons on a 24px grid. */

const I = (d: ReactNode) => (p: { size?: number }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" width={p.size} height={p.size}>{d}</svg>
);
export const Icon = {
  home: I(<><path d="M4 11l8-6 8 6" /><path d="M6 10v9h12v-9" /><path d="M10 19v-5h4v5" /></>),
  traces: I(<><path d="M4 6h10M4 12h16M4 18h7" /><circle cx="18" cy="6" r="2" /><circle cx="15" cy="18" r="2" /></>),
  datasets: I(<><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></>),
  evaluators: I(<><path d="M9 12l2 2 4-4" /><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" /></>),
  settings: I(<><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>),
  plus: I(<path d="M12 5v14M5 12h14" />),
  back: I(<path d="M15 18l-6-6 6-6" />),
  trash: I(<><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>),
  play: I(<path d="M7 5l12 7-12 7z" />),
  tool: I(<path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L4 16.8V20h3.2l5.3-5.3a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.4-.6-.6-2.4z" />),
  chevronLeft: I(<path d="M15 18l-6-6 6-6" />),
  chevronRight: I(<path d="M9 18l6-6-6-6" />),
  bolt: I(<path d="M13 3L5 14h6l-1 7 8-11h-6z" />),
};

export const Logo = () => (
  <svg viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="currentColor" /><path d="M6 20c3-6 7-9 10-9s7 3 10 9" fill="none" stroke="var(--surface)" strokeWidth="2.4" strokeLinecap="round" /><circle cx="16" cy="18" r="3.2" fill="#0a84ff" /></svg>
);
