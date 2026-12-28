// Pardavėjo įrankiai: skelbimai, pinigai, įkėlimas iš lentelės, statistika.
import { api, features } from '../api.js';
import { day, esc, eur, when } from '../format.js';
import { CONFIRM, IMPORT_MAX, LISTING_STATUS, PAYMENT_STATUS } from '../shared.js';
import { DEMO, H, state } from '../state.js';
import { TEST, act, empty, go, moreBtn, page, pic } from '../ui.js';

const DAY = 864e5;
const mineRow = l => {
  const left = l.status === 'active' && l.expiresAt ? Math.ceil((new Date(l.expiresAt) - Date.now()) / DAY) : 99,
    away = l.away && l.status === 'hidden',
    st = (to, label) => act('st', label, 'b alt sm', `data-id="${l.id}" data-to="${to}"`);
  return `<div class="li mine">${pic(l)}<div>${go('skelbimas/' + l.id, `<b>${esc(l.title)}</b>`)}<div class="row"><span>${eur(l.priceCents)}</span><span class="tag ${l.status === 'active' ? 'ok' : ''}">${away ? 'Atostogos' : LISTING_STATUS[l.status]}</span></div><div class="small mute">Peržiūros: ${l.views ?? 0}, įsiminė: ${l.favs ?? 0}</div>${left <= 7 ? `<div class="small"><b>${left <= 1 ? 'Šiandien baigsis' : `Baigsis po ${left} d.`}</b></div>` : ''}<div class="row acts">${
    away || !['active', 'hidden'].includes(l.status)
      ? ''
      : go('redaguoti/' + l.id, 'Redaguoti', 'b alt sm') +
        (l.status === 'hidden' ? st('active', 'Aktyvinti') : left <= 7 ? st('active', 'Pratęsti') : st('hidden', 'Paslėpti'))
  }${l.status === 'sold' ? go('ikelti?kaip=' + l.id, 'Įdėti panašų', 'b alt sm') : ''}</div></div></div>`;
};

export default {
  async mano(_, sp) {
    const now = Object.hasOwn(LISTING_STATUS, sp.get('status') ?? '') ? sp.get('status') : '',
      url = '/listings?mine=1' + (now ? '&status=' + now : ''),
      d = await api('GET', url),
      c = d.counts ?? {},
      sum = Object.values(c).reduce((a, n) => a + n, 0),
      off = state.me.awaySince;
    return () =>
      page(
        `<div class="row sp"><h1>Mano skelbimai</h1><div class="row">${state.me.sellerType === 'private' ? '' : go('importas', 'Įkelti iš lentelės', 'b alt')}${go('ikelti', 'Įdėti skelbimą', 'b')}</div></div>${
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
        }${d.items.length ? `<div class="list" id="results">${d.items.map(mineRow).join('')}</div>${moreBtn(d, url, mineRow)}` : empty(now ? 'Tokių skelbimų nėra.' : 'Skelbimų dar neturite.', now ? '' : go('ikelti', 'Įdėti pirmą skelbimą', 'b'), 'hobis')}${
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
        `<h1>Mano pinigai</h1>${f.payments?.test ? `<p>${TEST} Pinigai nejuda.</p>` : f.payments ? '' : '<p>Mokėjimas platformoje šiuo metu neveikia.</p>'}<div class="nums"><div><b>${z(d.held)}</b>laikoma, kol pirkėjas patvirtins</div><div><b>${z(d.released)}</b>pervesta jums</div></div>${
          d.account
            ? d.account.ready
              ? '<p><span class="tag ok">Sąskaita patvirtinta</span> Pinigai pervedami automatiškai.</p>'
              : `<section class="buy stack"><h2>${d.account.started ? 'Užbaikite sąskaitos patvirtinimą' : 'Kur pervesti pinigus?'}</h2><p>${d.account.started ? 'Mokėjimų partneris dar tikrina duomenis arba jų trūksta.' : 'Kad gautumėte pinigus, patvirtinkite tapatybę ir nurodykite banko sąskaitą. Tai reikia padaryti vieną kartą.'}</p><p class="small mute">Duomenis renka ir tikrina mokėjimų partneris „Stripe“. SKELBORA jūsų dokumentų ir banko sąskaitos nemato. Parduoti galite ir nepatvirtinę, pinigai palauks.</p><div>${act('payout-account', d.account.started ? 'Tęsti patvirtinimą' : 'Nurodyti sąskaitą')}</div></section>`
            : ''
        }
      ${d.items.length ? `<div class="list">${d.items.map(x => `<div class="li plain"><div>${go('uzsakymas/' + x.id, `<b>${esc(x.title)}</b>`)}<div class="small mute">${PAYMENT_STATUS[x.status]}, ${when(x.updatedAt)}</div></div><b>${z(x.payoutCents)}</b></div>`).join('')}</div>` : empty('Kai pirkėjas apmokės jūsų prekę, suma atsiras čia.', '', 'kolekcijos')}`,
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
      <h2>Peržiūros per dieną</h2><div class="chart" role="img" aria-label="Peržiūros per dieną. Iš viso ${t.views}. Tikslūs skaičiai lentelėje žemiau."><div class="ax"><span>${top}</span><span>${top / 2}</span><span>0</span></div><div class="bars">${d.days.map(x => `<i data-tip="${dd(x.day)}: ${x.views}"><b style="height:${(x.views / top) * 100}%"></b></i>`).join('')}</div><div class="xs"><span>${dd(d.days[0].day)}</span><span>${dd(d.days.at(-1).day)}</span></div><output class="tip" hidden></output></div>
      <details><summary>Rodyti lentelę</summary><table><thead><tr><th>Diena</th><th>Peržiūros</th></tr></thead><tbody>${d.days.map(x => `<tr><td>${dd(x.day)}</td><td>${x.views}</td></tr>`).join('')}</tbody></table></details>
      <h2>Labiausiai žiūrimi</h2><div class="list">${d.top.map(l => `<div class="li plain">${go('skelbimas/' + l.id, `<b>${esc(l.title)}</b>`)}<span class="mute small">Peržiūros: ${l.views}, įsiminė: ${l.favs}, užklausos: ${l.orders}</span></div>`).join('') || '<p class="mute">Peržiūrų dar nėra.</p>'}</div>`);
    };
  },
};
