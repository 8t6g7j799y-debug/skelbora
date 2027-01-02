// Demo puslapio „serveris“ naršyklės atmintyje. Tikroje svetainėje nenaudojamas.
import { kmBetween, placeOf } from '../web/js/cities.js';
import { ABOUT, USERS, LISTINGS, SHOPS } from './demo-data.js';
import {
  cleanSizes,
  CATEGORIES,
  OFFER_STATUS,
  OPEN,
  ORDER_STATUS,
  addWorkDays,
  allowedActions,
  attrsFor,
  cleanListing,
  cleanShipping,
  fold,
  isContact,
  issueActions,
  nextStatus,
  partialFee,
  noCard,
  offerActions,
  protectionFor,
  riskOf,
  text,
  bundlePercent,
  bundlePrice,
  parcelOf,
} from '../web/js/shared.js';

globalThis.SKELBORA_DEMO = (() => {
  let seq = 0;
  const uid = () => 'd' + ++seq,
    now = () => new Date().toISOString(),
    ago = h => new Date(Date.now() - h * 36e5).toISOString();
  const users = USERS.map(u => ({
    about: ABOUT[u.key] ?? '',
    id: u.key,
    status: 'active',
    role: 'user',
    emailVerified: true,
    emailNotify: true,
    companyName: '',
    companyCode: '',
    createdAt: ago(2400),
    ...u,
  }));
  const drafts = [];
  const Dr = id => drafts.find(d => d.id === id && d.by === cur) ?? err('Juodraščio nebėra: jis paskelbtas arba ištrintas.');
  const listings = LISTINGS.map((l, i) => ({
    id: uid(),
    multi: l.stock > 1,
    allowOffers: true,
    ...l,
    sellerId: l.seller,
    status: 'active',
    images: [],
    favs: new Set(),
    views: 7 + i * 3,
    expiresAt: ago(-1000),
    createdAt: ago(3 + i * 7),
  }));
  // Savo prekės su nuotraukomis (žr. DEMO_PHOTOS faile build-demo.js) rodomos pirmos.
  /* global DEMO_EXTRA */
  for (const [i, { eur, photos, ...l }] of (typeof DEMO_EXTRA === 'undefined' ? [] : DEMO_EXTRA).entries())
    listings.push({
      id: uid(),
      attrs: {},
      stock: 1,
      multi: false,
      allowOffers: true,
      ...l,
      priceCents: Math.round(eur * 100),
      sellerId: l.seller,
      status: 'active',
      images: photos.map(url => ({ id: uid(), url, seen: true })),
      favs: new Set(),
      views: 12 + i * 5,
      expiresAt: ago(-1000),
      createdAt: ago(1 + i * 0.5),
    });
  users.find(u => u.id === 'dirbtuve').bundle = { two: 10, more: 15 };
  const orders = [],
    convs = [],
    reviews = [],
    reports = [],
    searches = [],
    blocks = [],
    appeals = [],
    offers = [],
    carts = {},
    shops = SHOPS.map(s => ({ ...s, id: s.key, followers: new Set() })),
    notes = [],
    log = [];
  let cur = 'ruta';
  /** Sekėjai: ir parduotuvių, ir paprastų žmonių. */
  const fans = id => (U(id).fans ??= shops.find(s => s.id === id)?.followers ?? new Set());
  const U = id => users.find(u => u.id === id),
    Li = id => listings.find(l => l.id === id) ?? err('Skelbimas nerastas.'),
    Or = id => orders.find(o => o.id === id) ?? err('Užsakymas nerastas.');
  const err = m => {
      throw new Error(m);
    },
    note = (userId, body, link = '') => notes.unshift({ id: uid(), userId, body, link, read: false, createdAt: now() });
  const ev = (o, status, detail = '', by = cur) => {
    o.status = status;
    o.updatedAt = now();
    o.events.push({ status, detail, by, createdAt: now() });
  };
  const mini = l => ({
    id: l.id,
    title: l.title,
    priceCents: l.priceCents,
    category: l.category,
    sub: l.sub,
    period: l.attrs.period ?? (l.attrs.deal === 'Nuomojama' ? 'mėn.' : null),
    stock: l.stock,
    facts: l.attrs,
    condition: l.condition,
    city: l.city,
    delivery: l.delivery,
    status: l.status,
    createdAt: l.createdAt,
    image: l.images[0]?.url,
    favorite: l.favs.has(cur),
    favs: l.favs.size,
  });
  const rate = id => {
    const of = about => {
        const r = reviews.filter(x => x.subjectId === id && x.about === about && !x.hidden);
        return [r.length ? Math.round((r.reduce((a, x) => a + x.rating, 0) / r.length) * 10) / 10 : null, r.length];
      },
      [rating, reviewCount] = of('seller'),
      [buyerRating, buyerReviewCount] = of('buyer');
    return { rating, reviewCount, buyerRating, buyerReviewCount };
  };
  const closeP = (l, detail, except) =>
    orders
      .filter(o => o.items.some(i => i.listingId === l.id) && o.status === 'pending' && o !== except)
      .forEach(o => {
        ev(o, 'cancelled', detail);
        note(o.buyerId, `Užklausa atšaukta: ${l.title}`, 'uzsakymas/' + o.id);
      });
  const F = {
    fee: { percent: 5, cents: 70 },
    payments: { test: true, wallet: true },
    courier: {
      test: true,
      sandbox: true,
      carrier: 'Bandomasis kurjeris',
      prices: { locker: { s: 200, m: 250, l: 350 }, courier: { s: 400, m: 450, l: 550, xl: 900 } },
    },
  };
  const LOCK = ['Vilnius', 'Kaunas', 'Klaipėda'].flatMap((city, i) =>
    [1, 2].map(n => ({ id: `T${i}${n}`, city, name: `${city}, bandomasis paštomatas Nr. ${n}` })),
  );
  const payouts = [],
    paidOut = () => payouts.filter(p => p.userId === cur).reduce((a, p) => a + p.cents, 0);
  const settle = (o, to) => {
    const p = o.payment;
    if (!p) return;
    if (to === 'completed' && p.status === 'paid') {
      p.status = 'released';
      sys(o, 'released');
    }
    if (['cancelled', 'resolved_buyer'].includes(to)) {
      if (p.status === 'paid') {
        p.status = 'refunded';
        p.returnCents = o.returnState && o.returnShipment ? o.returnShipment.costCents : 0;
        sys(o, 'refunded');
        note(o.buyerId, `Pinigai grąžinti: ${o.title}`, 'uzsakymas/' + o.id);
      } else if (p.status === 'created') p.status = 'failed';
    }
  };
  const sys = (o, status, by = '') => o.events.push({ status, detail: '', by, createdAt: now() }),
    unpaid = o => o.status === 'accepted' && !!o.payRequired && !['paid', 'released'].includes(o.payment?.status);
  const shipBy = n => new Date(Date.parse(addWorkDays(now().slice(0, 10), n) + 'T00:00:00Z') + 24 * 36e5).toISOString();
  const sellerGets = o => o.priceCents - (o.partialState === 'accepted' ? o.partialCents : 0); // kiek tenka pardavėjui
  const take = its => {
    for (const { l, n } of its) {
      if (l.status !== 'active') err(`Jau rezervuota arba neaktyvu: ${l.title}.`);
      if (l.stock < n) err(`Liko tik ${l.stock} vnt.: ${l.title}.`);
    }
    for (const { l, n } of its) {
      l.stock -= n;
      if (!l.stock) l.status = 'reserved';
    }
  };
  const needs = o =>
    o.sellerId === cur
      ? o.status === 'pending'
        ? 'answer'
        : o.status === 'accepted' && o.delivery !== 'pickup' && !unpaid(o)
          ? 'ship'
          : o.status === 'disputed' && o.payRequired
            ? o.returnState === 'sent' || o.claim === 'returned'
              ? 'returned'
              : !o.claim && !o.returnState && o.partialState !== 'offered'
                ? 'solve'
                : null
            : null
      : o.buyerId === cur
        ? unpaid(o)
          ? 'pay'
          : o.status === 'accepted' && o.extendState === 'asked'
            ? 'extend'
            : o.status === 'shipped' && o.completeBy
              ? 'check'
              : o.status === 'disputed' && o.returnState === 'requested'
                ? 'return'
                : o.status === 'disputed' && o.partialState === 'offered' && !o.returnState
                  ? 'partial'
                  : null
        : null;
  const oView = o => {
    const side = o.buyerId === cur ? 'buyer' : 'seller',
      other = U(side === 'buyer' ? o.sellerId : o.buyerId),
      l = Li(o.listingId);
    return { ...o, side, otherId: other.id, otherName: other.name, category: l.category, image: l.images[0]?.url };
  };
  const flagsOf = l =>
      [
        riskOf(l.title + ' ' + l.description) && { k: 'contact' },
        l.priceCents >= 30000 && !isContact(l.category, l.sub) && { k: 'new' },
      ].filter(Boolean),
    queue = () => listings.filter(l => l.status === 'active' && !l.checked && flagsOf(l).length).slice(0, 3),
    photos = () =>
      listings.flatMap(l =>
        l.status === 'active'
          ? l.images.filter(i => !i.seen).map(i => ({ ...i, listingId: l.id, title: l.title, seller: U(l.sellerId).name }))
          : [],
      );
  const audit = (action, target, reason) => {
    text(reason, 'Sprendimo motyvas', 5, 500);
    log.unshift({ action, target, reason, admin: U(cur).name, createdAt: now() });
  };
  function order(b, buyer) {
    const items = (b.items ?? [b]).map(x => {
        const l = Li(x.listingId),
          quantity = Number(x.quantity ?? 1),
          bad = m => {
            throw Object.assign(new Error(m), { listingId: l.id });
          };
        if (l.status !== 'active') bad('Šis skelbimas nebeaktyvus.');
        if (l.sellerId === buyer) bad('Savo prekės užsisakyti negalima.');
        if (orders.some(o => o.items.some(i => i.listingId === l.id) && o.buyerId === buyer && OPEN.includes(o.status)))
          bad('Šiai prekei jau turite aktyvią užklausą.');
        if (quantity > l.stock) bad(`Pardavėjas turi tik ${l.stock} vnt.`);
        const ag = quantity === 1 ? offers.find(o => o.listingId === l.id && o.buyerId === buyer && o.status === 'accepted') : null;
        return { listingId: l.id, title: l.title, quantity, unitCents: ag?.amountCents ?? l.priceCents, ag };
      }),
      percent = b.old
        ? 0
        : bundlePercent(
            items.reduce((n, x) => n + x.quantity, 0),
            U(Li(items[0].listingId).sellerId).bundle,
          ),
      l = Li(items[0].listingId),
      title = l.title + (items.length > 1 ? ` ir dar ${items.length - 1}` : '');
    for (const x of items) if (!x.ag) x.unitCents = bundlePrice(x.unitCents, percent);
    const size = parcelOf(items.map(x => ({ parcel: Li(x.listingId).parcel, quantity: x.quantity }))),
      sc = b.delivery === 'pickup' ? 0 : b.old ? 0 : (F.courier.prices[b.delivery]?.[size] ?? err('Tiek prekių viena siunta netelpa.')),
      lk = LOCK.find(x => x.id === b.lockerId);
    if (b.delivery === 'locker' && !b.old && !lk) err('Pasirinkite paštomatą.');
    const o = {
      id: uid(),
      items: items.map(({ ag: _ag, ...x }) => x),
      sellerType: U(l.sellerId).sellerType,
      shippingCents: b.old ? 0 : sc,
      payRequired: !b.old && b.delivery !== 'pickup',
      payBy: ago(-1),
      listingId: l.id,
      buyerId: buyer,
      sellerId: l.sellerId,
      title,
      quantity: items.reduce((n, x) => n + x.quantity, 0),
      priceCents: items.reduce((n, x) => n + x.unitCents * x.quantity, 0),
      delivery: b.delivery,
      address: b.delivery === 'pickup' ? '' : lk ? lk.name : text(b.address, 'Pristatymo adresas', 5, 200),
      note: b.note ?? '',
      createdAt: now(),
      events: [],
    };
    items.forEach(x => {
      if (x.ag) x.ag.status = 'used';
    });
    orders.unshift(o);
    if (o.payRequired) {
      o.protectionCents = protectionFor(o.priceCents, F.fee);
      take(o.items.map(i => ({ l: Li(i.listingId), n: i.quantity })));
      ev(o, 'accepted', '', buyer);
      o.events[0].status = 'ordered';
      return o;
    }
    ev(o, 'pending', '', buyer);
    note(l.sellerId, `Nauja pirkimo užklausa: ${title}`, 'uzsakymas/' + o.id);
    return o;
  }
  function transition(o, b) {
    const side = o.buyerId === cur ? 'buyer' : 'seller',
      its = o.items.map(i => ({ l: Li(i.listingId), n: i.quantity })),
      a = b.action;
    let detail = '';
    o.unpaid = unpaid(o);
    o.withdrawn = o.withdrawal?.status === 'declared';
    if (!allowedActions(o, side).includes(a)) err('Dabar šio veiksmo atlikti negalima.');
    if (a === 'accept') take(its);
    if (a === 'ship') {
      const s = o.shipment ? { carrier: o.shipment.carrier, tracking: o.shipment.tracking } : cleanShipping(b);
      Object.assign(o, s);
      detail = `${s.carrier}, ${s.tracking}`;
    }
    if (a === 'dispute') detail = o.disputeReason = text(b.reason, 'Pretenzija', 10, 1000);
    if (a === 'cancel' && o.status === 'accepted')
      for (const { l, n } of its) {
        l.stock += n;
        if (l.status === 'reserved') l.status = 'active';
      }
    if (a === 'confirm')
      for (const { l } of its)
        if (
          !l.stock &&
          !orders.some(x => x !== o && x.items.some(i => i.listingId === l.id) && ['accepted', 'shipped', 'disputed'].includes(x.status))
        ) {
          l.status = 'sold';
          closeP(l, `Parduota kitam pirkėjui: ${l.title}`, o);
        }
    ev(o, nextStatus(a), detail);
    if (a === 'dispute' && ['lost', 'damaged'].includes(b.kind)) {
      o.claim = b.kind;
      sys(o, 'claim_' + b.kind);
    }
    settle(o, o.status);
    note(side === 'buyer' ? o.sellerId : o.buyerId, `${ORDER_STATUS[o.status]}: ${o.title}`, 'uzsakymas/' + o.id);
  }
  const money = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
  const chatOf = (listingId, buyerId) => convs.find(c => c.listingId === listingId && c.buyerId === buyerId)?.id;
  const say = (listingId, buyerId, from, body, h = 0, kind = 'text') => {
    const seller = Li(listingId).sellerId;
    if (blocks.some(b => b.includes(buyerId) && b.includes(seller))) err('Su šiuo naudotoju bendrauti negalima.');
    let c = convs.find(x => x.listingId === listingId && x.buyerId === buyerId);
    if (!c) convs.push((c = { id: uid(), listingId, buyerId, sellerId: Li(listingId).sellerId, messages: [], read: {} }));
    c.messages.push({ id: uid(), from, body, kind, createdAt: ago(h) });
    c.lastAt = ago(h);
    c.read[from] = c.messages.length;
    return c;
  };
  // Pradinė būsena: keli jau vykstantys procesai, kad būtų ką pamatyti.
  const by = t => listings.find(l => l.title.startsWith(t)).id;
  Li(by('Miesto dviratis')).favs.add('ruta');
  say(by('Miesto dviratis'), 'ruta', 'ruta', 'Labas! Ar dviratis dar parduodamas?', 5);
  say(by('Miesto dviratis'), 'ruta', 'jonas', 'Taip, galite atvažiuoti apžiūrėti šeštadienį.', 4);
  {
    const l = Li(by('Guolis'));
    offers.push({
      id: uid(),
      listingId: l.id,
      buyerId: 'jonas',
      sellerId: l.sellerId,
      amountCents: 1800,
      status: 'pending',
      expiresAt: ago(-71),
    });
    say(l.id, 'jonas', 'jonas', 'Sveiki, ar guolis tiktų 12 kg šuniui?', 1.2);
    say(l.id, 'jonas', 'jonas', 'Siūlau 18,00 €', 1, 'offer');
  }
  {
    const o = order({ listingId: by('Belaidės'), delivery: 'locker', lockerId: 'T11', note: 'Ar yra visi antgaliai?' }, 'jonas');
    o.events[0].createdAt = ago(2);
    o.payment = { status: 'paid', amountCents: o.priceCents + o.shippingCents + o.protectionCents };
    sys(o, 'paid', 'jonas');
    o.shipBy = shipBy(5);
    note(o.sellerId, `Jūsų prekę nupirko ir apmokėjo. Išsiųskite per 5 darbo dienas: ${o.title}`, 'uzsakymas/' + o.id);
  }
  {
    cur = 'dirbtuve';
    const o = order({ old: true, listingId: by('Medinių'), delivery: 'locker', address: 'Vilnius, paštomatas Antakalnyje' }, 'ruta');
    transition(o, { action: 'accept' });
    transition(o, { action: 'ship', carrier: 'Pavyzdinis vežėjas', tracking: 'DEMO-0001' });
    cur = 'ruta';
  }
  reports.push({
    id: uid(),
    listingId: by('Reguliuojami'),
    reason: 'Klaidinanti informacija',
    detail: 'Nuotraukos neatitinka aprašymo.',
    by: 'ruta',
    createdAt: ago(9),
    status: 'open',
  });

  const sView = s => ({
    ...s,
    followers: s.followers.size,
    city: U(s.id).city,
    sellerType: U(s.id).sellerType,
    listings: listings.filter(l => l.sellerId === s.id && l.status === 'active').length,
    rating: rate(s.id).rating,
  });
  const R = [
    [
      'GET',
      /^\/listing-hint$/,
      (_, b, p) => {
        const ws = fold(p.get('title') ?? '')
            .split(/\s+/)
            .filter(w => w.length > 2)
            .map(w => w.slice(0, Math.max(3, Math.min(6, w.length - 2)))),
          hit = ws.length
            ? listings.filter(
                l => ['active', 'reserved', 'sold'].includes(l.status) && ws.filter(w => fold(l.title).includes(w)).length >= ws.length / 2,
              )
            : [];
        return { category: !p.get('category') && hit.length ? hit[0].category : null, price: null };
      },
    ],
    [
      'GET',
      /^\/suggest$/,
      (_, b, p) => {
        const ws = fold(p.get('q') ?? '')
          .split(/\s+/)
          .filter(Boolean);
        return {
          items: [
            ...new Set(listings.filter(l => l.status === 'active' && ws.every(w => fold(l.title).includes(w))).map(l => l.title)),
          ].slice(0, 6),
        };
      },
    ],
    [
      'GET',
      /^\/me$/,
      () => ({
        user: { ...U(cur) },
        unread: {
          notifications: notes.filter(n => n.userId === cur && !n.read).length,
          messages: convs.filter(
            c => [c.buyerId, c.sellerId].includes(cur) && c.messages.length > (c.read[cur] ?? 0) && c.messages.at(-1).from !== cur,
          ).length,
          orders: orders.filter(o => needs(o)).length,
          ...(U(cur).role === 'admin' && {
            admin:
              new Set(reports.filter(r => r.status === 'open').map(r => r.listingId ?? r.userId)).size +
              orders.filter(o => o.status === 'disputed').length +
              appeals.filter(a => a.status === 'open').length +
              queue().length,
          }),
          cart: Object.keys(carts[cur] ?? {}).length,
        },
      }),
    ],
    [
      'PATCH',
      /^\/me$/,
      (_, b) => {
        const { name, city, phone, sellerType, companyName, companyCode, businessAddress, emailNotify, about } = b;
        if (sellerType !== 'private') text(businessAddress, 'Veiklos adresas', 5, 200);
        Object.assign(U(cur), {
          name: text(name, 'Vardas', 2, 60),
          city,
          phone,
          sellerType,
          companyName,
          companyCode,
          businessAddress,
          emailNotify,
          ...(about !== undefined && { about: text(about, 'Apie mane', 0, 500) }),
        });
        return {};
      },
    ],
    [
      'POST',
      /^\/me\/away$/,
      (_, b) => {
        const u = U(cur),
          ls = listings.filter(l => l.sellerId === cur),
          act = ls.filter(l => l.status === 'active'),
          wait = l => orders.some(o => o.status === 'pending' && o.items.some(i => i.listingId === l.id));
        if (b.on) {
          u.awaySince ??= now();
          const h = act.filter(l => !wait(l));
          h.forEach(l => {
            l.status = 'hidden';
            l.away = true;
          });
          return { changed: h.length, kept: act.length - h.length };
        }
        const back = ls.filter(l => l.away && l.status === 'hidden' && l.stock > 0);
        back.forEach(l => {
          l.status = 'active';
        });
        ls.forEach(l => {
          l.away = false;
        });
        u.awaySince = null;
        return { changed: back.length, kept: 0 };
      },
    ],
    [
      'GET',
      /^\/balance$/,
      () => {
        const x = orders.filter(o => o.sellerId === cur && ['paid', 'released', 'refunded'].includes(o.payment?.status)),
          sum = s => x.filter(o => o.payment.status === s).reduce((a, o) => a + sellerGets(o), 0);
        return {
          held: sum('paid'),
          released: sum('released'),
          wallet: { cents: sum('released') - paidOut(), min: 100, days: 80, payouts: payouts.filter(p => p.userId === cur) },
          items: x.map(o => ({ id: o.id, title: o.title, status: o.payment.status, payoutCents: sellerGets(o), updatedAt: o.updatedAt })),
        };
      },
    ],
    [
      'POST',
      /^\/me\/payout$/,
      () => {
        const cents =
          orders.filter(o => o.sellerId === cur && o.payment?.status === 'released').reduce((a, o) => a + sellerGets(o), 0) - paidOut();
        if (cents < 100) err(409, 'Išsimokėti galima nuo 1,00 €.');
        payouts.unshift({ id: 'i' + (payouts.length + 1), userId: cur, cents, status: 'paid', auto: false, createdAt: now() });
        return { cents };
      },
    ],
    [
      'GET',
      /^\/for-me$/,
      () => {
        const cats = new Set(listings.filter(l => l.favs.has(cur)).map(l => l.category)),
          fol = new Set(shops.filter(s => s.followers.has(cur)).map(s => s.id));
        return {
          items: listings
            .filter(l => l.status === 'active' && l.sellerId !== cur && !l.favs.has(cur) && (cats.has(l.category) || fol.has(l.sellerId)))
            .slice(0, 8)
            .map(mini),
        };
      },
    ],
    ['GET', /^\/demand$/, () => ({ items: [] })],
    [
      'GET',
      /^\/brands$/,
      (_, b, p) => ({
        items: [
          ...new Set(
            listings
              .filter(l => l.category === p.get('category'))
              .map(l => l.attrs.brand ?? l.attrs.make)
              .filter(Boolean),
          ),
        ],
      }),
    ],
    [
      'GET',
      /^\/listings$/,
      (_, b, p) => {
        let x = listings.filter(l =>
          p.get('mine')
            ? l.sellerId === cur && (l.status !== 'removed' || l.removalReason)
            : p.get('fav')
              ? l.favs.has(cur) && !['hidden', 'removed'].includes(l.status)
              : l.status === 'active' && U(l.sellerId).status === 'active',
        );
        if (p.get('ids')) x = x.filter(l => p.get('ids').split(',').includes(l.id));
        const counts = p.get('mine') ? x.reduce((a, l) => ({ ...a, [l.status]: (a[l.status] ?? 0) + 1 }), {}) : undefined;
        if (p.get('mine') && p.get('status')) x = x.filter(l => l.status === p.get('status'));
        const all = x;
        const words = fold(p.get('q') ?? '')
          .split(/\s+/)
          .filter(Boolean);
        x = x.filter(l => words.every(w => fold(l.title + ' ' + l.description).includes(w)));
        for (const k of ['category', 'sub', 'condition']) if (p.get(k)) x = x.filter(l => l[k] === p.get(k));
        if (p.get('mysize')) {
          const z = U(cur).sizes ?? {},
            within = (v, r) => r && v != null && Number(v) >= r[0] && Number(v) <= r[1];
          x = x.filter(
            l =>
              l.sellerId !== cur &&
              (z.size?.includes(l.attrs.size) ||
                z.age?.includes(l.attrs.age) ||
                within(l.attrs.shoe, z.shoe) ||
                within(l.attrs.height, z.height)),
          );
        }
        if (p.get('followed')) x = x.filter(l => l.status === 'active' && fans(l.sellerId).has(cur));
        if (p.get('seller')) x = x.filter(l => l.sellerId === p.get('seller'));
        const spot = placeOf(p.get('city')),
          start = spot || placeOf(U(cur)?.city),
          km = l => kmBetween(start, placeOf(l.city)) ?? 1e9;
        if (spot && p.get('km')) x = x.filter(l => km(l) <= Number(p.get('km')));
        else if (p.get('city')) x = x.filter(l => fold(l.city).startsWith(fold(p.get('city'))));
        if (p.get('delivery')) x = x.filter(l => l.delivery.includes(p.get('delivery')));
        for (const a of attrsFor(p.get('category'), p.get('sub'))) {
          const v = p.get('a_' + a.k),
            lo = p.get(`a_${a.k}_min`),
            hi = p.get(`a_${a.k}_max`);
          if (v && a.multi) x = x.filter(l => v.split('|').includes(l.attrs[a.k]));
          else if (v) x = x.filter(l => fold(l.attrs[a.k] ?? '').includes(fold(v)));
          if (lo) x = x.filter(l => l.attrs[a.k] >= +lo);
          if (hi) x = x.filter(l => l.attrs[a.k] <= +hi);
        }
        if (p.get('min')) x = x.filter(l => l.priceCents >= p.get('min') * 100);
        if (p.get('max')) x = x.filter(l => l.priceCents <= p.get('max') * 100);
        x.sort((a, c) =>
          p.get('sort') === 'near' && km(a) !== km(c)
            ? km(a) - km(c)
            : p.get('sort') === 'cheap'
              ? a.priceCents - c.priceCents
              : p.get('sort') === 'dear'
                ? c.priceCents - a.priceCents
                : c.createdAt.localeCompare(a.createdAt),
        );
        const grams = t => new Set([...`  ${t} `].map((_, i, a) => a.slice(i, i + 3).join('')).filter(g => g.length === 3)),
          want = words.join(' ').length > 2 && !x.length ? [...grams(words.join(' '))] : [],
          like = l => {
            const has = grams(fold(l.title));
            return want.filter(g => has.has(g)).length / want.length;
          };
        const near = want.length
          ? all
              .filter(l => like(l) >= 0.45)
              .sort((a, c) => like(c) - like(a))
              .slice(0, 8)
              .map(mini)
          : [];
        return { counts, near, items: x.map(l => ({ ...mini(l), views: l.views, away: l.away })), total: x.length, page: 1, pages: 1 };
      },
    ],
    [
      'POST',
      /^\/listings$/,
      (_, b) => {
        const l = {
          id: uid(),
          ...cleanListing(b),
          multi: b.stock > 1,
          sellerId: cur,
          status: 'active',
          images: b.draft ? Dr(b.draft).images : [],
          favs: new Set(),
          views: 0,
          expiresAt: ago(-1440),
          createdAt: now(),
        };
        listings.unshift(l);
        if (b.draft) drafts.splice(drafts.indexOf(Dr(b.draft)), 1);
        return { id: l.id };
      },
    ],
    [
      'GET',
      /^\/listings\/(\w+)$/,
      id => {
        const l = Li(id),
          s = U(l.sellerId),
          own = s.id === cur;
        if (!own && U(cur).role !== 'admin' && ['hidden', 'removed'].includes(l.status)) err('Skelbimas nerastas arba nebeaktyvus.');
        return {
          listing: {
            ...mini(l),
            description: l.description,
            attrs: l.attrs,
            lowestBefore: l.lowestBefore ?? null,
            multi: l.multi,
            allowOffers: l.allowOffers,
            shopSlug: shops.find(s => s.id === l.sellerId)?.slug,
            offer:
              offers
                .filter(o => o.listingId === id && o.buyerId === cur && ['pending', 'countered', 'accepted'].includes(o.status))
                .map(o => ({ ...o, chat: chatOf(id, cur) }))[0] ?? null,
            views: l.views,
            expiresAt: l.expiresAt,
            removalReason: l.removalReason,
            appeal: appeals.findLast(a => a.listingId === id),
            images: [...l.images],
            own,
            sellerId: s.id,
            sellerName: s.name,
            sellerType: s.sellerType,
            sellerReply: 'hours',
            companyName: s.companyName,
            companyCode: s.companyCode,
            bundle: s.bundle,
            businessAddress: s.businessAddress,
            businessEmail: s.sellerType === 'private' ? null : s.email,
            hasPhone: !!s.phone,
            ...rate(s.id),
            openOrderId: orders.find(o => o.items.some(i => i.listingId === id) && o.buyerId === cur && OPEN.includes(o.status))?.id,
          },
        };
      },
    ],
    [
      'PATCH',
      /^\/listings\/(\w+)$/,
      (id, b) => {
        const l = Li(id),
          was = Math.min(l.priceCents, l.lowestBefore ?? Infinity);
        Object.assign(l, cleanListing(b));
        l.lowestBefore = was > l.priceCents ? was : null;
        return { id };
      },
    ],
    [
      'POST',
      /^\/listings\/import$/,
      (_, b) => {
        b.items.map(cleanListing).forEach(x =>
          listings.unshift({
            id: uid(),
            ...x,
            multi: x.stock > 1,
            sellerId: cur,
            status: b.publish ? 'active' : 'hidden',
            images: [],
            favs: new Set(),
            views: 0,
            expiresAt: ago(-1440),
            createdAt: now(),
          }),
        );
        return { added: b.items.length };
      },
    ],
    ['GET', /^\/listings\/(\w+)\/phone$/, id => ({ phone: U(Li(id).sellerId).phone })],
    [
      'POST',
      /^\/listings\/(\w+)\/status$/,
      (id, b) => {
        const l = Li(id);
        l.away = false;
        if (orders.some(o => o.items.some(i => i.listingId === id) && o.status === 'completed') && b.status !== 'removed' && !l.multi)
          err('Prekė jau parduota per SKELBORĄ.');
        l.status = b.status;
        if (b.status === 'active') l.expiresAt = ago(-1440);
        if (b.status !== 'active') closeP(l, 'Pardavėjas nebeparduoda šios prekės');
        return {};
      },
    ],
    [
      'POST',
      /^\/listings\/(\w+)\/images$/,
      (id, blob, p) => {
        const old = Li(id).images.find(x => x.id === p.get('replace'));
        if (old) return Object.assign(old, { url: URL.createObjectURL(blob) });
        const i = { id: uid(), url: URL.createObjectURL(blob) };
        Li(id).images.push(i);
        return i;
      },
    ],
    [
      'DELETE',
      /^\/listings\/(\w+)\/images\/(\w+)$/,
      (id, b, p, k) => {
        const l = Li(id);
        l.images = l.images.filter(i => i.id !== k);
        return {};
      },
    ],
    [
      'PUT',
      /^\/favorites\/(\w+)$/,
      id => {
        Li(id).favs.add(cur);
        return {};
      },
    ],
    [
      'DELETE',
      /^\/favorites\/(\w+)$/,
      id => {
        Li(id).favs.delete(cur);
        return {};
      },
    ],
    [
      'GET',
      /^\/listings\/(\w+)\/similar$/,
      id => ({
        items: listings
          .filter(l => l.id !== id && l.category === Li(id).category && l.status === 'active')
          .slice(0, 5)
          .map(mini),
      }),
    ],
    [
      'PUT',
      /^\/listings\/(\w+)\/images\/(\w+)\/main$/,
      (id, b, p, k) => {
        const m = Li(id).images;
        m.unshift(
          ...m.splice(
            m.findIndex(i => i.id === k),
            1,
          ),
        );
        return {};
      },
    ],
    [
      'POST',
      /^\/listings\/(\w+)\/appeal$/,
      (id, b) => {
        appeals.push({ id: uid(), by: cur, listingId: id, body: text(b.text, 'Apeliacija', 10, 2000), status: 'open', createdAt: now() });
        return {};
      },
    ],
    [
      'POST',
      /^\/admin\/appeals\/(\w+)$/,
      (id, b) => {
        const a = appeals.find(x => x.id === id),
          l = Li(a.listingId);
        audit(b.accepted ? 'Apeliacija patenkinta' : 'Apeliacija atmesta', U(a.by).name, b.reason);
        a.status = b.accepted ? 'accepted' : 'rejected';
        a.resolution = b.reason;
        if (b.accepted) {
          l.status = 'active';
          l.removalReason = '';
        }
        note(a.by, `Apeliacija ${b.accepted ? 'patenkinta' : 'atmesta'}. Motyvas: ${b.reason}`, 'skelbimas/' + l.id);
        return {};
      },
    ],
    [
      'POST',
      /^\/listings\/(\w+)\/stock$/,
      (id, b) => {
        const l = Li(id);
        l.stock = b.stock;
        if (['sold', 'reserved'].includes(l.status)) l.status = 'active';
        return {};
      },
    ],
    [
      'GET',
      /^\/offers$/,
      (_, b, p) => {
        const side = p.get('side');
        return {
          items: offers
            .filter(o => o[side + 'Id'] === cur && !(o.promo && side === 'seller' && o.status !== 'accepted'))
            .map(o => {
              const l = Li(o.listingId),
                u = U(side === 'buyer' ? o.sellerId : o.buyerId);
              return {
                ...o,
                title: l.title,
                category: l.category,
                priceCents: l.priceCents,
                image: l.images[0]?.url,
                otherName: u.name,
                actions: offerActions(o.status, side),
                chat: chatOf(o.listingId, o.buyerId),
              };
            }),
        };
      },
    ],
    [
      'POST',
      /^\/listings\/(\w+)\/offers$/,
      (id, b) => {
        const l = Li(id);
        if (b.amountCents >= l.priceCents) err('Siūlykite mažiau nei skelbimo kaina.');
        offers.unshift({
          id: uid(),
          listingId: id,
          buyerId: cur,
          sellerId: l.sellerId,
          amountCents: b.amountCents,
          status: 'pending',
          expiresAt: ago(-72),
        });
        const chat = say(id, cur, cur, 'Siūlau ' + money(b.amountCents), 0, 'offer').id;
        note(l.sellerId, `Siūloma kaina ${money(b.amountCents)}: ${l.title}`, 'pokalbis/' + chat);
        return { chat };
      },
    ],
    [
      'POST',
      /^\/listings\/(\w+)\/promo$/,
      (id, b) => {
        const l = Li(id),
          open = ['pending', 'countered', 'accepted'],
          to = [...l.favs].filter(u => u !== cur && !offers.some(o => o.listingId === id && o.buyerId === u && open.includes(o.status)));
        if (b.amountCents > l.priceCents * 0.95) err(`Siūlykite bent 5 % mažiau nei ${money(l.priceCents)}.`);
        if (!to.length) err('Šiuo metu nėra kam siūlyti: visi įsiminusieji jau derasi arba jų nebėra.');
        for (const buyerId of to) {
          offers.unshift({
            id: uid(),
            listingId: id,
            buyerId,
            sellerId: cur,
            amountCents: b.amountCents,
            status: 'countered',
            promo: true,
            expiresAt: ago(-48),
          });
          note(buyerId, `Pardavėjas jums siūlo ${money(b.amountCents)} vietoj ${money(l.priceCents)}: ${l.title}`, 'skelbimas/' + id);
        }
        l.promoAt = now();
        return { told: to.length };
      },
    ],
    [
      'POST',
      /^\/offers\/(\w+)\/actions$/,
      (id, b) => {
        const o = offers.find(x => x.id === id),
          l = Li(o.listingId),
          seller = o.sellerId === cur,
          was = o.status;
        if (b.action === 'counter') {
          if (!(b.amountCents > o.amountCents && b.amountCents < l.priceCents))
            err('Jūsų kaina turi būti tarp pasiūlytos ir skelbimo kainos.');
          o.amountCents = b.amountCents;
        }
        o.status = { accept: 'accepted', decline: 'declined', withdraw: 'withdrawn', counter: 'countered' }[b.action];
        o.expiresAt = ago(-48);
        if (o.promo && b.action === 'decline') return {};
        const m = money(o.amountCents),
          chat = say(
            o.listingId,
            o.buyerId,
            cur,
            {
              accept: `Sutinku, kaina ${m}`,
              decline: `Su kaina ${m} nesutinku`,
              withdraw: was === 'accepted' ? `Atsisakau sutartos kainos ${m}` : `Atsiimu pasiūlymą ${m}`,
              counter: `Siūlau ${m}`,
            }[b.action],
            0,
            'offer',
          ).id;
        note(seller ? o.buyerId : o.sellerId, `${OFFER_STATUS[o.status]}: ${l.title}`, 'pokalbis/' + chat);
        return {};
      },
    ],
    [
      'GET',
      /^\/cart$/,
      () => ({
        items: Object.entries(carts[cur] ?? {}).map(([id, quantity]) => {
          const l = Li(id);
          return {
            ...mini(l),
            multi: l.multi,
            quantity,
            sellerId: l.sellerId,
            sellerName: U(l.sellerId).name,
            bundle: U(l.sellerId).bundle,
            available: l.status === 'active' && l.stock >= quantity,
            agreedCents: offers.find(o => o.listingId === id && o.buyerId === cur && o.status === 'accepted')?.amountCents,
          };
        }),
      }),
    ],
    [
      'PUT',
      /^\/cart\/(\w+)$/,
      (id, b) => {
        (carts[cur] ??= {})[id] = b.quantity;
        return {};
      },
    ],
    [
      'DELETE',
      /^\/cart\/(\w+)$/,
      id => {
        delete carts[cur]?.[id];
        return {};
      },
    ],
    [
      'POST',
      /^\/cart\/checkout$/,
      (_, b) => {
        const results = [],
          groups = new Map();
        for (const x of b.items) {
          const k = `${Li(x.listingId).sellerId} ${x.delivery}`;
          groups.set(k, [...(groups.get(k) ?? []), x]);
        }
        for (let g of groups.values())
          while (g.length)
            try {
              const made = order({ ...g[0], items: g }, cur),
                orderId = made.id;
              g.forEach(x => {
                delete carts[cur][x.listingId];
                results.push({ listingId: x.listingId, orderId, pay: made.payRequired });
              });
              break;
            } catch (e) {
              const out = e.listingId ? g.filter(x => x.listingId === e.listingId) : g;
              out.forEach(x => results.push({ listingId: x.listingId, error: e.message }));
              g = g.filter(x => !out.includes(x));
            }
        return { results };
      },
    ],
    [
      'GET',
      /^\/shops$/,
      (_, b, p) => {
        const x = shops
          .map(sView)
          .filter(
            s =>
              fold(s.name + ' ' + s.about).includes(fold(p.get('q') ?? '')) &&
              fold(s.city).startsWith(fold(p.get('city') ?? '')) &&
              (!p.get('field') || s.field === p.get('field')) &&
              (!p.get('type') || s.sellerType === p.get('type')),
          );
        return { items: x, total: x.length, page: 1, pages: 1 };
      },
    ],
    [
      'GET',
      /^\/shops\/([\w-]+)$/,
      slug => {
        const s = shops.find(x => x.slug === slug) ?? err('Parduotuvė nerasta.');
        return {
          shop: {
            ...sView(s),
            companyName: U(s.id).companyName,
            companyCode: U(s.id).companyCode,
            following: s.followers.has(cur),
            own: s.id === cur,
          },
        };
      },
    ],
    [
      'POST',
      /^\/me\/bundle$/,
      (_, b) => {
        if (b.more < b.two) err('Nuolaida už 3 ir daugiau prekių negali būti mažesnė nei už 2.');
        U(cur).bundle = { two: b.two, more: b.more };
        return {};
      },
    ],
    [
      'GET',
      /^\/me\/tax$/,
      () => {
        const year = new Date().getFullYear(),
          k = Math.floor(new Date().getMonth() / 3) + 1,
          mine = orders.filter(o => o.sellerId === cur && o.status === 'completed'),
          cents = mine.reduce((a, o) => a + o.priceCents, 0),
          none = { sales: 0, cents: 0, n1: 0, n2: 0, n3: 0, n4: 0, c1: 0, c2: 0, c3: 0, c4: 0, over: false };
        return {
          limit: { sales: 30, cents: 200000 },
          years: [
            { year, ...none, sales: mine.length, cents, ['n' + k]: mine.length, ['c' + k]: cents, over: cents > 200000 },
            { year: year - 1, ...none },
          ],
          asked: false,
          blocked: false,
          profile: U(cur).tax ?? null,
        };
      },
    ],
    [
      'PUT',
      /^\/me\/tax$/,
      (_, b) => {
        U(cur).tax = { ...b, tin: '•••' + String(b.tin).slice(-3) };
        return {};
      },
    ],
    [
      'POST',
      /^\/support$/,
      () => {
        err('Demonstracija užklausų nesiunčia.');
      },
    ],
    ['GET', /^\/me\/shop$/, () => ({ shop: shops.find(s => s.id === cur) ?? null })],
    [
      'PUT',
      /^\/me\/shop$/,
      (_, b) => {
        let s = shops.find(x => x.id === cur);
        const v = {
          name: text(b.name, 'Pavadinimas', 2, 60),
          about: text(b.about, 'Aprašymas', 20, 2000),
          field: b.field,
          website: b.website ? 'https://' + b.website.replace(/^https?:\/\//, '') : '',
        };
        if (s) Object.assign(s, v);
        else shops.push((s = { id: cur, slug: fold(v.name).replace(/[^a-z0-9]+/g, '-'), followers: new Set(), ...v }));
        return { slug: s.slug };
      },
    ],
    [
      'POST',
      /^\/me\/shop\/logo$/,
      (_, blob) => {
        shops.find(s => s.id === cur).logo = URL.createObjectURL(blob);
        return {};
      },
    ],
    [
      'PUT',
      /^\/follows\/(\w+)$/,
      id => {
        fans(id).add(cur);
        return {};
      },
    ],
    [
      'DELETE',
      /^\/follows\/(\w+)$/,
      id => {
        fans(id).delete(cur);
        return {};
      },
    ],
    [
      'GET',
      /^\/follows$/,
      () => ({
        items: users
          .filter(u => fans(u.id).has(cur))
          .map(u => {
            const s = shops.find(x => x.id === u.id);
            return {
              id: u.id,
              name: s?.name ?? u.name,
              slug: s?.slug,
              avatar: s?.logo ?? u.avatar,
              listings: listings.filter(l => l.sellerId === u.id && l.status === 'active').length,
            };
          }),
      }),
    ],
    [
      'PUT',
      /^\/me\/sizes$/,
      (_, b) => {
        U(cur).sizes = cleanSizes(b);
        return {};
      },
    ],
    [
      'POST',
      /^\/reviews\/(\w+)\/images$/,
      (id, blob) => {
        const r = reviews.find(x => x.id === id);
        (r.images ??= []).push(URL.createObjectURL(blob));
        return {};
      },
    ],
    [
      'POST',
      /^\/me\/avatar$/,
      (_, blob) => {
        U(cur).avatar = URL.createObjectURL(blob);
        return {};
      },
    ],
    [
      'DELETE',
      /^\/me\/avatar$/,
      () => {
        U(cur).avatar = null;
        return {};
      },
    ],
    [
      'POST',
      /^\/admin\/users\/(\w+)\/profile$/,
      (id, b) => {
        audit('Profilis išvalytas', U(id).name, b.reason);
        Object.assign(U(id), { avatar: null, about: '' });
        return {};
      },
    ],
    [
      'POST',
      /^\/listings\/(\w+)\/price$/,
      (id, b) => {
        const l = Li(id);
        if (!(b.priceCents >= 1 && b.priceCents < l.priceCents)) err('Nauja kaina turi būti mažesnė už dabartinę.');
        l.lowestBefore = l.priceCents;
        l.priceCents = b.priceCents;
        for (const u of l.favs) note(u, `Sumažėjo kaina: ${l.title}`, 'skelbimas/' + l.id);
        return { told: l.favs.size };
      },
    ],
    [
      'PUT',
      /^\/listings\/(\w+)\/images\/order$/,
      (id, b) => {
        Li(id).images.sort((x, y) => b.ids.indexOf(x.id) - b.ids.indexOf(y.id));
        return {};
      },
    ],
    [
      'GET',
      /^\/drafts$/,
      () => ({
        items: drafts
          .filter(d => d.by === cur)
          .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))
          .map(d => ({ id: d.id, form: d.form, updatedAt: d.updatedAt, photos: d.images.length, image: d.images[0]?.url })),
      }),
    ],
    [
      'POST',
      /^\/listings\/bulk$/,
      (_, b) => {
        const skipped = [];
        let done = 0;
        for (const id of b.ids) {
          const l = Li(id);
          if (b.action === 'price') {
            const cents = Math.round((l.priceCents * (100 - b.percent)) / 100);
            if (l.status !== 'active' || cents < 1 || cents >= l.priceCents) {
              skipped.push({ id, title: l.title, why: l.status === 'active' ? 'Kainos sumažinti nebegalima.' : 'Skelbimas nebeaktyvus.' });
              continue;
            }
            l.lowestBefore = l.priceCents;
            l.priceCents = cents;
          } else {
            l.status = b.action;
            l.away = false;
            if (b.action === 'active') l.expiresAt = ago(-1440);
            else closeP(l, 'Pardavėjas nebeparduoda šios prekės');
          }
          done++;
        }
        return { done, skipped };
      },
    ],
    ['GET', /^\/drafts\/(\w+)$/, id => ({ draft: { id, form: Dr(id).form, images: [...Dr(id).images] } })],
    [
      'POST',
      /^\/drafts$/,
      (_, b) => {
        const d = { id: uid(), by: cur, form: b.form, images: [], updatedAt: now() };
        drafts.push(d);
        return { id: d.id };
      },
    ],
    ['PUT', /^\/drafts\/(\w+)$/, (id, b) => Object.assign(Dr(id), { form: b.form, updatedAt: now() }) && {}],
    [
      'DELETE',
      /^\/drafts\/(\w+)$/,
      id => {
        drafts.splice(drafts.indexOf(Dr(id)), 1);
        return {};
      },
    ],
    [
      'POST',
      /^\/drafts\/(\w+)\/images$/,
      (id, blob, p) => {
        const d = Dr(id),
          old = d.images.find(x => x.id === p.get('replace')),
          url = URL.createObjectURL(blob);
        if (old) return Object.assign(old, { url });
        d.images.push({ id: uid(), url });
        return d.images.at(-1);
      },
    ],
    [
      'DELETE',
      /^\/drafts\/(\w+)\/images\/(\w+)$/,
      (id, b, p, k) => {
        Dr(id).images = Dr(id).images.filter(i => i.id !== k);
        return {};
      },
    ],
    [
      'PUT',
      /^\/drafts\/(\w+)\/images\/order$/,
      (id, b) => {
        Dr(id).images.sort((x, y) => b.ids.indexOf(x.id) - b.ids.indexOf(y.id));
        return {};
      },
    ],
    ['GET', /^\/searches$/, () => ({ items: searches.filter(s => s.by === cur) })],
    [
      'DELETE',
      /^\/searches\/(\w+)$/,
      id => {
        searches.splice(
          searches.findIndex(s => s.id === id),
          1,
        );
        return {};
      },
    ],
    [
      'POST',
      /^\/searches$/,
      (_, b) => {
        const p = new URLSearchParams(b.query);
        searches.unshift({
          id: uid(),
          by: cur,
          query: b.query,
          label: [p.get('q'), CATEGORIES[p.get('category')], p.get('city')].filter(Boolean).join(', ') || 'Filtruoti skelbimai',
        });
        return {};
      },
    ],
    ['GET', /^\/blocks$/, () => ({ items: blocks.filter(b => b[0] === cur).map(b => U(b[1])) })],
    [
      'PUT',
      /^\/blocks\/(\w+)$/,
      id => {
        blocks.push([cur, id]);
        return {};
      },
    ],
    [
      'DELETE',
      /^\/blocks\/(\w+)$/,
      id => {
        blocks.splice(
          blocks.findIndex(b => b[0] === cur && b[1] === id),
          1,
        );
        return {};
      },
    ],
    [
      'GET',
      /^\/users\/(\w+)$/,
      id => ({
        user: {
          ...U(id),
          away: !!U(id).awaySince,
          ...rate(id),
          blocked: blocks.some(b => b[0] === cur && b[1] === id),
          fans: undefined,
          seen: id === cur ? 'day' : 'week',
          reply: 'hours',
          followers: fans(id).size,
          following: fans(id).has(cur),
          shopSlug: shops.find(s => s.id === id)?.slug,
          sold: orders.filter(o => o.sellerId === id && o.status === 'completed').length,
        },
        reviews: reviews.filter(r => r.subjectId === id && !r.hidden).map(r => ({ ...r, author: U(r.by).name })),
      }),
    ],
    [
      'GET',
      /^\/conversations$/,
      (_, b, p) => {
        const w = fold(p.get('q') ?? '').trim(),
          k = p.get('kind'),
          mine = convs.filter(c => c.messages.length && [c.buyerId, c.sellerId].includes(cur)),
          old = c => !!c.arch?.[cur] && c.arch[cur] >= c.lastAt,
          other = c => U(c.buyerId === cur ? c.sellerId : c.buyerId).name;
        return {
          counts: {
            perku: mine.filter(c => c.buyerId === cur).length,
            parduodu: mine.filter(c => c.sellerId === cur).length,
            archyvas: mine.filter(old).length,
          },
          items: mine
            .filter(c =>
              k === 'archyvas'
                ? old(c)
                : (w || !old(c)) && (k === 'perku' ? c.buyerId === cur : k === 'parduodu' ? c.sellerId === cur : true),
            )
            .map(c => ({ c, hit: w && c.messages.findLast(m => fold(m.body).includes(w)) }))
            .filter(({ c, hit }) => !w || hit || fold(Li(c.listingId).title).includes(w) || fold(other(c)).includes(w))
            .sort((a, z) => z.c.lastAt.localeCompare(a.c.lastAt))
            .map(({ c, hit }) => {
              const l = Li(c.listingId),
                m = c.messages.at(-1),
                see = hit || m;
              return {
                id: c.id,
                title: l.title,
                category: l.category,
                image: l.images[0]?.url,
                lastAt: c.lastAt,
                otherName: other(c),
                last: see.body,
                lastMine: see.from === cur,
                archived: old(c),
                unread: m.from !== cur && c.messages.length > (c.read[cur] ?? 0),
              };
            }),
        };
      },
    ],
    [
      'POST',
      /^\/orders\/(\w+)\/conversation$/,
      id => {
        const o = orders.find(x => x.id === id);
        let c = convs.find(x => x.listingId === o.listingId && x.buyerId === o.buyerId);
        if (!c)
          convs.push(
            (c = { id: uid(), listingId: o.listingId, buyerId: o.buyerId, sellerId: o.sellerId, messages: [], read: {}, lastAt: ago(0) }),
          );
        return { id: c.id };
      },
    ],
    ['POST', /^\/conversations$/, (_, b) => ({ id: say(b.listingId, cur, cur, noCard(text(b.text, 'žinutė', 1, 2000))).id })],
    [
      'GET',
      /^\/conversations\/(\w+)$/,
      id => {
        const c = convs.find(x => x.id === id && [x.buyerId, x.sellerId].includes(cur)) ?? err('Pokalbis nerastas.'),
          l = Li(c.listingId),
          u = U(c.buyerId === cur ? c.sellerId : c.buyerId);
        c.read[cur] = c.messages.length;
        for (const n of notes) if (n.link === 'pokalbis/' + id && n.userId === cur) n.read = true;
        const side = c.buyerId === cur ? 'buyer' : 'seller',
          os = orders.filter(
            o => o.buyerId === c.buyerId && o.sellerId === c.sellerId && (o.listingId === l.id || o.items?.some(i => i.listingId === l.id)),
          ),
          live = o => ['pending', 'accepted', 'shipped', 'disputed'].includes(o.status),
          o = os.find(live) ?? os[0],
          of = offers.find(x => x.listingId === l.id && x.buyerId === c.buyerId && ['pending', 'countered', 'accepted'].includes(x.status)),
          can = side === 'buyer' && l.status === 'active' && !(o && live(o)) && !isContact(l.category, l.sub);
        return {
          id,
          side,
          listing: { ...mini(l), image: l.images[0]?.url },
          other: u,
          order: o
            ? { id: o.id, status: o.status, needs: needs(o), open: live(o), paid: o.status === 'accepted' && o.payRequired && !unpaid(o) }
            : null,
          archived: !!c.arch?.[cur] && c.arch[cur] >= c.lastAt,
          offer:
            of && l.status === 'active' && !(of.promo && side === 'seller' && of.status === 'countered')
              ? { ...of, actions: offerActions(of.status, side) }
              : null,
          canBuy: can,
          canOffer: can && !of && l.allowOffers && l.priceCents > 1,
          messages: c.messages.map(m => ({ ...m, image: !!m.url, mine: m.from === cur })),
        };
      },
    ],
    [
      'POST',
      /^\/conversations\/(\w+)\/archive$/,
      (id, b) => {
        const c = convs.find(x => x.id === id);
        c.arch = { ...c.arch, [cur]: b.on ? now() : null };
        c.read[cur] = c.messages.length;
        return {};
      },
    ],
    [
      'POST',
      /^\/conversations\/(\w+)\/messages$/,
      (id, b) => {
        const c = convs.find(x => x.id === id);
        say(c.listingId, c.buyerId, cur, noCard(text(b.text, 'žinutė', 1, 2000)));
        return {};
      },
    ],
    [
      'POST',
      /^\/conversations\/(\w+)\/image$/,
      (id, blob) => {
        const c = convs.find(x => x.id === id);
        say(c.listingId, c.buyerId, cur, 'Nuotrauka').messages.at(-1).url = URL.createObjectURL(blob);
        return {};
      },
    ],
    ['GET', /^\/features$/, () => F],
    ['GET', /^\/lockers$/, () => ({ items: LOCK })],
    [
      'POST',
      /^\/orders\/(\w+)\/pay$/,
      id => {
        const o = Or(id);
        if (!o.payment || o.payment.status === 'failed')
          o.payment = { status: 'created', amountCents: o.priceCents + o.shippingCents + o.protectionCents };
        return { url: '/bandomasis-mokejimas/' + id };
      },
    ],
    [
      'GET',
      /^\/sandbox\/payments\/(\w+)$/,
      id => {
        const o = Or(id);
        return { ...o.payment, title: o.title, orderId: id };
      },
    ],
    [
      'POST',
      /^\/sandbox\/payments\/(\w+)$/,
      (id, b) => {
        const o = Or(id);
        o.payment.status = b.ok ? 'paid' : 'failed';
        if (b.ok) {
          sys(o, 'paid', o.buyerId);
          o.shipBy = shipBy(5);
          note(o.sellerId, `Jūsų prekę nupirko ir apmokėjo. Išsiųskite per 5 darbo dienas: ${o.title}`, 'uzsakymas/' + id);
        }
        return { orderId: id };
      },
    ],
    [
      'POST',
      /^\/orders\/(\w+)\/shipment$/,
      id => {
        Or(id).shipment = { status: 'created', carrier: F.courier.carrier, tracking: 'TEST' + String(1000 + ++seq) };
        return {};
      },
    ],
    [
      'POST',
      /^\/orders\/(\w+)\/return-shipment$/,
      id => {
        const o = Or(id);
        o.returnShipment = { status: 'created', carrier: F.courier.carrier, tracking: 'TEST' + String(1000 + ++seq), costCents: 250 };
        sys(o, 'return_label', cur);
        return {};
      },
    ],
    [
      'POST',
      /^\/sandbox\/shipments\/(\w+)$/,
      (id, b) => {
        const o = Or(id),
          s = b.back ? o.returnShipment : o.shipment;
        if (b.returning) {
          ev(o, 'disputed', 'Kurjeris praneša, kad siunta neatsiimta ir grįžta siuntėjui.', '');
          o.disputeReason = 'Siunta neatsiimta ir grįžta siuntėjui.';
          o.claim = 'returned';
          sys(o, 'claim_returned');
          note(o.sellerId, `Siunta grįžta jums: ${o.title}`, 'uzsakymas/' + id);
          return {};
        }
        if (b.back) {
          s.status = s.status === 'created' ? 'in_transit' : 'delivered';
          if (o.returnState === 'requested') {
            o.returnState = 'sent';
            sys(o, 'return_sent');
          }
          if (s.status === 'delivered') {
            o.returnBy = ago(-48);
            sys(o, 'return_delivered');
            note(o.sellerId, `Grąžinta prekė pristatyta: ${o.title}`, 'uzsakymas/' + id);
          }
          return {};
        }
        s.status = s.status === 'created' ? 'in_transit' : 'delivered';
        sys(o, s.status);
        if (s.status === 'delivered' && o.claim === 'lost') {
          o.claim = null;
          o.status = 'shipped';
          sys(o, 'claim_found');
        }
        if (s.status === 'delivered')
          ((o.completeBy = ago(o.sellerType === 'private' ? -48 : -14 * 24)),
            note(o.buyerId, `Siunta pristatyta: ${o.title}`, 'uzsakymas/' + id));
        return {};
      },
    ],
    [
      'GET',
      /^\/stats$/,
      () => {
        const ls = listings.filter(l => l.sellerId === cur && l.status !== 'removed'),
          views = ls.reduce((a, l) => a + l.views, 0),
          os = orders.filter(o => o.sellerId === cur),
          done = os.filter(o => o.status === 'completed'),
          w = Array.from({ length: 30 }, (_, i) => 1 + ((i * 7) % 5) + (i % 7 > 4 ? 3 : 0)),
          tot = w.reduce((a, x) => a + x, 0);
        let left = views;
        const days = w.map((x, i) => {
          const v = i === 29 ? left : Math.min(left, Math.round((views * x) / tot));
          left -= v;
          return { day: new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10), views: v };
        });
        return {
          totals: {
            active: ls.filter(l => l.status === 'active').length,
            views,
            chats: convs.filter(c => c.sellerId === cur).length,
            orders: os.length,
            sold: done.length,
            soldCents: done.reduce((a, o) => a + o.priceCents, 0),
          },
          days,
          items: ls
            .filter(l => l.status === 'active')
            .map(l => {
              const ks = convs.filter(c => c.listingId === l.id && c.messages.length);
              return {
                id: l.id,
                title: l.title,
                category: l.category,
                priceCents: l.priceCents,
                promoAt: l.promoAt ?? null,
                views: l.views,
                favs: l.favs.size,
                orders: os.filter(o => o.items.some(i => i.listingId === l.id)).length,
                photos: l.images.length,
                chats: ks.length,
                waiting: ks.filter(c => c.messages.at(-1).from === c.buyerId && c.messages.at(-1).kind === 'text').length,
                words: l.description.trim().split(/\s+/).length,
                days: Math.floor((Date.now() - new Date(l.createdAt)) / 864e5),
                left: l.expiresAt ? Math.ceil((new Date(l.expiresAt) - Date.now()) / 864e5) : 60,
              };
            }),
          top: ls
            .sort((a, b) => b.views - a.views)
            .slice(0, 10)
            .map(l => ({
              id: l.id,
              title: l.title,
              views: l.views,
              favs: l.favs.size,
              orders: os.filter(o => o.items.some(i => i.listingId === l.id)).length,
            })),
        };
      },
    ],
    [
      'GET',
      /^\/orders$/,
      (_, b, p) => ({
        items: orders
          .filter(o => o[p.get('side') + 'Id'] === cur)
          .map(o => ({ ...oView(o), needs: needs(o), unpaid: o.status === 'accepted' && unpaid(o) }))
          .sort((a, c) => !!c.needs - !!a.needs),
        needs: {
          buyer: orders.filter(o => o.buyerId === cur && needs(o)).length,
          seller: orders.filter(o => o.sellerId === cur && needs(o)).length,
        },
      }),
    ],
    [
      'POST',
      /^\/orders$/,
      (_, b) => {
        const o = order(b, cur);
        return { id: o.id, pay: o.payRequired };
      },
    ],
    [
      'GET',
      /^\/orders\/(\w+)$/,
      id => {
        const o = Or(id);
        if (![o.buyerId, o.sellerId].includes(cur)) err('Šis užsakymas priklauso kitam naudotojui.');
        const v = oView(o),
          deal = ['accepted', 'shipped', 'disputed', 'completed'].includes(o.status) && !unpaid(o);
        o.unpaid = unpaid(o);
        o.withdrawn = o.withdrawal?.status === 'declared';
        v.withdrawn = o.withdrawn;
        const got = o.events.find(e => ['delivered', 'completed'].includes(e.status));
        return {
          order: {
            ...v,
            withdrawal: o.withdrawal ?? null,
            canWithdraw:
              v.side === 'buyer' && !o.withdrawal && o.sellerType !== 'private' && ['shipped', 'completed'].includes(o.status)
                ? { open: true, until: got ? new Date(Date.parse(got.createdAt) + 15 * 864e5).toISOString() : null }
                : null,
            unpaid: o.unpaid,
            claim: o.claim ?? null,
            // Demonstracijoje apie dingusią siuntą pranešti galima iškart, tikroje svetainėje – po 7 dienų.
            lostFrom:
              v.side === 'buyer' && o.status === 'shipped' && o.payRequired && o.shipment?.status !== 'delivered' ? o.updatedAt : null,
            returnShipment: o.returnShipment ?? null,
            returnTo: LOCK.find(x => x.id === o.returnLocker)?.name,
            returnPrice: o.returnLocker && !o.returnShipment ? 250 : null,
            canReturnLocker: v.side === 'seller',
            compensation: v.side === 'seller' ? (o.compensation ?? null) : null,
            invoices: [],
            autoShip: !!o.payRequired,
            shippingCents: o.shippingCents,
            issue: issueActions({ ...o, single: o.items.length === 1 }, v.side),
            payment: o.payment && {
              status: o.payment.status,
              amountCents: o.payment.amountCents,
              refundCents: o.payment.refundCents,
              returnCents: o.payment.returnCents,
              ...(v.side === 'seller' && { feeCents: 0, payoutCents: sellerGets(o) }),
            },
            address: v.side === 'seller' && !deal ? '' : o.address,
            otherPhone: deal ? U(v.otherId).phone : '',
            actions: allowedActions(o, v.side),
            events: o.events.map(e => ({ ...e, actor: e.by === cur ? 'Jūs' : e.by === v.otherId ? v.otherName : 'SKELBORA' })),
            reviews: reviews.filter(r => r.orderId === id && !r.hidden),
            canReview: o.status === 'completed' && !reviews.some(r => r.orderId === id && r.by === cur),
            buyerRating: v.side === 'seller' ? { rating: rate(o.buyerId).buyerRating, count: rate(o.buyerId).buyerReviewCount } : undefined,
          },
        };
      },
    ],
    [
      'POST',
      /^\/orders\/(\w+)\/actions$/,
      (id, b) => {
        transition(Or(id), b);
        return {};
      },
    ],
    [
      'POST',
      /^\/orders\/(\w+)\/issue$/,
      (id, b) => {
        const o = Or(id),
          side = o.buyerId === cur ? 'buyer' : 'seller',
          a = b.action,
          other = side === 'buyer' ? o.sellerId : o.buyerId;
        o.single = o.items.length === 1;
        if (!issueActions(o, side).includes(a)) err('Dabar šio veiksmo atlikti negalima.');
        if (a === 'offer_partial') {
          if (!(b.amountCents > 0 && b.amountCents < o.priceCents))
            err('Grąžinama suma turi būti didesnė už 0 ir mažesnė už prekės kainą.');
          o.partialState = 'offered';
          o.partialCents = b.amountCents;
          sys(o, 'partial_offered', cur);
          note(other, `Pardavėjas siūlo grąžinti dalį pinigų: ${o.title}`, 'uzsakymas/' + id);
          return {};
        }
        if (a === 'partial_decline') {
          o.partialState = 'declined';
          sys(o, 'partial_declined', cur);
          note(other, `Pirkėjas nesutiko su daliniu grąžinimu: ${o.title}`, 'uzsakymas/' + id);
          return {};
        }
        if (a === 'partial_accept') {
          o.partialState = 'accepted';
          o.payment.refundCents = o.partialCents + partialFee(o.partialCents, o.priceCents, o.protectionCents);
          for (const i of o.items) if (!Li(i.listingId).stock) Li(i.listingId).status = 'sold';
          ev(o, 'completed', 'Sutarta dėl dalinio grąžinimo, prekė lieka pirkėjui');
          sys(o, 'partial_refunded');
          settle(o, o.status);
          note(other, `Pirkėjas sutiko su daliniu grąžinimu: ${o.title}`, 'uzsakymas/' + id);
          return {};
        }
        if (a === 'ask_return') {
          o.partialState = null;
          o.returnState = 'requested';
          o.returnLocker = b.lockerId ?? null;
          sys(o, 'return_requested', cur);
          note(other, `Pardavėjas prašo grąžinti prekę: ${o.title}`, 'uzsakymas/' + id);
          return {};
        }
        if (a === 'return_sent') {
          const s = o.returnShipment ?? cleanShipping(b);
          o.returnState = 'sent';
          sys(o, 'return_sent', cur);
          o.events.at(-1).detail = `${s.carrier}, ${s.tracking}`;
          note(other, `Prekė išsiųsta atgal: ${o.title}`, 'uzsakymas/' + id);
          return {};
        }
        if (a === 'return_bad') {
          o.returnState = 'contested';
          o.returnBy = null;
          sys(o, 'return_contested', cur);
          o.events.at(-1).detail = text(b.reason, 'Paaiškinimas', 10, 1000);
          return {};
        }
        for (const i of o.items) {
          const l = Li(i.listingId);
          if (l.stock) continue;
          l.status = a === 'return_ok' ? 'hidden' : 'sold';
          if (a === 'return_ok') l.stock = i.quantity;
        }
        ev(o, 'resolved_buyer', a === 'return_ok' ? 'Pardavėjas gavo prekę atgal' : 'Pardavėjas sutiko grąžinti pinigus');
        settle(o, o.status);
        return {};
      },
    ],
    [
      'POST',
      /^\/orders\/(\w+)\/extend$/,
      (id, b) => {
        const o = Or(id);
        if (o.sellerId === cur) {
          o.extendState = 'asked';
          o.extendDays = b.days;
          note(o.buyerId, `Pardavėjas prašo ${o.title} išsiųsti ${b.days} darbo dienomis vėliau.`, 'uzsakymas/' + id);
        } else {
          o.extendState = b.ok ? 'yes' : 'no';
          if (b.ok) {
            o.shipBy = shipBy(5 + o.extendDays);
            sys(o, 'extended', cur);
          }
        }
        return {};
      },
    ],
    [
      'POST',
      /^\/orders\/(\w+)\/withdraw$/,
      (id, b) => {
        const o = Or(id),
          t = now();
        o.withdrawal = {
          status: 'declared',
          createdAt: t,
          statement: `Aš, ${text(b.name, 'Vardas ir pavardė', 3, 120)}, pranešu, kad atsisakau sutarties dėl šių prekių: ${o.items.map(i => `${i.title} (${i.quantity} vnt.)`).join('; ')}.`,
        };
        sys(o, 'withdrawn', cur);
        note(o.sellerId, `Pirkėjas atsisakė sutarties: ${o.title}`, 'uzsakymas/' + id);
        return {};
      },
    ],
    [
      'POST',
      /^\/orders\/(\w+)\/withdraw\/settle$/,
      id => {
        const o = Or(id);
        o.withdrawal.status = 'settled';
        if (o.status === 'shipped') {
          ev(o, 'resolved_buyer');
          settle(o, o.status);
        }
        sys(o, 'withdrawal_settled', cur);
        note(o.buyerId, `Grąžinimas užbaigtas: ${o.title}`, 'uzsakymas/' + id);
        return {};
      },
    ],
    [
      'POST',
      /^\/orders\/(\w+)\/review$/,
      (id, b) => {
        const o = Or(id),
          about = o.buyerId === cur ? 'seller' : 'buyer',
          subjectId = o[about + 'Id'];
        reviews.unshift({
          id: uid(),
          orderId: id,
          about,
          subjectId,
          by: cur,
          rating: b.rating,
          body: b.text,
          reply: '',
          createdAt: now(),
        });
        note(subjectId, `Naujas atsiliepimas: ${o.title}`, 'uzsakymas/' + id);
        return { id: reviews[0].id };
      },
    ],
    [
      'POST',
      /^\/reviews\/(\w+)\/reply$/,
      (id, b) => {
        reviews.find(r => r.id === id).reply = b.text;
        return {};
      },
    ],
    [
      'POST',
      /^\/reports$/,
      (_, b) => {
        reports.push({ id: uid(), ...b, by: cur, createdAt: now(), status: 'open' });
        return {};
      },
    ],
    ['GET', /^\/notifications$/, () => ({ items: notes.filter(n => n.userId === cur).map(n => ({ ...n })) })],
    [
      'POST',
      /^\/notifications\/read$/,
      () => {
        notes.forEach(n => {
          if (n.userId === cur) n.read = true;
        });
        return {};
      },
    ],
    [
      'GET',
      /^\/admin\/queue$/,
      () => ({
        items: queue().map(l => ({
          ...mini(l),
          description: l.description,
          flags: flagsOf(l),
          sellerId: l.sellerId,
          seller: U(l.sellerId).name,
          sellerSince: U(l.sellerId).createdAt,
          sold: orders.filter(o => o.sellerId === l.sellerId && o.status === 'completed').length,
          removed: listings.filter(x => x.sellerId === l.sellerId && x.removalReason).length,
        })),
      }),
    ],
    [
      'POST',
      /^\/admin\/listings\/(\w+)\/approve$/,
      id => {
        audit('Skelbimas patikrintas', Li(id).title, 'Tinka');
        Li(id).checked = true;
        return {};
      },
    ],
    ['GET', /^\/orders\/last-delivery$/, () => ({ last: null })],
    ['GET', /^\/admin\/photos$/, () => ({ items: photos() })],
    [
      'POST',
      /^\/admin\/photos\/seen$/,
      (_, b) => {
        for (const l of listings) for (const i of l.images) if (b.ids.includes(i.id)) i.seen = true;
        return {};
      },
    ],
    [
      'POST',
      /^\/admin\/photos\/(\w+)\/remove$/,
      (id, b) => {
        const l = listings.find(x => x.images.some(i => i.id === id));
        audit('Nuotrauka pašalinta', l.title, b.reason);
        l.images = l.images.filter(i => i.id !== id);
        note(l.sellerId, `Iš skelbimo „${l.title}“ pašalinta nuotrauka. Motyvas: ${b.reason}`, 'skelbimas/' + l.id);
        return {};
      },
    ],
    [
      'GET',
      /^\/admin\/orders\/(\w+)$/,
      id => {
        const o = Or(id),
          c = convs.find(x => x.buyerId === o.buyerId && x.listingId === o.listingId),
          side = u => ({
            id: u,
            name: U(u).name,
            createdAt: U(u).createdAt,
            completed: orders.filter(x => [x.buyerId, x.sellerId].includes(u) && x.status === 'completed').length,
            disputes: orders.filter(x => [x.buyerId, x.sellerId].includes(u) && x.events.some(e => e.status === 'disputed')).length,
            refunded: orders.filter(x => [x.buyerId, x.sellerId].includes(u) && x.status === 'resolved_buyer').length,
          });
        return {
          order: { ...o, reason: o.disputeReason },
          buyer: side(o.buyerId),
          seller: side(o.sellerId),
          payment: o.payment && { status: o.payment.status, amountCents: o.payment.amountCents, payoutCents: sellerGets(o) },
          events: o.events.map(e => ({ ...e, actor: e.by ? U(e.by).name : 'SKELBORA' })),
          photos: Li(o.listingId).images.map(i => i.url),
          messages: (c?.messages ?? []).map(m => ({ ...m, image: !!m.url, fromBuyer: m.from === o.buyerId })),
        };
      },
    ],
    [
      'GET',
      /^\/admin\/growth$/,
      () => ({
        week: {
          users: { now: 14, before: 9 },
          listings: { now: 31, before: 22 },
          messages: { now: 86, before: 51 },
          orders: { now: 12, before: 7 },
        },
        misses: [
          { term: 'vaikiska kedute', n: 6 },
          { term: 'zoliapjove', n: 4 },
        ],
        demand: [{ name: 'Dviračiai', people: 4 }],
        thin: [],
        total: listings.filter(l => l.status === 'active').length,
        setup: { company: true, offsite: true, alerts: true },
      }),
    ],
    [
      'GET',
      /^\/admin\/overview$/,
      () => {
        if (U(cur).role !== 'admin') err('Reikia administratoriaus teisių. Viršuje pasirinkite „Administracija“.');
        const rs = reports.filter(r => r.status === 'open'),
          ds = orders.filter(o => o.status === 'disputed');
        const pm = {};
        for (const o of orders)
          if (o.payment) {
            const x = (pm[o.payment.status] ??= { status: o.payment.status, n: 0, sum: 0, fees: 0 });
            x.n++;
            x.sum += o.payment.amountCents;
            x.fees += o.protectionCents ?? 0;
          }
        return {
          feedback: [],
          stale: [],
          money: { rows: Object.values(pm), stuck: [], test: true },
          counts: {
            users: users.filter(u => u.status === 'active').length,
            listings: listings.filter(l => l.status === 'active').length,
            completed: orders.filter(o => o.status === 'completed').length,
            reports: rs.length,
            disputes: ds.length,
            appeals: appeals.filter(a => a.status === 'open').length,
            queue: queue().length,
            photos: photos().length,
          },
          appeals: appeals
            .filter(a => a.status === 'open')
            .map(a => ({ ...a, author: U(a.by).name, title: Li(a.listingId).title, removalReason: Li(a.listingId).removalReason })),
          reports: rs.map(r => {
            const l = r.listingId && Li(r.listingId);
            return {
              ...r,
              target: l ? l.title : U(r.userId).name,
              reporter: U(r.by).name,
              priceCents: l?.priceCents,
              seller: l && U(l.sellerId).name,
            };
          }),
          disputes: ds.map(o => ({
            ...o,
            createdAt: o.events.findLast(e => e.status === 'disputed')?.createdAt ?? o.createdAt,
            reason: o.disputeReason,
            buyer: U(o.buyerId).name,
            seller: U(o.sellerId).name,
          })),
          log,
        };
      },
    ],
    [
      'GET',
      /^\/admin\/users$/,
      (_, b, p) => ({
        items: users
          .filter(
            u =>
              fold(u.name + ' ' + u.email).includes(fold(p.get('q') ?? '')) &&
              (p.get('status') !== 'suspended' || u.status === 'suspended'),
          )
          .map(u => ({
            ...u,
            listings: listings.filter(l => l.sellerId === u.id && l.status === 'active').length,
            removed: listings.filter(l => l.sellerId === u.id && l.removalReason).length,
            upheld: reports.filter(r => r.userId === u.id && r.status === 'upheld').length,
          })),
      }),
    ],
    [
      'POST',
      /^\/admin\/users\/(\w+)\/status$/,
      (id, b) => {
        audit(b.status === 'active' ? 'Paskyra atkurta' : 'Paskyra apribota', U(id).name, b.reason);
        U(id).status = b.status;
        return {};
      },
    ],
    [
      'POST',
      /^\/admin\/listings\/(\w+)\/remove$/,
      (id, b) => {
        const l = Li(id);
        audit('Skelbimas pašalintas', l.title, b.reason);
        l.status = 'removed';
        l.removalReason = b.reason;
        closeP(l, 'Skelbimą pašalino administracija');
        note(l.sellerId, `Skelbimas „${l.title}“ pašalintas. Motyvas: ${b.reason}`, 'skelbimas/' + l.id);
        return {};
      },
    ],
    [
      'POST',
      /^\/admin\/reports\/(\w+)$/,
      (id, b) => {
        const r = reports.find(x => x.id === id),
          l = r.listingId && Li(r.listingId);
        audit(b.upheld ? 'Pranešimas patvirtintas' : 'Pranešimas atmestas', r.reason, b.reason);
        if (b.upheld && r.userId) {
          if (b.measure === 'suspend') U(r.userId).status = 'suspended';
          else note(r.userId, `Administracijos įspėjimas. Motyvas: ${b.reason}`, 'taisykles');
        }
        if (b.upheld && l) {
          l.status = 'removed';
          l.removalReason = b.reason;
          closeP(l, 'Skelbimą pašalino administracija');
          note(l.sellerId, `Skelbimas „${l.title}“ pašalintas. Motyvas: ${b.reason}`, 'skelbimas/' + l.id);
        }
        for (const x of reports)
          if (x.status === 'open' && (r.listingId ? x.listingId === r.listingId : x.userId === r.userId)) {
            x.status = b.upheld ? 'upheld' : 'dismissed';
            note(x.by, b.upheld ? 'Jūsų pranešimas patvirtintas, ėmėmės veiksmų.' : `Jūsų pranešimas atmestas. Motyvas: ${b.reason}`);
          }
        return {};
      },
    ],
    [
      'POST',
      /^\/admin\/orders\/(\w+)\/resolve$/,
      (id, b) => {
        const o = Or(id);
        const both = b.winner === 'both',
          back = b.winner === 'buyer' && !['lost', 'damaged'].includes(o.claim);
        audit(
          both ? 'Siunta: nuostolį dengia platforma' : b.winner === 'buyer' ? 'Ginčas: pirkėjo naudai' : 'Ginčas: pardavėjo naudai',
          o.title,
          b.reason,
        );
        ev(o, b.winner === 'seller' ? 'completed' : 'resolved_buyer', b.reason, '');
        if (both) {
          o.compensation = { cents: sellerGets(o), status: 'done' };
          sys(o, 'compensated');
        }
        settle(o, o.status);
        for (const i of o.items) {
          const l = Li(i.listingId);
          if (!l.stock) {
            l.status = back ? 'hidden' : 'sold';
            if (back) l.stock = i.quantity;
          }
        }
        [o.buyerId, o.sellerId].forEach(u => note(u, `Ginčas išspręstas: ${o.title}`, 'uzsakymas/' + id));
        return {};
      },
    ],
    [
      'POST',
      /^\/admin\/reviews\/(\w+)\/hide$/,
      (id, b) => {
        audit('Atsiliepimas paslėptas', id, b.reason);
        reviews.find(r => r.id === id).hidden = true;
        return {};
      },
    ],
  ];
  return {
    async call(method, url, body) {
      const [p, qs] = url.split('?');
      for (const [m, re, fn] of R) {
        const k = m === method && re.exec(p);
        if (k) return fn(k[1], body, new URLSearchParams(qs), k[2]);
      }
      err('Demonstracijoje šio veiksmo nėra.');
    },
    become(k) {
      cur = k;
    },
    bar: esc =>
      `<div class="demo"><div class="w"><label for="demo-user">Demonstracija. Žiūrite kaip <select id="demo-user">${users.map(u => `<option value="${u.id}"${u.id === cur ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label><span>Skelbimai išgalvoti, perkrovus puslapį pakeitimai dingsta.</span></div></div>`,
  };
})();
