const paths = {
  'dashboard': <><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/></>,
  'book': <><path d="M12 6C8 3.5 4 4 2.6 5v14c2.5-1.4 6.2-1.2 9.4 1 3.3-2.2 6.9-2.4 9.4-1V5C20 4 16 3.5 12 6Zm0 0v14"/></>,
  'chart': <><path d="M3 3v17h18M7 16v-4m5 4V8m5 8V5"/></>,
  'activity': <><path d="M3 12h4l2.5-7 4.5 14 2.5-7H21"/></>,
  'check-circle': <><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5 5.5-6"/></>,
  'user': <><circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2.5a4 4 0 0 1 4-4h7a4 4 0 0 1 4 4V21"/></>,
  'users': <><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-6a4 4 0 0 1 4 4v2"/><circle cx="9" cy="7.5" r="3.5"/><path d="M16 4a3.5 3.5 0 0 1 0 7"/></>,
  'target': <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
  'sun': <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2m10-10h-2M4 12H2m17-7-1.5 1.5m-11 11L5 19m14 0-1.5-1.5m-11-11L5 5"/></>,
  'moon': <><path d="M21 13.3A9 9 0 0 1 10.7 3 9 9 0 1 0 21 13.3Z"/></>,
  'chevron-left': <><path d="m15 18-6-6 6-6"/></>,
  'more': <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  vocabulary: <><path d="M3 5h9v14H3zM6 9h3m-3 3h3M15 5h5v14h-5z"/></>,
  assignment: <><path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 12h8m-8 4h5"/></>,
  library: <><path d="M12 7v14m0-14C9 4 5 4 2 5v14c3-1 7-1 10 2 3-3 7-3 10-2V5c-3-1-7-1-10 2Z"/></>,
  video: <><rect x="2.5" y="5.5" width="13.5" height="13" rx="2"/><path d="m16 10 5-3v10l-5-3"/></>,
  grade: <><path d="M8 20h8m-4-5v5M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4v2a3 3 0 0 0 3 3m10-5h3v2a3 3 0 0 1-3 3"/></>,
  arrow: <><path d="M4 12h15m-6-6 6 6-6 6"/></>,
  chevron: <><path d="m9 18 6-6-6-6"/></>,
  down: <><path d="m6 9 6 6 6-6"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8m-8 11a2 2 0 0 0 4 0"/></>,
  search: <><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3h.01"/></>,
  switch: <><path d="M3 7h17m-4-4 4 4-4 4m4 6H3m4-4-4 4 4 4"/></>,
  file: <><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v7h7M8 13h8m-8 4h6"/></>,
  check: <><path d="m5 12 4 4L19 6"/></>,
  download: <><path d="M12 3v12m-4-4 4 4 4-4M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></>,
  external: <><path d="M13 5h6v6m0-6-9 9m7 0v5H5V7h5"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  close: <><path d="m6 6 12 12M6 18 18 6"/></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
  upload: <><path d="M12 16V4m-4 4 4-4 4 4M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></>,
  review: <><path d="M8 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="8" y="3" width="8" height="4" rx="1"/><path d="m8 14 3 3 5-6"/></>,
  edit: <><path d="m13 7 4 4M5 19l4-.8L20 7l-4-4L5 14Z"/></>,
  folder: <><path d="M3 18V6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></>,
};


export function Icon({ name, size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
