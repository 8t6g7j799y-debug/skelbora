// Nebaigto skelbimo tekstas. Laikomas tik šiame įrenginyje, atskirai kiekvienai paskyrai. Nuotraukos neišsaugomos.
import { state } from '../state.js';
const KEY = 'skelbora-juodrastis';
export function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return d && d.user === state.me?.id && d.at > Date.now() - 14 * 864e5 && typeof d.form === 'object' ? d.form : null;
  } catch {
    return null;
  }
}
export function saveDraft(form) {
  try {
    if (form.title?.trim() || form.description?.trim())
      localStorage.setItem(KEY, JSON.stringify({ user: state.me.id, at: Date.now(), form }));
    else localStorage.removeItem(KEY);
  } catch {
    /* naršyklė gali neleisti saugoti */
  }
}
export const dropDraft = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nėra ko valyti */
  }
};
