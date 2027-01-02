// Sumažintos nuotraukos sąrašams. Jei „sharp“ šiame kompiuteryje neveikia, rodomos pilno dydžio nuotraukos.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { q } from './db.js';
import { HttpError } from './lib.js';
import { UPLOAD_DIR, saveImage, removeFiles } from './files.js';
const sharp = await import('sharp').then(
  m => m.default,
  () => null,
);
if (!sharp) console.warn('Nuotraukų mažinimas neveikia: nėra „sharp“. Sąrašuose bus rodomos pilno dydžio nuotraukos.');
/** Nuotraukos „piršto atspaudas“: 64 bitai, kurie beveik nesikeičia ją sumažinus ar perspaudus. */
async function hashOf(buf) {
  const px = await sharp(buf).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += px[y * 9 + x] < px[y * 9 + x + 1] ? '1' : '0';
  const ones = bits.replaceAll('0', '').length;
  return ones < 8 || ones > 56 ? null : bits; // beveik vienspalvės nuotraukos visos panašios
}
/** Išsaugoma tik pati nuotrauka: be vietos koordinačių, telefono modelio ir bet ko, kas pridėta prie failo. */
export async function cleanImage(buf, ext) {
  if (!sharp) return { buf, ext };
  try {
    const out = await sharp(buf, { limitInputPixels: 50e6 })
      .rotate()
      .flatten({ background: '#ffffff' })
      .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    return { buf: out, ext: 'jpg' };
  } catch {
    throw new HttpError(400, 'Nuotraukos perskaityti nepavyko. Pabandykite kitą.');
  }
}
/** Profilio nuotrauka: kvadratas aplink ryškiausią vietą, dažniausiai veidą. */
export async function squareImage(buf, ext) {
  const pic = await cleanImage(buf, ext);
  if (!sharp) return pic;
  return {
    buf: await sharp(pic.buf).resize(320, 320, { fit: 'cover', position: 'attention' }).jpeg({ quality: 85 }).toBuffer(),
    ext: 'jpg',
  };
}
/** thumb: failo vardas, '' jei nuotraukos perskaityti nepavyko, arba null, jei mažinti nėra kuo. */
export async function makeThumb(buf) {
  if (!sharp) return { thumb: null, phash: null };
  let small;
  try {
    small = await sharp(buf, { limitInputPixels: 50e6 })
      .rotate()
      .resize(560, 560, { fit: 'outside', withoutEnlargement: true })
      .webp({ quality: 72 })
      .toBuffer();
  } catch {
    return { thumb: '', phash: null };
  }
  return { thumb: await saveImage(small, 'webp'), phash: await hashOf(small) };
}
/** Sumažina nuotraukas, įkeltas dar prieš atsirandant šiai galimybei. */
export async function makeMissingThumbs() {
  if (!sharp) return;
  for (;;) {
    const { rows } = await q('SELECT id, file FROM listing_images WHERE thumb IS NULL ORDER BY created_at LIMIT 50');
    if (!rows.length) return;
    for (const x of rows) {
      const buf = await readFile(path.join(UPLOAD_DIR, path.basename(x.file))).catch(() => null),
        { thumb, phash } = buf ? await makeThumb(buf) : { thumb: '', phash: null };
      const { rowCount } = await q('UPDATE listing_images SET thumb=$2, phash=$3 WHERE id=$1 AND thumb IS NULL', [x.id, thumb, phash]);
      if (!rowCount && thumb) await removeFiles([thumb]); // nuotrauka tuo metu pašalinta
    }
  }
}
