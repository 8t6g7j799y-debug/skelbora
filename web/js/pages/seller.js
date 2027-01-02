// Pardavėjo įrankiai: skelbimai, pinigai, įkėlimas iš lentelės, statistika.
import { api, features } from '../api.js';
import { icon } from '../art.js';
import { day, esc, eur, opts, when } from '../format.js';
import { CONFIRM, IMPORT_MAX, LISTING_STATUS, PAYMENT_STATUS } from '../shared.js';
import { tipFor } from '../tips.js';
import { DEMO, H, state } from '../state.js';
import { TEST, act, bundleText, empty, go, moreBtn, page, pic } from '../ui.js';

const DAY = 864e5;
const mineRow = l => {
  const left = l.status === 'active' && l.expiresAt ? Math.ceil((new Date(l.expiresAt) - Date.now()) / DAY) : 99,
    away = l.away && l.status === 'hidden',
    st = (to, label) => act('st', label, 'b alt sm', `data-id="${l.id}" data-to="${to}"`);
  return `<div class="li mine">${away || !['active', 'hidden'].includes(l.status) ? '<i class="nopick"></i>' : `<input type="checkbox" class="pick" value="${l.id}" aria-label="Pasirinkti: ${esc(l.title)}">`}${pic(l)}<div>${go('skelbimas/' + l.id, `<b>${esc(l.title)}</b>`)}<div class="row"><span>${eur(l.priceCents)}</span><span class="tag ${l.status === 'active' ? 'ok' : ''}">${away ? 'Atostogos' : LISTING_STATUS[l.status]}</span></div><div class="small mute">Peržiūros: ${l.views ?? 0}, įsiminė: ${l.favs ?? 0}</div>${left <= 7 ? `<div class="small"><b>${left <= 1 ? 'Šiandien baigsis' : `Baigsis po ${left} d.`}</b></div>` : ''}<div class="row acts">${
    away || !['active', 'hidden'].includes(l.status)
      ? ''
      : go('redaguoti/' + l.id, 'Redaguoti', 'b alt sm') +
        (l.status === 'hidden' ? st('active', 'Aktyvinti') : left <= 7 ? st('active', 'Pratęsti') : st('hidden', 'Paslėpti'))
  }${l.status === 'sold' ? go('ikelti?kaip=' + l.id, 'Įdėti panašų', 'b alt sm') : ''}</div></div></div>`;
};

/** Skelbimai, kuriuos verta pataisyti, svarbiausi viršuje. */
const advice = items => {
  const list = items
    .map(l => ({ l, tip: tipFor(l) }))
    .filter(x => x.tip)
    .sort((a, b) => b.tip.level - a.tip.level || b.l.views - a.l.views);
  if (!items.length) return '';
  const row = ({ l, tip }) =>
    `<div class="li plain advice"><div>${go('skelbimas/' + l.id, `<b>${esc(l.title)}</b>`)}<div>${tip.text}</div><div class="small mute">Peržiūros: ${l.views}, įsiminė: ${l.favs}, pokalbiai: ${l.chats}</div></div>${go(tip.to === 'chat' ? 'zinutes?kuris=parduodu' : (tip.to === 'edit' ? 'redaguoti/' : 'skelbimas/') + l.id, tip.label, 'b alt sm')}</div>`;
  return `<h2>Ką verta pataisyti</h2>${list.length ? `<div class="list">${list.slice(0, 5).map(row).join('')}</div>${list.length > 5 ? `<details><summary>Dar ${list.length - 5}</summary><div class="list">${list.slice(5, 60).map(row).join('')}</div></details>` : ''}` : '<p class="mute">Kol kas nieko: skelbimai tvarkingi arba dar per nauji.</p>'}`;
};

const PAYOUT = { new: 'Ruošiama', sent: 'Išsiųsta į banką', paid: 'Išmokėta', failed: 'Bankas nepriėmė, pinigai grįžo į balansą' };
/** Balansas: pinigai jau pardavėjo, į banką išmokami jam paprašius. */
const purse = (d, z) => {
  const w = d.wallet;
  if (!w) return '';
  const busy = w.payouts.some(p => p.status === 'new'),
    ready = !d.account || d.account.ready;
  return `${
    w.cents >= w.min && ready && !d.taxBlocked && !busy
      ? `<section class="buy stack"><div>${act('payout', `Išsimokėti ${z(w.cents)}`, 'b', `data-sum="${z(w.cents)}"`)}</div><p class="small mute">Išsimokėti galite bet kada, tai nemokama. Jei pinigai balanse guli ${w.days} dienų, išsiunčiame juos patys.</p></section>`
      : busy
        ? '<p>Išmoka ruošiama. Kai ją išsiųsime, gausite pranešimą.</p>'
        : w.cents > 0 && w.cents < w.min
          ? `<p class="small mute">Išsimokėti galima nuo ${z(w.min)}.</p>`
          : ''
  }${w.payouts.length ? `<details><summary>Išmokos į banką (${w.payouts.length})</summary><div class="list">${w.payouts.map(p => `<div class="li plain"><div>${PAYOUT[p.status]}<div class="small mute">${when(p.createdAt)}${p.auto ? ', automatiškai' : ''}</div></div><b>${z(p.cents)}</b></div>`).join('')}</div></details>` : ''}`;
};

export default {
  async mano(_, sp) {
    const now = Object.hasOwn(LISTING_STATUS, sp.get('status') ?? '') ? sp.get('status') : '',
      url = '/listings?mine=1' + (now ? '&status=' + now : ''),
      [d, { items: drafts }] = await Promise.all([api('GET', url), api('GET', '/drafts').catch(() => ({ items: [] }))]),
      c = d.counts ?? {},
      sum = Object.values(c).reduce((a, n) => a + n, 0),
      off = state.me.awaySince;
    return () =>
      page(
        `<div class="row sp"><h1>Mano skelbimai</h1><div class="row">${state.me.sellerType === 'private' ? '' : go('importas', 'Įkelti iš lentelės', 'b alt')}${go('daug', 'Įkelti kelis', 'b alt')}${go('ikelti', 'Įdėti skelbimą', 'b')}</div></div>${
          drafts.length
            ? `<div class="buy row sp"><span>Nebaigtų skelbimų: ${drafts.length}</span>${go('juodrasciai', 'Juodraščiai', 'b alt sm')}</div>`
            : ''
        }${
          off
            ? `<section class="buy row sp"><div><b>Atostogaujate nuo ${day(off)}</b><p class="small">Skelbimai laikinai paslėpti.</p></div>${act('away', 'Grįžau, rodyti skelbimus', 'b', 'data-on=""')}</section>`
            : ''
        }${
          Object.keys(c).length > 1 || now
            ? `<nav class="chips subs" aria-label="Skelbimų būsena">${[
                ['', 'Visi', sum],
                ...Object.keys(LISTING_STATUS)
                  .filter(k => c[k])
                  .map(k => [k, LISTING_STATUS[k], c[k]]),
              ]
                .map(
                  ([k, t, n]) =>
                    `<a class="chip" href="${H}mano${k && '?status=' + k}" data-go="mano${k && '?status=' + k}"${k === now ? ' aria-current="page"' : ''}>${t} <span>${n}</span></a>`,
                )
                .join('')}</nav>`
            : ''
        }${d.items.length ? `${d.items.filter(l => ['active', 'hidden'].includes(l.status)).length > 1 ? `<div>${act('pick', 'Pasirinkti kelis', 'b alt sm', 'aria-pressed="false"')}</div>` : ''}<div class="list" id="results">${d.items.map(mineRow).join('')}</div>${moreBtn(d, url, mineRow)}<div class="pickbar" hidden><div class="row sp"><b role="status" id="pick-n"></b>${act('pick-all', 'Visi', 'b alt sm')}</div><div class="row">${act('pick-do', 'Atpiginti', 'b alt sm', 'data-do="price"')}${act('pick-do', 'Paslėpti', 'b alt sm', 'data-do="hidden"')}${act('pick-do', 'Rodyti ir pratęsti', 'b alt sm', 'data-do="active"')}${act('pick-do', 'Pašalinti', 'b red sm', 'data-do="removed"')}</div></div>` : empty(now ? 'Tokių skelbimų nėra.' : 'Skelbimų dar neturite.', now ? '' : go('ikelti', 'Įdėti pirmą skelbimą', 'b'), 'hobis')}${
          !c.active || state.feat?.payments === null
            ? ''
            : `<details class="buy"><summary><b>Nuolaida perkant kelias prekes</b> <span class="small mute">${bundleText(state.me.bundle) || 'išjungta'}</span></summary><form class="stack" data-form="bundle"><p>Pirkėjas sutaupo ir siuntimui, o jūs vienu kartu parduodate daugiau. Nuolaida taikoma vienai siuntai, bet ne derybose sutartoms kainoms.</p><div class="duo"><label>2 prekės, %<input name="two" type="number" min="0" max="50" required value="${state.me.bundle?.two ?? 0}"></label><label>3 ir daugiau, %<input name="more" type="number" min="0" max="50" required value="${state.me.bundle?.more ?? 0}"></label></div><p class="err" role="alert"></p><div><button class="b">Išsaugoti</button></div></form></details>`
        }${
          off || !c.active
            ? ''
            : `<section class="row sp"><p class="small mute">Išvykstate? Vienu paspaudimu paslėpkite skelbimus, o grįžę vėl juos parodykite.</p>${act('away', 'Išvykstu', 'b alt', 'data-on="1"')}</section>`
        }`,
      );
  },
  async balansas() {
    const [f, d] = await Promise.all([features(), api('GET', '/balance')]),
      z = c => eur(c).replace('Atiduodu', '0 €');
    return () =>
      page(
        `<h1>Mano pinigai</h1>${d.taxBlocked ? `<p class="warn wide">${icon('bell')}<span><b>Pervedimai sustabdyti.</b> Kad gautumėte pinigus, ${go('mokesciai', 'pateikite mokesčių duomenis')}.</span></p>` : ''}${f.payments?.test ? `<p>${TEST} Pinigai nejuda.</p>` : f.payments ? '' : '<p>Mokėjimas platformoje šiuo metu neveikia.</p>'}<div class="nums"><div><b>${z(d.held)}</b>laikoma, kol pirkėjas patvirtins</div>${d.wallet ? `<div><b>${z(d.wallet.cents)}</b>jūsų balanse</div>` : `<div><b>${z(d.released)}</b>pervesta jums</div>`}</div>${purse(d, z)}${
          d.account
            ? d.account.ready
              ? `<p><span class="tag ok">Sąskaita patvirtinta</span>${d.wallet ? '' : ' Pinigai pervedami automatiškai.'}</p>`
              : `<section class="buy stack"><h2>${d.account.started ? 'Užbaikite sąskaitos patvirtinimą' : 'Kur pervesti pinigus?'}</h2><p>${d.account.started ? 'Mokėjimų partneris dar tikrina duomenis arba jų trūksta.' : 'Kad gautumėte pinigus, patvirtinkite tapatybę ir nurodykite banko sąskaitą. Tai reikia padaryti vieną kartą.'}</p><p class="small mute">Duomenis renka ir tikrina mokėjimų partneris „Stripe“. SKELBORA jūsų dokumentų ir banko sąskaitos nemato. Parduoti galite ir nepatvirtinę, pinigai palauks.</p><div>${act('payout-account', d.account.started ? 'Tęsti patvirtinimą' : 'Nurodyti sąskaitą')}</div></section>`
            : ''
        }
      ${d.extra?.length ? `<h2>Kompensacijos ir išskaičiavimai</h2><div class="list">${d.extra.map(x => `<div class="li plain"><div>${go('uzsakymas/' + x.id, `<b>${esc(x.title)}</b>`)}<div class="small mute">${x.kind === 'parcel' ? (x.status === 'done' ? 'Atlyginta už siuntą' : 'Bus atlyginta už siuntą') : { open: `Banko ginčas, dar bus išskaičiuota ${z(x.leftCents)}`, done: 'Banko ginčas, išskaičiuota', cancelled: 'Skola panaikinta' }[x.status]}. ${esc(x.reason)}</div></div><b>${x.kind === 'parcel' ? '' : '−'}${z(x.cents)}</b></div>`).join('')}</div>` : ''}
      ${d.items.length ? `<div class="list">${d.items.map(x => `<div class="li plain"><div>${go('uzsakymas/' + x.id, `<b>${esc(x.title)}</b>`)}<div class="small mute">${PAYMENT_STATUS[x.status]}, ${when(x.updatedAt)}</div></div><b>${z(x.payoutCents)}</b></div>`).join('')}</div>` : empty('Kai pirkėjas apmokės jūsų prekę, suma atsiras čia.', '', 'kolekcijos')}`,
        'narrow',
      );
  },
  async mokesciai() {
    const d = await api('GET', '/me/tax'),
      z = c => eur(c).replace('Atiduodu', '0 €'),
      [t, last] = d.years,
      p = d.profile,
      company = state.me.sellerType === 'company',
      need = !p && (d.asked || t.over || last.over),
      inp = (label, name, v, attrs) => `<label>${label}<input name="${name}" value="${esc(v ?? '')}" ${attrs}></label>`,
      quarters = y =>
        y.sales
          ? `<details><summary>${y.year} m. pagal ketvirčius</summary><dl>${[1, 2, 3, 4].map(k => `<dt>${k} ketvirtis</dt><dd>${z(y['c' + k])}, parduota prekių: ${y['n' + k]}</dd>`).join('')}</dl></details>`
          : '';
    return () =>
      page(
        `<h1>Mokesčių duomenys</h1>${d.blocked ? `<p class="warn wide">${icon('bell')}<span><b>Pinigų pervedimai sustabdyti.</b> Jie bus tęsiami, kai tik išsaugosite šią formą.</span></p>` : need ? `<p class="warn wide">${icon('bell')}<span><b>Reikia jūsų duomenų.</b> Užpildykite formą žemiau.</span></p>` : ''}
        <p>Europos Sąjungos taisyklės (DAC7) įpareigoja prekyvietes kartą per metus pranešti mokesčių inspekcijai apie pardavėjus, kurie per metus parduoda bent ${d.limit.sales} prekių arba už daugiau nei ${z(d.limit.cents)}.</p>
        <div class="nums"><div><b>${t.sales}</b>parduota prekių ${t.year} m., riba ${d.limit.sales}</div><div><b>${z(t.cents)}</b>už jas gauta, riba ${z(d.limit.cents)}</div></div>
        ${t.over ? '<p><span class="tag hot">Riba pasiekta</span> Apie šių metų pardavimus pranešime iki kitų metų sausio 31 d.</p>' : '<p class="small mute">Kol ribos nepasiekėte, apie jus nepranešame ir formos pildyti neprivalote.</p>'}
        ${last.over ? `<p>${last.year} m. riba taip pat pasiekta: ${last.sales} prekių, ${z(last.cents)}.</p>` : ''}${quarters(t)}${quarters(last)}
        <p class="small mute">Pranešimas nereiškia, kad turite mokėti mokesčius. Ar jie priklauso, sužinosite Valstybinėje mokesčių inspekcijoje.</p>
        ${p ? `<h2>Jūsų pateikti duomenys</h2><dl><dt>${company ? 'Įmonė' : 'Vardas, pavardė'}</dt><dd>${esc(p.name)}</dd>${p.birth ? `<dt>Gimimo data</dt><dd>${esc(p.birth)}</dd>` : ''}<dt>Adresas</dt><dd>${esc(p.address)}, ${esc(p.country)}</dd><dt>Mokesčių kodas</dt><dd>${esc(p.tin)}</dd></dl>` : ''}
        <details class="buy"${need ? ' open' : ''}><summary><b>${p ? 'Pakeisti duomenis' : 'Pateikti duomenis'}</b></summary>
        <form class="stack" data-form="tax">${inp(company ? 'Įmonės pavadinimas' : 'Vardas ir pavardė <small>Kaip asmens dokumente</small>', 'name', p?.name ?? (company ? state.me.companyName : ''), 'required minlength="3" maxlength="120" autocomplete="name"')}${company ? '' : inp('Gimimo data', 'birth', p?.birth, 'type="date" required autocomplete="bday"')}<label>Šalis, kurioje mokate mokesčius<select name="country">${opts({ LT: 'Lietuva', LV: 'Latvija', EE: 'Estija', PL: 'Lenkija', DE: 'Vokietija', SE: 'Švedija', FI: 'Suomija', DK: 'Danija', IE: 'Airija', NL: 'Nyderlandai', ES: 'Ispanija', FR: 'Prancūzija', IT: 'Italija', NO: 'Norvegija', GB: 'Jungtinė Karalystė', UA: 'Ukraina' }, p?.country ?? 'LT')}</select></label>${inp(company ? 'Veiklos adresas' : 'Gyvenamosios vietos adresas', 'address', p?.address ?? state.me.businessAddress, 'required minlength="8" maxlength="200" autocomplete="street-address"')}${inp(company ? 'Įmonės kodas' : 'Mokesčių mokėtojo kodas <small>Lietuvoje tai asmens kodas</small>', 'tin', company ? state.me.companyCode : '', 'required maxlength="30" autocomplete="off"')}${state.me.sellerType === 'private' ? '' : inp('PVM kodas <small>Jei turite</small>', 'vat', p?.vat, 'maxlength="16" autocomplete="off"')}<p class="small mute">Duomenys saugomi užšifruoti ir naudojami tik šiai ataskaitai. Pirkėjai jų nemato.</p><p class="err" role="alert"></p><div><button class="b">Išsaugoti</button></div></form></details>`,
        'narrow',
      );
  },
  async importas() {
    return () => {
      state.view = { rows: null };
      if (state.me.sellerType === 'private')
        return page(
          `<h1>Įkelti iš lentelės</h1><p>Tai skirta verslininkams, ūkininkams ir įmonėms. Pardavėjo tipą pakeisite paskyros duomenyse.</p><p>${go('duomenys', 'Atidaryti mano duomenis', 'b')}</p>`,
          'narrow',
        );
      page(
        `<h1>Įkelti iš lentelės</h1><p>Vienu kartu galite įkelti iki ${IMPORT_MAX} prekių. Prieš įkeldami pamatysite, ar viskas tinka.</p>
        <ol class="tasks"><li><b>Atsisiųskite pavyzdį</b><p>Atidarykite jį „Excel“ ar kita skaičiuokle. Pirmos eilutės nekeiskite.</p>${act('imp-sample', DEMO ? 'Įrašyti pavyzdį žemiau' : 'Atsisiųsti pavyzdį', 'b alt')}</li><li><b>Surašykite savo prekes</b><p>Papildomoms savybėms, pvz., „Gamintojas“ ar „Dydis“, pridėkite stulpelį tokiu pat pavadinimu kaip skelbimo formoje.</p></li><li><b>Pasirinkite failą arba įklijuokite ląsteles</b></li></ol>
        <form class="stack" data-form="import"><label class="b alt pick">Pasirinkti CSV failą<input type="file" id="imp-file" accept=".csv,.txt,.tsv,text/csv"></label><label>Arba įklijuokite ląsteles kartu su antraštėmis<textarea id="imp-text" name="text" required></textarea></label>
        <label class="ck"><input type="checkbox" name="confirm"><span>Jei lentelėje yra maisto: ${CONFIRM.maistas[0].toLowerCase() + CONFIRM.maistas.slice(1)}</span></label><p class="err" role="alert"></p><div><button class="b">Patikrinti</button></div></form><div id="imp-out" class="stack" role="status"></div>`,
        'narrow',
      );
    };
  },
  async statistika() {
    const d = await api('GET', '/stats'),
      t = d.totals,
      max = Math.max(4, ...d.days.map(x => x.views)),
      top = Math.ceil(max / 4) * 4,
      dd = x => new Intl.DateTimeFormat('lt-LT', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(x));
    return () => {
      page(`<h1>Pardavėjo statistika</h1><p class="mute">Paskutinės 30 dienų</p><div class="nums">${[
        [t.active, 'aktyvūs skelbimai'],
        [t.views, 'peržiūros'],
        [t.chats, 'pokalbiai'],
        [t.orders, 'pirkimo užklausos'],
        [t.sold, 'parduota'],
        [t.soldCents ? eur(t.soldCents) : '0 €', 'pardavimų suma'],
      ]
        .map(([n, x]) => `<div><b>${n}</b>${x}</div>`)
        .join('')}</div>
      ${advice(d.items)}
      <h2>Peržiūros per dieną</h2><div class="chart" role="img" aria-label="Peržiūros per dieną. Iš viso ${t.views}. Tikslūs skaičiai lentelėje žemiau."><div class="ax"><span>${top}</span><span>${top / 2}</span><span>0</span></div><div class="bars">${d.days.map(x => `<i data-tip="${dd(x.day)}: ${x.views}"><b style="height:${(x.views / top) * 100}%"></b></i>`).join('')}</div><div class="xs"><span>${dd(d.days[0].day)}</span><span>${dd(d.days.at(-1).day)}</span></div><output class="tip" hidden></output></div>
      <details><summary>Rodyti lentelę</summary><table><thead><tr><th>Diena</th><th>Peržiūros</th></tr></thead><tbody>${d.days.map(x => `<tr><td>${dd(x.day)}</td><td>${x.views}</td></tr>`).join('')}</tbody></table></details>
      <h2>Labiausiai žiūrimi</h2><div class="list">${d.top.map(l => `<div class="li plain">${go('skelbimas/' + l.id, `<b>${esc(l.title)}</b>`)}<span class="mute small">Peržiūros: ${l.views}, įsiminė: ${l.favs}, užklausos: ${l.orders}</span></div>`).join('') || '<p class="mute">Peržiūrų dar nėra.</p>'}</div>`);
    };
  },
};
