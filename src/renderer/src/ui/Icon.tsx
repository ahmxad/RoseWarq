// Small line icons drawn on a 24-unit grid, in the text color. Decorative: the control that holds
// one carries the label.
const paths = {
  library: 'M4 4.5h3.5v15H4zM9.5 4.5H13v15H9.5zM15 5.4l3.3-.9 3.2 14.5-3.4.9z',
  binder: 'M4 5h16v14H4zM9.5 5v14M6 8.5h1.5M6 11h1.5',
  cards: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5',
  export: 'M12 4v11M7.5 8.5 12 4l4.5 4.5M5 14v5h14v-5',
  focus: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6',
  refresh: 'M19 12a7 7 0 1 1-2.05-4.95M19 4.5V8h-3.5',
  quote: 'M5 7h5v5c0 2.5-1.5 4-4 4.5M14 7h5v5c0 2.5-1.5 4-4 4.5',
  bullets: 'M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01',
  numbers:
    'M10 7h10M10 12h10M10 17h10M4 6l1.5-1v4M4 15.5c.3-.6 2.5-.9 2.5.3 0 1-2.5 1.7-2.5 3.2h2.5',
  minus: 'M5 12h14',
  menu: 'M4 7h16M4 12h16M4 17h16',
  more: 'M5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M17 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  matchCase: 'M3 17l4-10 4 10M4.6 13h4.8M16 11.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM18.5 11v6',
  wholeWord: 'M4 9v7h16V9M8 12.5h8',
  inSelection: 'M7 5H5v14h2M17 5h2v14h-2M9 9h6M9 12h6M9 15h4',
  pin: 'M9 4h6M10 4v6l-3 4h10l-3-4V4M12 14v6',
  inspector: 'M4 5h16v14H4zM14.5 5v14M17 8.5h1M17 11h1',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  chevron: 'M10 6.5l5.5 5.5-5.5 5.5',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5.5M12 7.5v.01',
  // Book navigator: chapter, scene, character, location, note, final preview.
  book: 'M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2zM5 17.5a2 2 0 0 1 2-2h10.5',
  scene: 'M7 4h7l4 4v12H7zM14 4v4h4M10 12h5M10 15.5h5',
  user: 'M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM5.5 19.5c.8-3.3 3.3-5 6.5-5s5.7 1.7 6.5 5',
  mapPin:
    'M12 20s6-5.6 6-10.5a6 6 0 0 0-12 0C6 14.4 12 20 12 20zM12 7.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  notebook: 'M6 4h12v16H6zM9 8h6M9 11.5h6M9 15h3',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'
} as const

export type IconName = keyof typeof paths

function Icon({ name, className = '' }: { name: IconName; className?: string }): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`size-4 shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}

export default Icon
