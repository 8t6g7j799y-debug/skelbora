# Likę darbai iki paleidimo

Eilė pagal svarbą. Būsena atnaujinama su kiekviena versija.

## Programavimas

| Nr. | Darbas | Kodėl čia | Būsena |
|---|---|---|---|
| 1 | Tikri mokėjimai: „Stripe“ jungtis, pardavėjų sąskaitos, banko ginčai | Be pinigų prekyvietė neveikia | Kodas parašytas (alpha.15). Liko patikrinti su tikra „Stripe“ bandomąja paskyra |
| 2 | Tikras kurjeris: paštomatų sąrašas, etiketė, sekimas | Be jo pardavėjas siunčia ir numerį įveda pats | Nepradėta. Reikia pasirinkti kurjerį, su kuriuo bus sutartis |
| 3 | Mokesčių ir duomenų pareigos: DAC7 pardavėjų duomenys ir metinė ataskaita, amžiaus patvirtinimas, duomenų saugojimo terminai | Tai teisės reikalavimai, ne patogumas | Nepradėta |
| 4 | Serverio bandymas: diegimas, atsarginės kopijos, stebėjimas, el. laiškai | Diegimo failai paruošti, bet tikrame serveryje nebandyti | Reikia serverio ir domeno |
| 5 | Saugumas: 2FA raktų šifravimas, bendras užklausų ribojimas keliems serveriams, nepriklausoma patikra | Prieš laikant svetimus pinigus | Raktų šifravimas ir bendras ribojimas padaryti (alpha.17). Liko nepriklausoma patikra |
| 6 | Sumažintos nuotraukų kopijos sąrašams | Telefone sąrašas dabar siunčiasi pilno dydžio nuotraukas | Padaryta (alpha.16) |
| 7 | Patogesnis įkėlimas telefonu: pirma nuotraukos, kainos patarimas | Nuo skelbimų kiekio priklauso, ar svetainė gyvuos | Padaryta (alpha.16): kategorijos ir kainos patarimas, juodraštis |
| 8 | Administravimas: nuotraukų peržiūra, įtartinų skelbimų eilė, ginčų istorija | Reikės vos atsiradus naudotojų | Padaryta (alpha.17) |
| 9 | Žinutės iš karto, pranešimai telefone, įdiegimas kaip programėlė | Greitesni sandoriai | Padaryta (alpha.18). Pristatymą į tikrą telefoną galima patikrinti tik turint viešą HTTPS adresą |
| 10 | Abipusiai atsiliepimai (ir pardavėjas vertina pirkėją) | Kaip „Vinted“ | Padaryta (alpha.16) |
| 11 | Pirkimas už uždirbtus pinigus | Kaip „Vinted“. Sudėtinga dėl pinigų laikymo taisyklių | Tik po 1 darbo ir teisininko atsakymo |

## Ko negali padaryti programuotojas

1. Įmonė arba kita veiklos forma. Be jos nebus mokėjimų ir kurjerio sutarčių.
2. Mokėjimų partnerio paskyra („Stripe“ arba kitas), pirmiausia bandomoji.
3. Kurjerio sutartis.
4. Domenas, serveris, el. pašto siuntimo paslauga.
5. Teisininko peržiūra: taisyklės, privatumas, pinigų laikymas, DAC7.
6. 3–5 tikri bandytojai prieš viešą paleidimą.
