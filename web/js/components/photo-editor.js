// Nuotraukos pasukimas ir apkirpimas telefone ar kompiuteryje, prieš įkeliant.
import { icon } from '../art.js';

const SHAPES = { orig: ['Visa', null], square: ['Kvadratas', 1], tall: ['Stačia', 4 / 5], wide: ['Gulsčia', 4 / 3] },
  MAX = 1600;
/** photo – Blob arba jau įkeltos nuotraukos adresas. Grąžina pakeistą nuotrauką (Blob) arba null, jei žmogus persigalvojo. */
export async function editPhoto(photo) {
  const src = await createImageBitmap(typeof photo === 'string' ? await (await fetch(photo)).blob() : photo);
  return new Promise(done => {
    const d = document.createElement('dialog');
    d.className = 'editor';
    d.innerHTML = `<form class="stack"><h2 tabindex="-1" autofocus>Nuotrauka</h2><canvas tabindex="0" role="img" aria-label="Nuotrauka. Rodyklėmis perstumkite, kuri dalis matoma"></canvas>
      <div class="row even"><button type="button" class="b alt" data-turn>${icon('turn')}Pasukti</button></div>
      <div class="picks" role="group" aria-label="Forma">${Object.entries(SHAPES)
        .map(([k, [t]], i) => `<label><input type="radio" name="shape" value="${k}"${i ? '' : ' checked'}><span>${t}</span></label>`)
        .join('')}</div>
      <label>Priartinti<input type="range" name="zoom" min="1" max="4" step="0.01" value="1"></label><p class="small mute">Priartinę nuotrauką pastumkite pirštu.</p>
      <div class="row go"><button class="b">Išsaugoti</button><button type="button" class="b alt" data-close>Atšaukti</button></div></form>`;
    document.body.append(d);
    const view = d.querySelector('canvas'),
      form = d.querySelector('form'),
      v = { turn: 0, x: 0.5, y: 0.5 }; // x, y – matomos dalies centras, 0…1
    let out = null;
    /** Matoma dalis pasuktos nuotraukos taškais. */
    const frame = () => {
      const side = v.turn % 2,
        w = side ? src.height : src.width,
        h = side ? src.width : src.height,
        ratio = SHAPES[form.shape.value][1] ?? w / h,
        zoom = Number(form.zoom.value),
        fw = Math.min(w, h * ratio) / zoom,
        fh = fw / ratio;
      v.x = Math.min(1 - fw / w / 2, Math.max(fw / w / 2, v.x));
      v.y = Math.min(1 - fh / h / 2, Math.max(fh / h / 2, v.y));
      return { w, h, fw, fh, left: v.x * w - fw / 2, top: v.y * h - fh / 2 };
    };
    const draw = (c, max) => {
      const f = frame(),
        k = Math.min(1, max / Math.max(f.fw, f.fh)),
        x = c.getContext('2d');
      c.width = Math.max(1, Math.round(f.fw * k));
      c.height = Math.max(1, Math.round(f.fh * k));
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      x.scale(c.width / f.fw, c.height / f.fh);
      x.translate(f.w / 2 - f.left, f.h / 2 - f.top);
      x.rotate((v.turn * Math.PI) / 2);
      x.drawImage(src, -src.width / 2, -src.height / 2);
      return f;
    };
    const show = () => draw(view, 900);
    const shift = (dx, dy) => {
      const f = frame();
      v.x -= (dx * f.fw) / f.w;
      v.y -= (dy * f.fh) / f.h;
      show();
    };
    let at = null;
    view.addEventListener('pointerdown', e => {
      at = [e.clientX, e.clientY];
      view.setPointerCapture(e.pointerId);
    });
    view.addEventListener('pointermove', e => {
      if (!at) return;
      const r = view.getBoundingClientRect();
      shift((e.clientX - at[0]) / r.width, (e.clientY - at[1]) / r.height);
      at = [e.clientX, e.clientY];
    });
    for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, () => (at = null));
    view.addEventListener('keydown', e => {
      const by = { ArrowLeft: [0.05, 0], ArrowRight: [-0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
      if (!by) return;
      e.preventDefault();
      shift(...by);
    });
    form.addEventListener('input', show);
    d.querySelector('[data-turn]').onclick = () => {
      v.turn = (v.turn + 1) % 4;
      [v.x, v.y] = [1 - v.y, v.x];
      show();
    };
    d.querySelector('[data-close]').onclick = () => d.close();
    form.onsubmit = e => {
      e.preventDefault();
      const c = document.createElement('canvas');
      draw(c, MAX);
      c.toBlob(
        b => {
          out = b;
          d.close();
        },
        'image/jpeg',
        0.88,
      );
    };
    d.addEventListener('close', () => {
      d.remove();
      src.close();
      done(out);
    });
    d.showModal();
    show();
  });
}
