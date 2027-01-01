// Kategorijos, pogrupiai ir papildomi laukai. Raktų keisti negalima: jie įrašyti skelbimuose ir nuorodose. Pavadinimus – galima.
/** Pirmos 11 telefone matomos iškart: priekyje tai, kas dažniausiai siunčiama, nes iš siuntų platforma ir uždirba. */
export const CATEGORIES = {
  drabuziai: 'Drabužiai ir avalynė',
  vaikams: 'Vaikams',
  namai: 'Baldai ir namai',
  elektronika: 'Elektronika',
  telefonai: 'Telefonai ir planšetės',
  sportas: 'Sportas ir laisvalaikis',
  knygos: 'Knygos',
  transportas: 'Transportas',
  maistas: 'Maistas',
  grozis: 'Grožis',
  hobis: 'Muzika ir pomėgiai',
  kolekcijos: 'Kolekcijos ir menas',
  irankiai: 'Įrankiai',
  sodas: 'Sodas',
  ukis: 'Žemės ūkis',
  statyba: 'Statyba',
  gyvunams: 'Gyvūnams',
  nt: 'Būstas ir NT',
  paslaugos: 'Paslaugos',
  darbas: 'Darbas',
  verslui: 'Verslui',
  kita: 'Kita',
};
export const SUBS = {
  transportas: {
    automobiliai: 'Automobiliai',
    motociklai: 'Motociklai ir mopedai',
    dviraciai: 'Dviračiai ir paspirtukai',
    dalys: 'Automobilių dalys',
    padangos: 'Padangos ir ratlankiai',
    krovininis: 'Krovininis transportas ir priekabos',
    vandens: 'Valtys ir laivai',
    kitas: 'Kitas transportas',
  },
  elektronika: {
    kompiuteriai: 'Kompiuteriai ir priedai',
    zaidimai: 'Žaidimų konsolės ir žaidimai',
    garsas: 'Televizoriai ir garso technika',
    foto: 'Foto ir video',
    kita: 'Kita elektronika',
  },
  telefonai: {
    telefonai: 'Mobilieji telefonai',
    plansetes: 'Planšetės ir skaityklės',
    laikrodziai: 'Išmanieji laikrodžiai',
    priedai: 'Priedai ir dalys',
  },
  namai: {
    baldai: 'Baldai',
    technika: 'Buitinė technika',
    virtuve: 'Indai ir virtuvės reikmenys',
    tekstile: 'Patalynė ir tekstilė',
    apsvietimas: 'Apšvietimas',
    dekoracijos: 'Dekoracijos',
    buitis: 'Kita namams',
  },
  drabuziai: {
    virsutiniai: 'Striukės ir paltai',
    megztiniai: 'Megztiniai ir džemperiai',
    marskiniai: 'Marškiniai ir palaidinės',
    sukneles: 'Suknelės ir sijonai',
    kelnes: 'Kelnės ir džinsai',
    kostiumai: 'Kostiumai ir švarkai',
    sportiniai: 'Sportinė apranga',
    apatiniai: 'Apatiniai ir maudymosi kostiumai',
    avalyne: 'Avalynė',
    rankines: 'Rankinės ir kuprinės',
    aksesuarai: 'Aksesuarai ir papuošalai',
    drabuziai: 'Kiti drabužiai',
  },
  vaikams: {
    drabuziai: 'Vaikiški drabužiai',
    avalyne: 'Vaikiška avalynė',
    zaislai: 'Žaislai ir žaidimai',
    vezimeliai: 'Vežimėliai ir autokėdutės',
    baldai: 'Vaikiški baldai',
    prieziura: 'Maitinimas ir priežiūra',
    mokykla: 'Mokyklinės prekės',
    kudikiams: 'Kita vaikams',
  },
  maistas: {
    duona: 'Duona ir kepiniai',
    mesa: 'Mėsa ir mėsos gaminiai',
    zuvis: 'Žuvis',
    pienas: 'Pieno produktai ir sūriai',
    kiausiniai: 'Kiaušiniai',
    darzoves: 'Vaisiai ir daržovės',
    medus: 'Medus ir bičių produktai',
    konservai: 'Uogienės ir konservai',
    grudai: 'Grūdai, miltai ir kruopos',
    saldumynai: 'Saldumynai ir užkandžiai',
    gerimai: 'Nealkoholiniai gėrimai',
    kitas: 'Kitas maistas',
  },
  sodas: {
    augalai: 'Augalai ir sodinukai',
    seklos: 'Sėklos ir trąšos',
    irankiai: 'Sodo technika ir įrankiai',
    laistymas: 'Šiltnamiai ir laistymas',
    baldai: 'Lauko baldai ir kepsninės',
    kita: 'Kita sodui',
  },
  ukis: {
    technika: 'Žemės ūkio technika',
    dalys: 'Technikos dalys',
    pasarai: 'Trąšos, sėklos ir pašarai',
    derlius: 'Šienas, šiaudai ir derlius',
    kita: 'Kitos ūkio prekės',
  },
  statyba: {
    medziagos: 'Statybinės medžiagos',
    apdaila: 'Grindys, plytelės ir dažai',
    langai: 'Durys ir langai',
    santechnika: 'Santechnika ir šildymas',
    elektra: 'Elektros prekės',
    remontas: 'Kita statybai ir remontui',
  },
  irankiai: {
    elektriniai: 'Elektriniai įrankiai',
    rankiniai: 'Rankiniai įrankiai',
    matavimo: 'Matavimo įranga',
    dirbtuvei: 'Staklės ir dirbtuvių įranga',
    kita: 'Kiti įrankiai',
  },
  sportas: {
    treniruokliai: 'Treniruokliai ir fitnesas',
    kamuoliai: 'Žaidimai su kamuoliu ir raketėmis',
    ziemos: 'Žiemos sportas',
    vandens: 'Vandens sportas',
    turizmas: 'Turizmas ir stovyklavimas',
    zvejyba: 'Žvejyba',
    kita: 'Kita sportui',
  },
  grozis: {
    kvepalai: 'Kvepalai',
    kosmetika: 'Dekoratyvinė kosmetika',
    prieziura: 'Odos ir plaukų priežiūra',
    prietaisai: 'Grožio prietaisai',
    kita: 'Kita grožiui',
  },
  hobis: {
    instrumentai: 'Muzikos instrumentai',
    irasai: 'Plokštelės ir diskai',
    zaidimai: 'Stalo žaidimai ir dėlionės',
    rankdarbiai: 'Rankdarbių reikmenys',
    kita: 'Kiti pomėgiai',
  },
  knygos: {
    grozine: 'Grožinė literatūra',
    negrozine: 'Negrožinė literatūra',
    vaikams: 'Knygos vaikams',
    vadoveliai: 'Vadovėliai ir mokslas',
    zurnalai: 'Žurnalai ir komiksai',
    kita: 'Kitos knygos',
  },
  kolekcijos: {
    monetos: 'Monetos ir banknotai',
    zenklai: 'Pašto ženklai ir atvirukai',
    korteles: 'Kolekcinės kortelės',
    modeliai: 'Modeliukai ir figūrėlės',
    antikvaras: 'Antikvariniai daiktai',
    menas: 'Paveikslai ir menas',
    kita: 'Kita kolekcininkams',
  },
  gyvunams: { reikmenys: 'Reikmenys ir pašarai', gyvunai: 'Gyvūnai' },
  paslaugos: {
    statyba: 'Statyba ir remontas',
    pervezimas: 'Pervežimas ir perkraustymas',
    autoservisas: 'Automobilių remontas',
    valymas: 'Valymas ir namų priežiūra',
    grozis: 'Grožis ir sveikata',
    mokymai: 'Pamokos ir mokymai',
    it: 'IT, dizainas ir reklama',
    renginiai: 'Renginiai ir fotografija',
    nuoma: 'Daiktų nuoma',
    verslui: 'Paslaugos verslui',
    kita: 'Kitos paslaugos',
  },
  darbas: {
    gamyba: 'Gamyba',
    statyba: 'Statyba',
    transportas: 'Vairavimas ir sandėliai',
    prekyba: 'Prekyba ir aptarnavimas',
    maitinimas: 'Maitinimas ir viešbučiai',
    biuras: 'Administravimas ir finansai',
    it: 'IT ir inžinerija',
    sveikata: 'Sveikata ir priežiūra',
    svietimas: 'Švietimas',
    ukis: 'Žemės ūkis',
    kita: 'Kitas darbas',
  },
  verslui: {
    iranga: 'Verslo ir pramonės įranga',
    prekyba: 'Prekybos ir kavinių įranga',
    zaliavos: 'Gamybos žaliavos',
    pakuotes: 'Pakuotės ir tara',
    sandeliai: 'Sandėliavimo įranga',
    biuras: 'Biuro prekės',
    kita: 'Kita verslui',
  },
};
// Įprastas siuntos dydis. Pardavėjas gali pakeisti, bet klaida jam ar pirkėjui kainuotų, todėl pradinis turi būti artimas tiesai.
const SIZES = {
  s: 'drabuziai vaikams/drabuziai telefonai knygos grozis kolekcijos hobis/irasai hobis/rankdarbiai maistas/kiausiniai vaikams/mokykla sodas/seklos',
  m: 'vaikams/avalyne drabuziai/avalyne drabuziai/rankines drabuziai/virsutiniai elektronika/foto',
  l: 'vaikams/vezimeliai hobis/instrumentai sodas/irankiai namai/apsvietimas sportas/turizmas',
  xl: 'namai/baldai namai/technika vaikams/baldai sodas/baldai sportas/treniruokliai transportas/padangos transportas/dviraciai statyba/langai ukis/technika irankiai/dirbtuvei',
};
const SIZE_OF = new Map(Object.entries(SIZES).flatMap(([size, list]) => list.split(' ').map(k => [k, size])));
export const parcelFor = (category, sub) => SIZE_OF.get(`${category}/${sub}`) ?? SIZE_OF.get(category) ?? 'm';
/** „Kita“ pogrupiai pasiūlymuose nerodomi. */
export const isOther = name => /^Kit(a|i|as|os)\b/.test(name);
const VEHICLES = ['automobiliai', 'motociklai', 'krovininis'],
  WEAR = ['virsutiniai', 'megztiniai', 'marskiniai', 'sukneles', 'kelnes', 'kostiumai', 'sportiniai', 'apatiniai', 'drabuziai'];
// type: 'num' – skaičius; options – pasirinkimas; kitaip – laisvas tekstas. subs – kuriuose pogrupiuose rodoma (nenurodyta – visur).
// multi – filtruose galima pasirinkti kelis. quiet – filtruose nerodoma. chips – kai kategorija pogrupių neturi, greitieji filtrai sąrašo viršuje.
const brand = { k: 'brand', label: 'Gamintojas' },
  shoe = { k: 'shoe', label: 'Batų dydis (EU)', type: 'num', min: 15, max: 52, subs: ['avalyne'] },
  color = {
    k: 'color',
    label: 'Spalva',
    multi: true,
    options: [
      'Juoda',
      'Balta',
      'Pilka',
      'Mėlyna',
      'Žalia',
      'Raudona',
      'Rožinė',
      'Violetinė',
      'Geltona',
      'Oranžinė',
      'Ruda',
      'Smėlio',
      'Marga',
    ],
  };
export const ATTRS = {
  transportas: [
    { k: 'make', label: 'Markė' },
    { k: 'model', label: 'Modelis', subs: [...VEHICLES, 'dalys'] },
    { k: 'year', label: 'Pagaminimo metai', type: 'num', min: 1900, max: 2100, subs: [...VEHICLES, 'vandens', 'kitas'] },
    { k: 'km', label: 'Rida, km', type: 'num', min: 0, max: 2000000, subs: VEHICLES },
    {
      k: 'fuel',
      label: 'Degalai',
      multi: true,
      options: ['Benzinas', 'Dyzelinas', 'Benzinas ir dujos', 'Hibridas', 'Elektra', 'Kita'],
      subs: ['automobiliai', 'krovininis'],
    },
    { k: 'gear', label: 'Pavarų dėžė', options: ['Mechaninė', 'Automatinė'], subs: ['automobiliai', 'krovininis'] },
    { k: 'rim', label: 'Skersmuo, coliais', type: 'num', min: 8, max: 30, subs: ['padangos', 'dviraciai'] },
    { k: 'season', label: 'Sezonas', options: ['Vasarinės', 'Žieminės', 'Universalios'], subs: ['padangos'] },
  ],
  elektronika: [brand],
  telefonai: [
    brand,
    {
      k: 'storage',
      label: 'Atmintis',
      multi: true,
      options: ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB'],
      subs: ['telefonai', 'plansetes'],
    },
  ],
  namai: [
    { ...brand, subs: ['technika'] },
    { k: 'material', label: 'Medžiaga', subs: ['baldai', 'virtuve', 'tekstile', 'dekoracijos', 'buitis'] },
    { k: 'width', label: 'Plotis, cm', type: 'num', min: 1, max: 2000, subs: ['baldai', 'technika'] },
  ],
  drabuziai: [
    { k: 'who', label: 'Kam', options: ['Moterims', 'Vyrams', 'Visiems'] },
    { k: 'size', label: 'Dydis', multi: true, options: ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', 'Universalus'], subs: WEAR },
    shoe,
    color,
    brand,
  ],
  vaikams: [
    { k: 'age', label: 'Amžius', multi: true, options: ['0–1 m.', '1–3 m.', '3–6 m.', '6–9 m.', '9–14 m.'] },
    { k: 'height', label: 'Dydis pagal ūgį, cm', type: 'num', min: 40, max: 182, subs: ['drabuziai'] },
    shoe,
    { ...brand, subs: ['drabuziai', 'avalyne', 'zaislai', 'vezimeliai'] },
  ],
  sportas: [brand],
  irankiai: [brand],
  grozis: [brand],
  statyba: [brand],
  hobis: [{ ...brand, subs: ['instrumentai'] }],
  ukis: [
    { ...brand, subs: ['technika', 'dalys'] },
    { k: 'year', label: 'Pagaminimo metai', type: 'num', min: 1900, max: 2100, subs: ['technika'] },
  ],
  maistas: [
    { k: 'amount', label: 'Kiekis arba svoris', quiet: true },
    { k: 'expiry', label: 'Tinka vartoti iki', quiet: true },
    { k: 'reg', label: 'VMVT registracijos nr.', quiet: true },
  ],
  nt: [
    { k: 'deal', label: 'Sandoris', options: ['Parduodama', 'Nuomojama'], req: true },
    { k: 'type', label: 'Tipas', multi: true, options: ['Butas', 'Namas', 'Sklypas', 'Patalpos', 'Garažas'], req: true, chips: true },
    { k: 'area', label: 'Plotas, m²', type: 'num', min: 1, max: 10000000, req: true },
    { k: 'rooms', label: 'Kambariai', type: 'num', min: 1, max: 100 },
    {
      k: 'energy',
      label: 'Energinio naudingumo klasė',
      options: ['A++', 'A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'Sertifikatas neprivalomas'],
      req: v => v.type !== 'Sklypas',
    },
  ],
  darbas: [
    { k: 'period', label: 'Atlyginimas (bruto) už', options: ['mėn.', 'val.'], req: true },
    { k: 'work', label: 'Darbo laikas', options: ['Visa darbo diena', 'Dalis darbo dienos', 'Sezoninis', 'Pamaininis'], req: true },
  ],
  gyvunams: [
    { k: 'species', label: 'Gyvūnas', options: ['Šuo', 'Katė', 'Šeškas', 'Kitas'], req: true, subs: ['gyvunai'] },
    { k: 'reg', label: 'Veterinarinio patvirtinimo arba registracijos nr.', req: true, quiet: true, subs: ['gyvunai'] },
    {
      k: 'chip',
      label: 'Mikroschemos nr.',
      req: v => ['Šuo', 'Katė', 'Šeškas'].includes(v.species),
      quiet: true,
      subs: ['gyvunai'],
    },
    { k: 'born', label: 'Gimimo data arba amžius', req: true, quiet: true, subs: ['gyvunai'] },
    { k: 'origin', label: 'Kilmės šalis', req: true, subs: ['gyvunai'] },
  ],
  knygos: [
    { k: 'author', label: 'Autorius' },
    { k: 'lang', label: 'Kalba', options: ['Lietuvių', 'Anglų', 'Rusų', 'Lenkų', 'Vokiečių', 'Kita'] },
  ],
};
/** Papildomi laukai. Nepasirinkus pogrupio lieka tik tie, kurie tinka visai kategorijai. */
export const attrsFor = (category, sub) =>
  (Object.hasOwn(ATTRS, category) ? ATTRS[category] : []).filter(a => !a.subs || a.subs.includes(sub));

/** Svarbiausios savybės skelbimo kortelei. facts – iš serverio (COLS) gautos reikšmės. */
export function keyFacts(f) {
  if (!f) return '';
  const n = v => String(v).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
  return [
    f.size && `Dydis ${f.size}`,
    f.shoe && `Dydis ${f.shoe}`,
    f.height && `${f.height} cm`,
    f.age,
    f.storage,
    f.year && `${f.year} m.`,
    f.km !== undefined && `${n(f.km)} km`,
    f.rim && `Skersmuo ${f.rim}″`,
    f.area && `${n(f.area)} m²`,
    f.rooms && `${f.rooms} kamb.`,
    f.brand,
  ]
    .filter(Boolean)
    .slice(0, 3)
    .join(', ');
}
export const FACTS = ['size', 'shoe', 'height', 'age', 'storage', 'year', 'km', 'rim', 'area', 'rooms', 'brand'];

// Žodžių pradžios be diakritikų → kategorija ir pogrupis. Tikrinama iš eilės, todėl tikslesni žodžiai yra aukščiau.
const WORDS = `
gyvunams/reikmenys: kraik akvarium sunims sunui katems katei narv pavadel antkakl
vaikams/vezimeliai: vezimel autokedut automobiline_kedut nesiokl
vaikams/zaislai: zaisl lego lele konstruktor pliusin
vaikams/baldai: lovyt vystymo maitinimo_kedut manez
vaikams/mokykla: mokyklin penal
telefonai/laikrodziai: ismanusis_laikrod apple_watch galaxy_watch fitbit garmin
telefonai/plansetes: plansete plansetin ipad skaitykl kindle
telefonai/priedai: telefono_dekl ikrovikl iphone_dekl ekrano_apsaug powerbank
telefonai/telefonai: iphone telefon samsung_galaxy xiaomi redmi pixel
elektronika/zaidimai: playstation ps4 ps5 xbox nintendo zaidimu_konsol
elektronika/kompiuteriai: kompiuter laptop macbook monitor klaviatur spausdintuv procesor vaizdo_plokst
elektronika/foto: fotoaparat objektyv filmavimo dron gopro
elektronika/garsas: televizor ausin kolonel garsiakalb stiprintuv airpods
transportas/padangos: padang ratlank
transportas/dviraciai: dvirac dviratis dvirati paspirtuk
transportas/dalys: bamper generatori variklio kapot stabdziu zibint
transportas/motociklai: motocikl moped motoroler
transportas/krovininis: priekab vilkik sunkvezim
transportas/vandens: valtis valti kater jacht
transportas/automobiliai: automobil volkswagen vw_ bmw audi toyota volvo opel skoda
hobis/instrumentai: gitar pianin fortepijon smuik akordeon bugn sintezator ukulel
hobis/irasai: plokstel vinil
hobis/zaidimai: stalo_zaidim delion
hobis/rankdarbiai: siul mezgim nerim karoliuk
knygos/vadoveliai: vadovel
knygos/zurnalai: zurnal komiks
knygos/vaikams: knygut pasak
knygos/grozine: roman detektyv
knygos: knyg
sportas/treniruokliai: treniruokl hantel svarmen bego_takel jogos
sportas/ziemos: slides slidi snieglent pacuz
sportas/vandens: irklent banglent kajak
sportas/turizmas: palapin miegmais turistin
sportas/zvejyba: mesker zvejyb zvejo spining
sportas/kamuoliai: kamuol raket
drabuziai/avalyne: batai batus bateli kedai sportbac aulin sandal basut avalyn slepet
drabuziai/rankines: rankine rankinuk kuprin pinigin
drabuziai/virsutiniai: striuk palt puhink lietpalt
drabuziai/sukneles: suknel sijon
drabuziai/megztiniai: megztin dzemper
drabuziai/marskiniai: marskin palaidin
drabuziai/kelnes: kelnes dzinsai sortai tampres
drabuziai/kostiumai: kostium svark
drabuziai/apatiniai: pizam liemenel maudym
drabuziai/aksesuarai: salik kepur pirstin auskar apyrank vestuvini dirz
sodas/baldai: kepsnin griln lauko_bald
sodas/laistymas: siltnam laistym
sodas/irankiai: zoliapjov vejapjov trimer
sodas/augalai: sodinuk augal geliu vazonin dekoratyvinis_kr
sodas/seklos: sekl
namai/technika: saldytuv skalbimo skalbykl dziovykl virykl orkait indaplov dulkiu siurbl mikrobang virdul kavos_aparat
namai/baldai: sofa sof_ lova spint kede kedes kedz stalas staliuk komod lentyn fotel minkst
namai/apsvietimas: lemp sviestuv
namai/virtuve: puod keptuv lekst puodel taure indu
namai/tekstile: patalyn uzuolaid pagalv antklod kilim
namai/dekoracijos: vaza veidrod zvak
irankiai/elektriniai: grezt suktuv pjukl slifuokl perforator
irankiai/rankiniai: plaktuk rakt_rinkin atsuktuv
vaikams/drabuziai: smelinuk kombinezon
maistas/konservai: uogien
maistas/medus: medus medaus
maistas/kiausiniai: kiausin
maistas/duona: duona duonos pyrag
maistas/pienas: suris suriu varsk pieno
maistas/mesa: lasini desros kump
maistas/darzoves: bulves bulvi obuol morkos pomidor braskes uog
grozis/kvepalai: kvepal
grozis/kosmetika: lupdaz tusas pudr
grozis/prieziura: krem sampun serum
grozis/prietaisai: plauku_dziov epiliator skustuv
kolekcijos/monetos: monet banknot
kolekcijos/zenklai: pasto_zenkl atviruk
kolekcijos/menas: paveiksl
kolekcijos/antikvaras: antikvar
statyba/apdaila: plytel laminat parket dazai
statyba/langai: durys langai
statyba/santechnika: praustuv unitaz radiator vonia katil maisytuv
statyba/medziagos: plyt cement blokel stogo lent_
ukis/derlius: sienas siaud
ukis/technika: traktor kultivator
nt: butas buto sklyp patalp garaz
verslui/biuras: biuro
`
  .trim()
  .split('\n')
  .map(row => {
    const [to, words] = row.split(': '),
      [category, sub = ''] = to.split('/');
    return { category, sub, words: words.split(' ').map(w => ' ' + w.replaceAll('_', ' ')) };
  });
/** Spėja kategoriją iš pavadinimo. folded – pavadinimas mažosiomis be diakritikų. */
export function guess(folded) {
  const s = ' ' + folded.replace(/[^a-z0-9]+/g, ' ') + ' ';
  const hit = WORDS.find(x => x.words.some(w => s.includes(w)));
  if (/ (vaikisk|kudiki)/.test(s)) {
    // Vaikiška striukė yra prie vaikų prekių, o vaikiškas dviratis lieka prie dviračių.
    if (!hit) return { category: 'vaikams', sub: '' };
    if (hit.category === 'drabuziai') return { category: 'vaikams', sub: hit.sub === 'avalyne' ? 'avalyne' : 'drabuziai' };
    if (hit.category === 'namai' && hit.sub === 'baldai') return { category: 'vaikams', sub: 'baldai' };
    if (hit.category === 'knygos') return { category: 'knygos', sub: 'vaikams' };
  }
  return hit ? { category: hit.category, sub: hit.sub } : null;
}
