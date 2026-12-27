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
/** Grąžina failo vardą, '' jei nuotraukos perskaityti nepavyko, arba null, jei mažinti nėra kuo. */
export async function makeThumb(buf) {
  if (!sharp) return null;
  let small;
  try {
    small = await sharp(buf, { limitInputPixels: 50e6 })
      .rotate()
      .resize(560, 560, { fit: 'outside', withoutEnlargement: true })
      .webp({ quality: 72 })
      .toBuffer();
  } catch {
    return '';
  }
  return saveImage(small, 'webp');
}
/** Sumažina nuotraukas, įkeltas dar prieš atsirandant šiai galimybei. */
export async function makeMissingThumbs() {
  if (!sharp) return;
  for (;;) {
    const { rows } = await q('SELECT id, file FROM listing_images WHERE thumb IS NULL ORDER BY created_at LIMIT 50');
    if (!rows.length) return;
    for (const x of rows) {
      const buf = await readFile(path.join(UPLOAD_DIR, path.basename(x.file))).catch(() => null),
        thumb = buf ? await makeThumb(buf) : '';
      const { rowCount } = await q('UPDATE listing_images SET thumb=$2 WHERE id=$1 AND thumb IS NULL', [x.id, thumb]);
      if (!rowCount && thumb) await removeFiles([thumb]); // nuotrauka tuo metu pašalinta
    }
  }
}
