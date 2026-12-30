# Mokesčių ataskaita (DAC7)

Prekyvietė kartą per metus praneša mokesčių inspekcijai apie dideles apimtis pasiekusius pardavėjus. Taisykles prieš paleidimą turi patikrinti teisininkas arba mokesčių konsultantas.

## Kaip veikia programa

1. Skaičiuojami per kalendorinius metus užbaigti pardavimai (Lietuvos laiku). Atiduotos prekės, atšaukti ir grąžinti pirkimai neįtraukiami, dalinis grąžinimas atimamas.
2. **Riba:** bent 30 parduotų prekių arba daugiau nei 2000 €. Pakanka vienos sąlygos.
3. Pasiekus 25 prekes arba 1700 € pardavėjas gauna prašymą užpildyti formą „Mokesčių duomenys“.
4. Jei neužpildo: priminimai po 21 ir 45 dienų. Po 60 dienų, jei riba tikrai pasiekta, sustabdomi pinigų pervedimai. Užpildžius formą jie tęsiami savaime.
5. Metams pasibaigus pardavėjas gauna savo pardavimų suvestinę.
6. Administratorius: „Administravimas“ → „Pinigai“ → lentelė (CSV) arba XML failas. Kiekvienas atsisiuntimas įrašomas į žurnalą.

Ribos ir terminai surašyti `src/tax.js` pradžioje.

## Ką dar turi padaryti žmogus

- Užregistruoti įmonę kaip platformos operatorę mokesčių inspekcijoje ir gauti prieigą prie TIES portalo. Programa failą paruošia, bet į inspekcijos sistemą jo nesiunčia.
- Pateikti duomenis iki kitų metų sausio 31 d.
- Patvirtinti, kad banko sąskaitos numerio pranešti nereikia: jį mato tik mokėjimų partneris, ne SKELBORA.
- Patvirtinti, kiek metų saugoti duomenis uždarius paskyrą (dabar 10 metų, `src/retention.js`).

## XML failas

`src/dac7.js` sudaro failą pagal EBPO „DPI XML Schema“ 1.0. Bandomasis failas praėjo patikrą pagal viešą Prancūzijos šios schemos variantą, kuriame šalis pakeista į LT.

**Dar nepatikrinta pagal VMI schemą.** VMI savo DPI-DAC7-LT aprašymą skelbia [XML specifikacijų puslapyje](https://www.vmi.lt/evmi/duomenu-teikiamu-xml-formatu-rinkiniu-specifikacijos) ZIP faile. Prieš pirmą teikimą:

1. Atsisiųskite tą ZIP ir patikrinkite sudarytą failą: `xmllint --noout --schema SCHEMA.xsd skelbora-dac7-2026.xml`.
2. Skirtumus (pvz., pranešimo numerio formą) pataisykite `src/dac7.js`.
3. Gavę inspekcijos atsakymą, administravimo puslapyje pažymėkite „VMI priėmė“ arba „VMI atmetė“. **Nuo to priklauso kiti failai.**

### Papildymai ir pataisymai

Programa įsimena, ką inspekcija jau priėmė, ir pati pasiūlo, ko trūksta:

| Kas nutiko | Failas |
|---|---|
| Atsirado naujas pardavėjas | „XML: nauji“ (DPI401) |
| Pasikeitė pardavėjo duomenys, sumos arba įmonės duomenys | „XML: pataisymas“ (DPI402, OECD2) |
| Pardavėjas ribos nebesiekia, pvz., bankas grąžino pinigus | Tas pats pataisymo failas (OECD3) |

Pateikite po vieną failą ir palaukite atsakymo: atsisiųstas, bet dar nepažymėtas failas pasensta, kai priimamas kitas. Pateiktų failų turinys bazėje užšifruotas.

Failas nesudaromas, kol trūksta bent vieno ribą pasiekusio pardavėjo duomenų arba jis gyvena ne Europos Sąjungoje. Sumos apvalinamos iki sveikų eurų.

## Duomenų apsauga

Vardas, gimimo data, adresas ir mokesčių kodas bazėje užšifruoti raktu `SECRET_KEY`. Pametus raktą, duomenis pardavėjai turėtų pateikti iš naujo. Pardavėjui rodomi tik trys paskutiniai kodo skaitmenys.
