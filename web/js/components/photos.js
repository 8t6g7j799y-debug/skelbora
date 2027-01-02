// Nuotraukų paruošimas prieš įkeliant.

/** Sumažina nuotrauką telefone. Kartu dingsta ir joje įrašyta vietos (GPS) informacija. */
export async function shrink(file, max = 1600) {
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error(`Nepavyko atidaryti „${file.name}“. Tinka JPEG, PNG ir WebP.`);
  }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)),
    c = Object.assign(document.createElement('canvas'), {
      width: Math.max(1, Math.round(bmp.width * k)),
      height: Math.max(1, Math.round(bmp.height * k)),
    });
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Nepavyko apdoroti nuotraukos.'))), 'image/jpeg', 0.85));
}
