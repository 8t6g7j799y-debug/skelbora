// Neseniai žiūrėti skelbimai. Sąrašas laikomas tik šiame įrenginyje ir serveriui nesaugomas.
const KEY = 'skelbora-ziureti',
  MAX = 12;
let memory = [];
export function recentIds() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, MAX) : [];
  } catch {
    return memory; // naršyklė gali neleisti saugoti
  }
}
const save = ids => {
  memory = ids;
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* lieka tik šio apsilankymo atmintyje */
  }
};
export const remember = id => save([id, ...recentIds().filter(x => x !== id)].slice(0, MAX));
export const forgetRecent = () => save([]);

/* Paskutinės paieškos: tik žodžiai ir tik šiame įrenginyje. */
const WORDS = 'skelbora-ieskota';
let words = [];
export function recentWords() {
  try {
    const v = JSON.parse(localStorage.getItem(WORDS) ?? '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return words;
  }
}
const keep = list => {
  words = list;
  try {
    localStorage.setItem(WORDS, JSON.stringify(list));
  } catch {
    /* lieka tik šio apsilankymo atmintyje */
  }
};
export const rememberWords = t => keep([t, ...recentWords().filter(x => x.toLowerCase() !== t.toLowerCase())].slice(0, 6));
export const forgetWords = () => keep([]);
