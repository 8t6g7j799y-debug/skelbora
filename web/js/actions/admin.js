// Administratoriaus sprendimai.
import { api } from '../api.js';
import { nav, render } from '../router.js';
import { state } from '../state.js';
import { area, ask, toast } from '../ui.js';

export const reasonAsk = (title, ok, run) =>
  ask(title, area('Sprendimo motyvas <small>Matys susiję naudotojai</small>', 'reason', 5, 500), ok, async f => {
    await run(f.reason);
    toast('Sprendimas įrašytas.');
    if (state.path.startsWith('gincas/')) nav('admin');
    else render(true);
  });

export default {
  async 'fb-done'(b) {
    await api('POST', `/admin/feedback/${b.dataset.id}/done`, {});
    render(true);
  },
  'adm-report': b =>
    reasonAsk('Pranešimo sprendimas', 'Patvirtinti', r =>
      api('POST', '/admin/reports/' + b.dataset.id, { upheld: !!b.dataset.up, reason: r }),
    ),
  'adm-appeal': b =>
    reasonAsk('Apeliacijos sprendimas', 'Patvirtinti', r =>
      api('POST', '/admin/appeals/' + b.dataset.id, { accepted: !!b.dataset.up, reason: r }),
    ),
  'adm-order': b =>
    reasonAsk('Ginčo sprendimas', 'Patvirtinti', r =>
      api('POST', `/admin/orders/${b.dataset.id}/resolve`, { winner: b.dataset.win, reason: r }),
    ),
  'adm-user': b =>
    reasonAsk(b.dataset.to === 'active' ? 'Atkurti paskyrą' : 'Apriboti paskyrą', 'Patvirtinti', r =>
      api('POST', `/admin/users/${b.dataset.id}/status`, { status: b.dataset.to, reason: r }),
    ),
  'adm-remove': b =>
    reasonAsk('Pašalinti skelbimą', 'Pašalinti', r => api('POST', `/admin/listings/${b.dataset.id}/remove`, { reason: r })),
  async 'adm-ok'(b) {
    await api('POST', `/admin/listings/${b.dataset.id}/approve`, {});
    render(true);
  },
  async 'adm-seen'() {
    await api('POST', '/admin/photos/seen', { ids: state.view.photos });
    render();
  },
  'adm-photo': b => reasonAsk('Pašalinti nuotrauką', 'Pašalinti', r => api('POST', `/admin/photos/${b.dataset.id}/remove`, { reason: r })),
  'adm-review': b => reasonAsk('Paslėpti atsiliepimą', 'Paslėpti', r => api('POST', `/admin/reviews/${b.dataset.id}/hide`, { reason: r })),
};
