// Peržiūra prieš paskelbiant: tas pats skelbimo puslapis, tik iš dar neišsaugotos formos.
import { features } from '../api.js';
import { euros } from '../format.js';
import { itemView } from '../pages/listing.js';
import { cleanListing } from '../shared.js';
import { state } from '../state.js';
import { formState } from './listing-form.js';

export async function openPreview(form) {
  const f = formState(form),
    v = state.view,
    fs = await features();
  let priceCents = 0,
    wrong = '';
  try {
    priceCents = euros(f.price ?? '');
    cleanListing({ ...f, priceCents, confirm: true });
  } catch (e) {
    wrong = e.message;
  }
  const cents = (f.price ?? '').trim() ? priceCents : null,
    l = {
      ...f,
      title: f.title.trim() || 'Be pavadinimo',
      description: f.description.trim() || 'Aprašymo dar nėra.',
      city: f.city.trim() || 'Miestas nenurodytas',
      category: f.category || 'kita',
      attrs: Object.fromEntries(Object.entries(f.attrs).filter(([, x]) => x !== '')),
      priceCents: cents,
      multi: f.stock > 1,
      images: v.pics,
      status: 'active',
      hasPhone: !!state.me.phone,
      createdAt: new Date().toISOString(),
    },
    d = document.createElement('dialog');
  d.className = 'peek';
  d.setAttribute('aria-label', 'Skelbimo peržiūra');
  d.innerHTML = `<div class="peekbar"><b>Taip skelbimą matys pirkėjas</b>${wrong ? `<span class="small" role="status">Dar pataisykite: ${wrong.replace(/[<&]/g, '')}</span>` : ''}<div class="row"><button type="button" class="b alt" data-close>Taisyti</button><button type="button" class="b" data-ok>${v.id ? 'Išsaugoti' : 'Paskelbti'}</button></div></div><div class="w stack">${itemView(l, { fs, preview: true })}</div>`;
  d.addEventListener('close', () => d.remove());
  // Mygtukai čia tik parodomi: pirkti ar rašyti sau negalima.
  d.addEventListener(
    'click',
    e => {
      const b = e.target.closest('a, button');
      if (!b || ['prev', 'next'].includes(b.dataset.act)) return;
      e.preventDefault();
      e.stopPropagation();
      if ('close' in b.dataset) d.close();
      if ('ok' in b.dataset) {
        d.close();
        form.requestSubmit(form.querySelector('button.b:not([type=button])'));
      }
    },
    true,
  );
  document.body.append(d);
  d.showModal();
}
