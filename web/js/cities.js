// Lietuvos miestai ir miesteliai su koordinatėmis: atstumui tarp pirkėjo ir prekės.
// Koordinatės: GeoNames (geonames.org), licencija CC BY 4.0; keli miesteliai papildyti rankomis.
import { fold } from './shared.js';
const DATA = `Akmenė 56.25 22.75
Alytus 54.40 24.04
Anykščiai 55.53 25.10
Ariogala 55.26 23.48
Baisogala 55.64 23.73
Baltoji Vokė 54.60 25.19
Birštonas 54.61 24.03
Biržai 56.20 24.75
Daugai 54.37 24.33
Domeikava 54.97 23.92
Druskininkai 54.02 23.99
Dūkštas 55.53 26.32
Dusetos 55.75 25.85
Eišiškės 54.17 25.00
Elektrėnai 54.79 24.66
Ežerėlis 54.88 23.60
Gargždai 55.71 21.39
Garliava 54.82 23.87
Gelgaudiškis 55.08 22.98
Grigiškės 54.68 25.08
Ignalina 55.34 26.16
Jieznas 54.60 24.18
Jonava 55.08 24.28
Joniškėlis 56.03 24.17
Joniškis 56.24 23.62
Juodkrantė 55.54 21.12
Juodupė 56.09 25.61
Jurbarkas 55.08 22.76
Kaišiadorys 54.87 24.47
Kalvarija 54.42 23.22
Karmėlava 54.97 24.06
Kaunas 54.90 23.91
Kavarskas 55.43 24.92
Kazlų Rūda 54.75 23.49
Kėdainiai 55.29 23.97
Kelmė 55.63 22.93
Kybartai 54.64 22.76
Klaipėda 55.71 21.14
Krekenava 55.55 24.10
Kretinga 55.89 21.24
Kudirkos Naumiestis 54.77 22.86
Kulautuva 54.94 23.64
Kupiškis 55.84 24.98
Kuršėnai 56.00 22.94
Lazdijai 54.23 23.51
Leipalingis 54.09 23.86
Lentvaris 54.64 25.05
Linkuva 56.09 23.97
Marijampolė 54.56 23.35
Mastaičiai 54.82 23.84
Matuizos 54.28 24.68
Mažeikiai 56.32 22.33
Molėtai 55.22 25.42
Naujoji Akmenė 56.32 22.90
Nemenčinė 54.85 25.47
Nemėžis 54.64 25.35
Neringa 55.37 21.06
Nida 55.31 21.00
Obeliai 55.94 25.80
Pabradė 54.98 25.76
Pagėgiai 55.14 21.91
Pakruojis 55.98 23.86
Palanga 55.92 21.07
Pandėlys 56.02 25.22
Panevėžys 55.73 24.36
Papilė 56.15 22.80
Pasvalys 56.06 24.40
Pervalka 55.41 21.10
Pilviškiai 54.72 23.22
Plateliai 56.05 21.82
Plungė 55.91 21.84
Priekulė 55.55 21.32
Prienai 54.64 23.95
Radviliškis 55.82 23.53
Ramygala 55.51 24.30
Ramučiai 54.95 24.03
Raseiniai 55.38 23.12
Raudondvaris 54.94 23.77
Rietavas 55.73 21.92
Rokiškis 55.96 25.59
Rudamina 54.59 25.35
Rūdiškės 54.52 24.83
Rusnė 55.30 21.37
Salantai 56.06 21.57
Seda 56.17 22.09
Senoji Varėna 54.25 24.55
Simnas 54.38 23.65
Skaidiškės 54.61 25.40
Skaudvilė 55.41 22.58
Skuodas 56.27 21.53
Smalininkai 55.07 22.59
Subačius 55.77 24.75
Šakiai 54.95 23.05
Šalčininkai 54.31 25.39
Šeduva 55.75 23.76
Šiauliai 55.93 23.32
Šilalė 55.49 22.19
Šilutė 55.35 21.48
Širvintos 55.04 24.95
Švenčionėliai 55.16 26.00
Švenčionys 55.13 26.16
Šventoji 56.03 21.08
Tauragė 55.25 22.29
Telšiai 55.98 22.25
Tytuvėnai 55.60 23.20
Trakai 54.64 24.93
Troškūnai 55.59 24.86
Ukmergė 55.25 24.75
Utena 55.50 25.60
Užventis 55.78 22.65
Vabalninkas 55.98 24.75
Varėna 54.22 24.58
Veisiejai 54.10 23.70
Venta 56.19 22.70
Viečiūnai 54.05 24.05
Viekšniai 56.24 22.52
Vievis 54.77 24.81
Vilkaviškis 54.65 23.03
Vilkija 55.05 23.59
Vilnius 54.69 25.28
Virbalis 54.63 22.82
Visaginas 55.60 26.44
Zarasai 55.73 26.25
Žagarė 56.36 23.25
Žemaičių Naumiestis 55.36 21.70
Žiežmariai 54.81 24.44`;
/** Raktas – pavadinimas mažosiomis be lietuviškų ženklų. */
export const PLACES = new Map(
  DATA.split('\n').map(s => {
    const [, name, lat, lng] = s.match(/^(.+) ([\d.]+) ([\d.]+)$/);
    return [fold(name), { name, lat: Number(lat), lng: Number(lng) }];
  }),
);
const END = /(iuose|iaus|uose|iuje|iai|aus|ius|oje|eje|yje|uje|iu|io|is|ys|as|us|es|os|ai|e|a|o|u|i)$/,
  stem = s => s.replace(END, ''),
  STEMS = new Map();
for (const k of PLACES.keys()) if (!k.includes(' ')) STEMS.set(stem(k), STEMS.has(stem(k)) ? null : k); // dviprasmiškų nespėliojame
/** „Kauno r.“, „Vilnius, Žirmūnai“, „Šiauliuose“ → miesto raktas arba ''. Kaimai, kurių sąraše nėra, lieka be atstumo. */
export function placeOf(text) {
  const clean = fold(text ?? '')
    .split(/[,;(/]/)[0]
    .replace(/\s+/g, ' ')
    .trim();
  if (PLACES.has(clean)) return clean;
  const w = clean.split(' ').filter(x => x && !/^(r|raj|rajonas|rajone|sav|savivaldybe|m|mst|miestas|mieste|apskritis)\.?$/.test(x));
  if (PLACES.has(w.join(' '))) return w.join(' ');
  return (w.length === 1 && w[0].length > 3 && STEMS.get(stem(w[0]))) || '';
}
/** Atstumas tiesia linija, km. */
export function kmBetween(a, b) {
  const x = PLACES.get(a),
    y = PLACES.get(b);
  if (!x || !y) return null;
  const r = Math.PI / 180,
    h = Math.sin(((y.lat - x.lat) * r) / 2) ** 2 + Math.cos(x.lat * r) * Math.cos(y.lat * r) * Math.sin(((y.lng - x.lng) * r) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
}
export const RADII = [10, 25, 50, 100];
/** Miestai nuo artimiausio; radius – ne toliau kaip tiek km. */
export const placesNear = (key, radius = Infinity) =>
  [...PLACES.keys()]
    .map(k => [k, kmBetween(key, k)])
    .filter(([, d]) => d !== null && d <= radius)
    .sort((a, b) => a[1] - b[1])
    .map(([k]) => k);
