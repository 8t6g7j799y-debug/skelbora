// Taisyklės ir privatumo politika. Tą patį tekstą rodo naršyklė ir gauna paieškos sistemos.
// Pakeitę esmę, pakeiskite ir TERMS_VERSION (shared.js): visų naudotojų bus paprašyta sutikti iš naujo.
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €',
  esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
  p = (...x) => x.map(t => `<p>${t}</p>`).join(''),
  ul = (...x) => `<ul class="dots">${x.map(t => `<li>${t}</li>`).join('')}</ul>`;

/** Saugojimo terminai turi sutapti su src/retention.js (tikrina test/shared.test.js). */
export const KEEP_TEXT = {
  chats: ['Pokalbiai ir jų nuotraukos', '2 metus nuo paskutinės žinutės', 730],
  address: ['Pristatymo adresas ir telefonas užsakyme', 'metus po užsakymo pabaigos', 365],
  photos: ['Parduotų ir pašalintų prekių nuotraukos', 'metus', 365],
  notes: ['Pranešimai svetainėje', 'pusę metų', 180],
  mail: ['Išsiųstų laiškų įrašai', '30 dienų', 30],
  misses: ['Paieškos žodžiai, pagal kuriuos nieko nerasta (be ryšio su jumis)', '90 dienų', 90],
  drafts: ['Nebaigti skelbimai (juodraščiai) nuo paskutinio pakeitimo', '90 dienų', 90],
  unverified: ['Nepatvirtinta paskyra', '30 dienų', 30],
  reports: ['Išnagrinėti pranešimai apie pažeidimus ir atsakyti pagalbos klausimai', '2 metus', 730],
  tax: ['Mokesčių inspekcijai teikiami duomenys, jei pasiekta riba', '10 metų', 3650],
};

/** f – serverio galimybės (žr. /api/features). Grąžina skyrius: [antraštė, HTML]. */
export function terms(f) {
  const c = f?.company,
    fee = f?.fee && `${String(f.fee.percent).replace('.', ',')} % prekių kainos ir ${eur(f.fee.cents)}`,
    who = c
      ? `${esc(c.name)}${c.code ? `, įmonės kodas ${esc(c.code)}` : ''}${c.address ? `, ${esc(c.address)}` : ''}${c.email ? `, ${esc(c.email)}` : ''}`
      : '<b>įmonės duomenys bus įrašyti prieš viešą paleidimą</b>';
  return {
    rules: [
      [
        'Kas mes esame',
        p(
          `SKELBORA yra internetinė skelbimų ir prekybos platforma. Ją valdo: ${who}.`,
          'SKELBORA yra tarpininkė. Pirkimo sutartį sudaro pirkėjas ir pardavėjas, todėl už prekę ir jos aprašymą atsako pardavėjas.',
        ),
      ],
      [
        'Paskyra',
        ul(
          'Naudotis gali asmenys nuo 18 metų ir įmonių atstovai.',
          'Reikia nurodyti teisingus duomenis ir patvirtinti el. paštą. Be patvirtinimo negalima skelbti, pirkti ir rašyti.',
          'Slaptažodžio negalima perduoti kitiems.',
          'Paskyrą galima uždaryti bet kada, jei nėra aktyvių užsakymų.',
        ),
      ],
      [
        'Skelbimai',
        p(
          'Skelbkite tik tai, ką turite teisę parduoti, ir aiškiai nurodykite trūkumus. Skelbimas galioja 60 dienų, tada jį galima pratęsti.',
          'Draudžiama skelbti:',
        ) +
          ul(
            'ginklus, šaudmenis ir sprogmenis;',
            'narkotines medžiagas, receptinius vaistus, tabaką ir alkoholį;',
            'vogtas ar suklastotas prekes;',
            'asmens dokumentus ir svetimus asmens duomenis;',
            'gyvūnus be privalomų duomenų;',
            'kitas prekes, kuriomis prekiauti draudžia įstatymai.',
          ) +
          p('Darbo skelbime būtina nurodyti atlyginimą, būsto – energinio naudingumo klasę, gyvūno – registracijos ir kilmės duomenis.'),
      ],
      [
        'Pardavėjo statusas',
        p(
          'Pardavėjas pats nurodo, ar yra privatus asmuo, ar verslininkas (įmonė, ūkininkas, individuali veikla). Verslininkas privalo nurodyti veiklos adresą ir kontaktus.',
          'Perkant iš privataus asmens vartotojų teisių apsaugos taisyklės paprastai netaikomos. Kas reguliariai parduoda siekdamas pelno, negali prisistatyti privačiu asmeniu.',
        ),
      ],
      ...(fee
        ? [
            [
              'Pirkimas',
              ul(
                'Siunčiama prekė perkama mygtuku „Pirkti dabar“. Ji rezervuojama, o apmokėti reikia per 60 minučių.',
                'Pardavėjas išsiunčia per 5 darbo dienas nuo apmokėjimo. Kartą jis gali prašyti dar 3 arba 5 darbo dienų, jei pirkėjas sutinka.',
                'Laiku neapmokėtas ar neišsiųstas užsakymas atšaukiamas, sumokėti pinigai grąžinami.',
                'Gavęs siuntą, pirkėjas per 2 dienas patvirtina, kad viskas gerai, arba praneša apie problemą. Perkant iš verslininko šis laikas yra 14 dienų. Nieko nepranešus, pinigai atitenka pardavėjui.',
                'Atsiimant vietoje pirkėjas siunčia užklausą, pardavėjas ją priima arba atmeta, o atsiskaitoma susitikus. Tada pirkėjo apsauga negalioja.',
              ) + p('Iki išsiuntimo užsakymą gali atšaukti abi pusės. Sutarta derybų kaina galioja 48 valandas.'),
            ],
            [
              'Mokėjimai',
              p(
                `Pardavėjas už pardavimą nemoka ir gauna visą prekės kainą. Pirkėjas prie siunčiamos prekės kainos moka siuntimą ir pirkėjo apsaugą: ${fee}. Bendra suma rodoma prieš perkant.`,
                `${f.payments?.test ? 'Dabar mokėjimai bandomieji, tikri pinigai nejuda. ' : ''}Pinigus tvarko mokėjimų partneris „Stripe“. Jie laikomi, kol pirkėjas patvirtina gavimą arba baigiasi laikas pranešti apie problemą.`,
                `Kad gautų pinigus, pardavėjas pas partnerį patvirtina tapatybę ir nurodo banko sąskaitą.${f.payments?.wallet ? ' Pinigai kaupiasi pardavėjo balanse, o į banką išmokami jam paprašius. Tai nemokama. Per 80 dienų neišsimokėtus pinigus išsiunčiame patys.' : ''}`,
                '<b>Banko ginčas.</b> Jei pirkėjas pinigus susigrąžina per savo banką, kai pinigai jau perduoti pardavėjui, platforma gali prašyti pardavėjo paaiškinti. Jei ginčas pralaimimas dėl pardavėjo kaltės, suma gali būti išskaičiuota iš būsimų jo pinigų. Apie tai pranešama iš anksto, nurodant motyvą.',
              ),
            ],
          ]
        : [
            [
              'Pirkimas',
              p(
                'Pirkėjas siunčia užklausą, pardavėjas ją priima arba atmeta. Dėl apmokėjimo ir perdavimo susitariama tiesiogiai, pirkėjo apsauga negalioja.',
              ),
            ],
          ]),
      [
        'Teisė atsisakyti sutarties',
        p(
          'Pirkdami iš verslininko, sutarties galite atsisakyti per 14 dienų nuo prekės gavimo, nenurodydami priežasties. Užsakymo puslapyje spauskite „Atsisakyti sutarties čia“ ir patvirtinkite. Patvirtinimą gausite el. paštu.',
          'Prekę išsiųskite atgal per 14 dienų nuo pranešimo. Visa sumokėta suma, įskaitant pradinį pristatymą, grąžinama per 14 dienų. Pardavėjas gali palaukti, kol gaus prekę arba įrodymą, kad ji išsiųsta.',
          'Grąžinimo siuntą apmoka pirkėjas, jei pardavėjas apie tai pranešė prieš perkant. Atsisakyti negalima, pavyzdžiui, pagal individualų užsakymą pagamintų, greitai gendančių ir higienos sumetimais užplombuotų prekių, jei plomba nuimta.',
        ),
      ],
      ...(fee
        ? [
            [
              'Problemos ir ginčai',
              p(
                '<b>Prekė neatitinka aprašymo.</b> Praneškite užsakymo puslapyje, kol nepasibaigė patikrinimo laikas. Pinigai sustabdomi. Pardavėjas gali:',
              ) +
                ul(
                  'paprašyti prekę grąžinti;',
                  'pasiūlyti grąžinti dalį pinigų, su kuria pirkėjas turi sutikti;',
                  'grąžinti visus pinigus be prekės.',
                ) +
                p(
                  '<b>Grąžinimas.</b> Grąžinimo siuntą apmoka pirkėjas. Jei ją sukuria svetainėje, siuntimo kaina atimama iš grąžinamos sumos. Gavęs prekę, pardavėjas turi 2 dienas ją patikrinti. Nieko nepranešus, pinigai grąžinami pirkėjui.',
                  '<b>Siunta dingo.</b> Apie negautą siuntą galima pranešti praėjus 7 dienoms nuo išsiuntimo. Sprendžia administratorius pagal kurjerio duomenis.',
                  '<b>Siunta sugadinta.</b> Praneškite iškart ją gavę ir pridėkite prekės bei pakuotės nuotraukų.',
                  '<b>Siunta neatsiimta.</b> Kai ji grįžta pardavėjui, pirkėjui grąžinama visa sumokėta suma.',
                  'Nesutarus sprendžia administratorius, sprendimą su motyvu gauna abi pusės. Jis neatima teisės kreiptis į teismą ar ginčus nagrinėjančią instituciją.',
                ),
            ],
          ]
        : []),
      [
        'Vartotojų ginčai',
        p(
          'Dėl ginčo su verslininku vartotojas gali kreiptis į Valstybinę vartotojų teisių apsaugos tarnybą per <a href="https://www.vtis.lt" rel="noopener" target="_blank">vtis.lt</a>, o pirkęs iš kitos ES šalies – į <a href="https://ecc.lt" rel="noopener" target="_blank">Europos vartotojų centrą</a>.',
        ),
      ],
      [
        'Pranešimai ir apribojimai',
        p(
          'Apie netinkamą skelbimą ar naudotoją praneškite mygtuku „Pranešti“. Kiekvieną pranešimą peržiūri administratorius ir nurodo motyvą.',
          'Pažeidus taisykles skelbimas gali būti pašalintas, o paskyra apribota. Naudotojas gauna motyvą ir gali pateikti apeliaciją.',
          'Programa automatiškai pažymi įtartinus skelbimus, pavyzdžiui, neįprastai pigius arba su svetima nuotrauka. Sprendimą visada priima žmogus.',
        ),
      ],
      [
        'Skelbimų eiliškumas',
        p(
          'Pirmi rodomi naujausi skelbimai. Galite rikiuoti pagal kainą. Mokamo iškėlimo nėra, o pardavėjo įvertinimas eiliškumui įtakos neturi.',
        ),
      ],
      [
        'Platformos atsakomybė ir taisyklių keitimas',
        p(
          'Platforma atsako už savo paslaugas: svetainės veikimą, pinigų laikymo tvarką ir ginčų nagrinėjimą. Niekas šiose taisyklėse neriboja vartotojo teisių, kurias suteikia įstatymai.',
          'Apie svarbius pakeitimus pranešame iš anksto, o prisijungus prašome sutikti su nauja versija. Jau pradėtiems užsakymams galioja tos taisyklės, kurios galiojo perkant. Taikoma Lietuvos Respublikos teisė.',
        ),
      ],
    ],
    privacy: [
      ['Kas atsako už duomenis', p(`Duomenų valdytojas: ${who}.`)],
      [
        'Kam naudojame duomenis',
        ul(
          '<b>Paskyrai ir prisijungimui:</b> el. paštas, slaptažodžio santrauka, vardas, miestas, telefonas, jei jį nurodote.',
          '<b>Patogumui:</b> jūsų nurodyti drabužių ir batų dydžiai, matomi tik jums.',
          '<b>Profiliui:</b> nuotrauka ir prisistatymas, jei juos įkeliate, ir paskutinio apsilankymo laikas. Kitiems rodoma tik apytiksliai, pavyzdžiui, „buvo šią savaitę“.',
          '<b>Skelbimams:</b> tekstas, nuotraukos, verslininko adresas ir kontaktai.',
          `<b>Užsakymams:</b> prekės, sumos, adresas arba paštomatas, telefonas, siuntos kodas.${fee ? ' Kortelės duomenų negauname.' : ''}`,
          '<b>Žinutėms ir pagalbai:</b> tekstas ir nuotraukos.',
          '<b>Saugumui ir apgavysčių paieškai:</b> prisijungimai, IP adresas, nuotraukų skaitmeniniai atspaudai, sprendimų įrašai.',
          `<b>Įstatymų reikalavimams:</b> ${fee ? 'sąskaitos faktūros, ' : ''}sutarties atsisakymai, mokesčių duomenys.`,
        ) +
          p(
            'Duomenis tvarkome tam, kad įvykdytume sutartį su jumis, laikytumėmės įstatymų ir apsaugotume naudotojus nuo apgavysčių. Pranešimus telefone siunčiame tik jums sutikus.',
          ),
      ],
      [
        'Kas mato jūsų duomenis',
        ul(
          'Visi lankytojai mato vardą, miestą, skelbimus, atsiliepimus ir verslininko rekvizitus. El. paštas rodomas tik verslininkų.',
          'Telefoną, jei jį nurodėte, skelbimo puslapyje gali peržiūrėti prisijungę naudotojai, patvirtinę el. paštą.',
          'Pristatymo adresą pardavėjas mato tik po apmokėjimo arba priėmęs užsakymą.',
          ...(f?.courier ? ['Kurjeris gauna pirkėjo ir pardavėjo vardą, telefoną, el. paštą ir pristatymo vietą.'] : []),
          'Žinutes mato pokalbio dalyviai. Kilus ginčui, kol jis atviras, to užsakymo pokalbį mato ir administratorius. Kiekviena tokia peržiūra įrašoma.',
          ...(fee ? ['Mokėjimų partneris „Stripe“ pats tikrina pardavėjo tapatybę ir banko sąskaitą.'] : []),
          'Pranešimus telefone pristato naršyklės gamintojo tarnyba, pavyzdžiui, „Google“ arba „Apple“. Pranešimas užšifruotas, turinio ji nemato.',
          'Serverio ir el. pašto paslaugų teikėjai gauna tik tai, ko reikia jų paslaugai.',
        ) + p('Duomenų neparduodame. Reklamos ir sekimo įrankių svetainėje nėra.'),
      ],
      [
        'Mokesčių inspekcijai perduodami duomenys',
        p(
          'Jei per metus parduodate bent 30 prekių arba už daugiau nei 2000 €, Europos Sąjungos taisyklės (DAC7) įpareigoja mus surinkti jūsų vardą, pavardę, gimimo datą, adresą bei mokesčių mokėtojo kodą ir kartą per metus pranešti apie jūsų pardavimus. Šiuos duomenis saugome užšifruotus.',
          ...(fee ? ['Jų nepateikus po dviejų priminimų ir 60 dienų, pinigų pervedimai sustabdomi, kol duomenis pateiksite.'] : []),
        ),
      ],
      [
        'Nuotraukos ir slapukai',
        p(
          'Iš įkeltų nuotraukų pašalinama jose įrašyta vietos informacija.',
          'Naudojame vieną būtiną slapuką, kad liktumėte prisijungę. Jis galioja iki 30 dienų. Neseniai žiūrėti skelbimai ir nebaigtas skelbimo tekstas laikomi tik jūsų įrenginyje.',
        ),
      ],
      [
        'Kiek laiko saugome',
        ul(
          ...Object.values(KEEP_TEXT).map(([what, long]) => `${what}: ${long}.`),
          `Užsakymų${fee ? ', mokėjimų ir sąskaitų' : ''} įrašai: tiek, kiek reikalauja mokesčių ir apskaitos įstatymai.`,
          'Atsarginės kopijos: iki 30 dienų.',
        ),
      ],
      [
        'Jūsų teisės',
        p(
          'Galite susipažinti su savo duomenimis, juos ištaisyti, ištrinti, apriboti jų tvarkymą, nesutikti su tvarkymu ir gauti juos perkeliamu formatu. Duomenis atsisiųsite ir paskyrą uždarysite puslapyje „Mano duomenys“. Į prašymą atsakome per vieną mėnesį.',
          'Uždarius paskyrą, ištrinami vardas, el. paštas, telefonas, adresai, profilis, parduotuvė ir nuotraukos. Užsakymų ir žinučių įrašai lieka be jūsų vardo, nes jų reikia kitai sandorio pusei.',
          'Jei manote, kad duomenis tvarkome netinkamai, galite skųstis Valstybinei duomenų apsaugos inspekcijai.',
        ),
      ],
    ],
  };
}
/** Visas tekstas su turiniu. link – kaip padaryti nuorodą į skyrių: programa naudoja savo maršrutus. */
export function termsHtml(f) {
  const t = terms(f),
    part = (title, list, id) => `<h2 id="${id}">${title}</h2>${list.map(([h, html], i) => `<h3>${i + 1}. ${h}</h3>${html}`).join('')}`;
  return part('Naudojimosi taisyklės', t.rules, 'naudojimas') + part('Privatumo politika', t.privacy, 'privatumas');
}
