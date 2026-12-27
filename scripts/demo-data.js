// Išgalvoti pavyzdiniai duomenys: naudojami ir „npm run seed“, ir demo puslapyje.
export const USERS = [
  { key: 'ruta', name: 'Rūta', email: 'ruta@demo.lt', city: 'Vilnius', phone: '+370 600 00001', sellerType: 'private' },
  { key: 'jonas', name: 'Jonas', email: 'jonas@demo.lt', city: 'Kaunas', phone: '+370 600 00002', sellerType: 'private' },
  { key: 'dirbtuve', name: 'Medžio dirbtuvė', email: 'dirbtuve@demo.lt', city: 'Klaipėda', phone: '', sellerType: 'company', companyName: 'UAB „Pavyzdinė dirbtuvė“', companyCode: '000000000', businessAddress: 'Bandymų g. 1, Klaipėda' },
  { key: 'ukis', name: 'Beržų ūkis', email: 'ukis@demo.lt', city: 'Utena', phone: '+370 600 00003', sellerType: 'farmer', businessAddress: 'Pavyzdžio k. 2, Utenos r.' },
  { key: 'admin', name: 'Administracija', email: 'admin@demo.lt', city: 'Vilnius', phone: '', sellerType: 'private', role: 'admin' },
];
const L = (seller, category, title, eur, condition, city, delivery, description, attrs = {}, more = {}) => ({ attrs, condition, sub: null, stock: 1, ...more, seller, category, title, priceCents: Math.round(eur * 100), city, delivery, description });
export const LISTINGS = [
  L('jonas', 'transportas', 'Miesto dviratis, 28 colių ratai', 145, 'good', 'Kaunas', ['pickup'], 'Tvarkingas miesto dviratis su bagažine ir priekine lempa. Pavasarį pakeista grandinė ir stabdžių kaladėlės. Rėmas tinka 170–185 cm ūgiui. Ant sparno yra nedidelis įbrėžimas.', { year: 2019 }, { sub: 'dviraciai' }),
  L('jonas', 'elektronika', 'Nešiojamasis kompiuteris 14 colių, 16 GB', 320, 'like_new', 'Kaunas', ['pickup', 'locker', 'courier'], 'Naudotas metus studijoms. 16 GB atminties, 512 GB diskas, baterija laiko apie 7 valandas. Pridedu įkroviklį ir dėklą.', {}, { sub: 'kompiuteriai' }),
  L('dirbtuve', 'namai', 'Trijų vietų sofa, tamsiai žalia', 290, 'good', 'Klaipėda', ['pickup', 'courier'], 'Patogi sofa su nuimamais užvalkalais. Ilgis 210 cm, gylis 90 cm. Namuose nerūkoma ir nėra gyvūnų. Išnešti reikės dviese.', {}, { sub: 'baldai' }),
  L('dirbtuve', 'namai', 'Ąžuolinis rašomasis stalas', 180, 'new', 'Klaipėda', ['pickup', 'courier'], 'Naujas stalas iš ąžuolo masyvo, alyvuotas. Matmenys 120 × 60 × 75 cm. Pagaminame per savaitę, galime pritaikyti plotį.', { material: 'Ąžuolas', width: 120 }, { sub: 'baldai', stock: 4 }),
  L('jonas', 'telefonai', 'Išmanusis telefonas, 128 GB', 165, 'good', 'Kaunas', ['locker', 'courier'], 'Veikia be priekaištų, ekranas be įskilimų. Baterijos būklė 88 %. Atkurti gamykliniai nustatymai, paskyros atjungtos.', { storage: '128 GB' }),
  L('jonas', 'hobis', 'Akustinė gitara su dėklu', 95, 'good', 'Kaunas', ['pickup', 'courier'], 'Pilno dydžio akustinė gitara, neseniai pakeistos stygos. Tinka pradedančiajam. Pridedu minkštą dėklą ir derintuvą.'),
  L('dirbtuve', 'irankiai', 'Akumuliatorinis suktuvas, 2 baterijos', 70, 'used', 'Klaipėda', ['pickup', 'locker'], '18 V suktuvas su dviem baterijomis ir lagaminu. Naudotas dirbtuvėse, korpusas apibraižytas, bet veikia stipriai.'),
  L('jonas', 'drabuziai', 'Žieminė striukė, L dydis', 45, 'like_new', 'Kaunas', ['pickup', 'locker'], 'Šilta striukė su gobtuvu, vilkėta vieną sezoną. Neperšlampa, visi užtrauktukai veikia. Išvalyta.', { size: 'L', who: 'Vyrams' }, { sub: 'drabuziai' }),
  L('dirbtuve', 'vaikams', 'Medinių kaladėlių rinkinys, 60 vnt.', 28, 'new', 'Klaipėda', ['locker', 'courier'], 'Šlifuotos beržinės kaladėlės, dažytos vandeniniais dažais. Supakuotos į medžiaginį maišelį. Nuo 3 metų.', { age: '3–6 m.' }, { sub: 'zaislai', stock: 12 }),
  L('jonas', 'sportas', 'Reguliuojami svarmenys, 2 × 20 kg', 85, 'good', 'Kaunas', ['pickup'], 'Du svarmenys su keičiamais diskais, bendras svoris 40 kg. Tik atsiėmimas, nes sunkūs.'),
  L('jonas', 'knygos', 'Lietuvių klasikos rinkinys, 12 knygų', 24, 'used', 'Kaunas', ['pickup', 'locker'], 'Dvylika knygų kietais viršeliais. Kelių viršelių kampai apsitrynę, puslapiai švarūs, be užrašų.', { lang: 'Lietuvių' }),
  L('dirbtuve', 'sodas', 'Didelė monstera su vazonu', 35, 'good', 'Klaipėda', ['pickup'], 'Sveika, apie 90 cm aukščio monstera. Persodinta rudenį. Parduodu su keraminiu vazonu.', {}, { sub: 'augalai' }),
  L('ruta', 'gyvunams', 'Guolis vidutiniam šuniui', 22, 'like_new', 'Vilnius', ['pickup', 'locker'], 'Minkštas 80 × 60 cm guolis su nuimamu užvalkalu. Šuniui per mažas, beveik nenaudotas.', {}, { sub: 'reikmenys' }),
  L('ukis', 'maistas', 'Liepų medus, 700 g', 9.5, 'new', 'Utena', ['pickup', 'locker', 'courier'], 'Šių metų liepų medus iš mūsų bityno. Stiklainis 700 g. Perkant kelis, supakuojame kartu.', { amount: '700 g', expiry: '2028-07' }, { sub: 'kitas', stock: 40 }),
  L('ukis', 'maistas', 'Obuoliai „Auksis“, 10 kg', 12, 'new', 'Utena', ['pickup'], 'Lietuviški obuoliai iš savo sodo, laikomi vėsiame rūsyje. Dėžė 10 kg.', { amount: '10 kg' }, { sub: 'darzoves', stock: 25 }),
  L('dirbtuve', 'paslaugos', 'Baldų restauravimas ir taisymas', 40, 'na', 'Klaipėda', ['contact'], 'Restauruojame kėdes, stalus ir komodas. Atsiųskite nuotrauką, įvertinsime nemokamai.'),
  L('dirbtuve', 'darbas', 'Ieškome staliaus', 1800, 'na', 'Klaipėda', ['contact'], 'Darbas mažoje baldų dirbtuvėje. Reikalinga patirtis su masyvo mediena, išmokysime dirbti su mūsų staklėmis.', { period: 'mėn.', work: 'Visa darbo diena' }),
  L('jonas', 'nt', 'Dviejų kambarių butas Žaliakalnyje', 480, 'na', 'Kaunas', ['contact'], 'Nuomojamas tvarkingas butas trečiame aukšte su balkonu. Yra visi baldai, mokesčiai pagal skaitiklius.', { deal: 'Nuomojama', type: 'Butas', area: 46, rooms: 2, energy: 'C' }),
  L('ruta', 'elektronika', 'Belaidės ausinės su dėklu', 38, 'good', 'Vilnius', ['locker', 'courier'], 'Ausinės su triukšmo slopinimu. Baterija laiko apie 5 valandas, su dėklu iki 20. Yra trys antgalių dydžiai.', {}, { sub: 'garsas' }),
];
export const SHOPS = [
  { key: 'dirbtuve', slug: 'medzio-dirbtuve', name: 'Medžio dirbtuvė', field: 'namai', about: 'Nedidelė baldų dirbtuvė Klaipėdoje. Gaminame iš ąžuolo ir beržo masyvo, taisome senus baldus.', website: '' },
  { key: 'ukis', slug: 'berzu-ukis', name: 'Beržų ūkis', field: 'maistas', about: 'Šeimos ūkis Utenos rajone. Medus, obuoliai ir sezoninės daržovės tiesiai iš ūkio.', website: '' },
];
