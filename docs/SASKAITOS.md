# Sąskaitos faktūros

Išjungta, kol `.env` faile neįrašyta `INVOICE_SERIES`. Prieš įjungiant viską turi patvirtinti buhalteris.

## Kaip veikia

- Sąskaita išrašoma pirkėjui už pirkėjo apsaugą, kai užsakymas užbaigtas ir mokestis nebesikeičia. Atšauktiems ir grąžintiems pirkimams sąskaitos nėra.
- Prekės kaina neįtraukiama: prekę parduoda pardavėjas, ne platforma.
- Bankui vėliau grąžinus pinigus pirkėjui, išrašoma kreditinė sąskaita (serija su raide K gale).
- Numeriai eina iš eilės be tarpų. Išrašytos sąskaitos pakeisti ar ištrinti neleidžia pati duomenų bazė.
- Pirkėjas sąskaitą mato užsakyme ir gali išsaugoti kaip PDF. Administratorius atsisiunčia mėnesio sąrašą (CSV).

| Nustatymas | Reikšmė |
|---|---|
| `INVOICE_SERIES` | Serija, pvz., `SKB` |
| `VAT_RATE` | PVM procentais. `0`, jei įmonė ne PVM mokėtoja |
| `INVOICE_SHIPPING` | `on`, jei siuntimą parduoda platforma savo vardu |

## Klausimai buhalteriui

1. Ar siuntimas yra platformos paslauga, ar tik tarpininkavimas?
2. Ar sąskaitą reikia išrašyti apmokėjimo dieną, o ne užbaigus užsakymą? Mokestis gaunamas anksčiau.
3. Ar privačiam pirkėjui pakanka vardo, ar reikia ir adreso?
4. Ar pakanka kreditinės sąskaitos su atskira serija?
5. Kiek metų sąskaitas saugoti ir ar reikia jas teikti į i.SAF?
