// Užklausos serveriui.
import { DEMO, state } from './state.js';

export const features = async () => (state.feat ??= await api('GET', '/features'));

export async function api(method, url, body, raw) {
  if (DEMO) return DEMO.call(method, url, body);
  let r;
  try {
    r = await fetch('/api' + url, {
      method,
      headers: { 'x-skelbora': '1', ...(body && { 'content-type': raw ? body.type : 'application/json' }) },
      body: body && (raw ? body : JSON.stringify(body)),
    });
  } catch {
    throw new Error('Nepavyko pasiekti serverio. Patikrinkite interneto ryšį.');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Object.assign(new Error(data.error || 'Įvyko klaida.'), { status: r.status, needCode: data.needCode, suspended: data.suspended });
  return data;
}

export const refreshMe = async () => {
  const r = await api('GET', '/me');
  state.me = r.user;
  state.unread = r.unread ?? { notifications: 0, messages: 0 };
};
