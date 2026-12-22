import { findDates, showDate } from '../lib/dates';
import { inMode, profileFor, suggest, type FieldInfo } from '../lib/fields';
import { load, save, type Settings } from '../lib/store';

export default defineBackground(() => {
  // Web pages' content scripts must never be able to read the saved info directly.
  void browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

  // Each open panel keeps a connection, so we know which windows have one.
  const panels = new Map<number, ReturnType<typeof browser.runtime.connect>>();
  browser.runtime.onConnect.addListener((port) => {
    const id = Number(port.name.split(':')[1]);
    if (!port.name.startsWith('panel:') || port.sender?.tab) return;
    panels.set(id, port);
    port.onDisconnect.addListener(() => { if (panels.get(id) === port) panels.delete(id); });
  });

  // sidePanel.open() only works straight after a click, so nothing may be awaited before it.
  const open = (windowId: number, intent?: string) => {
    if (intent) void browser.storage.session.set({ intent });
    const port = panels.get(windowId);
    if (port) { if (intent) port.postMessage({ t: 'intent' }); return; }
    browser.sidePanel.open({ windowId }).catch((e) => console.warn('Sidekick panel:', e));
  };
  const toggle = (windowId: number) => {
    const port = panels.get(windowId);
    if (port) port.postMessage({ t: 'close' }); else open(windowId);
  };
  browser.commands.onCommand.addListener((c, tab) => { if (c === 'toggle-panel' && tab) toggle(tab.windowId); });

  const patch = async (fn: (s: Settings) => void) => { const s = await load('settings'); fn(s); await save('settings', s); };

  browser.runtime.onMessage.addListener((m, sender, reply) => {
    if (sender.id !== browser.runtime.id || !sender.tab) return;
    const win = sender.tab.windowId;
    const host = new URL(sender.tab.url ?? 'http://unknown').hostname;
    const answer = (p: Promise<unknown>) => { p.then(reply, () => reply(null)); return true; };
    switch (m.t) {
      case 'toggle': toggle(win); return;
      case 'intent': open(win, m.intent); return;
      case 'settings': return answer(load('settings'));
      case 'pos': void patch((s) => { s.pos = m.pos; }); return;
      case 'dismiss': void patch((s) => { (s.dismissed[host] ??= {})[m.kind] = (s.dismissed[host][m.kind] ?? 0) + 1; }); return;
      case 'offer': return answer((async () => {
        const [profile, answers, mode] = await Promise.all([load('profile'), load('answers'), load('mode')]);
        return (m.fields as FieldInfo[]).flatMap((f) => {
          const s = f.value ? null : suggest(f, profileFor(profile, mode), inMode(answers, mode));
          return s ? [{ label: f.label, name: f.label || f.placeholder || f.name, value: s.value }] : [];
        });
      })());
      case 'date': {
        const d = findDates(m.text, new Date(), 3).find((x) => !m.needTime || x.hasTime);
        reply(d ? showDate(d.start, d.hasTime) : null);
        return;
      }
      case 'snippet': return answer(Promise.all([load('snippets'), load('mode')]).then(([l, mode]) => inMode(l, mode).find((s) => s.trigger === m.trigger)?.text ?? null));
    }
  });

  browser.storage.onChanged.addListener(async (c, area) => {
    if (area !== 'local' || !c.settings) return;
    const s = await load('settings');
    for (const t of await browser.tabs.query({})) if (t.id) browser.tabs.sendMessage(t.id, { t: 'settings', s }).catch(() => {});
  });

  browser.alarms.onAlarm.addListener(async (a) => {
    if (!a.name.startsWith('r:')) return;
    const id = a.name.slice(2);
    const list = await load('reminders');
    const r = list.find((x) => x.id === id);
    if (!r) return;
    if (r.url) await browser.storage.session.set({ [`open:${id}`]: r.url });
    await browser.notifications.create(id, { type: 'basic', iconUrl: browser.runtime.getURL('/icon/128.png'), title: r.url ? 'You saved this for later. Click to open it.' : 'Reminder', message: r.text, requireInteraction: true });
    await save('reminders', list.filter((x) => x.id !== id));
  });
  browser.notifications.onClicked.addListener(async (id) => {
    const key = `open:${id}`;
    const url = (await browser.storage.session.get(key))[key] as string | undefined;
    await browser.notifications.clear(id);
    if (url) await browser.tabs.create({ url });
  });
  // Alarms can be lost when Chrome restarts. Anything overdue goes off straight away.
  const restore = async () => {
    for (const r of await load('reminders')) if (!(await browser.alarms.get(`r:${r.id}`))) await browser.alarms.create(`r:${r.id}`, { when: Math.max(r.at, Date.now() + 1000) });
  };
  browser.runtime.onStartup.addListener(restore);
  browser.runtime.onInstalled.addListener(restore);
});
