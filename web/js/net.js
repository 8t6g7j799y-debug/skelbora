// Ryšio dingimas: parodoma juosta, o ryšiui grįžus nepavykęs puslapis atsidaro pats.
import { render } from './router.js';
import { state } from './state.js';

const bar = on => {
  document.querySelector('.offline')?.remove();
  if (on)
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<div class="offline" role="status">Nėra interneto ryšio. Kai jis grįš, tęsime patys.</div>',
    );
};
export function watchNet() {
  if (!navigator.onLine) bar(true);
  addEventListener('offline', () => bar(true));
  addEventListener('online', () => {
    bar(false);
    if (state.failed) render(true);
  });
}
