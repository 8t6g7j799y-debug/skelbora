// Administratoriaus sprendimai.
import { api } from '../api.js';
import { esc, eur } from '../format.js';
import { nav, render } from '../router.js';
import { state } from '../state.js';
import { area, ask, toast } from '../ui.js';

/** Dažniausi motyvai: telefone pakanka paspausti, tekstą galima papildyti. */
const REASONS = {
  remove: ['Draudžiama prekė.', 'Klaidinantis aprašymas arba nuotraukos.', 'Įtariama apgaulė.', 'Pasikartojantis skelbimas.'],
  suspend: ['Įtariama apgaulė.', 'Pakartotiniai taisyklių pažeidimai.', 'Įžeidžiantis bendravimas.'],
  warn: ['Bendraukite pagarbiai.', 'Neprašykite mokėti už SKELBOROS ribų.', 'Nurodykite tikslią informaciją apie prekę.'],
  none: ['Taisyklių pažeidimo neradome.', 'Trūksta įrodymų. Turėdami daugiau informacijos, praneškite dar kartą.'],
  restore: ['Patikrinome dar kartą: pažeidimo nėra.', 'Trūkumai ištaisyti.'],
  keep: ['Patikrinome dar kartą: sprendimas pagrįstas.'],
  buyer: ['Prekė neatitinka aprašymo.', 'Prekė negauta.', 'Prekė atkeliavo sugadinta.'],
  seller: ['Prekė atitinka aprašymą.', 'Siunta pristatyta.', 'Pirkėjas nepateikė įrodymų.'],
  photo: ['Nuotrauka neatitinka prekės.', 'Netinkamas turinys.', 'Matomi asmens duomenys.'],
  review: ['Įžeidžiantis turinys.', 'Nesusijęs su pirkimu.', 'Atskleidžiami asmens duomenys.'],
};
export function reasonAsk(title, ok, kind, run, note = '') {
  ask(
    title,
    `${note && `<p>${note}</p>`}<div class="chips" role="group" aria-label="Dažni motyvai">${REASONS[kind].map(t => `<button type="button" class="chip" data-reason>${t}</button>`).join('')}</div>${area('Sprendimo motyvas <small>Matys susiję naudotojai</small>', 'reason', 5, 500)}`,
    ok,
    async f => {
      await run(f.reason);
      toast('Sprendimas įrašytas.');
      if (state.path.startsWith('gincas/')) nav('admin');
      else render(true);
    },
  );
  const box = document.querySelector('dialog [name=reason]');
  box.form.addEventListener('click', e => {
    if (e.target.hasAttribute('data-reason')) box.value = e.target.textContent;
  });
}

export default {
  async 'fb-done'(b) {
    await api('POST', `/admin/feedback/${b.dataset.id}/done`, {});
    render(true);
  },
  'adm-report'(b) {
    const { id, ids, up } = b.dataset,
      n = ids.split(',').length,
      [title, ok, note] = {
        remove: [
          'Pašalinti skelbimą',
          'Pašalinti',
          'Pardavėjas gaus motyvą ir galės pateikti apeliaciją. Laukiančios pirkimo užklausos bus atšauktos.',
        ],
        warn: ['Įspėti naudotoją', 'Įspėti', 'Naudotojas gaus įspėjimą su jūsų motyvu. Paskyra liks veikti.'],
        suspend: ['Apriboti paskyrą', 'Apriboti', 'Naudotojas bus atjungtas, jo skelbimai nebus rodomi. Motyvą gaus el. paštu.'],
      }[up] ?? [
        'Pažeidimo nėra',
        'Atmesti',
        n > 1 ? `Bus atmesti visi pranešimai (${n}), pranešę žmonės gaus motyvą.` : 'Pranešęs žmogus gaus motyvą.',
      ];
    reasonAsk(
      title,
      ok,
      up ?? 'none',
      r => api('POST', '/admin/reports/' + id, { upheld: !!up, measure: up, ids: ids.split(','), reason: r }),
      note,
    );
  },
  'adm-support': b =>
    ask(
      'Atsakyti',
      `<p>Atsakymą išsiųsime adresu <b>${esc(b.dataset.to)}</b>.</p>${area('Atsakymas', 'reply', 5, 3000)}`,
      'Siųsti atsakymą',
      async f => {
        await api('POST', '/admin/support/' + b.dataset.id, { reply: f.reply });
        toast('Atsakymas išsiųstas.');
        render(true);
      },
    ),
  'adm-appeal': b =>
    reasonAsk(b.dataset.up ? 'Patenkinti apeliaciją' : 'Atmesti apeliaciją', 'Patvirtinti', b.dataset.up ? 'restore' : 'keep', r =>
      api('POST', '/admin/appeals/' + b.dataset.id, { accepted: !!b.dataset.up, reason: r }),
    ),
  'adm-order'(b) {
    const { id, win, refund, payout } = b.dataset,
      buyer = win === 'buyer';
    reasonAsk(
      buyer ? 'Spręsti pirkėjo naudai' : 'Spręsti pardavėjo naudai',
      'Patvirtinti',
      win,
      r => api('POST', `/admin/orders/${id}/resolve`, { winner: win, reason: r }),
      `${!refund ? '' : buyer ? `Pirkėjui bus grąžinta <b>${eur(Number(refund))}</b>. ` : `Pardavėjui bus pervesta <b>${eur(Number(payout))}</b>. `}Užsakymas bus užbaigtas, sprendimo atšaukti nebus galima.`,
    );
  },
  'adm-user': b =>
    b.dataset.to === 'active'
      ? reasonAsk('Atkurti paskyrą', 'Atkurti', 'restore', r =>
          api('POST', `/admin/users/${b.dataset.id}/status`, { status: 'active', reason: r }),
        )
      : reasonAsk(
          'Apriboti paskyrą',
          'Apriboti',
          'suspend',
          r => api('POST', `/admin/users/${b.dataset.id}/status`, { status: 'suspended', reason: r }),
          'Naudotojas bus atjungtas, jo skelbimai nebus rodomi. Motyvą gaus el. paštu ir galės pateikti apeliaciją.',
        ),
  'adm-remove': b =>
    reasonAsk('Pašalinti skelbimą', 'Pašalinti', 'remove', r => api('POST', `/admin/listings/${b.dataset.id}/remove`, { reason: r })),
  async 'adm-ok'(b) {
    await api('POST', `/admin/listings/${b.dataset.id}/approve`, {});
    render(true);
  },
  async 'adm-seen'() {
    await api('POST', '/admin/photos/seen', { ids: state.view.photos });
    render();
  },
  'adm-photo': b =>
    reasonAsk('Pašalinti nuotrauką', 'Pašalinti', 'photo', r => api('POST', `/admin/photos/${b.dataset.id}/remove`, { reason: r })),
  'adm-review': b =>
    reasonAsk('Paslėpti atsiliepimą', 'Paslėpti', 'review', r => api('POST', `/admin/reviews/${b.dataset.id}/hide`, { reason: r })),
};
