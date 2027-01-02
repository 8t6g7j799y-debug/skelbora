// Paieška, žinutės ir bandytojų pastabos.
import { api } from '../api.js';
import { filterParams } from '../components/filters.js';
import { rememberWords } from '../components/recent.js';
import { chatDraft, reloadChat } from '../pages/messages.js';
import { nav } from '../router.js';
import { DEMO, state } from '../state.js';
import { toast } from '../ui.js';

export default {
  async feedback(f, el) {
    const device = `${innerWidth}×${innerHeight}`;
    if (DEMO) {
      const t = `SKELBOROS pastaba${f.task ? ` (${f.task})` : ''}: ${f.body} [ekranas ${device}]`;
      try {
        await navigator.clipboard.writeText(t);
        toast('Nukopijuota.');
        el.reset();
      } catch {
        throw new Error('Nepavyko nukopijuoti. Pažymėkite tekstą ir nukopijuokite patys.');
      }
      return;
    }
    await api('POST', '/feedback', { ...f, device, page: state.path });
    el.reset();
    toast('Ačiū, pastabą gavome.');
  },
  async support(f, el) {
    await api('POST', '/support', f);
    el.reset();
    toast('Gavome jūsų klausimą. Atsakysime el. paštu.');
  },
  shops(f) {
    const sp = new URLSearchParams(Object.entries(f).filter(([, v]) => v.trim()));
    nav('imones' + (sp.size ? '?' + sp : ''));
  },
  search(f) {
    const sp = filterParams(f);
    if (sp.get('q')) rememberWords(sp.get('q'));
    nav('paieska' + (sp.size ? '?' + sp : ''));
  },
  chats: f => nav('zinutes' + (f.q.trim() ? '?q=' + encodeURIComponent(f.q.trim()) : '')),
  async message(f, el) {
    await api('POST', `/conversations/${state.view.id}/messages`, f);
    chatDraft(state.view.id, '');
    el.reset();
    await reloadChat();
    el.text.focus();
  },
};
