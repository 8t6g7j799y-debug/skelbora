// CSV skaičiuoklėms: kabliataškis, lietuviškas kablelis ir apsauga nuo formulių.
export const cell = v => {
  const s = String(v ?? '');
  // Tekstą, prasidedantį šiais ženklais, skaičiuoklė palaikytų formule. Paprasti skaičiai praleidžiami.
  return `"${(/^[=+\-@\t\r]/.test(s) && !/^-?\d+(,\d+)?$/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`;
};
export const money = c => (c / 100).toFixed(2).replace('.', ',');
