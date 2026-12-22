import type { Mode, SavedAnswer } from './fields';

export type Settings = {
  button: boolean; hints: boolean;
  sites: Record<string, boolean>;                       // what you chose for a site; private sites start off
  pos: { side: 'left' | 'right'; y: number };
  dismissed: Record<string, Record<string, number>>;    // site -> hint type -> times closed
};
export type Snippet = { trigger: string; text: string; mode?: Mode };
export type Reminder = { id: string; text: string; at: number; url?: string };
export type Later = { id: string; url: string; title: string; note: string; savedAt: number };
export type Data = { profile: Record<string, string>; answers: SavedAnswer[]; snippets: Snippet[]; reminders: Reminder[]; later: Later[]; mode: Mode; settings: Settings };

export const DEFAULTS: Data = {
  profile: {}, answers: [], snippets: [], reminders: [], later: [], mode: 'founder',
  settings: { button: true, hints: true, sites: {}, pos: { side: 'right', y: 0.6 }, dismissed: {} },
};

export async function load<K extends keyof Data>(key: K): Promise<Data[K]> {
  const v = (await browser.storage.local.get(key))[key] as Data[K] | undefined;
  if (key === 'settings') return { ...DEFAULTS.settings, ...(v as object) } as Data[K];
  return v ?? structuredClone(DEFAULTS[key]);
}
export const save = <K extends keyof Data>(key: K, value: Data[K]) => browser.storage.local.set({ [key]: value });

export async function addReminder(text: string, at: number, page?: { id: string; url: string }) {
  const r: Reminder = { id: page?.id ?? crypto.randomUUID(), text, at, url: page?.url };
  await save('reminders', [...(await load('reminders')).filter((x) => x.id !== r.id), r]);
  await browser.alarms.create(`r:${r.id}`, { when: at });
}
export async function removeReminder(id: string) {
  await browser.alarms.clear(`r:${id}`);
  await save('reminders', (await load('reminders')).filter((r) => r.id !== id));
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
/** Reads a backup file, keeping only what has the right shape. Reminders and switches are not part of a backup. */
export function parseBackup(json: string): Pick<Data, 'profile' | 'answers' | 'snippets' | 'later'> {
  const d: unknown = JSON.parse(json);
  if (!isObj(d) || !(isObj(d.profile) || Array.isArray(d.answers) || Array.isArray(d.snippets))) throw new Error('This is not a Sidekick backup file.');
  const rows = (v: unknown, a: string, b: string) => (Array.isArray(v) ? v : []).filter((r) => isObj(r) && typeof r[a] === 'string' && typeof r[b] === 'string');
  const mode = (r: { mode?: unknown }) => (r.mode === 'founder' || r.mode === 'developer' ? { mode: r.mode as Mode } : {});
  return {
    profile: Object.fromEntries(Object.entries(isObj(d.profile) ? d.profile : {}).filter((e): e is [string, string] => typeof e[1] === 'string')),
    answers: rows(d.answers, 'q', 'a').map((r) => ({ q: r.q, a: r.a, ...mode(r) })),
    snippets: rows(d.snippets, 'trigger', 'text').map((r) => ({ trigger: r.trigger.replace(/\W/g, '').toLowerCase(), text: r.text, ...mode(r) })).filter((r) => r.trigger),
    later: rows(d.later, 'url', 'title').filter((r) => /^https?:\/\//i.test(r.url)).map((r) => ({ id: crypto.randomUUID(), url: r.url, title: r.title, note: String(r.note ?? ''), savedAt: Number(r.savedAt) || Date.now() })),
  };
}
