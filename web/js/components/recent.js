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
