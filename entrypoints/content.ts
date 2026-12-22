import { avatar } from '../lib/avatar';
import { fillFields, readPage, scanFields, setText } from '../lib/page';
import type { Settings } from '../lib/store';
import { isPrivateSite } from '../lib/text';

const CSS_TEXT = `
:host { all: initial }
.wrap { position: fixed; z-index: 2147483647; display: flex; align-items: center; gap: 8px; font: 500 14px/1.3 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; touch-action: none }
.wrap.left { flex-direction: row-reverse }
button { font: inherit; border: 0; cursor: pointer }
button:focus-visible { outline: 3px solid #f2b632; outline-offset: 2px }
.main { width: 40px; height: 40px; padding: 0; border-radius: 12px; background: #14532d; box-shadow: 0 2px 10px #0004; display: grid; place-items: center }
.main:hover { background: #1b6b3b }
.hint { display: flex; align-items: center; border-radius: 12px; background: #14532d; color: #f4f6f1; box-shadow: 0 2px 10px #0004; overflow: hidden; animation: in .18s ease-out }
.go { background: none; color: inherit; padding: 10px 4px 10px 14px; max-width: 300px; text-align: left }
.go:hover { text-decoration: underline }
.x { background: none; color: #c9d8cc; padding: 10px 12px; font-size: 16px }
.x:hover { color: #fff }
.card { position: absolute; width: 290px; box-sizing: border-box; padding: 12px 14px 14px; border-radius: 14px; background: #14532d; color: #f4f6f1; box-shadow: 0 4px 18px #0005; animation: in .18s ease-out }
.right .card { right: 48px } .left .card { left: 48px }
.up .card { bottom: 0 } .down .card { top: 0 }
.head { display: flex; justify-content: space-between; align-items: center; font-weight: 600 }
.head .x { padding: 4px 0 4px 12px }
.list { max-height: 190px; overflow-y: auto; margin: 6px 0 12px; overscroll-behavior: contain }
.item { padding: 5px 0; overflow-wrap: anywhere } .item small { display: block; font-size: 12px; font-weight: 400; color: #b9cdbe }
.item span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden }
.acts { display: flex; gap: 8px }
.fill { flex: 1; background: #f2b632; color: #14321f; font-weight: 600; border-radius: 9px; padding: 9px 12px } .fill:hover { background: #ffc94f }
.more { background: none; color: inherit; border: 1px solid #5b8a6b; border-radius: 9px; padding: 8px 12px } .more:hover { border-color: #f4f6f1 }
@keyframes in { from { opacity: 0; transform: translateX(8px) } }
.eye { transform-box: fill-box; transform-origin: center }
.wrap:has(.hint, .card) .eye { animation: blink 1.6s .3s 2 }
@keyframes blink { 0%, 12%, 24%, 100% { transform: none } 6%, 18% { transform: scaleY(.1) } }
@media (prefers-reduced-motion: reduce) { .hint, .card, .wrap:has(.hint, .card) .eye { animation: none } }
@media print { .wrap { display: none } }
`;
const DATE_LIKE = /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/i;
const DEADLINE = /\b(?:deadline|last date|due date|due by|apply by|applications? (?:close|due)s?|closing date|register by|registration (?:closes|ends)|submit by)\b/gi;
const HOLD_MS = 6000, CARD_MS = 12_000;

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    if (!document.body) return;
    const top = window === window.top;
    const host = location.hostname;
    const send = (m: object): Promise<any> => (ctx.isValid ? browser.runtime.sendMessage(m).catch(() => null) : Promise.resolve(null));
    let settings: Settings | null = null;
    let lastKey = 0;
    const siteOn = () => settings?.sites[host] ?? !isPrivateSite(host);

    const onMessage = (m: any, _s: unknown, reply: (r: unknown) => void) => {
      if (m.t === 'settings') { settings = m.s; if (top) draw(); }
      else if (m.t === 'page') reply(readPage());
      else if (m.t === 'scan') reply({ host, fields: scanFields() });
      else if (m.t === 'fill') reply(fillFields(m.items));
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => { try { browser.runtime.onMessage.removeListener(onMessage); } catch { /* extension reloaded */ } ui?.remove(); });

    // Snippets: type ;name and a space.
    ctx.addEventListener(document, 'keydown', () => { lastKey = Date.now(); }, { capture: true });
    ctx.addEventListener(document, 'input', async (ev) => {
      const e = ev.composedPath()[0] as HTMLElement;
      if (!ev.isTrusted || !siteOn()) return;
      if (e instanceof HTMLTextAreaElement || (e instanceof HTMLInputElement && ['text', 'search', 'email', 'url', 'tel'].includes(e.type))) {
        let at: number | null = null;
        try { at = e.type === 'email' ? e.value.length : e.selectionStart; } catch { return; }
        const before = e.value.slice(0, at ?? 0);
        const m = before.match(/(?:^|\s);(\w+)\s$/);
        if (!m) return;
        const text = await send({ t: 'snippet', trigger: m[1].toLowerCase() });
        if (!text || !e.value.startsWith(before)) return;
        const from = before.length - m[1].length - 2;
        setText(e, e.value.slice(0, from) + text + e.value.slice(before.length));
        try { e.setSelectionRange(from + text.length, from + text.length); } catch { /* email fields have no caret position */ }
      } else if (e?.isContentEditable) {
        const sel = getSelection(), node = sel?.anchorNode;
        if (!sel || node?.nodeType !== Node.TEXT_NODE) return;
        const end = sel.anchorOffset, m = node.textContent!.slice(0, end).match(/(?:^|\s);(\w+)\s$/);
        if (!m) return;
        const text = await send({ t: 'snippet', trigger: m[1].toLowerCase() });
        if (!text || sel.anchorNode !== node || sel.anchorOffset !== end) return;
        sel.setBaseAndExtent(node, end - m[1].length - 2, node, end);
        document.execCommand('insertText', false, text);
      }
    }, { capture: true });

    let ui: HTMLElement | null = null;
    let wrap: HTMLDivElement;
    let clearHint = () => {};
    if (top) void start();

    async function start() {
      settings = await send({ t: 'settings' });
      if (!settings) return;
      draw();
      ctx.addEventListener(document, 'fullscreenchange', draw);
      ctx.addEventListener(window, 'resize', place);
      let hintedFor = '';
      const look = async (url: string) => {
        if (hintedFor === url || location.href !== url || document.hidden) return;
        const h = await findHint();
        if (h && hintedFor !== url && location.href === url && showHint(h)) hintedFor = url;
      };
      const schedule = () => {
        const url = location.href;
        clearHint();
        // More than once, because many pages finish loading their content late.
        for (const ms of [1200, 3500, 7000]) ctx.setTimeout(() => ctx.requestIdleCallback(() => void look(url), { timeout: 2000 }), ms);
      };
      schedule();
      // Forms that open later, such as in a pop-up window on the page.
      ctx.addEventListener(document, 'focusin', (e) => {
        if (hintedFor !== location.href && (e.target as Element).matches?.('input, textarea, select')) ctx.setTimeout(() => void look(location.href), 300);
      });
      ctx.addEventListener(window, 'wxt:locationchange', schedule);
    }

    function draw() {
      const show = !!settings?.button && siteOn() && !document.fullscreenElement;
      if (!show) { clearHint(); ui?.remove(); return; }
      if (!ui) build();
      if (!ui!.isConnected) document.documentElement.append(ui!);
      place();
    }

    function place() {
      if (!settings || !ui) return;
      const { side, y } = settings.pos;
      wrap.className = `wrap ${side} ${y > 0.45 ? 'up' : 'down'}`;
      wrap.style.cssText = `${side}:12px;top:${Math.min(Math.max(8, y * innerHeight), innerHeight - 52)}px`;
    }

    function build() {
      ui = document.createElement('sidekick-button');
      // Closed, so the page can't reach in and press the button.
      const root = ui.attachShadow({ mode: import.meta.env.MODE === 'e2e' ? 'open' : 'closed' });
      const style = document.createElement('style');
      style.textContent = CSS_TEXT;
      wrap = document.createElement('div');
      const b = document.createElement('button');
      b.className = 'main';
      b.title = 'Sidekick: click to open or close, drag to move';
      b.setAttribute('aria-label', 'Open or close Sidekick');
      b.append(avatar(30));
      wrap.append(b);
      root.append(style, wrap);

      let from: { x: number; y: number } | null = null, moved = false;
      b.addEventListener('pointerdown', (e) => { if (e.button === 0) { from = { x: e.clientX, y: e.clientY }; moved = false; b.setPointerCapture(e.pointerId); } });
      b.addEventListener('pointermove', (e) => {
        if (!from || (!moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6)) return;
        moved = true;
        clearHint();
        wrap.style.cssText = `left:${e.clientX - 20}px;top:${e.clientY - 20}px`;
      });
      b.addEventListener('pointerup', (e) => {
        if (from && moved && settings) {
          settings.pos = { side: e.clientX < innerWidth / 2 ? 'left' : 'right', y: Math.min(Math.max(0, (e.clientY - 20) / innerHeight), 1) };
          place();
          void send({ t: 'pos', pos: settings.pos });
        }
        from = null;
      });
      b.addEventListener('pointercancel', () => { from = null; place(); });
      b.addEventListener('click', (e) => { if (e.isTrusted && !moved) { clearHint(); void send({ t: 'toggle' }); } moved = false; });
    }

    type Offer = { label: string; name: string; value: string };
    type Hint = { kind: 'form' | 'deadline' | 'meeting' | 'article'; text: string; intent: string; offers?: Offer[] };

    /** Plain checks only. No AI runs until the hint is clicked. */
    async function findHint(): Promise<Hint | null> {
      if (!settings?.hints || !settings.button || !siteOn()) return null;
      const muted = (k: string) => (settings!.dismissed[host]?.[k] ?? 0) >= 2;
      // Every Google Form shares one address, so closing the card on two of them must not silence the rest.
      if (!muted('form') || host === 'docs.google.com') {
        const fields = scanFields().filter((f) => !f.value);
        if (fields.length >= 2) {
          const offers: Offer[] = (await send({ t: 'offer', fields })) ?? [];
          if (offers.length >= 2) return { kind: 'form', text: `Fill ${offers.length} fields`, intent: 'form', offers };
        }
      }
      const page = readPage();
      if (page.email && !muted('meeting') && /\b(?:meet|meeting|call|interview|session|webinar|invite)\b/i.test(page.text)) {
        const when = await send({ t: 'date', text: page.text.slice(0, 8000), needTime: true });
        if (when) return { kind: 'meeting', text: `${when}. Save this meeting?`, intent: 'dates' };
      }
      if (!muted('deadline')) {
        for (const m of [...page.text.slice(0, 60_000).matchAll(DEADLINE)].slice(0, 8)) {
          const bit = page.text.slice(m.index, m.index + 130);
          if (!DATE_LIKE.test(bit)) continue;
          const when = await send({ t: 'date', text: bit });
          if (when) return { kind: 'deadline', text: `Deadline ${when}. Add to calendar?`, intent: 'dates' };
        }
      }
      if (!muted('article') && document.querySelector('article')) {
        const n = [...document.querySelectorAll('article p')].reduce((s, p) => s + (p.textContent?.split(/\s+/).length ?? 0), 0);
        if (n > 1800) return { kind: 'article', text: 'Long read. Summarise it?', intent: 'summary' };
      }
      return null;
    }

    function showHint(h: Hint): boolean {
      if (!ui?.isConnected || document.fullscreenElement || Date.now() - lastKey < 5000) return false;
      clearHint();
      if (h.offers) { showCard(h, h.offers); return true; }
      const box = document.createElement('div');
      box.className = 'hint';
      box.setAttribute('role', 'status');
      const go = document.createElement('button');
      go.className = 'go';
      go.textContent = h.text;
      const x = document.createElement('button');
      x.className = 'x';
      x.textContent = '×';
      x.setAttribute('aria-label', 'Dismiss');
      box.append(go, x);
      wrap.prepend(box);
      let timer = 0;
      const arm = () => { timer = window.setTimeout(clearHint, HOLD_MS); };
      clearHint = () => { clearTimeout(timer); box.remove(); clearHint = () => {}; };
      box.addEventListener('pointerenter', () => clearTimeout(timer));
      box.addEventListener('pointerleave', arm);
      go.addEventListener('click', (e) => { if (e.isTrusted) { clearHint(); void send({ t: 'intent', intent: h.intent }); } });
      x.addEventListener('click', (e) => { if (e.isTrusted) { clearHint(); void send({ t: 'dismiss', kind: h.kind }); } });
      arm();
      return true;
    }

    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };

    /** Shows exactly what will be filled. One click fills it; nothing is ever submitted. */
    function showCard(h: Hint, offers: Offer[]) {
      let timer = 0;
      let box: HTMLElement;
      const put = (e: HTMLElement) => { clearTimeout(timer); box?.remove(); box = e; wrap.prepend(e); };
      clearHint = () => { clearTimeout(timer); box.remove(); clearHint = () => {}; };
      const close = (count = true) => { const x = el('button', 'x', '×'); x.setAttribute('aria-label', 'Dismiss'); x.addEventListener('click', (e) => { if (e.isTrusted) { clearHint(); if (count) void send({ t: 'dismiss', kind: h.kind }); } }); return x; };
      const panelButton = (text: string) => { const b = el('button', 'more', text); b.addEventListener('click', (e) => { if (e.isTrusted) { clearHint(); void send({ t: 'intent', intent: 'form' }); } }); return b; };

      const pill = () => {
        const p = el('div', 'hint'), go = el('button', 'go', h.text);
        go.addEventListener('click', (e) => { if (e.isTrusted) card(); });
        p.append(go, close());
        put(p);
      };
      const card = () => {
        const c = el('div', 'card'), head = el('div', 'head'), list = el('div', 'list'), acts = el('div', 'acts');
        c.setAttribute('role', 'status');
        head.append(el('span', '', 'Fill this form?'), close());
        for (const o of offers) { const i = el('div', 'item'); i.append(el('small', '', o.name), el('span', '', o.value)); list.append(i); }
        const go = el('button', 'fill', h.text);
        go.addEventListener('click', (e) => { if (e.isTrusted) fill(); });
        acts.append(go, panelButton('Edit'));
        c.append(head, list, acts);
        put(c);
        // Left alone, it shrinks to a small button instead of vanishing.
        const arm = () => { clearTimeout(timer); timer = window.setTimeout(pill, CARD_MS); };
        c.addEventListener('pointerenter', () => clearTimeout(timer));
        c.addEventListener('pointerleave', arm);
        arm();
      };
      const fill = () => {
        // Look again, so nothing typed since the card appeared is overwritten.
        const fields = scanFields();
        const used = new Set<number>();
        const items = offers.flatMap((o) => {
          const f = fields.find((x) => !used.has(x.id) && !x.value && x.label === o.label && (x.label || x.placeholder || x.name) === o.name);
          if (!f) return [];
          used.add(f.id);
          return [{ id: f.id, label: f.label, value: o.value }];
        });
        const n = fillFields(items).length;
        const left = scanFields().filter((f) => !f.value).length;
        const c = el('div', 'card');
        const head = el('div', 'head');
        head.append(el('span', '', `Filled ${n} ${n === 1 ? 'field' : 'fields'}`), close(false));
        c.append(head, el('div', 'item', left ? `${left} left for you.` : 'Check it, then submit it yourself.'));
        if (left) { const acts = el('div', 'acts'); acts.append(panelButton('Answer in panel')); c.append(acts); }
        put(c);
        void send({ t: 'filled' });
        timer = window.setTimeout(clearHint, HOLD_MS);
      };
      card();
    }
  },
});
