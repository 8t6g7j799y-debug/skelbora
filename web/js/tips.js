// Patarimai pardavėjui: ką pirmiausia keisti skelbime. Remiamasi tik to skelbimo skaičiais, ne spėjimais apie rinką.
/** Kainą verta keisti tik tada, kai skelbimą jau pamatė pakankamai žmonių. */
const SEEN = 20;
/**
 * @param {{views:number, favs:number, chats:number, orders:number, waiting:number, photos:number, words:number, days:number, left:number, priceCents:number, promoAt:string|null}} x
 * @returns {{level:number, text:string, to:'chat'|'edit'|'item', label:string}|null} level – kuo didesnis, tuo svarbiau
 */
export function tipFor(x) {
  const t = (level, text, to, label) => ({ level, text, to, label });
  if (x.waiting) return t(9, `Neatsakyta pirkėjų: ${x.waiting}. Atsakykite, kol jie dar domisi.`, 'chat', 'Atsakyti');
  if (x.left <= 7) return t(8, `Skelbimas baigsis ${x.left <= 1 ? 'šiandien' : `po ${x.left} d.`}`, 'item', 'Pratęsti');
  if (!x.photos) return t(7, 'Nėra nuotraukų. Pirkėjai tokius skelbimus dažniausiai praleidžia.', 'edit', 'Pridėti nuotraukų');
  if (x.days < 3) return null; // dar per anksti spręsti
  if (x.views >= SEEN && !x.orders) {
    if (x.favs && x.priceCents > 1 && !x.promoAt)
      return t(6, `Įsiminė ${x.favs}, bet dar niekas nenupirko. Pasiūlykite jiems mažesnę kainą.`, 'item', 'Pasiūlyti');
    if (!x.favs && !x.chats)
      return x.photos < 3
        ? t(
            5,
            `Žiūri, bet nesidomi, o nuotraukų tik ${x.photos}. Parodykite daiktą iš arčiau ir iš kitų pusių.`,
            'edit',
            'Pridėti nuotraukų',
          )
        : x.priceCents > 1
          ? t(5, 'Žiūri, bet niekas neįsiminė ir neparašė. Gali būti per didelė kaina.', 'item', 'Keisti kainą')
          : null;
  }
  if (x.words < 8) return t(4, 'Aprašymas labai trumpas. Parašykite dydį, būklę ir trūkumus.', 'edit', 'Papildyti');
  if (x.photos < 2) return t(3, 'Tik viena nuotrauka. Pridėkite dar bent dvi.', 'edit', 'Pridėti nuotraukų');
  if (x.days >= 7 && x.views < SEEN / 2)
    return t(2, 'Mažai kas randa. Į pavadinimą įrašykite tai, ko ieškotų pirkėjas: daiktą, markę, dydį.', 'edit', 'Keisti pavadinimą');
  return null;
}
