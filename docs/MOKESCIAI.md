# Mokesčių ataskaita (DAC7)

Prekyvietė kartą per metus praneša mokesčių inspekcijai apie dideles apimtis pasiekusius pardavėjus. Taisykles prieš paleidimą turi patikrinti teisininkas arba mokesčių konsultantas.

## Kaip veikia programa

1. Skaičiuojami per kalendorinius metus užbaigti pardavimai (Lietuvos laiku). Atiduotos prekės, atšaukti ir grąžinti pirkimai neįtraukiami, dalinis grąžinimas atimamas.
2. **Riba:** bent 30 parduotų prekių arba daugiau nei 2000 €. Pakanka vienos sąlygos.
3. Pasiekus 25 prekes arba 1700 € pardavėjas gauna prašymą užpildyti formą „Mokesčių duomenys“.
4. Jei neužpildo: priminimai po 21 ir 45 dienų. Po 60 dienų, jei riba tikrai pasiekta, sustabdomi pinigų pervedimai. Užpildžius formą jie tęsiami savaime.
5. Metams pasibaigus pardavėjas gauna savo pardavimų suvestinę.
6. Administratorius: „Administravimas“ → „Pinigai“ → „Atsisiųsti ataskaitą“ (CSV). Kiekvienas atsisiuntimas įrašomas į žurnalą.

Ribos ir terminai surašyti `src/tax.js` pradžioje.

## Ką dar turi padaryti žmogus

- Užregistruoti įmonę kaip platformos operatorę mokesčių inspekcijoje ir sužinoti priimamą failo formatą. Programa paruošia duomenis lentelėje, bet į inspekcijos sistemą jų nesiunčia.
- Pateikti duomenis iki kitų metų sausio 31 d.
- Patvirtinti, kad banko sąskaitos numerio pranešti nereikia: jį mato tik mokėjimų partneris, ne SKELBORA.
- Patvirtinti, kiek metų saugoti duomenis uždarius paskyrą (dabar 10 metų, `src/retention.js`).

## Duomenų apsauga

Vardas, gimimo data, adresas ir mokesčių kodas bazėje užšifruoti raktu `SECRET_KEY`. Pametus raktą, duomenis pardavėjai turėtų pateikti iš naujo. Pardavėjui rodomi tik trys paskutiniai kodo skaitmenys.
