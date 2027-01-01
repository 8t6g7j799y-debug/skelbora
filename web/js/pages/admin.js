// Administravimas.
import { api } from '../api.js';
import { icon } from '../art.js';
import { day, esc, eur, when } from '../format.js';
import { CLAIMS, DELIVERY, EVENTS, PARCELS, PAYMENT_STATUS, REVIEW_FLAGS, SELLER_TYPES } from '../shared.js';
import { DEMO, H, state } from '../state.js';
import { TEST, act, empty, go, page, pic } from '../ui.js';

export const userRows = us =>
  us
    .map(u => {
      const off = u.status !== 'active',
        facts = [
          `aktyvių skelbimų: ${u.listings}`,
          u.removed && `pašalinta skelbimų: ${u.removed}`,
          u.upheld && `patvirtintų pranešimų: ${u.upheld}`,
        ].filter(Boolean);
      return `<div class="li plain usr"><div>${go('pardavejas/' + u.id, `<b>${esc(u.name)}</b>`)}${off ? ' <span class="tag hot">Apribota</span>' : ''}<div class="small ell">${esc(u.email)}</div><div class="small mute">${SELLER_TYPES[u.sellerType]}, nuo ${day(u.createdAt)}<br>${facts.join(', ')}</div></div>${u.role === 'admin' ? '<span class="tag">Administratorius</span>' : act('adm-user', off ? 'Atkurti' : 'Apriboti', 'b sm alt', `data-id="${u.id}" data-to="${off ? 'active' : 'suspended'}"`)}</div>`;
    })
    .join('') + (us.length === 50 ? '<p class="small mute">Rodoma 50 naujausių. Tikslinkite paiešką.</p>' : '') ||
  '<p class="mute">Nieko nerasta.</p>';

const TABS = { '': 'Darbai', naudotojai: 'Naudotojai', augimas: 'Augimas', pinigai: 'Pinigai', zurnalas: 'Žurnalas' };
const head = cur =>
  `<h1>Administravimas</h1><nav class="seg" aria-label="Administravimo dalys">${Object.entries(TABS)
    .map(([k, t]) => {
      const p = 'admin' + (k && '/' + k);
      return `<a href="${H}${p}" data-go="${p}"${k === cur ? ' aria-current="page"' : ''}>${t}${!k && state.unread.admin ? `<span class="dot">${state.unread.admin}</span>` : ''}</a>`;
    })
    .join('')}</nav>`;
const list = (title, rows, note = '') =>
  rows.length ? `<h2>${title} <span class="mute">${rows.length}</span></h2>${note}<div class="list">${rows.join('')}</div>` : '';
const TAX_KIND = { new: 'Nauji duomenys', fix: 'Pataisymas', none: 'Pranešimas, kad pardavėjų nėra' };
/** Failai inspekcijai: pirmas, papildymas naujais pardavėjais, pataisymas. */
const taxFile = t => {
  const links = [
    t.count ? `<a class="b alt" href="/api/admin/tax/${t.year}/csv" download>${t.year} m. lentelė</a>` : '',
    !t.error && (t.fresh || (t.first && t.past))
      ? `<a class="b alt" href="/api/admin/tax/${t.year}/xml" download>${t.first ? 'XML' : `XML: nauji (${t.fresh})`}</a>`
      : '',
    !t.error && t.fix ? `<a class="b alt" href="/api/admin/tax/${t.year}/xml?part=fix" download>XML: pataisymas (${t.fix})</a>` : '',
  ].filter(Boolean);
  return `${t.error && t.count && !t.missing.length ? `<p class="small">${esc(t.error)}</p>` : ''}${links.length ? `<div class="row acts">${links.join('')}</div>` : ''}${t.files
    .map(
      f =>
        `<div class="small">${TAX_KIND[f.kind]}, ${when(f.createdAt)}${f.sellers ? `, pardavėjų: ${f.sellers}` : ''}. <b>${{ draft: 'Atsisiųsta', accepted: 'Priimta', rejected: 'Atmesta' }[f.status]}</b>${f.status === 'draft' ? `<div class="row acts">${act('adm-tax', 'VMI priėmė', 'b alt', `data-id="${f.id}" data-ok="1"`)}${act('adm-tax', 'VMI atmetė', 'b alt', `data-id="${f.id}"`)}</div>` : ''}</div>`,
    )
    .join('')}`;
};
const GAIN = {
  fee: 'Pirkėjų mokestis',
  shipping: 'Siuntimas iš pirkėjų',
  withheld: 'Išskaičiuota iš pardavėjų',
  courierPaid: 'Atlygino kurjeris',
  card: 'Kortelių mokestis',
  courier: 'Kurjeriui',
  payouts: 'Išmokų mokestis',
  accounts: 'Mokestis už aktyvius pardavėjus',
  compensated: 'Atlyginta pardavėjams',
  disputes: 'Pralaimėti banko ginčai',
  month: 'Pastovios išlaidos',
};
/** Siuntimas pigesnis už savikainą: nuostolis nuo kiekvieno pardavimo, todėl matomas dar prieš pirmą pardavimą. */
const cheapNote = (d, z) =>
  d.cheap?.length
    ? `<div class="warn wide">${icon('bell')}<div><p><b>Siuntimas pirkėjui pigesnis, nei kainuoja jums.</b></p>${d.cheap.map(x => `<p>${PARCELS[x.parcel].split(':')[0]} siunta: pirkėjas moka ${z(x.price)}${x.got === x.price ? '' : ` (be PVM ${z(x.got)})`}, jūs – ${z(x.cost)}.</p>`).join('')}<p class="small">Skirtumą dengia pirkėjo apsaugos mokestis. Kainas keiskite serverio nustatymuose.</p></div></div>`
    : '';
/** Kiek platformai lieka. Partnerių mokesčiai apytiksliai: pagal COST_ nustatymus. */
const gainRows = (months, z) => {
  const list = months.filter(m => m.gain && (m.gain.sales || m.gain.refunded || m.gain.total !== m.gain.lines.month)),
    sign = c => (c < 0 ? '−' : '') + z(Math.abs(c));
  return list.length
    ? `<h2>Kiek lieka platformai</h2><p class="small mute">Apytiksliai: partnerių mokesčiai skaičiuojami pagal nustatymuose įrašytus tarifus. Imami tą mėnesį pasibaigę užsakymai.</p><div class="list">${list
        .map(
          ({ month, gain: g }) =>
            `<details class="li plain case"><summary><b>${month}: ${sign(g.total)}</b> <span class="small mute">Parduota ${g.sales}${g.refunded ? `, grąžinta ${g.refunded}` : ''}${g.perSale === null ? '' : `, iš pardavimo ${sign(g.perSale)}`}</span></summary><dl>${Object.entries(
              g.lines,
            )
              .filter(([, c]) => c)
              .map(([k, c]) => `<dt>${GAIN[k]}</dt><dd>${sign(c)}</dd>`)
              .join(
                '',
              )}</dl>${g.lines.courier === null ? '<p class="small"><b>Neįrašyta, kiek mokate kurjeriui.</b> Tikrasis likutis mažesnis. Kainas nurodykite COST_PARCELS nustatyme.</p>' : ''}</details>`,
        )
        .join('')}</div>`
    : '';
};
const age = d => {
  const n = Math.floor((Date.now() - new Date(d)) / 864e5);
  return n < 1 ? 'šiandien' : n === 1 ? 'vakar' : `prieš ${n} d.`;
};
const stage = o =>
  o.claim
    ? CLAIMS[o.claim]
    : o.returnState === 'contested'
      ? 'Pardavėjas nesutinka su grąžinta preke'
      : o.returnState === 'sent'
        ? 'Prekė siunčiama atgal'
        : o.returnState === 'requested'
          ? 'Pardavėjas paprašė grąžinti prekę'
          : o.partialState === 'offered'
            ? 'Pasiūlyta grąžinti dalį pinigų, laukiama pirkėjo'
            : o.partialState === 'declined'
              ? 'Dėl grąžinamos dalies nesutarta'
              : 'Pardavėjas sprendimo dar nepasiūlė';

/** Keli žmonės gali pranešti apie tą patį: sprendžiama vieną kartą. */
function reportRows(reports) {
  const by = new Map();
  for (const r of reports) {
    const k = r.listingId ?? r.userId;
    by.set(k, [...(by.get(k) ?? []), r]);
  }
  return [...by.values()].map(rs => {
    const r = rs[0],
      data = `data-id="${r.id}" data-ids="${rs.map(x => x.id).join(',')}"`;
    return `<div class="li plain case"><div><b>${go(r.listingId ? 'skelbimas/' + r.listingId : 'pardavejas/' + r.userId, esc(r.target))}</b><div class="small mute">${r.listingId ? `Skelbimas, ${eur(r.priceCents)}, pardavėjas ${esc(r.seller)}` : 'Naudotojas'}${rs.length > 1 ? `. Pranešimų: ${rs.length}` : ''}</div>${rs
      .map(
        x =>
          `<p><b>${esc(x.reason)}</b>${x.detail ? `<br><span class="pre">${esc(x.detail)}</span>` : ''}<br><span class="mute small">${esc(x.reporter)}, ${when(x.createdAt)}</span></p>`,
      )
      .join(
        '',
      )}</div><div class="row acts">${r.listingId ? act('adm-report', 'Pašalinti skelbimą', 'b red', `${data} data-up="remove"`) : act('adm-report', 'Įspėti', 'b alt', `${data} data-up="warn"`) + act('adm-report', 'Apriboti paskyrą', 'b red', `${data} data-up="suspend"`)}${act('adm-report', 'Pažeidimo nėra', 'b alt', data)}</div></div>`;
  });
}
const decide = (o, sums = '') =>
  act('adm-order', 'Pirkėjo naudai', 'b', `data-id="${o.id}" data-win="buyer"${sums}`) +
  act('adm-order', 'Pardavėjo naudai', 'b', `data-id="${o.id}" data-win="seller"${sums}`) +
  (['lost', 'damaged'].includes(o.claim) ? act('adm-order', 'Atlyginti abiem', 'b alt', `data-id="${o.id}" data-win="both"${sums}`) : '');

export default {
  async admin(part = '') {
    if (!Object.hasOwn(TABS, part)) throw Object.assign(new Error('Tokio puslapio nėra.'), { status: 404 });
    if (part === 'naudotojai') {
      const u = await api('GET', '/admin/users');
      return () =>
        page(
          `${head(part)}<form class="stack" data-form="adm-users"><div class="row nowrap"><input name="q" type="search" aria-label="Vardas arba el. paštas" placeholder="Vardas arba el. paštas"><button class="b">Ieškoti</button></div><label class="ck"><input type="checkbox" name="off" data-auto><span>Tik apribotos paskyros</span></label></form><div class="list" id="users">${userRows(u.items)}</div>`,
          'narrow',
        );
    }
    if (part === 'augimas') {
      const g = await api('GET', '/admin/growth'),
        W = { users: 'nauji naudotojai', listings: 'nauji skelbimai', messages: 'žinutės', orders: 'pirkimo užklausos' },
        todo = [
          g.setup.company || 'Nurodykite valdytojo pavadinimą, kodą, adresą ir pagalbos el. paštą faile deploy/.env.',
          g.setup.offsite ||
            'Atsarginės kopijos laikomos tik tame pačiame serveryje. Kaip siųsti į kitą vietą, aprašyta deploy/DIEGIMAS.md.',
          g.setup.alerts || 'Nenurodytas ALERT_URL: sugedus paštui, įspėjimas apie gedimą jūsų nepasieks.',
        ].filter(x => x !== true);
      return () =>
        page(
          `${head(part)}<h2>Per 7 dienas</h2><div class="nums">${Object.entries(W)
            .map(([k, t]) => `<div><b>${g.week[k].now}</b>${t}<br><span class="small mute">Prieš tai: ${g.week[k].before}</span></div>`)
            .join('')}</div>${list(
            'Ko žmonės neranda',
            g.misses.map(x => `<div class="li plain"><div><b>${esc(x.term)}</b>, ${x.n} k.</div></div>`),
            '<p class="small mute">Paieškos be rezultatų per 30 dienų. Kvieskite pardavėjus, kurie šitai turi.</p>',
          )}${list(
            'Ko laukia',
            g.demand.map(x => `<div class="li plain"><div><b>${esc(x.name)}</b>, ${x.people} žm.</div></div>`),
            '<p class="small mute">Paprašę pranešti, kai atsiras naujų skelbimų.</p>',
          )}${g.thin.length ? `<h2>Tuštokos kategorijos</h2><p class="small mute">Mažiau nei 5 skelbimai. Iš viso aktyvių: ${g.total}.</p><p>${g.thin.map(x => `${go('paieska?category=' + x.category, x.name)} (${x.n})`).join(', ')}</p>` : ''}${list(
            'Dar nesutvarkyta',
            todo.map(t => `<div class="li plain"><div>${t}</div></div>`),
          )}`,
          'narrow',
        );
    }
    const d = await api('GET', '/admin/overview'),
      m = d.money;
    if (part === 'zurnalas')
      return () =>
        page(
          `${head(part)}<p class="small mute">Paskutiniai 50 administratorių veiksmų. Svetainėje įrašų ištrinti negalima.</p><div class="list">${d.log.map(a => `<div class="li plain"><div><b>${esc(a.action)}</b>: ${esc(a.target)}<p>${esc(a.reason)}</p><span class="mute small">${esc(a.admin)}, ${when(a.createdAt)}</span></div></div>`).join('') || '<p class="mute">Įrašų dar nėra.</p>'}</div>`,
          'narrow',
        );
    const y = new Date().getFullYear(),
      zero = c => eur(c).replace('Atiduodu', '0 €'),
      months =
        part === 'pinigai' && !DEMO && m
          ? await Promise.all(
              [0, 1, 2].map(async k => {
                const t = new Date(y, new Date().getMonth() - k, 1),
                  month = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
                const [sums, gain] = await Promise.all([api('GET', '/admin/accounting/' + month), api('GET', '/admin/profit/' + month)]);
                return { month, ...sums, gain };
              }),
            )
          : [],
      tax =
        part === 'pinigai' && !DEMO
          ? await Promise.all([y, y - 1].map(async k => ({ year: k, ...(await api('GET', '/admin/tax/' + k)) })))
          : [];
    if (part === 'pinigai')
      return () =>
        page(
          `${head(part)}<div class="nums">${[
            ['users', 'naudotojai'],
            ['listings', 'aktyvūs skelbimai'],
            ['completed', 'užbaigti užsakymai'],
          ]
            .map(([k, t]) => `<div><b>${d.counts[k]}</b>${t}</div>`)
            .join(
              '',
            )}</div>${m ? `<h2>Mokėjimai</h2>${m.test ? `<p>${TEST} Pinigai nejuda.</p>` : ''}<div class="list">${m.rows.map(x => `<div class="li plain"><span>${PAYMENT_STATUS[x.status]}: ${x.n}</span><b>${eur(x.sum)}</b></div>`).join('') || '<p class="mute">Mokėjimų dar nėra.</p>'}</div>${m.rows.some(x => x.status === 'released' && x.fees) ? `<p>Pirkėjų apsaugos mokesčiai už užbaigtus užsakymus: <b>${eur(m.rows.find(x => x.status === 'released').fees)}</b></p>` : ''}${m.waiting?.n ? `<p>Laukia, kol pardavėjai nurodys sąskaitą: ${m.waiting.n}, iš viso <b>${eur(m.waiting.sum)}</b></p>` : ''}` : '<p class="mute">Mokėjimai neprijungti.</p>'}${d.reconciled ? `<h2>Sutikrinimas su partneriu</h2><p>${when(d.reconciled.at)}: patikrinta mokėjimų ${d.reconciled.checked}, neatitikimų ${d.reconciled.bad}.</p>${d.reconciled.have === null ? '' : `<p>Partnerio balanse <b>${eur(d.reconciled.have)}</b>, pardavėjams ir pirkėjams priklauso <b>${eur(d.reconciled.owe)}</b>.</p>`}` : ''}${months.length ? `<h2>Išrašas buhalteriui</h2><div class="list">${months.map(x => `<div class="li plain case"><div><b>${x.month}</b> Pirkimų: ${x.paid}. Apsaugos mokesčiai: ${zero(x.fee)}, siuntimas: ${zero(x.shipping)}</div>${x.invoices?.count ? `<div class="small mute">Sąskaitų: ${x.invoices.count}, iš viso ${zero(x.invoices.total)}, iš jų PVM ${zero(x.invoices.vat)}</div>` : ''}${x.count || x.invoices?.count ? `<div class="row acts">${x.count ? `<a class="b alt" href="/api/admin/accounting/${x.month}/csv" download>Pinigai ${x.month}</a>` : ''}${x.invoices?.count ? `<a class="b alt" href="/api/admin/invoices/${x.month}/csv" download>Sąskaitos ${x.month}</a>` : ''}</div>` : ''}</div>`).join('')}</div><p class="small mute">Mokėjimų partnerio komisinių čia nėra, juos rasite partnerio ataskaitoje.</p>` : ''}${d.gaps?.length ? `<h2>Prieš paleidimą</h2><p>Serverio nustatymuose trūksta: ${d.gaps.join(', ')}.</p>` : ''}${cheapNote(d, zero)}${gainRows(
            months,
            zero,
          )}${
            tax.length
              ? `<h2>Mokesčių ataskaita (DAC7)</h2><p class="small mute">Pardavėjai, per metus pardavę bent 30 prekių arba už daugiau nei 2000 €. Praėjusių metų duomenys mokesčių inspekcijai teikiami iki sausio 31 d. Faile yra asmens kodai, todėl kiekvienas atsisiuntimas įrašomas į žurnalą.</p><div class="list">${tax
                  .map(
                    t =>
                      `<div class="li plain case"><div><b>${t.year} m.</b> Pardavėjų: ${t.count}${t.count ? `, iš viso ${eur(t.cents)}` : ''}${t.missing.length ? `<p class="small"><b>Trūksta duomenų:</b> ${t.missing.map(m => go('pardavejas/' + m.id, esc(m.name))).join(', ')}</p>` : ''}${taxFile(t)}</div></div>`,
                  )
                  .join('')}</div>`
              : ''
          }`,
          'narrow',
        );
    const work = [
      list(
        'Nesutampančios sumos',
        (d.mismatch ?? []).map(
          x =>
            `<div class="li plain case"><div><b>${esc(x.title)}</b>, ${eur(x.amountCents)}<p>${esc(x.mismatch)}</p><span class="small mute">Mokėjimas ${x.id}</span></div></div>`,
        ),
        '<p class="small mute">Mūsų ir mokėjimų partnerio įrašai skiriasi. Pinigų niekas automatiškai nejudina: pirma išsiaiškinkite priežastį partnerio skydelyje. Sumoms sutapus, įrašas dingsta kitą dieną.</p>',
      ),
      list(
        'Pagalbos užklausos',
        (d.support ?? []).map(
          t =>
            `<div class="li plain case"><div><b>${esc(t.topic)}</b><p class="pre">${esc(t.body)}</p><span class="mute small">${t.userId ? go('pardavejas/' + t.userId, esc(t.name)) : 'Neprisijungęs'}, ${esc(t.email)}, ${when(t.createdAt)}</span></div><div class="row acts">${act('adm-support', 'Atsakyti', 'b', `data-id="${t.id}" data-to="${esc(t.email)}"`)}</div></div>`,
        ),
      ),
      (d.payouts ?? []).length
        ? `<div class="warn">${icon('bell')}<div>${d.payouts.map(x => `<p><b>Stringa išmoka į banką: ${eur(x.cents)}, ${esc(x.seller)}.</b> Bandymų: ${x.attempts}. ${esc(x.error)}</p>`).join('')}</div></div>`
        : '',
      m?.stuck.length
        ? `<div class="warn">${icon('bell')}<div>${m.stuck.map(x => `<p><b>Stringa mokėjimas: ${eur(x.amountCents)}.</b> Bandymų: ${x.attempts}. ${esc(x.error)} <span class="small">(${x.id})</span></p>`).join('')}</div></div>`
        : '',
      list(
        'Ginčai',
        d.disputes.map(
          o =>
            `<div class="li plain case"><div><b>${esc(o.title)}</b>, ${eur(o.priceCents)}<p class="pre">${esc(o.reason)}</p><div class="small">${o.payRequired ? `<b>${stage(o)}</b>. ` : ''}Pradėtas ${age(o.createdAt)}</div><span class="mute small">Pirkėjas ${esc(o.buyer)}, pardavėjas ${esc(o.seller)}</span></div><div class="row acts">${go('gincas/' + o.id, 'Peržiūrėti ir spręsti', 'b')}</div></div>`,
        ),
      ),
      list('Pranešimai', reportRows(d.reports)),
      list(
        'Apeliacijos',
        d.appeals.map(
          a =>
            `<div class="li plain case"><div><b>${esc(a.author)}</b>: ${a.listingId ? go('skelbimas/' + a.listingId, esc(a.title)) : 'apribota paskyra'}<p class="pre">${esc(a.body)}</p>${a.removalReason ? `<span class="small mute">Pašalinimo motyvas: ${esc(a.removalReason)}</span>` : ''}</div><div class="row acts">${act('adm-appeal', a.listingId ? 'Grąžinti skelbimą' : 'Atkurti paskyrą', 'b', `data-id="${a.id}" data-up="1"`)}${act('adm-appeal', 'Atmesti', 'b alt', `data-id="${a.id}"`)}</div></div>`,
        ),
        '<p class="small mute">Jei įmanoma, apeliaciją turėtų nagrinėti ne tas pats žmogus, kuris priėmė sprendimą.</p>',
      ),
      list(
        'Užstrigę užsakymai',
        d.stale.map(
          o =>
            `<div class="li plain case"><div><b>${esc(o.title)}</b>, ${eur(o.priceCents)}<br><span class="mute small">Pirkėjas ${esc(o.buyer)}, pardavėjas ${esc(o.seller)}. ${esc(o.carrier)} ${esc(o.tracking)}${o.suspended ? '. Paskyra apribota' : ''}</span></div><div class="row acts">${decide(o)}</div></div>`,
        ),
        '<p class="small mute">Išsiųsta, bet gavimas nepatvirtintas 14 dienų arba viena pusė apribota. Prieš spręsdami patikrinkite siuntos sekimą.</p>',
      ),
      list(
        'Banko ginčai',
        (m?.bank ?? []).map(
          x =>
            `<div class="li plain"><div><b>${esc(x.title)}</b>, ${eur(x.amountCents)}<br><span class="mute small">Pirkėjas ${esc(x.buyer)}, pardavėjas ${esc(x.seller)}. ${PAYMENT_STATUS[x.status]}</span></div><span class="tag ${x.chargeback === 'open' ? 'hot' : ''}">${x.chargeback === 'open' ? 'Laukiama banko' : 'Pralaimėtas'}</span>${x.debt ? `<div class="small">${{ open: `Išskaičiuojama iš pardavėjo, liko ${eur(x.debt.leftCents)}`, done: 'Išskaičiuota iš pardavėjo', cancelled: 'Skola panaikinta' }[x.debt.status]}</div>${x.debt.status === 'open' ? act('adm-debt', 'Panaikinti skolą', 'b alt', `data-id="${x.debt.id}"`) : ''}` : d.recovery && x.chargeback === 'lost' && x.status === 'released' && x.payoutCents > 0 ? act('adm-recover', 'Išskaičiuoti iš pardavėjo', 'b alt', `data-id="${x.id}" data-sum="${x.payoutCents}"`) : ''}</div>`,
        ),
        '<p class="small mute">Įrodymus bankui pateikite „Stripe“ paskyroje iki ten nurodyto termino.</p>',
      ),
      list(
        'Pretenzijos kurjeriui',
        (d.losses ?? []).map(
          x =>
            `<div class="li plain case"><div><b>${esc(x.title)}</b>, nuostolis ${eur(x.cents)}<p>${CLAIMS[x.claim] ?? 'Siuntos problema'}. ${esc(x.carrier)} ${esc(x.tracking)}</p><span class="mute small">${{ open: `Dar nepateikta, nuspręsta ${age(x.createdAt)}`, sent: `Pateikta ${age(x.sentAt)}, laukiama atsakymo`, paid: `Kurjeris atlygino ${eur(x.gotCents)}`, denied: 'Kurjeris atmetė' }[x.status]}${x.note ? `. ${esc(x.note)}` : ''}</span>${x.error ? `<p class="small"><b>Kompensacija pardavėjui stringa:</b> ${esc(x.error)}</p>` : ''}</div>${['open', 'sent'].includes(x.status) ? `<div class="row acts">${x.status === 'open' ? act('adm-claim', 'Pateikta', 'b alt', `data-id="${x.id}" data-to="sent"`) : ''}${act('adm-claim', 'Atlygino', 'b alt', `data-id="${x.id}" data-to="paid" data-sum="${x.cents}"`)}${act('adm-claim', 'Atmetė', 'b alt', `data-id="${x.id}" data-to="denied"`)}</div>` : ''}</div>`,
        ),
        '<p class="small mute">Šių siuntų nuostolį padengė platforma. Pateikite pretenziją kurjeriui per jo nurodytą terminą.</p>',
      ),
      list(
        'Bandytojų pastabos',
        d.feedback.map(
          f =>
            `<div class="li plain case"><div>${f.task ? `<b>${esc(f.task)}</b>` : ''}<p class="pre">${esc(f.body)}</p><span class="mute small">${esc(f.author ?? 'Neprisijungęs')}, ${when(f.createdAt)}, ekranas ${esc(f.device)}</span></div><div class="row acts">${act('fb-done', 'Atlikta', 'b alt', `data-id="${f.id}"`)}</div></div>`,
        ),
      ),
    ].join('');
    const link = (p, t, n) => go(p, `${t}${n ? `<span class="dot">${n}</span>` : ''}`, n ? 'b' : 'b alt');
    return () =>
      page(
        `${head(part)}<div class="row acts">${link('tikrinti', 'Tikrinti skelbimus', d.counts.queue)}${link('nuotraukos', 'Naujos nuotraukos', d.counts.photos)}</div>${work || empty('Viskas sutvarkyta. Pranešimų, ginčų ir apeliacijų nėra.', '', 'namai')}`,
        'narrow',
      );
  },
  async tikrinti() {
    const { items } = await api('GET', '/admin/queue');
    return () =>
      page(
        `<p>${go('admin', 'Administravimas')}</p><h1>Tikrinti skelbimus</h1><p class="mute">Šie skelbimai matomi pirkėjams. Sistema tik pastebėjo ženklų, sprendžiate jūs.</p>${
          items.length
            ? `<div class="list">${items
                .map(
                  l =>
                    `<article class="rev">${pic(l)}<div class="stack"><div class="row" style="gap:6px">${l.flags.map(f => `<span class="tag hot">${REVIEW_FLAGS[f.k] ?? f.k}</span>`).join(' ')}</div><h2>${go('skelbimas/' + l.id, esc(l.title))}</h2><p><b>${eur(l.priceCents)}</b>, ${esc(l.city)}${l.flags
                      .map(f =>
                        f.mid
                          ? `. Panašūs kainuoja apie ${eur(f.mid)}`
                          : f.listing
                            ? `. ${go('skelbimas/' + f.listing, f.k === 'photo' ? 'Skelbimas su ta pačia nuotrauka' : 'Skelbimas su tuo pačiu tekstu')}`
                            : '',
                      )
                      .join(
                        '',
                      )}</p><p class="pre small">${esc(l.description)}</p><p class="small mute">${go('pardavejas/' + l.sellerId, esc(l.seller))}, narys nuo ${day(l.sellerSince)}, parduota: ${l.sold}, pašalinta skelbimų: ${l.removed}</p><div class="row acts">${act('adm-ok', 'Tinka', 'b', `data-id="${l.id}"`)}${act('adm-remove', 'Pašalinti skelbimą', 'b red', `data-id="${l.id}"`)}${act('adm-user', 'Apriboti pardavėją', 'b alt', `data-id="${l.sellerId}" data-to="suspended"`)}</div></div></article>`,
                )
                .join('')}</div>`
            : empty('Eilė tuščia. Įtartinų skelbimų nėra.', '', '')
        }`,
        'narrow',
      );
  },
  async nuotraukos() {
    const { items } = await api('GET', '/admin/photos');
    return () => {
      state.view = { photos: items.map(i => i.id) };
      page(
        `<p>${go('admin', 'Administravimas')}</p><h1>Naujos nuotraukos</h1>${
          items.length
            ? `<p class="mute">Pašalinkite netinkamas, tada paspauskite „Kitos tinka“.</p><div class="grid">${items
                .map(
                  i =>
                    `<div class="stack"><div class="pic"><img src="${esc(i.url)}" alt="${esc(i.title)}"></div><div class="small">${go('skelbimas/' + i.listingId, esc(i.title))}<br><span class="mute">${esc(i.seller)}</span></div><div>${act('adm-photo', 'Pašalinti', 'b alt', `data-id="${i.id}"`)}</div></div>`,
                )
                .join('')}</div><div>${act('adm-seen', 'Kitos tinka')}</div>`
            : empty('Visos nuotraukos peržiūrėtos.', '', '')
        }`,
      );
    };
  },
  async gincas(id) {
    const d = await api('GET', '/admin/orders/' + id),
      o = d.order,
      who = (t, u) =>
        `<dt>${t}</dt><dd>${go('pardavejas/' + u.id, esc(u.name))}<br><span class="mute small">Narys nuo ${day(u.createdAt)}, užbaigta: ${u.completed}, ginčų: ${u.disputes}, iš jų pinigai grąžinti pirkėjui: ${u.refunded}</span></dd>`;
    return () =>
      page(
        `<p>${go('admin', 'Administravimas')}</p><h1>Ginčas: ${esc(o.title)}</h1><div class="buy stack"><span class="big">${eur(o.priceCents)}</span>${o.claim || o.returnState ? `<p><b>${stage(o)}</b></p>` : ''}<p class="pre">${esc(o.reason)}</p>${d.payment ? `<p>${PAYMENT_STATUS[d.payment.status]}: ${eur(d.payment.amountCents)}</p>` : ''}</div>
        <dl>${who('Pirkėjas', d.buyer)}${who('Pardavėjas', d.seller)}<dt>Pristatymas</dt><dd>${DELIVERY[o.delivery]}${o.tracking ? `, ${esc(o.carrier)} ${esc(o.tracking)}` : ''}</dd></dl>
        ${d.photos.length ? `<h2>Skelbimo nuotraukos</h2><div class="thumbs">${d.photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Skelbimo nuotrauka"></a>`).join('')}</div>` : ''}
        <h2>Eiga</h2><ol class="steps">${d.events.map(e => `<li><b>${EVENTS[e.status] ?? e.status}</b> <span class="mute small">${when(e.createdAt)}, ${esc(e.actor)}</span>${e.detail ? `<p class="pre">${esc(e.detail)}</p>` : ''}</li>`).join('')}</ol>
        <h2>Susirašinėjimas</h2><p class="small mute">Matomas tik kol ginčas atviras. Peržiūra įrašyta į veiksmų žurnalą.</p><div class="chat">${d.messages.map(m => `<div class="msg ${m.fromBuyer ? '' : 'me'}"><b class="small">${esc(m.fromBuyer ? d.buyer.name : d.seller.name)}</b><br>${m.image ? `<img src="${m.url ? esc(m.url) : `/api/admin/orders/${o.id}/images/${m.id}`}" alt="Nuotrauka pokalbyje">` : esc(m.body)}<time>${when(m.createdAt)}</time></div>`).join('') || '<p class="mute">Šalys nesusirašinėjo.</p>'}</div><div class="buy stack"><h2>Sprendimas</h2><p>Perskaitę abiejų pusių paaiškinimus pasirinkite, kieno naudai sprendžiate.</p>${['lost', 'damaged'].includes(o.claim) ? '<p class="small">Jei kaltas kurjeris, rinkitės „Atlyginti abiem“: pirkėjas atgauna viską, pardavėjas gauna savo sumą, o nuostolį padengia platforma. Vėliau jį galima išsireikalauti iš kurjerio.</p>' : ''}<div class="row acts">${decide(o, d.payment ? ` data-refund="${d.payment.amountCents}" data-payout="${d.payment.payoutCents ?? o.priceCents}" data-ret="${o.returnCost ?? 0}"` : '')}</div></div>`,
        'narrow',
      );
  },
};
