# Kurjeris: „Omniva“

Jungtis `src/providers/omniva.js` parašyta pagal viešą [OMX API aprašymą](https://www.omniva.ee/wp-content/uploads/sites/7/2025/08/OMX-API-Manual-for-Customers_nov.pdf). Bandyta tik su netikru serveriu (`test/omniva.test.js`), su tikra „Omniva“ aplinka – dar ne.

## Kas veikia

- Paštomatų sąrašas, siuntos kūrimas, PDF etiketė, grąžinimo siunta.
- Įvykių srautas kas 5 minutes: išsiųsta, įteikta, grįžta siuntėjui.
- Siuntimas tik į paštomatus Lietuvoje. Kurjeris į namus nesiūlomas: jam reikėtų atskirų gatvės, miesto ir pašto kodo laukų.

## Svarbu tariantis dėl sutarties

- **Siuntos rūšis.** Siuntose iš žmogaus žmogui (client-to-client) „Omniva“ mokestį visada ima iš gavėjo. Mūsų pirkėjas siuntimą sumoka svetainėje, todėl naudojama verslo siunta (business-to-client), o sąskaitą gauna platforma. Paklauskite, ar sutartis leidžia siuntėjais nurodyti privačius pardavėjus ir ar jie gali siuntą palikti paštomate.
- **Kainos ir dydžiai.** Pirkėjui rodomos kainos įrašomos į `OMNIVA_PRICES`. Dydžių ribas suderinkite su `PARCELS` (`web/js/shared.js`).
- **Atsakomybė.** Kiek atlyginama už dingusią siuntą ir per kiek dienų reikia pateikti pretenziją.
- **Įvykių kodai.** Oficialiame aprašyme sąrašo nėra, naudojami kodai surinkti iš viešų atviro kodo jungčių. Paprašykite pilno sąrašo ir palyginkite su `MOVING`, `DONE` ir `BACK`.

## Įjungimas

1. Bandomojoje svetainėje (`APP_ENV=staging`): `COURIER=omniva`, `OMNIVA_TEST=on`, `OMNIVA_USER`, `OMNIVA_PASSWORD`, `OMNIVA_AGENT_ID`, `OMNIVA_PRICES`.
2. Nupirkite prekę, sukurkite siuntą, atsidarykite etiketę, patikrinkite, ar siunta matoma „Omniva“ savitarnoje.
3. Tikroje svetainėje `OMNIVA_TEST` palikite tuščią ir išsiųskite vieną tikrą siuntą tarp dviejų paštomatų, tada ją grąžinkite.

## Dingusi arba sugadinta siunta

| Kas nutiko | Ką daro programa | Kas padengia |
|---|---|---|
| Pirkėjas negavo per 7 dienas | Pinigai sustabdomi, sprendžia administratorius | „Atlyginti abiem“ – platforma, „Pirkėjo naudai“ – pardavėjas |
| Siunta sugadinta kelyje | Tas pats | Tas pats |
| Siunta neatsiimta | Pardavėjas patvirtina, kad ją atsiėmė, pirkėjui grąžinama visa suma | Siuntimo kainą – platforma |
| Dingusi siunta atsirado | Užsakymas tęsiasi, pirkėjas turi 2 dienas patikrinti | Niekas |

Platformos nuostoliai matomi „Administravimas“ → „Darbai“ → „Pretenzijos kurjeriui“. Ten pažymima, kad pretenzija pateikta, atmesta arba kiek kurjeris atlygino, ir gauta suma patenka į išrašą buhalteriui. Per 5 dienas nepateikus pretenzijos, administratoriai įspėjami. Tvarką turi patvirtinti savininkas ir teisininkas.
