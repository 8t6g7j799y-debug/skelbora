// Bendra būsena ir demonstracijos požymis.

export const DEMO = globalThis.SKELBORA_DEMO;

export const root = document.getElementById('app');

export const H = DEMO ? '#' : '/';

export const back = [];

/** Bendra naršyklės būsena. Kiti moduliai ją keičia per state.*, todėl visi mato tą patį. */
export const state = {
  me: null,
  unread: { notifications: 0, messages: 0, cart: 0 },
  path: '', // dabartinis adresas be pradinio „/“
  view: {}, // atidaryto puslapio duomenys
  timer: undefined, // pokalbio atnaujinimas
  turn: 0, // apsaugo, kad lėtesnis senas atsakymas neperpieštų naujo puslapio
  afterLogin: '', // kur grįžti prisijungus
  last: '', // paskutinis viešas puslapis: į jį grįžtama prisijungus
  failed: false, // puslapio parodyti nepavyko: ryšiui grįžus bandoma dar kartą
  live: false, // ar veikia gyvas ryšys su serveriu
  onPage: null, // kviečiama nupiešus puslapį
  feat: null, // serveryje įjungtos galimybės
};
