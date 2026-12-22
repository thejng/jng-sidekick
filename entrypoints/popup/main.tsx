import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { load, save, type Settings } from '../../lib/store';
import { isPrivateSite } from '../../lib/text';

function Popup() {
  const [s, setS] = useState<Settings>();
  const [tab, setTab] = useState<{ host: string; windowId: number }>();
  useEffect(() => {
    void load('settings').then(setS);
    void browser.tabs.query({ active: true, currentWindow: true }).then(([t]) => {
      const u = t?.url ? new URL(t.url) : null;
      if (t) setTab({ host: u && /^https?:$/.test(u.protocol) ? u.hostname : '', windowId: t.windowId });
    });
  }, []);
  if (!s || !tab) return null;
  const update = (p: Partial<Settings>) => { const n = { ...s, ...p }; setS(n); void save('settings', n); };
  const siteOn = s.sites[tab.host] ?? !isPrivateSite(tab.host);
  return (
    <main>
      <button className="primary wide" onClick={() => { void browser.sidePanel.open({ windowId: tab.windowId }); window.close(); }}>Open panel</button>
      <Switch label="Floating button" on={s.button} set={(button) => update({ button })} />
      <Switch label="Suggestions" note="Small hints beside the button" on={s.hints} off={!s.button} set={(hints) => update({ hints })} />
      {tab.host && <Switch label="On this site" note={isPrivateSite(tab.host) ? `${tab.host} looks like a bank or payment site, so it starts off` : tab.host} on={siteOn} set={(v) => update({ sites: { ...s.sites, [tab.host]: v } })} />}
    </main>
  );
}
function Switch({ label, note, on, off, set }: { label: string; note?: string; on: boolean; off?: boolean; set: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span>{label}{note && <small>{note}</small>}</span>
      <input type="checkbox" role="switch" checked={on} disabled={off} onChange={(e) => set(e.target.checked)} />
    </label>
  );
}
createRoot(document.getElementById('root')!).render(<Popup />);
