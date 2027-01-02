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
// Linijinės ikonos: 24×24, viena linija, apvalūs galai.
const I = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m16.200 16.200 4.300 4.300"/>',
  home: '<path d="m3.500 11 8.500-7.500 8.500 7.500M5.500 9.500v11h4.500v-6h4v6h4.500v-11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  turn: '<path d="M19 12a7 7 0 1 1-2.500-5.400M17 2.500v4.300h-4.300"/>',
  close: '<path d="m6.500 6.500 11 11M17.500 6.500l-11 11"/>',
  add: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  chat: '<path d="M6 4.500h12a2.500 2.500 0 0 1 2.500 2.500v7a2.500 2.500 0 0 1-2.500 2.500h-6L7.500 20v-3.500H6A2.500 2.500 0 0 1 3.500 14V7A2.500 2.500 0 0 1 6 4.500z"/>',
  user: '<circle cx="12" cy="8.500" r="4"/><path d="M4.500 20.500c.6-4 3.600-6 7.500-6s6.900 2 7.500 6"/>',
  bell: '<path d="M6.500 16.500V11a5.500 5.500 0 0 1 11 0v5.500l1.500 1.500H5zM10 20.500h4M12 3.500v2"/>',
  heart: '<path d="M12 20 4.800 12.700a4.700 4.700 0 0 1 6.600-6.600l.6.600.6-.600a4.700 4.700 0 0 1 6.600 6.600z"/>',
  back: '<path d="m14.500 5-7 7 7 7"/>',
  next: '<path d="m9.500 5 7 7-7 7"/>',
  shop: '<path d="M5 11.500v9h14v-9M3.500 9 5.500 3.500h13L20.500 9a2.800 2.800 0 0 1-5.600.300 2.900 2.900 0 0 1-5.800 0A2.800 2.800 0 0 1 3.500 9zM10 20.500V15h4v5.500"/>',
  cart: '<path d="M5 8.500h14l1 12H4zM8.500 11V7a3.500 3.500 0 0 1 7 0v4"/>',
  photo:
    '<rect x="3.500" y="5" width="17" height="14.500" rx="2"/><circle cx="8.800" cy="9.800" r="1.600"/><path d="m4 17 5-4.500 3.500 3 3-2.500 5 4"/>',
  box: '<path d="m4 7.500 8-4 8 4v9l-8 4-8-4zM4 7.500l8 4 8-4M12 11.500v9M8 5.500l8 4"/>',
  shield: '<path d="M12 3.500 19 6v5.500c0 4.500-2.800 7.500-7 9-4.200-1.500-7-4.500-7-9V6zM9 11.800l2.200 2.200 4-4.200"/>',
  tag: '<path d="M4 4h8l8.500 8.500-8 8L4 12zM8 8v.100"/>',
  list: '<path d="M4 5h5v5H4zM4 14h5v5H4zM13 6h7M13 9h5M13 15h7M13 18h5"/>',
  wallet:
    '<path d="M4 7.500V18a1.500 1.500 0 0 0 1.500 1.500h13A1.500 1.500 0 0 0 20 18V9a1.500 1.500 0 0 0-1.500-1.500zM4 7.500A2 2 0 0 1 6 5h11v2.500M16 13.500h.100"/>',
  doc: '<path d="M6 3.500h8l4 4v13H6zM14 3.500v4h4M9 12h6M9 15.500h6"/>',
  chart: '<path d="M4 20.500h16M6.500 20V13M12 20V5M17.500 20V9.500"/>',
  lock: '<rect x="5" y="10.500" width="14" height="10" rx="1.500"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500M12 14.500v2"/>',
  drabuziai: '<path d="m8.500 4-5 3 2 4.500 2-1V20h9v-9.500l2 1 2-4.500-5-3a3.500 3.500 0 0 1-7 0z"/>',
  vaikams:
    '<circle cx="12" cy="13" r="7.500"/><circle cx="5.800" cy="6.800" r="2.300"/><circle cx="18.200" cy="6.800" r="2.300"/><path d="M9.300 11.800v.100M14.700 11.800v.100M9.500 15.500c1.400 1.300 3.600 1.300 5 0"/>',
  namai:
    '<path d="M6 11V7.500A2.500 2.500 0 0 1 8.500 5h7A2.500 2.500 0 0 1 18 7.500V11M6 13.500V13a2 2 0 1 0-2.500 1.900V18h17v-3.100A2 2 0 1 0 18 13v1.500H6zM6 18v2M18 18v2"/>',
  elektronika: '<rect x="5" y="5" width="14" height="10" rx="1.500"/><path d="M2.500 18.500h19"/>',
  telefonai: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18.200h2"/>',
  sportas: '<path d="M8.500 12h7M6 7v10M8.500 8.500v7M18 7v10M15.500 8.500v7M3.500 10v4M20.500 10v4"/>',
  knygos:
    '<path d="M12 6.500C10 5 7 4.500 3.500 5v13.500c3.500-.5 6.500 0 8.500 1.500 2-1.500 5-2 8.500-1.500V5C17 4.500 14 5 12 6.500zM12 6.500V20"/>',
  transportas: '<path d="M4 16.500v-4l2-5.500h12l2 5.500v4zM4 12.500h16M7 16.500v2M17 16.500v2M7.500 14.500h.100M16.500 14.500h.100"/>',
  maistas:
    '<path d="M12 8c-2-2-7.500-1.500-7.500 4 0 4.500 3 8.500 5 8.500 1 0 1.500-.500 2.500-.500s1.500.500 2.500.500c2 0 5-4 5-8.500 0-5.500-5.500-6-7.500-4zM12 8c0-2 1-4 3-4.500"/>',
  grozis: '<path d="M9 11V6.500L14 4v7M8 11h7v3H8zM7 14h9v6.500H7z"/>',
  hobis: '<path d="M9 17.500V6l10-2v11.500"/><circle cx="6.500" cy="17.500" r="2.500"/><circle cx="16.500" cy="15.500" r="2.500"/>',
  kolekcijos:
    '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M7.500 7.500h9v9h-9zM7.500 14.500l3-3 2.500 2.500 1.500-1 2 1.500"/>',
  irankiai: '<path d="M4 6h10v5H4zM14 7.500h3.500v2H14M17.500 8.500h3M7 11l-1 7.500h4.500L11 11"/>',
  sodas:
    '<path d="M12 14V7M12 10c0-3.500 2.500-5.500 6.500-5.500 0 4-2.500 5.500-6.500 5.500zM12 12.500c0-3-2-4.500-5.500-4.500 0 3 2 4.500 5.500 4.500zM7 14h10l-1.500 6.500h-7z"/>',
  ukis: '<circle cx="16" cy="15.500" r="4.500"/><circle cx="6" cy="17.500" r="2.500"/><path d="M8.500 17.500h3M4 15V10.500h6V5h7v6M10 10.500l1.800 3.300M6.500 10.500V7"/>',
  statyba: '<path d="M4 20V6h16v14zM4 10.700h16M4 15.300h16M12 6v4.700M8 10.700v4.600M16 10.700v4.600M12 15.300V20"/>',
  gyvunams:
    '<path d="M12 12c-3 0-5.500 3-5.500 5.300 0 2 1.700 2.500 3 2.200 1.700-.4 3.300-.4 5 0 1.300.3 3-.2 3-2.200C17.500 15 15 12 12 12z"/><circle cx="5" cy="11.500" r="1.600"/><circle cx="9.300" cy="7" r="1.800"/><circle cx="14.700" cy="7" r="1.800"/><circle cx="19" cy="11.500" r="1.600"/>',
  nt: '<path d="M6 20.500v-17h8v17M14 9h4.500v11.500M3.500 20.500h17M9 7.500h2M9 11h2M9 14.500h2"/>',
  paslaugos: '<path d="M14.500 9.500 19 5a5 5 0 0 0-6.500 6L4.500 19l1.800 1.500L14 13a5 5 0 0 0 6.200-6z"/>',
  darbas: '<rect x="3.500" y="7.500" width="17" height="12" rx="1.500"/><path d="M9 7.500V5h6v2.500M3.500 12.500h17M12 11.500v2"/>',
  verslui: '<path d="M4 20.500v-10l5 3v-3l5 3V4h4.500v16.500zM8 17h2M13 17h2"/>',
  kita: '<circle cx="6" cy="12" r="1.300"/><circle cx="12" cy="12" r="1.300"/><circle cx="18" cy="12" r="1.300"/>',
};
export const icon = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
