import { describe, expect, it } from 'vitest';
import { calculate, currencyQuery } from '../lib/calc';
import { calendarUrl, findDates, meetingLink, parseReminder } from '../lib/dates';
import { bestAnswer, inMode, isSecret, matchField, profileFor, suggest, type FieldInfo } from '../lib/fields';
import { chunk, isPrivateSite, quickSummary } from '../lib/text';

const calc = (s: string) => calculate(s)?.text.replace(/,/g, '') ?? null;
describe('calculator', () => {
  it.each([
    ['18% of 4500', '810'], ['4500 + 18%', '5310'], ['4500 - 10%', '4050'], ['2+3*4', '14'], ['(2+3)*4', '20'],
    ['-2^2', '-4'], ['2^3^2', '512'], ['1,20,000 / 12', '10000'], ['₹1,200 x 3', '3600'], ['50% * 200', '100'],
    ['5 km in miles', '3.1069 mi'], ['100 f to c', '37.7778 °C'], ['6 feet in cm', '182.88 cm'], ['45/60 in %', '75%'],
    ['8.2 cgpa', '77.9%'], ['avg 8, 9, 10', '9'], ['sum 1 2 3', '6'], ['100 - 20 - 5', '75'],
  ])('%s', (q, a) => expect(calc(q)).toBe(a));
  it.each(['hello', '12 34', '1/0', '2+', 'my linkedin', '42', '5 km in kg', 'what is 5g'])('ignores %s', (q) => expect(calc(q)).toBeNull());
  it('reads currency', () => {
    expect(currencyQuery('$500 in inr')).toEqual({ amount: 500, from: 'USD', to: 'INR' });
    expect(currencyQuery('1,000 eur to usd')).toEqual({ amount: 1000, from: 'EUR', to: 'USD' });
  });
});

const now = new Date(2026, 11, 22, 10, 0);
describe('dates', () => {
  it('finds a deadline, day first', () => {
    const [d] = findDates('Results came out on 1 March 2024.\nLast date to apply: 05/01/2027. Fee is 500.', now);
    expect(new Date(d.start).toDateString()).toBe('Tue Jan 05 2027');
    expect(d.deadline).toBe(true);
    expect(d.hasTime).toBe(false);
  });
  it('reads a meeting with a range', () => {
    const [d] = findDates('Let us meet on 28 December from 3pm to 4:30pm on Zoom.', now);
    expect(new Date(d.start).getHours()).toBe(15);
    expect((d.end! - d.start) / 60000).toBe(90);
  });
  it('ignores past dates and plain numbers', () => expect(findDates('Rated 3.5 by 10-12 people since 4 May 2021', now)).toEqual([]));
  it('makes calendar links', () => {
    const all = new URL(calendarUrl({ title: 'A & B', start: +new Date(2026, 11, 31, 12), end: null, hasTime: false }));
    expect(all.searchParams.get('dates')).toBe('20261231/20270101');
    expect(all.searchParams.get('text')).toBe('A & B');
  });
  it('finds meeting links', () => expect(meetingLink('Join (https://meet.google.com/abc-defg-hij) now')).toBe('https://meet.google.com/abc-defg-hij'));
  it('reads reminders', () => {
    const r = parseReminder('remind me to call mom tomorrow 6pm', now) as { text: string; at: number };
    expect(r.text).toBe('call mom');
    expect(new Date(r.at).toString()).toContain('Dec 23 2026 18:00');
    const r2 = parseReminder('remind me in 20 minutes to check the oven', now) as { text: string; at: number };
    expect(r2.text).toBe('check the oven');
    expect(r2.at - +now).toBe(20 * 60000);
    expect(parseReminder('remind me to breathe', now)).toHaveProperty('error');
    expect(parseReminder('what time is it', now)).toBeNull();
  });
});

const f = (label: string, extra: Partial<FieldInfo> = {}): FieldInfo =>
  ({ id: 0, kind: 'text', label, placeholder: '', name: '', autocomplete: '', type: 'text', value: '', options: [], ...extra });
describe('form fields', () => {
  it.each([
    ['Name', 'fullName'], ['Your Full Name *', 'fullName'], ['First Name', 'firstName'], ['Email Address', 'email'],
    ['College Name', 'college'], ['Company name', 'company'], ['WhatsApp Number', 'phone'], ['PIN Code', 'pincode'],
    ['Where are you based?', 'city'], ['LinkedIn Profile URL', 'linkedin'], ['Current CGPA', 'cgpa'], ['Date of Birth', 'dob'],
    ['Year of Study', 'year'], ['Residential Address', 'address'], ['Year of graduation', 'gradYear'],
    ['College Email ID', 'collegeEmail'], ['Class 12 School Name', 'twelfthSchool'], ['12th percentage', 'twelfth'], ['Class X passing year', 'tenthYear'],
    ['10th Board', 'tenthBoard'], ['Startup website', 'companySite'], ['Nationality', 'nationality'], ['Current Company', 'company'], ['Startup / Company Name', 'company'], ['Name of your startup', 'company'], ['Middle name', 'middleName'],
  ])('%s -> %s', (l, k) => expect(matchField(f(l))).toBe(k));
  it.each(["Father's Name", 'Emergency contact number', 'Team name', 'Project name', 'Why do you want to join our company?', 'Referral email', 'Event name', 'Monthly revenue of your startup', 'Stage of company', 'Class 12 roll number', '10th marksheet link', 'Please state your reasons'])(
    'leaves %s alone', (l) => expect(matchField(f(l))).toBeNull());
  it.each(['Password', 'Aadhaar Number', 'PAN Card', 'Card number', 'Enter OTP', 'UPI PIN', 'CVV', 'Passport number', 'Bank account number'])(
    'never touches %s', (l) => expect(isSecret(f(l))).toBe(true));
  it('does not mistake PIN code for a secret', () => expect(isSecret(f('PIN code'))).toBe(false));
  it('uses the internal name only without a label', () => {
    expect(matchField(f('', { name: 'firstName' }))).toBe('firstName');
    expect(matchField(f('Favourite colour', { name: 'email' }))).toBeNull();
  });
  it('reuses saved answers to similar questions only', () => {
    const saved = [{ q: 'Tell us about a project you built', a: 'X' }, { q: 'Why do you want to join us?', a: 'Y' }];
    expect(bestAnswer('Describe a project you have built', saved)?.a).toBe('X');
    expect(bestAnswer('What is your favourite food?', saved)).toBeNull();
  });
  it('adapts to the field', () => {
    const p = { phone: '+91 9999900000', year: '3rd Year', degree: 'B.Tech.', address: '1 Road', city: 'Delhi', state: 'Delhi', pincode: '110001', collegeEmail: 'a@b.edu', email: 'a@c.com' };
    expect(suggest(f('Mobile', { max: 10 }), p, [])?.value).toBe('9999900000');
    expect(suggest(f('Mobile'), p, [])?.value).toBe('+91 9999900000');
    for (const o of ['3', '3rd', 'Third Year']) expect(suggest(f('Year of study', { kind: 'select', options: ['1', o] }), p, [])?.value).toBe(o);
    expect(suggest(f('Degree', { kind: 'select', options: ['MTech', 'BTech'] }), p, [])?.value).toBe('BTech');
    expect(suggest(f('Address', { type: 'textarea' }), p, [])?.value).toBe('1 Road, Delhi, Delhi 110001');
    expect(suggest(f('College email', { type: 'email', autocomplete: 'email' }), p, [])?.value).toBe('a@b.edu');
  });
  it('handles the DTU commuter survey', () => {
    const p = { role: 'Founder', year: '3rd Year', degree: 'B.Tech.', rollNo: '24/X/1', area: 'Old Town', pincode: '110001' };
    const options = ['Undergraduate student FIRST Year (eg.B.Tech 1st Year)', 'Undergraduate Student SECOND Year (eg.B.Tech. 2nd Year)', 'Undergraduate Student THIRD Year (eg.B.Tech. 3rd Year)', 'Undergraduate Student FOURTH Year (egB.Tech. 4th Year)', 'Postgraduate Student THIRD Year', 'Faculty'];
    expect(suggest(f('What is your role at DTU?', { kind: 'radio', options }), p, [])?.value).toBe(options[2]);
    expect(suggest(f('What is your role at DTU?'), p, [])).toBeNull();
    expect(suggest(f('Enter Your Roll No. (if student/scholar)If faculty/staff/etc.- write NA if it does not apply'), p, [])?.value).toBe('24/X/1');
    expect(suggest(f('If you live off-campus, in which area / district of Delhi-NCR do you live? Please provide the area with Pin Code.'), p, [])?.value).toBe('Old Town, 110001');
    for (const q of ['Since when are you associated with DTU?', 'Select the year for which you are filling the data.', 'Research area', 'Area of interest']) expect(suggest(f(q), p, []), q).toBeNull();
    expect(suggest(f('Select the year for which you are filling the data.', { kind: 'radio', options: ['2024', '2025', '2026'] }), p, [])).toBeNull();
  });
  it('switches between modes', () => {
    const p = { role: 'Founder & CEO', roleDev: 'Full-Stack Developer' };
    const a = [{ q: 'Tell us about yourself', a: 'shared' }, { q: 'Tell us about yourself', a: 'dev', mode: 'developer' as const }, { q: 'Tech stack', a: 'stack' }];
    expect(suggest(f('Designation'), profileFor(p, 'founder'), [])?.value).toBe('Founder & CEO');
    expect(suggest(f('Designation'), profileFor(p, 'developer'), [])?.value).toBe('Full-Stack Developer');
    expect(bestAnswer('Tell me about yourself', inMode(a, 'developer'))?.a).toBe('dev');
    expect(bestAnswer('Tell me about yourself', inMode(a, 'founder'))?.a).toBe('shared');
    expect(bestAnswer('Tech stack', inMode(a, 'developer'))?.a).toBe('stack');
  });
  it('formats and picks', () => {
    const p = { fullName: 'Asha Rao', dob: '2005-03-09', gender: 'Female' };
    expect(suggest(f('First name'), p, [])?.value).toBe('Asha');
    expect(suggest(f('Date of birth'), p, [])?.value).toBe('09/03/2005');
    expect(suggest(f('Date of birth', { type: 'date' }), p, [])?.value).toBe('2005-03-09');
    expect(suggest(f('Gender', { kind: 'radio', options: ['Male', 'Female'] }), p, [])?.value).toBe('Female');
  });
});

describe('text', () => {
  it('summarises', () => expect(quickSummary('The solar plant opened in Rajasthan this week with a large crowd. '.repeat(3) + 'Bananas are yellow fruit that people sometimes enjoy eating daily.', 2)).toHaveLength(2));
  it('splits without losing text', () => {
    const t = Array.from({ length: 400 }, (_, i) => `line ${i} of the page`).join('\n');
    const { parts, cut } = chunk(t, 2000, 9);
    expect(cut).toBe(false);
    expect(parts.join('\n').replace(/\s+/g, '')).toBe(t.replace(/\s+/g, ''));
  });
  it('knows private sites', () => {
    for (const h of ['netbanking.hdfcbank.com', 'www.paypal.com', 'onlinesbi.sbi', 'retail.sbi.bank.in', 'checkout.stripe.com']) expect(isPrivateSite(h), h).toBe(true);
    for (const h of ['www.bankrate-news.com', 'github.com', 'docs.google.com', 'embankment.org']) expect(isPrivateSite(h), h).toBe(false);
  });
});
