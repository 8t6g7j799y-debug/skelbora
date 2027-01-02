// Skelbimų valdymas, atostogos, įkėlimas iš lentelės.
import { drawBulk, newGroup, readBulk } from '../components/bulk.js';
import { countPicked } from '../components/pick.js';
import { openPreview } from '../components/preview.js';
import { draftSoon, dropLocal } from '../components/draft.js';
import { api, refreshMe } from '../api.js';
import { drawPics } from '../components/listing-form.js';
import { editPhoto } from '../components/photo-editor.js';
import { nav, render } from '../router.js';
import { esc, eur, euros } from '../format.js';
import { IMPORT_COLS } from '../shared.js';
import { DEMO, state } from '../state.js';
import { area, ask, toast } from '../ui.js';

/** Klausia sumos ir pasiūlo tris patogias: 10, 15 ir 20 % mažesnes. */
function askSum(title, text, label, ok, run) {
  const { priceCents } = state.view.l,
    step = priceCents >= 2000 ? 100 : 10,
    quick = [...new Set([10, 15, 20].map(p => Math.round((priceCents * (100 - p)) / 100 / step) * step))].filter(
      x => x > 0 && x < priceCents,
    );
  ask(
    title,
    `<p>${text}</p>${quick.length ? `<div class="row even" role="group" aria-label="Siūlomos kainos">${quick.map(x => `<button type="button" class="b alt" data-sum="${x}">${eur(x)}</button>`).join('')}</div>` : ''}<label>${label}<input name="amount" id="pr-sum" inputmode="decimal" required></label>`,
    ok,
    v => run(euros(v.amount)),
  );
  const box = document.getElementById('pr-sum');
  box.form.addEventListener('click', e => {
    if (e.target.dataset.sum) box.value = (e.target.dataset.sum / 100).toFixed(2).replace('.', ',').replace(',00', '');
  });
}

export default {
  async 'payout-account'() {
    location.assign((await api('POST', '/me/payout-account', {})).url);
  },
  payout: b =>
    ask(
      'Išsimokėti pinigus?',
      `<p>Į jūsų banką bus išsiųsta <b>${esc(b.dataset.sum)}</b>, visa balanso suma. Dažniausiai pinigai ateina per kelias darbo dienas.</p>`,
      'Išsimokėti',
      async () => {
        await api('POST', '/me/payout', {});
        toast('Išmoka pradėta.');
        render(true);
      },
    ),
  away(b) {
    const on = !!b.dataset.on,
      run = async () => {
        const r = await api('POST', '/me/away', { on });
        toast(
          on
            ? `Paslėpta skelbimų: ${r.changed}.${r.kept ? ` Liko matomi: ${r.kept}, juos užsakė ir laukia atsakymo.` : ''}`
            : `Vėl matomi skelbimai: ${r.changed}.`,
        );
        render(true);
      };
    return on
      ? ask(
          'Išvykstate?',
          '<p>Aktyvūs skelbimai bus paslėpti. Matomi liks tik tie, kurių pirkėjai laukia jūsų atsakymo. Jau priimtus užsakymus vis tiek reikia įvykdyti.</p>',
          'Paslėpti skelbimus',
          run,
        )
      : run();
  },
  'imp-sample'() {
    const q = v => (/[";\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v),
      rows = [
        [...IMPORT_COLS, 'Medžiaga'],
        [
          'Ąžuolinė pjaustymo lentelė',
          'Rankų darbo, alyvuota. Matmenys 40 × 25 cm.',
          '24,90',
          'Baldai ir namai',
          'Namai ir buitis',
          'Nauja',
          state.me.city || 'Vilnius',
          '12',
          'Paštomatas, Kurjeris',
          'Ąžuolas',
        ],
        [
          'Medinė taburetė',
          'Tvirta, tinka virtuvei ir dirbtuvėms.',
          '45',
          'Baldai ir namai',
          'Baldai',
          'Nauja',
          state.me.city || 'Vilnius',
          '3',
          'Atsiėmimas vietoje',
          'Beržas',
        ],
      ];
    const csv = rows.map(r => r.map(q).join(';')).join('\r\n');
    if (DEMO) {
      document.getElementById('imp-text').value = csv;
      return toast('Pavyzdys įrašytas. Paspauskite „Patikrinti“.');
    }
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'SKELBORA-prekes.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  async 'imp-go'() {
    const publish = document.getElementById('imp-pub').checked,
      { added } = await api('POST', '/listings/import', { items: state.view.rows.map(r => r.item), publish });
    toast(`Įkelta skelbimų: ${added}.`);
    nav('mano');
  },
  stock() {
    ask(
      'Prekių kiekis',
      `<label>Kiek turite dabar?<input name="n" type="number" min="1" max="100000" value="${state.view.l.stock || 1}" required></label>`,
      'Išsaugoti',
      async v => {
        await api('POST', `/listings/${state.view.l.id}/stock`, { stock: Number(v.n) });
        toast('Kiekis pakeistas.');
        render(true);
      },
    );
  },
  preview: b => openPreview(b.form),
  pick(b) {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', on);
    b.textContent = on ? 'Baigti' : 'Pasirinkti kelis';
    document.getElementById('results').classList.toggle('picking', on);
    document.querySelector('.pickbar').hidden = !on;
    if (!on) for (const x of document.querySelectorAll('.pick')) x.checked = false;
    countPicked();
  },
  'pick-all'() {
    const all = [...document.querySelectorAll('.pick')],
      on = all.some(x => !x.checked);
    for (const x of all) x.checked = on;
    countPicked();
  },
  'pick-do'(b) {
    const ids = [...document.querySelectorAll('.pick:checked')].map(x => x.value),
      action = b.dataset.do,
      run = async v => {
        const sum = { done: 0, skipped: [] };
        for (let i = 0; i < ids.length; i += 100) {
          const d = await api('POST', '/listings/bulk', { ids: ids.slice(i, i + 100), action, percent: v && Number(v.percent) });
          sum.done += d.done;
          sum.skipped.push(...d.skipped);
        }
        await render(true);
        if (!sum.skipped.length) return toast(`Atlikta, skelbimų: ${sum.done}.`);
        ask(
          `Atlikta: ${sum.done} iš ${ids.length}`,
          `<p>Šių pakeisti nepavyko:</p><ul>${sum.skipped.map(x => `<li><b>${esc(x.title || 'Skelbimas')}</b>: ${esc(x.why)}</li>`).join('')}</ul>`,
          'Supratau',
          async () => {},
        );
      };
    if (!ids.length) return toast('Pažymėkite bent vieną skelbimą.');
    const n = `Pasirinkta skelbimų: ${ids.length}.`;
    if (action === 'active') return run();
    if (action === 'price')
      return ask(
        'Atpiginti pasirinktus',
        `<p>${n} Įsiminusiems pranešime, jei kaina sumažės bent 5 %.</p><label>Nuolaida, %<input name="percent" type="number" inputmode="numeric" min="1" max="90" step="1" value="10" required></label>`,
        'Atpiginti',
        run,
      );
    ask(
      action === 'hidden' ? 'Paslėpti pasirinktus?' : 'Pašalinti pasirinktus?',
      `<p>${n} Laukiančios pirkimo užklausos bus atšauktos.${action === 'removed' ? ' Pašalintų skelbimų atkurti negalėsite.' : ''}</p>`,
      action === 'hidden' ? 'Paslėpti' : 'Pašalinti',
      run,
    );
  },
  st(b) {
    const to = b.dataset.to,
      run = async () => {
        await api('POST', `/listings/${b.dataset.id ?? state.view.l.id}/status`, { status: to });
        toast('Išsaugota.');
        to === 'removed' ? nav('mano') : render(true);
      };
    return to === 'active'
      ? run()
      : ask(
          { hidden: 'Paslėpti skelbimą?', sold: 'Pažymėti parduotu?', removed: 'Pašalinti skelbimą?' }[to],
          `<p>Laukiančios pirkimo užklausos bus atšauktos.${to === 'removed' ? ' Pašalinto skelbimo atkurti negalėsite.' : ''}</p>`,
          'Patvirtinti',
          run,
        );
  },
  async 'draft-rm'(b) {
    const { id } = b.dataset;
    ask('Ištrinti juodraštį?', '<p>Tekstas ir nuotraukos bus ištrinti. Atkurti jų negalėsite.</p>', 'Ištrinti', async () => {
      await api('DELETE', '/drafts/' + id);
      dropLocal();
      toast('Juodraštis ištrintas.');
      state.view.draft = false;
      nav('juodrasciai', true);
    });
  },
  'bulk-join'(b) {
    readBulk();
    const { groups } = state.view,
      i = Number(b.dataset.g),
      [g] = groups.splice(i, 1),
      to = groups[i - 1];
    to.pics.push(...g.pics);
    to.title ||= g.title;
    to.price ||= g.price;
    drawBulk();
  },
  'bulk-split'(b) {
    readBulk();
    const { groups } = state.view,
      i = Number(b.dataset.g);
    groups.splice(i + 1, 0, newGroup(groups[i].pics.splice(Number(b.dataset.k))));
    drawBulk();
  },
  'bulk-rm'(b) {
    readBulk();
    const { groups } = state.view,
      g = groups[b.dataset.g],
      [x] = g.pics.splice(b.dataset.k, 1);
    URL.revokeObjectURL(x.url);
    if (x.id) g.gone.push(x.id);
    if (!g.pics.length) groups.splice(b.dataset.g, 1);
    drawBulk();
  },
  'bulk-one'() {
    readBulk();
    state.view.groups = state.view.groups.flatMap(g => g.pics.map((p, k) => (k ? newGroup([p]) : { ...g, pics: [p] })));
    drawBulk();
  },
  /** Perkelia nuotrauką per vieną vietą. */
  move(b) {
    const { pics } = state.view,
      from = Number(b.dataset.k),
      to = from + Number(b.dataset.by);
    if (!pics[to]) return;
    [pics[from], pics[to]] = [pics[to], pics[from]];
    drawPics();
    draftSoon(state.view);
    document.querySelector(`#pics [data-act=move][data-k="${to}"][data-by="${b.dataset.by}"]`)?.focus();
  },
  async 'edit-photo'(b) {
    const v = state.view,
      x = v.pics[b.dataset.k],
      blob = await editPhoto(x.blob ?? x.src ?? x.url);
    if (!blob || v !== state.view || !v.pics.includes(x)) return;
    if (x.url.startsWith('blob:')) URL.revokeObjectURL(x.url);
    Object.assign(x, { blob, url: URL.createObjectURL(blob) });
    drawPics();
    draftSoon(v, 0);
  },
  price() {
    const { l } = state.view;
    askSum(
      'Sumažinti kainą',
      `Dabar ${eur(l.priceCents)}. ${l.favs ? `Skelbimą įsiminė ${l.favs}: sumažinus bent 5 %, jiems pranešime.` : 'Mažesnė kaina rodoma su žyme „Kaina sumažinta“.'}`,
      'Nauja kaina, €',
      'Sumažinti',
      async cents => {
        const { told } = await api('POST', `/listings/${l.id}/price`, { priceCents: cents });
        toast(told ? `Kaina sumažinta. Pranešta žmonių: ${told}.` : 'Kaina sumažinta.');
        render(true);
      },
    );
  },
  promo() {
    const { l } = state.view;
    askSum(
      'Pasiūlyti įsiminusiems',
      `Skelbimo kaina ${eur(l.priceCents)} nesikeis. Mažesnę matys tik tie, kas prekę įsiminė (${l.favs}), ir galės sutikti per 48 valandas. Kas jie, sužinosite tik jiems sutikus.`,
      'Kaina jiems, €',
      'Pasiūlyti',
      async cents => {
        const { told } = await api('POST', `/listings/${l.id}/promo`, { amountCents: cents });
        toast(`Pasiūlymas išsiųstas. Gavo žmonių: ${told}.`);
        render(true);
      },
    );
  },
  async 'rm-avatar'() {
    await api('DELETE', '/me/avatar');
    await refreshMe();
    render(true);
  },
  'rm-pic'(b) {
    const v = state.view,
      [x] = v.pics.splice(b.dataset.k, 1);
    if (x.url.startsWith('blob:')) URL.revokeObjectURL(x.url);
    if (x.id) v.gone.push(x.id);
    drawPics();
    draftSoon(v);
  },
  appeal() {
    ask('Apeliacija', area('Kodėl nesutinkate? <small>Bent 10 simbolių</small>', 'text', 10, 2000), 'Pateikti', async f => {
      await api('POST', `/listings/${state.view.l.id}/appeal`, f);
      toast('Apeliacija pateikta.');
      render(true);
    });
  },
};
