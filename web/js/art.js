// Originalios kategorijų iliustracijos. Rodomos kategorijose ir skelbimuose be nuotraukų.
const n = '#12386f',
  o = '#ff6a13',
  w = '#ffffff',
  s = '#9dbbe6',
  d = '#0b2550';
const ART = {
  transportas: `<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="4"><circle cx="32" cy="60" r="17" stroke="${n}"/><circle cx="90" cy="60" r="17" stroke="${n}"/><path d="M32 60 46 32H76L58 60H32L46 32M58 60 46 32M90 60 74 24h9" stroke="${o}"/><path d="M39 25h13M83 24h6" stroke="${d}"/></g><circle cx="58" cy="60" r="5" fill="${d}"/>`,
  elektronika: `<rect x="26" y="16" width="68" height="46" rx="5" fill="${n}"/><rect x="31" y="21" width="58" height="36" rx="2" fill="${s}"/><path d="M31 57 58 21h20L51 57z" fill="${w}" opacity=".35"/><path d="M16 64h88l-5 9H21z" fill="${d}"/><rect x="50" y="64" width="20" height="3" rx="1.5" fill="${o}"/>`,
  telefonai: `<g transform="rotate(8 60 45)"><rect x="40" y="8" width="40" height="74" rx="8" fill="${d}"/><rect x="44" y="13" width="32" height="64" rx="4" fill="${s}"/><path d="M44 52c10-9 18 5 32-7v28a4 4 0 0 1-4 4H48a4 4 0 0 1-4-4z" fill="${o}"/><circle cx="66" cy="28" r="6" fill="${w}"/><rect x="54" y="15" width="12" height="3" rx="1.5" fill="${d}"/></g>`,
  namai: `<path d="M26 68v8M94 68v8" stroke="${d}" stroke-width="5" stroke-linecap="round"/><rect x="26" y="22" width="68" height="36" rx="9" fill="${n}"/><path d="M60 24v28" stroke="${d}" stroke-width="2"/><rect x="24" y="48" width="72" height="20" rx="5" fill="#1d4d92"/><rect x="14" y="38" width="17" height="32" rx="8" fill="${n}"/><rect x="89" y="38" width="17" height="32" rx="8" fill="${n}"/><rect x="34" y="32" width="19" height="19" rx="4" fill="${o}" transform="rotate(-10 43 41)"/>`,
  drabuziai: `<path d="M44 14 24 24 14 60l12 4 8-22v36h52V42l8 22 12-4-10-36-20-10z" fill="${n}"/><path d="M44 14c4 10 28 10 32 0l-4-4H48z" fill="${o}"/><path d="M60 20v58" stroke="${w}" stroke-width="2.5" stroke-dasharray="3 3"/><path d="M42 56h10v10H42zM68 56h10v10H68z" fill="${d}"/>`,
  vaikams: `<rect x="22" y="48" width="28" height="28" rx="4" fill="${n}"/><rect x="54" y="48" width="28" height="28" rx="4" fill="${o}"/><rect x="38" y="18" width="28" height="28" rx="4" fill="${s}"/><path d="m84 76 11-22 11 22z" fill="${d}"/><circle cx="36" cy="62" r="7" fill="${w}"/><path d="m68 54 7 14H61z" fill="${w}"/><path d="M46 26h12v12H46z" fill="${n}"/>`,
  sportas: `<rect x="34" y="41" width="52" height="8" rx="3" fill="${s}"/><rect x="24" y="22" width="12" height="46" rx="4" fill="${n}"/><rect x="84" y="22" width="12" height="46" rx="4" fill="${n}"/><rect x="14" y="30" width="10" height="30" rx="4" fill="${o}"/><rect x="96" y="30" width="10" height="30" rx="4" fill="${o}"/><path d="M50 41v8M60 41v8M70 41v8" stroke="${d}" stroke-width="2"/>`,
  irankiai: `<path d="M34 20h42c8 0 12 6 12 13s-4 11-12 11H60l-4 24H36l5-24h-7z" fill="${o}"/><path d="M28 24h10v16H28z" fill="${d}"/><path d="M88 27h8v11h-8z" fill="${d}"/><path d="M96 32.500h14" stroke="${n}" stroke-width="4" stroke-linecap="round"/><path d="M32 66h28v12H32z" fill="${n}"/><path d="M58 46c6 0 8 3 7 8" stroke="${d}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M50 28h22M50 34h22" stroke="${w}" stroke-width="2.500"/>`,
  hobis: `<g transform="rotate(38 60 45)"><path d="M55 -6h10v48H55z" fill="${d}"/><path d="M52-12h16v13H52z" fill="${n}"/><path d="M60 34c12 0 15 7 13 14-1 5 7 8 7 19 0 12-9 18-20 18s-20-6-20-18c0-11 8-14 7-19-2-7 1-14 13-14z" fill="${o}"/><circle cx="60" cy="56" r="7" fill="${d}"/><path d="M52 74h16" stroke="${d}" stroke-width="4" stroke-linecap="round"/><path d="M58 0v74M62 0v74" stroke="${w}" stroke-width="1"/></g>`,
  knygos: `<rect x="24" y="62" width="70" height="14" rx="2" fill="${n}"/><rect x="30" y="47" width="62" height="14" rx="2" fill="${o}"/><rect x="26" y="32" width="60" height="14" rx="2" fill="${s}"/><path d="M34 62v14M40 47v14M78 32v14" stroke="${w}" stroke-width="3"/><path d="m44 29 34-14 4 9-34 14z" fill="${d}"/>`,
  gyvunams: `<ellipse cx="60" cy="66" rx="42" ry="13" fill="${n}"/><ellipse cx="60" cy="60" rx="32" ry="8" fill="${s}"/><path d="M42 58c-4-14 2-26 18-26s22 12 18 26z" fill="${o}"/><path d="M44 38 41 20l14 12zM76 38l3-18-14 12z" fill="${o}"/><circle cx="53" cy="44" r="2.500" fill="${d}"/><circle cx="67" cy="44" r="2.500" fill="${d}"/><path d="M57 50h6l-3 4z" fill="${d}"/>`,
  sodas: `<path d="M60 58C60 40 58 30 52 20M60 58c0-14 8-22 20-28M60 58c-2-12-12-16-22-18" stroke="${d}" stroke-width="3" fill="none"/><path d="M52 24C38 20 38 8 44 4c10 0 16 10 8 20zM78 32c-4-14 8-20 18-16 2 12-8 20-18 16zM40 42C26 46 18 38 18 28c12-4 24 2 22 14z" fill="#2f8f5b"/><path d="M42 56h36l-5 24H47z" fill="${o}"/><path d="M39 53h42v8H39z" fill="#d9540a"/>`,
};
Object.assign(ART, {
  maistas: `<path d="M18 48h84c0 20-18 32-42 32S18 68 18 48z" fill="${n}"/><circle cx="42" cy="36" r="15" fill="${o}"/><path d="M42 22c0-6 3-9 8-10" stroke="${d}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M62 48c-4-20 6-34 22-38 8 14 6 28-4 38z" fill="${s}"/><path d="M70 42c4-10 6-16 12-24" stroke="${w}" stroke-width="2.500" fill="none"/><path d="M14 45h92v6H14z" fill="${d}"/>`,
  ukis: `<circle cx="78" cy="58" r="21" fill="${d}"/><circle cx="78" cy="58" r="9" fill="${s}"/><circle cx="32" cy="66" r="13" fill="${d}"/><circle cx="32" cy="66" r="5" fill="${s}"/><path d="M20 40h32V16h34v28H72c-10 0-16 7-17 16H44c0-8-5-12-12-12s-12 3-12 6z" fill="${o}"/><path d="M58 21h22v16H58z" fill="${w}"/><path d="M30 40V22" stroke="${n}" stroke-width="5"/>`,
  statyba: `<path d="M18 62h26v14H18zM47 62h26v14H47zM76 62h26v14H76zM32 45h26v14H32zM61 45h26v14H61z" fill="${o}"/><path d="M46 28h26v14H46z" fill="#d9540a"/><path d="M84 10l22 14-14 4-4 12z" fill="${s}"/><path d="m86 12-14-6" stroke="${n}" stroke-width="6" stroke-linecap="round"/>`,
  grozis: `<rect x="26" y="34" width="28" height="44" rx="6" fill="${n}"/><rect x="33" y="22" width="14" height="12" fill="${s}"/><rect x="30" y="14" width="20" height="9" rx="3" fill="${d}"/><rect x="31" y="48" width="18" height="16" rx="2" fill="${w}"/><rect x="66" y="44" width="22" height="34" rx="3" fill="${d}"/><rect x="69" y="32" width="16" height="13" fill="${s}"/><path d="M70 32V18l14-6v20z" fill="${o}"/>`,
  kolekcijos: `<path d="M26 14h68v62H26z" fill="${o}"/><path d="M33 21h54v48H33z" fill="${w}"/><path d="M33 69V56l14-15 13 14 9-9 18 18v5z" fill="${n}"/><circle cx="72" cy="33" r="6" fill="${s}"/><circle cx="92" cy="70" r="14" fill="${d}"/><path d="m92 61 3 6 6 .8-4.500 4.300 1.200 6.200-5.700-3-5.700 3 1.200-6.200-4.500-4.300 6-.8z" fill="${w}"/>`,
  nt: `<path d="M24 42h72v36H24z" fill="${s}"/><path d="M14 44 60 10l46 34-5 6-41-30-41 30z" fill="${n}"/><path d="M52 54h16v24H52z" fill="${o}"/><path d="M32 52h13v12H32zM75 52h13v12H75z" fill="${w}"/><path d="M84 14h9v18l-9-7z" fill="${d}"/><circle cx="64" cy="66" r="1.800" fill="${d}"/>`,
  paslaugos: `<path d="M72 14a19 19 0 0 0-22 25L22 66a8 8 0 0 0 12 12l28-28a19 19 0 0 0 25-22L75 39l-11-3-3-11z" fill="${n}"/><circle cx="28" cy="72" r="3.500" fill="${w}"/><path d="m40 24-9-12-8 6 5 13 9 1 18 18 7-7z" fill="${s}"/><path d="m70 56 7-7 18 18a7 7 0 0 1-10 10z" fill="${o}"/>`,
  darbas: `<path d="M44 26V16a5 5 0 0 1 5-5h22a5 5 0 0 1 5 5v10h-7v-8H51v8z" fill="${d}"/><rect x="16" y="25" width="88" height="52" rx="7" fill="${n}"/><path d="M16 44c26 12 62 12 88 0v8c-26 12-62 12-88 0z" fill="${s}"/><rect x="53" y="44" width="14" height="15" rx="3" fill="${o}"/>`,
  verslui: `<path d="M18 78V40l22-14v14l22-14v14l22-14v52z" fill="${n}"/><path d="M84 78V12h14v66z" fill="${o}"/><path d="M26 50h10v9H26zM45 50h10v9H45zM64 50h10v9H64z" fill="${w}"/><path d="M42 78V66h16v12z" fill="${s}"/>`,
  kita: `<path d="M60 40 22 26v36l38 16z" fill="${n}"/><path d="M60 40l38-14v36L60 78z" fill="#1d4d92"/><path d="M22 26 60 13l38 13-38 14z" fill="${s}"/><path d="m41 19.500 38 13.500v13l-9 3.500V37L32 23z" fill="${o}"/>`,
});
export const art = c => `<svg viewBox="0 0 120 90" aria-hidden="true" focusable="false">${ART[c] || ART.namai}</svg>`;
const I = {
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 5 5"/>',
  home: '<path d="m4 11 8-7 8 7v9h-5v-6H9v6H4z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  heart: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  shop: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5"/>',
  cart: '<path d="M3 4h3l2.500 11h9L20 7H7"/><circle cx="9.500" cy="19" r="1.500"/><circle cx="16.500" cy="19" r="1.500"/>',
  photo: '<rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="9" cy="10" r="1.800"/><path d="m4 18 5-5 4 4 3-3 5 5"/>',
  box: '<path d="m4 8 8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
};
export const icon = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
