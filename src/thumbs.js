// Sumažintos nuotraukos sąrašams. Jei „sharp“ šiame kompiuteryje neveikia, rodomos pilno dydžio nuotraukos.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { q } from './db.js';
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
