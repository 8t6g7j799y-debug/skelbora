// Išgalvoti pavyzdiniai duomenys: naudojami ir „npm run seed“, ir demo puslapyje.
export const USERS = [
  { key: 'ruta', name: 'Rūta', email: 'ruta@demo.lt', city: 'Vilnius', phone: '+370 600 00001', sellerType: 'private' },
  { key: 'jonas', name: 'Jonas', email: 'jonas@demo.lt', city: 'Kaunas', phone: '+370 600 00002', sellerType: 'private' },
  { key: 'dirbtuve', name: 'Medžio dirbtuvė', email: 'dirbtuve@demo.lt', city: 'Klaipėda', phone: '', sellerType: 'company', companyName: 'UAB „Pavyzdinė dirbtuvė“', companyCode: '000000000' },
  { key: 'admin', name: 'Administracija', email: 'admin@demo.lt', city: 'Vilnius', phone: '', sellerType: 'private', role: 'admin' },
];
const L = (seller, category, title, eur, condition, city, delivery, description, attrs = {}) => ({ attrs, seller, category, title, priceCents: eur * 100, condition, city, delivery, description });
export const LISTINGS = [
  L('jonas', 'transportas', 'Miesto dviratis, 28 colių ratai', 145, 'good', 'Kaunas', ['pickup'], 'Tvarkingas miesto dviratis su bagažine ir priekine lempa. Pavasarį pakeista grandinė ir stabdžių kaladėlės. Rėmas tinka 170–185 cm ūgiui. Ant sparno yra nedidelis įbrėžimas.', { year: 2019 }),
  L('jonas', 'elektronika', 'Nešiojamasis kompiuteris 14 colių, 16 GB', 320, 'like_new', 'Kaunas', ['pickup', 'locker', 'courier'], 'Naudotas metus studijoms. 16 GB atminties, 512 GB diskas, baterija laiko apie 7 valandas. Pridedu įkroviklį ir dėklą.'),
  L('dirbtuve', 'namai', 'Trijų vietų sofa, tamsiai žalia', 290, 'good', 'Klaipėda', ['pickup', 'courier'], 'Patogi sofa su nuimamais užvalkalais. Ilgis 210 cm, gylis 90 cm. Namuose nerūkoma ir nėra gyvūnų. Išnešti reikės dviese.'),
  L('dirbtuve', 'namai', 'Ąžuolinis rašomasis stalas', 180, 'new', 'Klaipėda', ['pickup', 'courier'], 'Naujas stalas iš ąžuolo masyvo, alyvuotas. Matmenys 120 × 60 × 75 cm. Pagaminame per savaitę, galime pritaikyti plotį.', { material: 'Ąžuolas', width: 120 }),
  L('jonas', 'telefonai', 'Išmanusis telefonas, 128 GB', 165, 'good', 'Kaunas', ['locker', 'courier'], 'Veikia be priekaištų, ekranas be įskilimų. Baterijos būklė 88 %. Atkurti gamykliniai nustatymai, paskyros atjungtos.', { storage: '128 GB' }),
  L('jonas', 'hobis', 'Akustinė gitara su dėklu', 95, 'good', 'Kaunas', ['pickup', 'courier'], 'Pilno dydžio akustinė gitara, neseniai pakeistos stygos. Tinka pradedančiajam. Pridedu minkštą dėklą ir derintuvą.'),
  L('dirbtuve', 'irankiai', 'Akumuliatorinis suktuvas, 2 baterijos', 70, 'used', 'Klaipėda', ['pickup', 'locker'], '18 V suktuvas su dviem baterijomis ir lagaminu. Naudotas dirbtuvėse, korpusas apibraižytas, bet veikia stipriai.'),
  L('jonas', 'drabuziai', 'Žieminė striukė, L dydis', 45, 'like_new', 'Kaunas', ['pickup', 'locker'], 'Šilta striukė su gobtuvu, vilkėta vieną sezoną. Neperšlampa, visi užtrauktukai veikia. Išvalyta.', { size: 'L', who: 'Vyrams' }),
  L('dirbtuve', 'vaikams', 'Medinių kaladėlių rinkinys, 60 vnt.', 28, 'new', 'Klaipėda', ['locker', 'courier'], 'Šlifuotos beržinės kaladėlės, dažytos vandeniniais dažais. Supakuotos į medžiaginį maišelį. Nuo 3 metų.', { age: '3–6 m.' }),
  L('jonas', 'sportas', 'Reguliuojami svarmenys, 2 × 20 kg', 85, 'good', 'Kaunas', ['pickup'], 'Du svarmenys su keičiamais diskais, bendras svoris 40 kg. Tik atsiėmimas, nes sunkūs.'),
  L('jonas', 'knygos', 'Lietuvių klasikos rinkinys, 12 knygų', 24, 'used', 'Kaunas', ['pickup', 'locker'], 'Dvylika knygų kietais viršeliais. Kelių viršelių kampai apsitrynę, puslapiai švarūs, be užrašų.', { lang: 'Lietuvių' }),
  L('dirbtuve', 'sodas', 'Didelė monstera su vazonu', 35, 'good', 'Klaipėda', ['pickup'], 'Sveika, apie 90 cm aukščio monstera. Persodinta rudenį. Parduodu su keraminiu vazonu.'),
  L('ruta', 'gyvunams', 'Guolis vidutiniam šuniui', 22, 'like_new', 'Vilnius', ['pickup', 'locker'], 'Minkštas 80 × 60 cm guolis su nuimamu užvalkalu. Šuniui per mažas, beveik nenaudotas.'),
  L('ruta', 'elektronika', 'Belaidės ausinės su dėklu', 38, 'good', 'Vilnius', ['locker', 'courier'], 'Ausinės su triukšmo slopinimu. Baterija laiko apie 5 valandas, su dėklu iki 20. Yra trys antgalių dydžiai.'),
];
