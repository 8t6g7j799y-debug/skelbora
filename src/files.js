import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './uploads');
/** Pokalbių nuotraukos laikomos atskirai: jos niekada nepasiekiamos vieša nuoroda. */
export const PRIVATE_DIR = `${UPLOAD_DIR}-private`;
/** Tikras formatas nustatomas pagal turinį, o ne pagal naršyklės atsiųstą antraštę. */
export function sniff(b) {
  if (!Buffer.isBuffer(b) || b.length < 100) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))) return 'png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}
export async function saveImage(buf, ext, dir = UPLOAD_DIR) {
  await mkdir(dir, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(dir, name), buf, { flag: 'wx' });
  return name;
}
export const removeFiles = (names, dir = UPLOAD_DIR) =>
  Promise.all(names.map(n => unlink(path.join(dir, path.basename(n))).catch(() => {})));
