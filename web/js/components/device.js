// Įdiegimas kaip programėlės ir pranešimai šiame įrenginyje.
import { api } from '../api.js';
let prompt = null;
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const canInstall = () => !!prompt && !installed();
export function startDevice() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    prompt = e;
    document.getElementById('install')?.removeAttribute('hidden');
  });
}
export async function install() {
  const p = prompt;
  prompt = null;
  await p?.prompt();
  return (await p?.userChoice)?.outcome === 'accepted';
}
export const pushWorks = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const same = (buf, key) =>
  !!buf &&
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '') === key;
export async function pushState() {
  if (!pushWorks()) return 'none';
  if (Notification.permission === 'denied') return 'denied';
  const [{ on, key }, reg] = await Promise.all([api('GET', '/me/push'), navigator.serviceWorker.getRegistration()]),
    sub = await reg?.pushManager.getSubscription();
  return on && same(sub?.options.applicationServerKey, key) ? 'on' : 'off';
}
export async function pushOn() {
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Error('Leidimo nedavėte. Jį galite pakeisti naršyklės nustatymuose.');
  const { key } = await api('GET', '/me/push'),
    reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !same(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  try {
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  } catch {
    throw new Error('Naršyklei nepavyko prisijungti prie pranešimų tarnybos. Pabandykite vėliau.');
  }
  await api('PUT', '/me/push', sub.toJSON());
}
export async function pushOff() {
  await api('DELETE', '/me/push');
  const reg = await navigator.serviceWorker.getRegistration();
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
}
