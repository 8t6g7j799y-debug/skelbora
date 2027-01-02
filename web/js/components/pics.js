// Skelbimo nuotraukos: vienas sąrašas ir įkeltoms, ir dar ne. { id? – jau serveryje, blob? – laukia įkėlimo, url – kas rodoma }
import { api } from '../api.js';

/** Jau serveryje esančių nuotraukų sąrašas. order – serverio tvarka, gone – kurias reikia ištrinti. */
export const picState = (images = []) => ({ pics: images.map(i => ({ ...i })), order: images.map(i => i.id), gone: [] });

export const needsSync = v => v.gone.length > 0 || v.pics.some(p => p.blob) || v.pics.map(p => p.id).join() !== v.order.join();

/** Suvienodina serverį su tuo, ką mato žmogus. Nutrūkus ryšiui kitą kartą tęsiama nuo tos pačios vietos. base – „/drafts/ID“ arba „/listings/ID“. */
export async function syncPics(v, base) {
  for (;;) {
    while (v.gone.length) {
      await api('DELETE', `${base}/images/${v.gone[0]}`).catch(e => {
        if (e.status !== 404) throw e;
      });
      v.order = v.order.filter(id => id !== v.gone[0]);
      v.gone.shift();
    }
    const x = v.pics.find(p => p.blob);
    if (!x) break;
    const { blob } = x,
      { id } = await api('POST', `${base}/images${x.id ? '?replace=' + x.id : ''}`, blob, true);
    if (!x.id) v.order.push(id);
    x.id = id;
    if (x.blob === blob) {
      x.src = blob; // kad vėl redaguojant nereikėtų siųstis
      delete x.blob;
    }
    if (!v.pics.includes(x)) v.gone.push(id); // kol kėlėme, žmogus ją pašalino
  }
  const ids = v.pics.map(p => p.id);
  if (ids.length > 1 && ids.join() !== v.order.join()) await api('PUT', `${base}/images/order`, { ids });
  v.order = ids;
}
