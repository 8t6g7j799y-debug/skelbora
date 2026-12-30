// „Kaip tai veikia“: tą patį tekstą rodo naršyklė ir gauna paieškos sistemos.
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

/** f – serverio galimybės: mokestis žinomas tik tada, kai prijungti mokėjimai. */
export const how = f => {
  const fee = f?.fee && `${String(f.fee.percent).replace('.', ',')} % ir ${eur(f.fee.cents)}`;
  return [
    {
      title: 'Kai perkate',
      steps: [
        ['Raskite prekę', 'Paklauskite pardavėjo arba pasiūlykite savo kainą. Tai nemokama.'],
        fee
          ? [
              'Nusipirkite',
              `Pasirinkite paštomatą arba kurjerį. Prie kainos pridedamas siuntimas ir pirkėjo apsauga (${fee}). Visą sumą matote prieš mokėdami.`,
            ]
          : [
              'Susitarkite',
              'Išsiųskite pirkimo užklausą, o dėl apmokėjimo susitarkite su pardavėju. Nemokėkite iš anksto nepažįstamam žmogui.',
            ],
        fee
          ? [
              'Gaukite ir patikrinkite',
              'Pinigai laikomi, kol gaunate prekę. Jei ji neatvyksta arba neatitinka aprašymo, praneškite, ir pinigai nebus pervesti, kol klausimas neišspręstas.',
            ]
          : ['Gaukite ir patikrinkite', 'Gavę prekę patvirtinkite užsakymą ir įvertinkite pardavėją.'],
      ],
    },
    {
      title: 'Kai parduodate',
      steps: [
        ['Įdėkite skelbimą', 'Reikia nuotraukos, pavadinimo, aprašymo ir kainos. Tai nemokama.'],
        fee
          ? ['Išsiųskite per 5 darbo dienas', 'Kai pirkėjas apmoka, gaunate pranešimą. Siuntimą apmoka pirkėjas.']
          : ['Susitarkite su pirkėju', 'Atsakykite į užklausą ir sutarkite, kaip perduosite prekę.'],
        fee
          ? [
              'Gaukite visą savo kainą',
              `Pinigai jūsų, kai pirkėjas patvirtina, kad viskas gerai, arba praėjus 2 dienoms nuo pristatymo. Perkant iš verslininko – po 14 dienų.${f.payments?.wallet ? ' Iš balanso į banką išsimokate, kada norite.' : ''}`,
            ]
          : ['Gaukite visą savo kainą', 'Atsiskaitote tiesiogiai, mokesčių nėra.'],
      ],
    },
  ];
};
/** Apsaugos ribos: svarbu žinoti prieš mokant. */
export const howSafe = f =>
  f?.fee
    ? 'Apsauga galioja tik perkant per SKELBORĄ su siuntimu. Atsiimant vietoje atsiskaitote patys, o už SKELBOROS ribų sumokėtų pinigų grąžinti negalėsime.'
    : 'Prieš mokėdami apžiūrėkite prekę. Nesiųskite pinigų ar dokumentų nepažįstamam žmogui.';
