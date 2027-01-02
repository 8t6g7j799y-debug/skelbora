// Nebaigtas skelbimas saugomas paskyroje, kad jį būtų galima tęsti ir kitame įrenginyje.
// Kol serveris nepasiekiamas, tekstas laikomas šiame įrenginyje.
import { api } from '../api.js';
import { rename } from '../router.js';
import { state } from '../state.js';
import { formState } from './listing-form.js';
import { needsSync, syncPics } from './pics.js';
const KEY = 'skelbora-juodrastis';
/** Šiame įrenginyje likęs tekstas, kurio serveris dar negavo. id – kuriam juodraščiui jis priklauso. */
export function localDraft(id = null) {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return d && d.user === state.me?.id && d.id === id && d.at > Date.now() - 14 * 864e5 && typeof d.form === 'object' ? d.form : null;
  } catch {
    return null;
  }
}
const keep = v => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ user: state.me.id, at: Date.now(), id: v.draftId ?? null, form: v.form }));
  } catch {
    /* naršyklė gali neleisti saugoti */
  }
};
export const dropLocal = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nėra ko valyti */
  }
};
const say = (v, text) => {
  const el = v === state.view && document.getElementById('draft-state');
  if (el && el.textContent !== text) el.textContent = text;
};
const worth = v => v.pics.length > 0 || [v.form?.title, v.form?.description, v.form?.price].some(x => String(x ?? '').trim());

/** Išsaugo tekstą ir nuotraukas. Darbai vykdomi po vieną, kad du vienu metu nesukurtų dviejų juodraščių. */
export function saveDraft(v) {
  const job = async () => {
    if (!v.draft || v.id || v.lost) return;
    if (v.el?.isConnected) v.form = formState(v.el);
    if (!v.draftId && !worth(v)) return;
    const form = v.form ?? {},
      text = JSON.stringify(form);
    try {
      if (!v.draftId) {
        v.draftId = (await api('POST', '/drafts', { form })).id;
        if (v === state.view) rename(`ikelti?juodrastis=${v.draftId}`); // perkrovus puslapį tęsiama nuo čia
      } else if (text !== v.saved) await api('PUT', '/drafts/' + v.draftId, { form });
      v.saved = text;
      if (JSON.stringify(v.form ?? {}) === text) dropLocal();
      if (needsSync(v)) {
        say(v, 'Saugomos nuotraukos…');
        await syncPics(v, '/drafts/' + v.draftId);
      }
      say(v, 'Juodraštis išsaugotas.');
    } catch (e) {
      v.lost = e.status === 404;
      say(v, v.lost ? 'Šis juodraštis jau paskelbtas arba ištrintas kitame lange.' : 'Juodraščio išsaugoti nepavyko, bandysime dar kartą.');
      throw e;
    }
  };
  return (v.job = (v.job ?? Promise.resolve()).then(job, job));
}
/** Po pakeitimo palaukiame, kol žmogus nustos rašyti. Nepavykus bandoma vėl po kito pakeitimo arba ryšiui grįžus. */
export function draftSoon(v, wait = 900) {
  if (!v?.draft || v.id) return;
  const el = document.querySelector('[data-form=listing]');
  if (el && v === state.view) {
    v.el = el;
    v.form = formState(el);
    if (worth(v)) keep(v);
  }
  clearTimeout(v.timer);
  v.timer = setTimeout(() => saveDraft(v).catch(() => {}), wait);
}
addEventListener('online', () => draftSoon(state.view, 0));
