/** Everything that touches the page itself: reading text, finding fields and filling them. */
import { isSecret, type FieldInfo } from './fields';

export type PageInfo = { title: string; url: string; text: string; selection: string; email: boolean };

const visible = (e: Element) => (e as HTMLElement).getClientRects().length > 0;

function openEmail(): HTMLElement | null {
  if (location.hostname === 'mail.google.com') return [...document.querySelectorAll<HTMLElement>('.a3s')].filter(visible).pop() ?? null;
  if (/^outlook\./.test(location.hostname)) return document.querySelector<HTMLElement>('[role=main] [aria-label="Message body"]');
  return null;
}

export function readPage(): PageInfo {
  const mail = openEmail();
  let root: HTMLElement = mail ?? document.body;
  if (!mail) {
    const whole = document.body.innerText.length;
    const best = [...document.querySelectorAll<HTMLElement>('article, main, [role=main]')].filter(visible).sort((a, b) => b.innerText.length - a.innerText.length)[0];
    if (best && best.innerText.length > Math.min(600, whole * 0.3)) root = best;
  }
  const title = (mail && document.querySelector<HTMLElement>('h2.hP')?.innerText) || document.title;
  return {
    title: title.trim(), url: location.href, email: !!mail,
    text: root.innerText.replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 120_000),
    selection: String(getSelection() ?? '').trim().slice(0, 50_000),
  };
}

type Target = { info: FieldInfo; els: HTMLElement[] };
let targets: Target[] = [];

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').replace(/\s*\*\s*$/, '').trim().slice(0, 200);
/** The question itself, without the help text on the lines below it. */
const heading = (e: Element | null | undefined) => clean((e as HTMLElement | null)?.innerText?.split('\n').find((l) => /[\p{L}\p{N}]/u.test(l)));
const byIds = (ids: string | null) => (ids ?? '').split(/\s+/).map((i) => (i && document.getElementById(i)?.textContent) || '').join(' ');

/** Fields people can't see are skipped, because pages can use them to collect data quietly. */
function reachable(e: HTMLElement): boolean {
  const r = e.getBoundingClientRect();
  if (r.width < 8 || r.height < 8 || r.right + scrollX < 1 || r.bottom + scrollY < 1) return false;
  if (e.closest('[aria-hidden=true], [inert]')) return false;
  return (e as HTMLElement & { checkVisibility(o: object): boolean }).checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

function labelOf(e: HTMLElement): string {
  const google = e.closest('[role=listitem]')?.querySelector('[role=heading]');
  if (google) return heading(google);
  const own = [...((e as HTMLInputElement).labels ?? [])].map((l) => {
    const c = l.cloneNode(true) as HTMLElement;
    c.querySelectorAll('input, select, textarea').forEach((x) => x.remove());
    return c.textContent;
  }).join(' ');
  const l = clean(own) || clean(byIds(e.getAttribute('aria-labelledby'))) || clean(e.getAttribute('aria-label'));
  if (l) return l;
  // Unlabelled field: use short text sitting just before it.
  for (let n: Element | null = e, i = 0; n && i < 3; n = n.parentElement, i++) {
    const t = clean(n.previousElementSibling?.matches('input, select, textarea') ? '' : n.previousElementSibling?.textContent);
    if (t && t.length < 120) return t;
  }
  return '';
}

const GROUP = 'fieldset, [role=radiogroup], [role=listitem]';
function groupLabel(first: HTMLElement): string {
  // The nearest group often has no label of its own (Google Forms), so keep looking outwards.
  const google = first.closest('[role=listitem]')?.querySelector('[role=heading]');
  if (google) return heading(google);
  for (let g = first.closest(GROUP); g; g = g.parentElement?.closest(GROUP) ?? null) {
    const l = clean(byIds(g.getAttribute('aria-labelledby'))) || clean(g.getAttribute('aria-label')) || clean(g.querySelector('legend, [role=heading]')?.textContent);
    if (l) return l;
  }
  return '';
}

const TEXT_TYPES = ['text', 'email', 'tel', 'url', 'number', 'date', 'search', ''];

export function scanFields(): FieldInfo[] {
  targets = [];
  const add = (els: HTMLElement[], x: Omit<FieldInfo, 'id'>) => {
    const info = { ...x, id: targets.length };
    if (!isSecret(info)) targets.push({ info, els });
  };
  const groups = new Set<string>();
  for (const e of document.querySelectorAll<HTMLElement>('input, textarea, select, [role=radiogroup]')) {
    if (targets.length >= 150) break;
    if (e instanceof HTMLInputElement && e.type === 'radio') {
      if (e.disabled || !e.name || !visible(e.closest('label') ?? e.labels?.[0] ?? e)) continue;
      const key = `${e.form?.id ?? ''}/${e.name}`;
      if (groups.has(key)) continue;
      groups.add(key);
      const all = [...document.querySelectorAll<HTMLInputElement>(`input[type=radio][name="${CSS.escape(e.name)}"]`)].filter((r) => r.form === e.form);
      const names = all.map((r) => clean(r.labels?.[0]?.textContent) || clean(r.getAttribute('aria-label')) || r.value);
      add(all, { kind: 'radio', label: groupLabel(e), placeholder: '', name: e.name, autocomplete: '', type: 'radio', value: names[all.findIndex((r) => r.checked)] ?? '', options: names });
    } else if (e.getAttribute('role') === 'radiogroup') {
      const all = [...e.querySelectorAll<HTMLElement>('[role=radio]')].filter(visible);
      if (!all.length) continue;
      const names = all.map((r) => clean(r.getAttribute('aria-label')) || clean(r.dataset.value) || clean(r.textContent));
      add(all, { kind: 'radio', label: groupLabel(all[0]), placeholder: '', name: '', autocomplete: '', type: 'radio', value: names[all.findIndex((r) => r.ariaChecked === 'true')] ?? '', options: names });
    } else if (e instanceof HTMLSelectElement) {
      if (e.disabled || !reachable(e)) continue;
      const real = [...e.options].filter((o) => o.value && !o.disabled);
      add([e], { kind: 'select', label: labelOf(e), placeholder: '', name: e.name || e.id, autocomplete: e.autocomplete, type: 'select', value: real.includes(e.selectedOptions[0]) && e.selectedIndex > 0 ? clean(e.selectedOptions[0].text) : '', options: real.map((o) => clean(o.text)).slice(0, 300) });
    } else if (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) {
      if (e.disabled || e.readOnly || !reachable(e) || (e instanceof HTMLInputElement && !TEXT_TYPES.includes(e.type))) continue;
      const label = labelOf(e), hint = `${label} ${e.placeholder} ${e.name} ${e.type}`;
      if (e.type === 'search' || e.getAttribute('role') === 'searchbox' || /\bsearch\b/i.test(hint)) continue;
      add([e], { kind: 'text', label, placeholder: e.placeholder, name: e.name || e.id, autocomplete: e.autocomplete, type: e instanceof HTMLTextAreaElement ? 'textarea' : e.type, value: e.value, options: [], max: e.maxLength > 0 ? e.maxLength : undefined });
    }
  }
  return targets.map((t) => t.info);
}

export function setText(e: HTMLInputElement | HTMLTextAreaElement, value: string) {
  // Go through the browser's own setter so React and similar sites notice the change.
  const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(e, value);
  e.dispatchEvent(new Event('input', { bubbles: true }));
  e.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Fills the chosen fields and reports which ones really took the value. */
export function fillFields(items: { id: number; label: string; value: string }[]): number[] {
  const done: number[] = [];
  for (const { id, label, value } of items) {
    const t = targets[id];
    if (!t || t.info.label !== label || !t.els[0].isConnected) continue;
    if (t.info.kind === 'radio') {
      const el = t.els[t.info.options.indexOf(value)];
      if (!el) continue;
      el.click();
      if ((el as HTMLInputElement).checked || el.ariaChecked === 'true') done.push(id);
    } else if (t.info.kind === 'select') {
      const s = t.els[0] as HTMLSelectElement;
      const o = [...s.options].find((x) => clean(x.text) === value);
      if (!o) continue;
      s.value = o.value;
      s.dispatchEvent(new Event('input', { bubbles: true }));
      s.dispatchEvent(new Event('change', { bubbles: true }));
      if (s.value === o.value) done.push(id);
    } else {
      const e = t.els[0] as HTMLInputElement;
      e.focus();
      setText(e, value);
      e.blur();
      if (e.value) done.push(id);
    }
  }
  return done;
}
