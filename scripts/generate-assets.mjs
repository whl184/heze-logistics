import { mkdirSync, writeFileSync } from 'node:fs';
const icons = {
  box: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="M3 8v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5"/>',
  truck:
    '<path d="M3 5h11v12H3zM14 10h4l3 4v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  send: '<path d="m21 3-7 18-4-7-7-4L21 3ZM10 14 21 3"/>',
  home: '<path d="m3 10 9-7 9 7v10H3V10Z"/><path d="M9 20v-7h6v7"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  location:
    '<path d="M19 10c0 6-7 11-7 11S5 16 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  headphones:
    '<path d="M4 14v-3a8 8 0 0 1 16 0v3M4 12H2v7h4v-7H4ZM20 12h2v7h-4v-7h2ZM20 19c0 3-4 3-8 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  shield: '<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4Z"/><path d="m8 12 3 3 5-6"/>',
  wallet:
    '<path d="M20 7H4V4h14v3M4 7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16V7M20 11h-6v6h6"/><path d="M17 14h.1"/>',
  address:
    '<path d="M6 3h14v18H6zM3 7h5M3 12h5M3 17h5"/><circle cx="13" cy="9" r="2"/><path d="M10 17v-1a3 3 0 0 1 6 0v1"/>',
  coupon: '<path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5ZM9 5v2m0 3v2m0 3v4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 9-3 9-3 10h18c0-1-3-1-3-10ZM9 21h6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  edit: '<path d="m15 4 5 5M4 20l5-1L21 7l-5-5L4 14v6Z"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  scan: '<path d="M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5M5 12h14M8 7v2m8-2v2M8 15v2m8-2v2"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  chart: '<path d="M4 3v18h18M8 16V9m5 7V5m5 11v-5"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  logout: '<path d="M9 3H3v18h6M9 12h12m-5-5 5 5-5 5"/>',
  swap: '<path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>',
};
mkdirSync('src/static/icons', { recursive: true });
for (const [name, paths] of Object.entries(icons))
  writeFileSync(
    `src/static/icons/${name}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#172d47" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`,
  );
writeFileSync(
  'src/static/logo.svg',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 56"><path d="M25 1 48 14v27L25 55 2 41V14Z" fill="#f46a23"/><path d="m12 17 13-7 13 7-13 8Z" fill="#fff"/><path d="M12 22v14l10 6V28ZM28 28v14l10-6V22Z" fill="#fff"/><path d="m18 14 14 8 6-4-13-8Z" fill="#ffdcc5"/></svg>',
);
writeFileSync(
  'src/static/hero-van.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" width="580" height="340" viewBox="0 0 580 340"><defs><linearGradient id="body" x2=".2" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#e6edf3"/></linearGradient><linearGradient id="glass" x2="1" y2="1"><stop stop-color="#28445c"/><stop offset="1" stop-color="#6a8c9f"/></linearGradient><filter id="shadow"><feGaussianBlur stdDeviation="8"/></filter></defs><circle cx="360" cy="160" r="145" fill="#fff" opacity=".08"/><circle cx="360" cy="160" r="112" fill="none" stroke="#fff" opacity=".13"/><path d="M80 266h432" stroke="#ffca97" stroke-width="2" stroke-dasharray="7 7" opacity=".6"/><ellipse cx="316" cy="276" rx="185" ry="15" fill="#803906" opacity=".2" filter="url(#shadow)"/><path d="m117 124 211-30 56 26-213 34Z" fill="#fff"/><path d="m117 124 54 30v111l-54-31Z" fill="#d4dfe6"/><path d="m171 154 213-34v123l-213 27Z" fill="url(#body)"/><path d="m171 211 213-31v27l-213 32Z" fill="#ff7c32"/><path d="m201 170 28-4v27l-28 4Z" fill="#f46a23"/><path d="m207 177 7-4 7 2-7 5Z" fill="#fff"/><path d="m207 181 6 3v7l-6-3Zm8 3 6-4v7l-6 4Z" fill="#fff"/><text x="240" y="184" fill="#233c50" font-size="17" font-family="sans-serif" font-weight="bold" transform="rotate(-8 240 184)">菏泽乡运通</text><path d="m384 154 49-6 42 41 15 52-106 15Z" fill="#f8fafb"/><path d="m390 159 36-5 31 33-67 10Z" fill="url(#glass)"/><path d="m384 206 102-15 4 18-106 15Z" fill="#f46a23"/><path d="m475 194 10 3 7 35-13 2Z" fill="#d6e2e9"/><path d="m477 215 12-2 2 10-12 2Z" fill="#ffda86"/><path d="m390 206 19-3" stroke="#8b9ca8" stroke-width="3"/><path d="m468 183 7-3 7 10-9 3Z" fill="#354b60"/><ellipse cx="221" cy="258" rx="25" ry="31" fill="#233548"/><ellipse cx="223" cy="258" rx="12" ry="17" fill="#afbeca"/><ellipse cx="223" cy="258" rx="5" ry="8" fill="#eaf0f3"/><ellipse cx="433" cy="247" rx="24" ry="30" fill="#233548"/><ellipse cx="435" cy="247" rx="11" ry="16" fill="#afbeca"/><ellipse cx="435" cy="247" rx="5" ry="7" fill="#eaf0f3"/><path d="m103 225-21-12v-34l35 20v35Z" fill="#ffc583"/><path d="m82 179 25-15 35 19-25 16Z" fill="#ffe0b3"/><path d="m117 199 25-16v35l-25 16Z" fill="#eca557"/><path d="m95 172 35 19-9 6-35-20Z" fill="#fff4de"/><path d="M64 227H28m43-17H46m52 38H42" stroke="#fff" opacity=".45" stroke-width="3" stroke-linecap="round"/><path d="m470 93 24-14 24 14v28l-24 14-24-14Z" fill="#ffbe79"/><path d="m470 93 24 14 24-14M494 107v28" stroke="#ffe3bb" stroke-width="2"/><path d="m481 87 24 14" stroke="#fff" stroke-width="5" opacity=".6"/><circle cx="170" cy="66" r="18" fill="#fff" opacity=".15"/><path d="m163 66 5 5 10-11" stroke="#fff" fill="none" stroke-width="3" stroke-linecap="round"/><path d="M312 57c-11 0-19 8-19 18 0 13 19 30 19 30s19-17 19-30c0-10-8-18-19-18Z" fill="#fff" opacity=".9"/><circle cx="312" cy="75" r="7" fill="#f7a156"/></svg>`,
);
