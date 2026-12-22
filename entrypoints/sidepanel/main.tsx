import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { aiState, downloadAi, run, TASKS, type AiState, type Task } from '../../lib/ai';
import { avatar } from '../../lib/avatar';
import { calculate, currencyQuery, fmt, numbersIn, type Answer } from '../../lib/calc';
import { calendarUrl, findDates, meetingLink, parseReminder, showDate } from '../../lib/dates';
import { bestAnswer, inMode, matchField, norm, PROFILE_FIELDS, profileFor, suggest, type FieldInfo, type Mode } from '../../lib/fields';
import type { PageInfo } from '../../lib/page';
import { addReminder, load, parseBackup, removeReminder, save, type Data } from '../../lib/store';
import { quickSummary } from '../../lib/text';

type Tab = 'page' | 'dates' | 'form' | 'later' | 'me';
const TABS: [Tab, string][] = [['page', 'Page'], ['dates', 'Dates'], ['form', 'Form'], ['later', 'Later'], ['me', 'My info']];

const activeTab = async () => (await browser.tabs.query({ active: true, currentWindow: true }))[0];
const getPage = async (): Promise<PageInfo | null> => {
  const t = await activeTab();
  return t?.id ? browser.tabs.sendMessage(t.id, { t: 'page' }, { frameId: 0 }).catch(() => null) : null;
};
const openTab = (url: string) => void browser.tabs.create({ url });

function useStored<K extends keyof Data>(key: K): [Data[K] | undefined, (v: Data[K]) => Promise<void>] {
  const [v, setV] = useState<Data[K]>();
  useEffect(() => {
    const read = () => void load(key).then(setV);
    read();
    const on = (c: Record<string, unknown>, area: string) => { if (area === 'local' && key in c) read(); };
    browser.storage.onChanged.addListener(on);
    return () => browser.storage.onChanged.removeListener(on);
  }, [key]);
  return [v, async (n) => { setV(n); await save(key, n); }];
}

function Copy({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <button onClick={() => void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>{done ? 'Copied' : label}</button>;
}

const RELOAD = "Sidekick can't read this page. If it was open before you installed Sidekick, reload it. Chrome's own pages and the Web Store are always off limits.";

function App() {
  const [tab, setTab] = useState<Tab>('page');
  const [ask, setAsk] = useState<{ task: Task | string; n: number }>();
  const [pageKey, setPageKey] = useState('');
  const [mode, setMode] = useStored('mode');
  const go = useCallback((task: Task | string) => { setTab('page'); setAsk((a) => ({ task, n: (a?.n ?? 0) + 1 })); }, []);

  useEffect(() => {
    let gone = false;
    const intent = async () => {
      const { intent: i } = await browser.storage.session.get('intent');
      if (!i) return;
      await browser.storage.session.remove('intent');
      if (i === 'summary') go('summary'); else setTab(i as Tab);
    };
    const refresh = async () => { const t = await activeTab(); if (!gone) setPageKey(`${t?.id} ${t?.url} ${t?.status}`); };
    void (async () => {
      const { id } = await browser.windows.getCurrent();
      const connect = () => {
        if (gone) return;
        const port = browser.runtime.connect({ name: `panel:${id}` });
        port.onMessage.addListener((m) => { if (m.t === 'close') window.close(); if (m.t === 'intent') void intent(); });
        // The background sleeps when idle; reconnecting keeps the button able to close this panel.
        port.onDisconnect.addListener(() => setTimeout(connect, 100));
      };
      connect();
    })();
    void intent();
    void refresh();
    const upd = (_: number, c: { url?: string; status?: string }) => { if (c.url || c.status === 'complete') void refresh(); };
    browser.tabs.onActivated.addListener(refresh);
    browser.tabs.onUpdated.addListener(upd);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') window.close(); };
    addEventListener('keydown', esc);
    return () => { gone = true; browser.tabs.onActivated.removeListener(refresh); browser.tabs.onUpdated.removeListener(upd); removeEventListener('keydown', esc); };
  }, [go]);

  return (
    <>
      <div className="top">
        <div className="brand"><span ref={(e) => { e?.replaceChildren(avatar(24)); }} />JNG's Sidekick
          <select aria-label="Answer as" title="Changes your job title, bio and answers" value={mode ?? 'founder'} onChange={(e) => void setMode(e.target.value as Mode)}>
            <option value="founder">Founder</option><option value="developer">Developer</option>
          </select>
        </div>
        <Command onAsk={go} />
        <nav role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>
      </div>
      <div className="body">
        {/* Page stays mounted so an answer survives switching tabs */}
        <div hidden={tab !== 'page'}><Page ask={ask} pageKey={pageKey} /></div>
        {tab === 'dates' && <Dates key={pageKey} />}
        {tab === 'form' && <Form key={`${pageKey} ${mode}`} onMe={() => setTab('me')} />}
        {tab === 'later' && <LaterTab key={pageKey} />}
        {tab === 'me' && <Me />}
      </div>
    </>
  );
}

function Command({ onAsk }: { onAsk: (q: string) => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<(Answer & { bad?: boolean }) | null>(null);
  const live = calculate(q);
  const shown = live ?? res;
  const submit = async () => {
    const s = q.trim();
    if (!s || live) return;
    const r = parseReminder(s);
    if (r) {
      if ('error' in r) return setRes({ text: r.error, bad: true });
      await addReminder(r.text, r.at);
      setQ('');
      return setRes({ text: r.text, note: `Reminder set for ${showDate(r.at, true)}` });
    }
    const c = currencyQuery(s);
    if (c) {
      try {
        const d = await (await fetch(`https://api.frankfurter.dev/v1/latest?base=${c.from}&symbols=${c.to}`)).json();
        if (!d.rates?.[c.to]) throw new Error();
        return setRes({ text: `${fmt(Math.round(c.amount * d.rates[c.to] * 100) / 100)} ${c.to}`, note: `Rate from ${d.date}` });
      } catch { return setRes({ text: "Couldn't get that rate. Check the currency codes and your internet.", bad: true }); }
    }
    const mode = await load('mode');
    const profile = profileFor(await load('profile'), mode), answers = inMode(await load('answers'), mode), snippets = inMode(await load('snippets'), mode);
    const sn = s.startsWith(';') && snippets.find((x) => x.trigger === s.slice(1).toLowerCase());
    if (sn) return setRes({ text: sn.text });
    const mine = s.match(/^my\s+(.+)$/i)?.[1];
    if (mine) {
      const key = matchField({ label: mine, placeholder: '', name: '', autocomplete: '', type: 'text' });
      const v = (key && profile[key]) || bestAnswer(mine, answers)?.a;
      return setRes(v ? { text: v } : { text: `You haven't saved your ${mine} yet. Add it under My info.`, bad: true });
    }
    setRes(null);
    onAsk(s);
  };
  return (
    <>
      <form className="bar" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setRes(null); }} placeholder="18% of 4500, or ask about this page" aria-label="Type a sum, a reminder or a question" />
      </form>
      {shown && <div className="answer" role="status">
        {'bad' in shown && shown.bad ? <span>{shown.text}</span> : <><b>{shown.text}</b>{shown.note && <small>{shown.note}</small>}<div className="acts"><Copy text={shown.text} /></div></>}
      </div>}
    </>
  );
}

function Page({ ask, pageKey }: { ask?: { task: Task | string; n: number }; pageKey: string }) {
  const [page, setPage] = useState<PageInfo | null>();
  const [ai, setAi] = useState<AiState>();
  const [out, setOut] = useState<{ text: string; note?: string; busy?: boolean; bad?: boolean; from: string; prompt?: string }>();
  const [progress, setProgress] = useState<number>();
  const abort = useRef<AbortController>(undefined);

  useEffect(() => { void getPage().then(setPage); }, [pageKey]);
  useEffect(() => { void aiState().then(setAi); }, []);

  const start = useCallback(async (task: Task | string) => {
    abort.current?.abort();
    const ctl = (abort.current = new AbortController());
    const p = await getPage();
    setPage(p);
    if (!p) return;
    const text = p.selection || p.text;
    const from = p.selection ? 'From the text you selected' : p.title;
    const order = Object.hasOwn(TASKS, task) ? TASKS[task as Task] : `Answer this question using the page: ${task}`;
    const prompt = `${order}\n\n${p.title}\n${p.url}\n\n${text.slice(0, 60_000)}`;
    if (!text) return setOut({ text: 'There is no text to read on this page.', bad: true, from });
    const state = await aiState();
    setAi(state);
    if (state !== 'ready') {
      if (task !== 'summary') return setOut({ text: 'This one needs AI. Turn on the free on-device AI below, or copy a ready-made prompt into ChatGPT or Claude.', bad: true, from, prompt });
      const s = quickSummary(text);
      return setOut(s.length ? { text: s.map((x) => `- ${x}`).join('\n'), note: 'Key sentences picked without AI.', from, prompt } : { text: 'There is too little text here to summarise.', bad: true, from });
    }
    setOut({ text: 'Reading…', busy: true, from, prompt });
    let last = '';
    try {
      const { cut } = await run(order, text, (t) => { last = t; if (!ctl.signal.aborted) setOut({ text: t, busy: true, from, prompt }); }, ctl.signal);
      if (!ctl.signal.aborted) setOut({ text: last, from, prompt, note: cut ? 'The page is very long, so only the first part was read. Small AI models can make mistakes.' : 'Small AI models can make mistakes. Check anything important.' });
    } catch (e) {
      if (ctl.signal.aborted) setOut((o) => o && { ...o, busy: false, note: 'Stopped.' });
      else setOut({ text: `The on-device AI couldn't finish: ${(e as Error).message}`, bad: true, from, prompt });
    }
  }, []);
  useEffect(() => { if (ask) void start(ask.task); }, [ask, start]);

  if (page === undefined) return null;
  if (page === null) return <p className="note">{RELOAD}</p>;
  const nums = page.selection ? numbersIn(page.selection) : [];
  return (
    <>
      <h2>{page.title || page.url}</h2>
      <div className="chips">
        <button className="primary" onClick={() => void start('summary')}>Summarise</button>
        <button onClick={() => void start('requirements')}>Deadlines and eligibility</button>
        <button onClick={() => void start('explain')}>Explain simply</button>
        <button onClick={() => void start('rewrite')}>Rewrite selection</button>
        <button onClick={() => void start('reply')}>Draft a reply</button>
        <button onClick={() => void getPage().then((p) => {
          setPage(p);
          const n = numbersIn(p?.selection ?? '');
          setOut(n.length ? { from: `${n.length} numbers you selected`, text: `Total ${fmt(n.reduce((a, b) => a + b, 0))}\nAverage ${fmt(n.reduce((a, b) => a + b, 0) / n.length)}` } : { from: 'Add up numbers', text: 'Select some numbers on the page first.', bad: true });
        })}>Add up numbers{nums.length > 1 ? ` (${nums.length})` : ''}</button>
      </div>
      {out ? <>
        <small>{out.from}</small>
        <div className="out" aria-live="polite">{out.text}</div>
        {out.note && <p className="note">{out.note}</p>}
        <div className="acts">
          {out.busy ? <button onClick={() => abort.current?.abort()}>Stop</button> : !out.bad && <Copy text={out.text} />}
          {!out.busy && out.prompt && <Copy text={out.prompt} label="Copy as a prompt" />}
          {!out.busy && out.prompt && <><button className="link" onClick={() => openTab('https://chatgpt.com/')}>ChatGPT</button><button className="link" onClick={() => openTab('https://claude.ai/new')}>Claude</button></>}
        </div>
      </> : <p className="note">Select text on the page to work on just that part. Without a selection, Sidekick uses the whole page.</p>}
      {ai === 'needs-download' && <>
        <h2>Free AI on this computer</h2>
        <p className="note">Chrome can download a small AI model once (a few GB, so use Wi-Fi). After that it works offline, and pages you read stay on your computer.</p>
        {progress === undefined ? <button onClick={() => {
          setProgress(0);
          downloadAi(setProgress).then(() => setAi('ready'), (e) => setOut({ from: 'AI download', text: `The download didn't finish: ${e.message}`, bad: true })).finally(() => setProgress(undefined));
        }}>Download and turn on</button> : <><progress value={progress} /><small>{Math.round(progress * 100)}%. Keep this panel open.</small></>}
      </>}
      {ai === 'none' && <p className="note" style={{ marginTop: 14 }}>Chrome's on-device AI isn't available on this computer, so summaries pick out key sentences instead.</p>}
    </>
  );
}

function Dates() {
  const [page, setPage] = useState<PageInfo | null>();
  const [reminders] = useStored('reminders');
  const [text, setText] = useState('');
  const [when, setWhen] = useState('');
  const [done, setDone] = useState('');
  useEffect(() => { void getPage().then(setPage); }, []);
  const src = page ? page.selection || page.text : '';
  const found = src ? findDates(src) : [];
  const link = meetingLink(src);
  return (
    <>
      <h2>On this page</h2>
      {page === null && <p className="note">{RELOAD}</p>}
      {page && !found.length && <p className="note">No upcoming dates found.</p>}
      {found.map((d) => {
        const title = (d.deadline ? 'Deadline: ' : '') + (page!.title || 'Event');
        // A day before a deadline at 9am, or an hour before something with a time.
        const early = d.hasTime && !d.deadline ? d.start - 3_600_000 : new Date(d.start).setHours(9, 0, 0, 0) - 86_400_000;
        const at = early > Date.now() ? early : 0;
        const id = String(d.start);
        return <div className="row" key={id + d.context}><div>
          <strong>{showDate(d.start, d.hasTime)}</strong>{d.deadline && ' · deadline'}
          <small>{d.context}</small>
          <div className="acts">
            <button onClick={() => openTab(calendarUrl({ title, start: d.start, end: d.end, hasTime: d.hasTime, details: `${d.context}\n\n${page!.url}`, location: d.hasTime ? link : '' }))}>Add to calendar</button>
            {at > 0 && (done.includes(id) ? <span className="note">Reminder set for {showDate(at, true)}</span> : <button onClick={() => void addReminder(title, at).then(() => setDone(done + id))}>Remind me {showDate(at, true)}</button>)}
          </div>
        </div></div>;
      })}
      {found.length > 0 && <p className="note" style={{ marginTop: 10 }}>Dates like 05/01 are read as 5 January. Calendar opens with the details filled in, and you press Save.</p>}
      <h2>Reminders</h2>
      <form onSubmit={(e) => { e.preventDefault(); const at = +new Date(when); if (text.trim() && at > Date.now()) void addReminder(text.trim(), at).then(() => { setText(''); setWhen(''); }); }}>
        <label className="field"><span>Remind me to</span><input value={text} onChange={(e) => setText(e.target.value)} required /></label>
        <label className="field"><span>When</span><input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required /></label>
        <button>Set reminder</button>
      </form>
      {reminders?.slice().sort((a, b) => a.at - b.at).map((r) => <div className="row" key={r.id}><div>{r.text}<small>{showDate(r.at, true)}</small></div><button onClick={() => void removeReminder(r.id)}>Delete</button></div>)}
      <p className="note" style={{ marginTop: 10 }}>Reminders appear while Chrome is running. Missed ones appear when you next open it.</p>
    </>
  );
}

type Row = { key: string; frameId: number; host: string; f: FieldInfo; value: string; from: string; on: boolean };

function Form({ onMe }: { onMe: () => void }) {
  const [profile] = useStored('profile');
  const [rows, setRows] = useState<Row[] | null>();
  const [site, setSite] = useState('');
  const [msg, setMsg] = useState('');
  const [answers, setAnswers] = useStored('answers');

  const scan = useCallback(async () => {
    const t = await activeTab();
    if (!t?.id || !(await getPage())) return setRows(null);
    const mode = await load('mode');
    const profile = profileFor(await load('profile'), mode), saved = inMode(await load('answers'), mode);
    const frames = (await browser.webNavigation.getAllFrames({ tabId: t.id })) ?? [];
    const got = await Promise.all(frames.slice(0, 30).map(async ({ frameId }) => ({
      frameId, r: await Promise.race([browser.tabs.sendMessage(t.id!, { t: 'scan' }, { frameId }).catch(() => null), new Promise<null>((ok) => setTimeout(ok, 2000, null))]) as { host: string; fields: FieldInfo[] } | null,
    })));
    setSite(new URL(t.url ?? 'http://x').hostname);
    setRows(got.flatMap(({ frameId, r }) => (r?.fields ?? []).map((f) => {
      const s = suggest(f, profile, saved);
      return { key: `${frameId}:${f.id}`, frameId, host: r!.host, f, value: s?.value ?? '', from: s?.from ?? '', on: !!s && !f.value };
    })));
  }, []);
  useEffect(() => {
    void scan();
    // The pop-up card on the page just filled something.
    const on = (m: { t?: string }) => { if (m.t === 'filled') void scan(); };
    browser.runtime.onMessage.addListener(on);
    return () => browser.runtime.onMessage.removeListener(on);
  }, [scan]);

  if (rows === undefined) return null;
  if (rows === null) return <p className="note">{RELOAD}</p>;
  const edit = (r: Row, value: string) => setRows(rows.map((x) => (x.key === r.key ? { ...x, value, on: !!value } : x)));
  const ready = rows.filter((r) => r.from && r.value !== r.f.value);
  const unknown = rows.filter((r) => !r.from && !r.f.value);
  // Answers typed by hand that Sidekick doesn't already know.
  const fresh = rows.filter((r) => r.f.value && !r.from && (r.f.label || r.f.placeholder) && !matchField(r.f));
  const chosen = rows.filter((r) => r.on && r.value && r.value !== r.f.value);
  const empty = profile && !Object.values(profile).some(Boolean);

  const fill = async () => {
    const t = await activeTab();
    if (!t?.id) return;
    let ok = 0;
    for (const id of new Set(chosen.map((r) => r.frameId))) {
      const items = chosen.filter((r) => r.frameId === id).map((r) => ({ id: r.f.id, label: r.f.label, value: r.value }));
      ok += ((await browser.tabs.sendMessage(t.id, { t: 'fill', items }, { frameId: id }).catch(() => [])) as number[]).length;
    }
    setMsg(`Filled ${ok} of ${chosen.length}. ${ok < chosen.length ? 'The rest need filling by hand. ' : ''}Check the form, then submit it yourself.`);
    await scan();
  };
  const remember = async () => {
    const add = fresh.map((r) => ({ q: r.f.label || r.f.placeholder, a: r.f.value }));
    await setAnswers([...(answers ?? []).filter((a) => !add.some((n) => norm(n.q) === norm(a.q))), ...add]);
    setMsg(`Saved ${add.length} ${add.length === 1 ? 'answer' : 'answers'} for next time.`);
    await scan();
  };

  return (
    <>
      {msg && <div className="answer" role="status" style={{ margin: '0 0 14px' }}>{msg}</div>}
      {empty && <div className="answer" style={{ margin: '0 0 14px' }}>Sidekick doesn't have your info yet, so it can't fill anything.<div className="acts"><button onClick={onMe}>Add my info</button></div></div>}
      {!rows.length && <p className="note">No form found on this page. Sidekick never touches passwords, OTPs, card, bank or ID number fields.</p>}
      {ready.length > 0 && <>
        <h2>Ready to fill</h2>
        {ready.map((r) => <div className="row" key={r.key}>
          <input type="checkbox" aria-label={`Fill ${r.f.label || r.f.name}`} checked={r.on} onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, on: e.target.checked } : x)))} />
          <div><small>{r.f.label || r.f.placeholder || r.f.name}</small>
            {r.f.kind !== 'text' ? r.value : r.f.type === 'textarea' || r.value.length > 60
              ? <textarea aria-label={r.f.label} rows={4} value={r.value} onChange={(e) => edit(r, e.target.value)} />
              : <input aria-label={r.f.label} type={r.f.type === 'date' ? 'date' : 'text'} value={r.value} onChange={(e) => edit(r, e.target.value)} />}
            {r.f.value && <small>Replaces: {r.f.value}</small>}
            {r.host !== site && <small className="bad">This part of the page belongs to {r.host}</small>}
          </div>
        </div>)}
      </>}
      {fresh.length > 0 && <>
        <h2>New answers you typed</h2>
        {fresh.map((r) => <div className="row" key={r.key}><div><small>{r.f.label || r.f.placeholder}</small>{r.f.value}</div></div>)}
        <button className="wide" style={{ marginTop: 12 }} onClick={() => void remember()}>Remember these</button>
      </>}
      {unknown.length > 0 && <>
        <h2>Needs your answer</h2>
        {unknown.map((r) => <label className="field ask" key={r.key}><span>{r.f.label || r.f.placeholder || r.f.name || 'Unnamed field'}</span>
          {r.f.kind !== 'text' ? <select value={r.value} onChange={(e) => edit(r, e.target.value)}><option value="">Leave blank</option>{r.f.options.map((o, i) => <option key={i} value={o}>{o}</option>)}</select>
            : r.f.type === 'textarea' ? <textarea rows={3} value={r.value} onChange={(e) => edit(r, e.target.value)} />
            : <input type={r.f.type === 'date' ? 'date' : 'text'} value={r.value} onChange={(e) => edit(r, e.target.value)} />}
        </label>)}
      </>}
      {ready.length + unknown.length > 0 && <div className="fill"><button className="primary wide" disabled={!chosen.length} onClick={() => void fill()}>Fill {chosen.length} {chosen.length === 1 ? 'field' : 'fields'}</button></div>}
      {rows.length > 0 && <button style={{ marginTop: 12 }} onClick={() => { setMsg(''); void scan(); }}>Check the form again</button>}
    </>
  );
}

function LaterTab() {
  const [list, setList] = useStored('later');
  const [reminders] = useStored('reminders');
  const [page, setPage] = useState<{ url: string; title: string }>();
  const [note, setNote] = useState('');
  const [when, setWhen] = useState('');
  const [custom, setCustom] = useState('');
  const here = list?.find((x) => x.url === page?.url);
  useEffect(() => { void activeTab().then((t) => setPage(t?.url && /^https?:/.test(t.url) ? { url: t.url, title: t.title || t.url } : undefined)); }, []);
  if (!list) return null;
  const at = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); return d.setHours(hour, 0, 0, 0); };
  const day = new Date().getDay();
  const options: [string, number][] = ([['Tonight', at(0, 20)], ['Tomorrow morning', at(1, 9)], ['Saturday', at((6 - day + 7) % 7 || 7, 10)], ['Monday', at((1 - day + 7) % 7 || 7, 9)]] as [string, number][]).filter(([, t]) => t > Date.now());
  const add = async () => {
    if (!page) return;
    const time = when === 'custom' ? +new Date(custom) : Number(when);
    const item = { id: here?.id ?? crypto.randomUUID(), ...page, note: note.trim() || here?.note || '', savedAt: Date.now() };
    await setList([item, ...list.filter((x) => x.id !== item.id)]);
    if (time > Date.now()) await addReminder(item.note ? `${item.title}: ${item.note}` : item.title, time, item);
    setNote(''); setWhen(''); setCustom('');
  };
  return (
    <>
      <h2>Save this page</h2>
      {!page ? <p className="note">This page can't be saved. Open a normal website first.</p> : <form onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <p>{page.title}</p>
        {here && <div className="answer" style={{ margin: '0 0 10px' }}>Already saved{here.note && `: ${here.note}`}</div>}
        <label className="field"><span>Why are you saving it? (optional)</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Apply after updating resume" /></label>
        <label className="field"><span>Remind me</span><select value={when} onChange={(e) => setWhen(e.target.value)}>
          <option value="">No reminder</option>
          {options.map(([l, t]) => <option key={l} value={t}>{l}, {showDate(t, true)}</option>)}
          <option value="custom">Pick a time</option>
        </select></label>
        {when === 'custom' && <label className="field"><span>Time</span><input type="datetime-local" required value={custom} onChange={(e) => setCustom(e.target.value)} /></label>}
        <button className="primary">{here ? 'Update' : 'Save for later'}</button>
      </form>}
      <h2>Saved pages</h2>
      {!list.length && <p className="note">Nothing saved yet.</p>}
      {list.map((x) => {
        const r = reminders?.find((y) => y.id === x.id);
        return <div className="row" key={x.id}><div>
          <button className="link" onClick={() => openTab(x.url)}>{x.title}</button>
          {x.note && <div>{x.note}</div>}
          <small>{new URL(x.url).hostname}, saved {showDate(x.savedAt, false)}{r && `. Reminder ${showDate(r.at, true)}`}</small>
        </div><button onClick={() => void removeReminder(x.id).then(() => setList(list.filter((y) => y.id !== x.id)))}>Done</button></div>;
      })}
    </>
  );
}

const MODE_NAME = { founder: 'Founder', developer: 'Developer' };
function ModePick({ value, set }: { value?: Mode; set: (m?: Mode) => void }) {
  return <select aria-label="Used in" className="small" value={value ?? ''} onChange={(e) => set((e.target.value || undefined) as Mode | undefined)}>
    <option value="">Both modes</option><option value="founder">Founder</option><option value="developer">Developer</option>
  </select>;
}

function Me() {
  const [profile, setProfile] = useStored('profile');
  const [answers, setAnswers] = useStored('answers');
  const [snippets, setSnippets] = useStored('snippets');
  const [later, setLater] = useStored('later');
  const [trig, setTrig] = useState('');
  const [snipMode, setSnipMode] = useState<Mode>();
  const [body, setBody] = useState('');
  const [msg, setMsg] = useState('');
  if (!profile || !answers || !snippets || !later) return null;
  const long = new Set(['address', 'college', 'linkedin', 'github', 'portfolio', 'leetcode', 'companySite', 'email', 'collegeEmail', 'fullName', 'twelfthSchool', 'tenthSchool']);
  const order = ['fullName', 'firstName', 'middleName', 'lastName', 'nationality', 'email', 'collegeEmail', 'phone', 'dob', 'gender', 'address', 'area', 'city', 'state', 'pincode', 'country', 'college', 'degree', 'branch', 'year', 'gradYear', 'rollNo', 'cgpa', 'twelfthSchool', 'twelfth', 'twelfthYear', 'twelfthBoard', 'tenthSchool', 'tenth', 'tenthYear', 'tenthBoard', 'linkedin', 'github', 'leetcode', 'portfolio', 'role', 'roleDev', 'company', 'companySite'];
  const restore = async (file?: File) => {
    if (!file) return;
    try {
      const b = parseBackup(await file.text());
      await setProfile({ ...profile, ...b.profile });
      await setAnswers([...answers.filter((a) => !b.answers.some((n) => norm(n.q) === norm(a.q))), ...b.answers]);
      await setSnippets([...snippets.filter((s) => !b.snippets.some((n) => n.trigger === s.trigger)), ...b.snippets]);
      await setLater([...later, ...b.later.filter((n) => !later.some((x) => x.url === n.url))]);
      setMsg('Loaded your info.');
    } catch (e) { setMsg(e instanceof SyntaxError ? "That file isn't a Sidekick backup." : (e as Error).message); }
  };
  return (
    <>
      <h2>About you</h2>
      <p className="note">Saved as you type, on this computer only. It isn't password protected, so leave out passwords, card details and ID numbers.</p>
      <div className="two">{order.map((k) => {
        const d = PROFILE_FIELDS.find((x) => x.key === k)!;
        return <label className="field" key={k} style={long.has(k) ? { gridColumn: '1 / -1' } : undefined}><span>{d.label}</span>
          <input type={k === 'dob' ? 'date' : 'text'} value={profile[k] ?? ''} onChange={(e) => void setProfile({ ...profile, [k]: e.target.value })} /></label>;
      })}</div>
      <h2>Snippets</h2>
      <p className="note">Type ; and the name, then a space, in any text box. For example, ;bio becomes your bio.</p>
      {snippets.map((s) => <div className="row" key={s.trigger + s.mode}><div><strong>;{s.trigger}</strong>{s.mode && ` · ${MODE_NAME[s.mode]}`}<small>{s.text}</small></div><button onClick={() => void setSnippets(snippets.filter((x) => x !== s))}>Delete</button></div>)}
      <form style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); if (trig && body.trim()) void setSnippets([...snippets.filter((s) => s.trigger !== trig || s.mode !== snipMode), { trigger: trig, text: body, mode: snipMode }]).then(() => { setTrig(''); setBody(''); }); }}>
        <label className="field"><span>Name</span><input value={trig} placeholder="bio" onChange={(e) => setTrig(e.target.value.replace(/\W/g, '').toLowerCase())} required /></label>
        <label className="field"><span>Text</span><textarea value={body} onChange={(e) => setBody(e.target.value)} required /></label>
        <div className="field"><span>Use in</span><ModePick value={snipMode} set={setSnipMode} /></div>
        <button>Save snippet</button>
      </form>
      <h2>Saved answers</h2>
      {!answers.length && <p className="note">None yet. Fill in a form, then press Remember these in the Form tab.</p>}
      {answers.map((a) => <div className="row" key={a.q + a.mode}><div><small>{a.q}</small>{a.a}<div className="acts"><ModePick value={a.mode} set={(mode) => void setAnswers(answers.map((x) => (x === a ? { ...a, mode } : x)))} /></div></div><button onClick={() => void setAnswers(answers.filter((x) => x !== a))}>Delete</button></div>)}
      <h2>Backup</h2>
      <p className="note">Removing Sidekick from Chrome deletes your info, so keep a copy.</p>
      <div className="acts">
        <button onClick={() => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([JSON.stringify({ profile, answers, snippets, later }, null, 2)], { type: 'application/json' }));
          a.download = 'sidekick-backup.json';
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        }}>Save a backup</button>
        <button onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).click()}>Load a file</button>
        <input type="file" accept=".json" hidden onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {msg && <p role="status" style={{ marginTop: 10 }}>{msg}</p>}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
