/** Works out what a form field is asking for. Pure functions, no page access. */

export type FieldInfo = {
  id: number; kind: 'text' | 'select' | 'radio'; label: string; placeholder: string; name: string;
  autocomplete: string; type: string; value: string; options: string[]; max?: number;
};
export type Mode = 'founder' | 'developer';
/** No mode means the entry is used in both. */
export type SavedAnswer = { q: string; a: string; mode?: Mode };

/** Entries for the current mode, with the mode's own versions ahead of the shared ones. */
export const inMode = <T extends { mode?: Mode }>(list: T[], mode: Mode): T[] => [...list.filter((x) => x.mode === mode), ...list.filter((x) => !x.mode)];
export const profileFor = (p: Record<string, string>, mode: Mode): Record<string, string> => (mode === 'developer' && p.roleDev ? { ...p, role: p.roleDev } : p);

const COLLEGE_EMAIL = /\b(?:college|university|institut\w+|official|professional|work|student|academic|edu)(?: \w+)? e ?mail\b/;
const AREA = /\b(?:which|what) (?:area|locality|district|neighbou?rhood)\b.*\blive\b|^(?:your )?(?:area|locality|neighbou?rhood)(?: name)?$|\bwhere do you live\b/;

type Def = { key: string; label: string; re: RegExp; ac?: string[] };
// Order matters: the specific questions come before the general ones.
const X = '(?:10th|xth|class (?:10|x)|matric\\w*)', XII = '(?:12th|xiith|class (?:12|xii)|intermediate)';
const both = (a: string, b: string) => new RegExp(`(?=.*\\b${a}\\b)(?=.*\\b${b}\\b)`);
export const PROFILE_FIELDS: Def[] = [
  { key: 'twelfthSchool', label: 'Class 12 school', re: both(XII, '(?:school|institut\\w+|college)') },
  { key: 'twelfthBoard', label: 'Class 12 board', re: both(XII, 'board') },
  { key: 'twelfthYear', label: 'Class 12 passing year', re: both(XII, 'year') },
  { key: 'twelfth', label: 'Class 12 marks', re: new RegExp(`\\b${XII}\\b`) },
  { key: 'tenthSchool', label: 'Class 10 school', re: both(X, '(?:school|institut\\w+)') },
  { key: 'tenthBoard', label: 'Class 10 board', re: both(X, 'board') },
  { key: 'tenthYear', label: 'Class 10 passing year', re: both(X, 'year') },
  { key: 'tenth', label: 'Class 10 marks', re: new RegExp(`\\b${X}\\b`) },
  { key: 'collegeEmail', label: 'College email', re: COLLEGE_EMAIL },
  { key: 'email', label: 'Email', re: /\be ?mail\b/, ac: ['email'] },
  { key: 'linkedin', label: 'LinkedIn', re: /linked ?in/ },
  { key: 'github', label: 'GitHub', re: /git ?hub/ },
  { key: 'leetcode', label: 'LeetCode', re: /leet ?code/ },
  { key: 'companySite', label: 'Company website', re: /\b(?:company|start ?up|organi[sz]ation|product|business) (?:web ?site|url|link)\b/ },
  { key: 'portfolio', label: 'Portfolio or website', re: /portfolio|personal (?:web ?)?site|\bweb ?site\b/, ac: ['url'] },
  { key: 'firstName', label: 'First name', re: /\b(?:first|given) name\b|^f ?name$/, ac: ['given-name'] },
  { key: 'middleName', label: 'Middle name', re: /\bmiddle name\b/, ac: ['additional-name'] },
  { key: 'lastName', label: 'Last name', re: /\b(?:last|family) name\b|\bsurname\b|^l ?name$/, ac: ['family-name'] },
  { key: 'phone', label: 'Phone', re: /\b(?:phone|mobile|whats ?app|telephone|tel|cell)\b|\bcontact (?:no|number)\b/, ac: ['tel', 'tel-national'] },
  { key: 'dob', label: 'Date of birth', re: /\b(?:date of birth|birth ?da(?:te|y)|dob)\b/, ac: ['bday'] },
  { key: 'gender', label: 'Gender', re: /\bgender\b|^sex$/, ac: ['sex'] },
  { key: 'pincode', label: 'PIN / postal code', re: /\b(?:pin ?code|zip|zip ?code|post(?:al)? ?code)\b/, ac: ['postal-code'] },
  { key: 'rollNo', label: 'Roll / enrolment number', re: /\b(?:roll|enrol?lment|registration|student) (?:no|number|id)\b/ },
  { key: 'cgpa', label: 'CGPA', re: /\bc?gpa\b/ },
  { key: 'gradYear', label: 'Graduation year', re: /\b(?:graduation|passing|graduating) (?:year|date)\b|\byear of (?:graduation|passing)\b|\bpassout\b|^batch$/ },
  { key: 'year', label: 'Year of study', re: /\b(?:year of study|current year|study year|academic year|which year)\b|^year$/ },
  { key: 'branch', label: 'Branch / major', re: /\b(?:branch|major|speciali[sz]ation|department|stream|field of study)\b/ },
  { key: 'degree', label: 'Degree', re: /\b(?:degree|course|qualification|programme?)\b/ },
  { key: 'college', label: 'College', re: /\b(?:college|university|institut(?:e|ion))\b/ },
  { key: 'company', label: 'Company / startup', re: /^(?:(?:your|the|current|present) )*(?:company|organi[sz]ation|employer|start ?up)(?: (?:name|organi[sz]ation|company))*$|\bname of (?:the |your )?(?:company|organi[sz]ation|start ?up)\b/, ac: ['organization'] },
  { key: 'role', label: 'Job title', re: /\b(?:job title|designation|current role|your (?:role|position)(?! (?:at|in|on)\b))\b/, ac: ['organization-title'] },
  { key: 'roleDev', label: 'Job title in Developer mode', re: /(?!)/ },
  { key: 'area', label: 'Area / locality', re: AREA },
  { key: 'city', label: 'City', re: /\b(?:city|town)\b|\bwhere are you (?:based|located)\b|\bcurrent location\b/, ac: ['address-level2'] },
  { key: 'state', label: 'State', re: /\b(?:state|province)\b(?! your| why| the)/, ac: ['address-level1'] },
  { key: 'nationality', label: 'Nationality', re: /\bnationality\b|\bcitizenship\b/ },
  { key: 'country', label: 'Country', re: /\bcountry\b(?! code)/, ac: ['country-name', 'country'] },
  { key: 'address', label: 'Address', re: /\b(?:street|home|postal|residential|permanent|current|mailing)? ?address\b(?! line 2)/, ac: ['street-address', 'address-line1'] },
  { key: 'fullName', label: 'Full name', re: /^(?:(?:please )?(?:enter )?(?:your|the|full|complete|candidate s?|applicant s?|student s?|participant s?|my) ?)*name(?: \w+ (?:certificate|id|records))?$|\bfull name\b|\bwhat is your name\b/, ac: ['name'] },
];

const OTHER_PERSON = /\b(?:father|mother|parent|guardian|spouse|emergency|refere\w+|referral|referred|reference|manager|supervisor|nominee|friend|team ?mate|team|member|alternate|alternative|secondary)\b/;
const SECRET = /\b(?:password|passcode|passphrase|otp|one time|verification code|security (?:code|answer)|cvv|cvc|card (?:no|number)|credit card|debit card|account (?:no|number)|ifsc|iban|swift|routing|aadh?aa?r|pan (?:no|number|card)|ssn|social security|passport|driving licen[cs]e|voter id|upi|captcha)\b|\bpin\b(?! ?code)/;

export const norm = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')
  .replace(/\b(?:required question|required|optional)\b/g, ' ').replace(/\s+/g, ' ').trim();

type Ask = Pick<FieldInfo, 'label' | 'placeholder' | 'name' | 'autocomplete' | 'type'>;

export function isSecret(f: Ask): boolean {
  if (['password', 'hidden', 'file'].includes(f.type)) return true;
  if (/(?:^|\s)cc-|password|one-time-code/.test(f.autocomplete)) return true;
  return SECRET.test([f.label, f.placeholder, f.name].map(norm).join(' | '));
}

/** The profile entry a field asks for, or null. */
export function matchField(f: Ask): string | null {
  if (isSecret(f)) return null;
  const label = norm(f.label), placeholder = norm(f.placeholder), name = norm(f.name);
  if (OTHER_PERSON.test(`${label} | ${name}`)) return null;
  // School roll numbers and marksheets aren't in the profile, so don't guess.
  if (new RegExp(`\\b(?:${X}|${XII})\\b`).test(label) && /\b(?:roll|registration|certificate|mark ?sheet|subjects?|stream)\b/.test(label)) return null;
  if (COLLEGE_EMAIL.test(label)) return 'collegeEmail';
  if (AREA.test(label)) return 'area';
  const ac = f.autocomplete.split(/\s+/).pop() ?? '';
  const byAc = PROFILE_FIELDS.find((d) => d.ac?.includes(ac));
  if (byAc) return byAc.key;
  if (f.type === 'email') return 'email';
  // A real label is trusted over the field's internal name. Long questions are not simple facts.
  if (/^(?:why|how|describe|explain|tell|share your thoughts)\b/.test(label)) return null;
  // When help text runs on after the question, look at the question itself.
  const short = label.split(' ').length > 12 ? norm(f.label.split(/[(?\n]/)[0]) : label;
  const texts = label.length > 1 ? [short] : [placeholder, name];
  for (const t of texts) {
    if (!t || t.split(' ').length > 12) continue;
    const d = PROFILE_FIELDS.find((x) => x.re.test(t));
    if (d) return d.key;
  }
  return null;
}

const STOP = new Set('a an the of in on to for and or is are was do does did you your yours we us our i me my please what which who how with this that be have has any if it as at by from can will would tell describe briefly brief words word max maximum minimum enter'.split(' '));
const stem = (w: string) => w.replace(/(?:ing|ed|es|s)$/, '');
const words = (s: string) => new Set(norm(s).split(' ').filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w)).map(stem));

/** 0 to 1: how alike two questions are. */
export function similarity(a: string, b: string): number {
  if (norm(a) === norm(b)) return 1;
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / (A.size + B.size - both);
}

export function bestAnswer(question: string, saved: SavedAnswer[]): SavedAnswer | null {
  let best: SavedAnswer | null = null, score = 0.55;
  for (const s of saved) {
    const n = similarity(question, s.q);
    if (n >= score) { best = s; score = n + 1e-9; }
  }
  return best;
}

/** "3rd Year", "Third" and "3" are the same choice; so are "B.Tech." and "BTech". */
const ORDINAL: Record<string, string> = { first: '1', second: '2', third: '3', fourth: '4', fifth: '5' };
const canon = (s: string) => norm(s).split(' ').filter((w) => w !== 'year').map((w) => ORDINAL[w] ?? w.replace(/^(\d+)(?:st|nd|rd|th)$/, '$1')).join('');

export function pickOption(options: string[], value: string): string | null {
  const v = norm(value);
  if (!v) return null;
  return options.find((o) => norm(o) === v)
    ?? options.find((o) => canon(o) && canon(o) === canon(value))
    ?? options.find((o) => norm(o).length > 2 && (` ${norm(o)} `.includes(` ${v} `) || ` ${v} `.includes(` ${norm(o)} `)))
    ?? null;
}

/** Choices like "Undergraduate student THIRD Year" are asking for the year of study, whatever the question says. */
function pickYear(options: string[], profile: Record<string, string>): string | null {
  const year = (s: string) => { const m = norm(s).match(/\b(first|second|third|fourth|fifth|[1-5](?:st|nd|rd|th)) year\b/); return m ? canon(m[1]) : ''; };
  const mine = year(profile.year ?? '');
  if (!mine || options.filter(year).length < 2) return null;
  const same = options.filter((o) => year(o) === mine);
  const post = /\b(?:post ?graduate|pg|masters?|m ?tech|mba|msc|phd|doctoral)\b/;
  const wantPost = post.test(norm(profile.degree ?? ''));
  const fit = same.filter((o) => post.test(norm(o)) === wantPost);
  return fit.length === 1 ? fit[0] : null;
}

export type Suggestion = { value: string; from: string } | null;

export function suggest(f: FieldInfo, profile: Record<string, string>, saved: SavedAnswer[]): Suggestion {
  if (isSecret(f)) return null;
  let value = '', from = '';
  const key = matchField(f);
  if (key) {
    value = profile[key] ?? '';
    if (!value && key === 'fullName') value = [profile.firstName, profile.lastName].filter(Boolean).join(' ');
    if (!value && key === 'firstName') value = profile.fullName?.split(' ')[0] ?? '';
    if (!value && key === 'lastName') value = profile.fullName?.split(' ').slice(1).join(' ') ?? '';
    from = PROFILE_FIELDS.find((d) => d.key === key)!.label;
    if (key === 'dob' && value && f.type !== 'date') {
      const [y, m, d] = value.split('-');
      value = /mm.?dd/i.test(f.placeholder + f.label) ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
    }
  }
  if (key === 'phone' && (f.type === 'number' || f.max === 10 || /10 digit|without country code/i.test(f.label + f.placeholder))) value = value.replace(/\D/g, '').slice(-10);
  if (key === 'address' && value && (f.type === 'textarea' || /full|complete|permanent/i.test(f.label))) value = [value, profile.city, [profile.state, profile.pincode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  if (key === 'area' && value && profile.pincode && /pin ?code|zip|postal/i.test(f.label)) value = `${value}, ${profile.pincode}`;
  if (!value) {
    const s = bestAnswer(f.label || f.placeholder, saved);
    if (s) { value = s.a; from = 'Saved answer'; }
  }
  if (f.kind !== 'text' && !pickOption(f.options, value)) {
    const o = pickYear(f.options, profile);
    return o ? { value: o, from: 'Year of study' } : null;
  }
  if (!value) return null;
  if (f.kind !== 'text') {
    const o = pickOption(f.options, value);
    return o ? { value: o, from } : null;
  }
  return { value, from };
}
