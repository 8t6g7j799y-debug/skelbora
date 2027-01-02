# Kiek laiko saugomi duomenys

Senus duomenis programa ištrina pati, kas 6 valandas. Terminai surašyti `src/retention.js` pradžioje. Prieš paleidimą juos turi patvirtinti teisininkas.

| Duomenys | Terminas | Pastaba |
|---|---|---|
| Pokalbiai ir jų nuotraukos | 2 metai nuo paskutinės žinutės | Netrinama, kol vyksta užsakymas |
| Pristatymo adresas, telefonas užsakyme ir pastaba | 1 metai po užsakymo pabaigos | Pats užsakymo įrašas lieka |
| Parduotų ir pašalintų prekių nuotraukos | 1 metai | |
| Pranešimai svetainėje | 180 dienų | |
| Išsiųsti laiškai | 30 dienų | |
| Paieškų be rezultatų žodžiai | 90 dienų | Be ryšio su žmogumi; el. paštai ir numeriai neįrašomi |
| Nebaigti skelbimai ir jų nuotraukos | 90 dienų nuo paskutinio pakeitimo | |
| Nepatvirtintos paskyros | 30 dienų | |
| Išnagrinėti pranešimai apie pažeidimus | 2 metai | |
| Atsakyti pagalbos klausimai | 2 metai nuo atsakymo | |
| Mokesčių inspekcijai teikti failai (užšifruoti) | 10 metų, nepriimti – 1 metai | Reikia pataisymams |
| Sąskaitos faktūros | Netrinama | Reikia apskaitai, terminą turi nustatyti buhalteris |
| Mokesčių duomenys | 10 metų po paskyros uždarymo | Tik jei pasiekta DAC7 riba, kitaip ištrinama iškart |
| Užsakymai ir mokėjimai | Netrinama | Reikia apskaitai, terminą turi nustatyti buhalteris |

Atsarginėse kopijose serveryje ištrinti duomenys išlieka iki 14 dienų (`KEEP_DAYS`), užšifruotose kopijose kitoje vietoje – iki 30 dienų (`OFFSITE_DAYS`).
