// The shop's own e-mail addresses (owner, Jan 2027): kept in R2, managed under /admin/email. Each address has one job:
// contact = customers, seller = named as seller on new invoices, partner = partner programme, none = kept on file.
import { cached, getJSON, putJSON, remember } from './store.js';

export const MAILS_KEY = 'config/mails.json';
export const USES = ['contact', 'seller', 'partner', 'none'];
export const DEFAULT_MAILS = [
  { id: 'admin', address: 'admin@rubiy.de', use: 'contact' },
  { id: 'seller', address: 'seller@rubiy.de', use: 'seller' },
  { id: 'partner', address: 'partner@rubiy.de', use: 'partner' },
];
const ADDRESS = /^[^@\s<>"'(),;:]+@[^@\s<>"'(),;:]+\.[a-z]{2,}$/;

export const loadMails = async (env) => (await cached(env.DATA, MAILS_KEY))?.list ?? DEFAULT_MAILS;
export const mailFor = (list, use) => list.find((m) => m.use === use)?.address || '';

// The addresses go to the rest of the shop through env, next to the other settings it already reads there.
export async function withMails(env) {
  const list = await loadMails(env).catch(() => DEFAULT_MAILS);
  return { ...env, CONTACT_EMAIL: mailFor(list, 'contact') || env.CONTACT_EMAIL, SELLER_EMAIL: mailFor(list, 'seller'), PARTNER_EMAIL: mailFor(list, 'partner') };
}

// Returns '' when saved, else why not: invalid | dup | gone.
export async function changeMails(env, action, { id = '', address = '', use = 'none' }) {
  const list = ((await getJSON(env.DATA, MAILS_KEY))?.list ?? DEFAULT_MAILS).map((m) => ({ ...m }));
  const i = action === 'add' ? -1 : list.findIndex((m) => m.id === id);
  if (action !== 'add' && i < 0) return 'gone';
  if (action === 'delete') list.splice(i, 1);
  else if (action === 'add' || action === 'save') {
    const a = String(address).trim().toLowerCase();
    if (a.length > 120 || !ADDRESS.test(a) || !USES.includes(use)) return 'invalid';
    if (list.some((m, j) => j !== i && m.address === a)) return 'dup';
    if (use !== 'none') for (const m of list) if (m.use === use) m.use = 'none'; // one address per job
    if (i < 0) list.push({ id: crypto.randomUUID().slice(0, 8), address: a, use });
    else list[i] = { id, address: a, use };
  } else return 'invalid';
  const doc = { list, updated: new Date().toISOString() };
  await putJSON(env.DATA, MAILS_KEY, doc);
  remember(MAILS_KEY, doc);
  return '';
}
