<div align="center">

<img src="public/icon/128.png" width="96" alt="">

# JNG's Sidekick

**A Chrome side panel that fills forms, catches deadlines and handles small browser chores.**

No account. No API key. No server of its own.

<img src="docs/panel.png" width="860" alt="The Sidekick panel showing the Form, Dates and Later tabs">

</div>

## Why I made it

I kept typing the same details into applications, surveys and sign-up forms. Sidekick started as a fix for that, then picked up the other small jobs I kept opening new tabs for.

## Fill a form in one click

<img src="docs/card.png" align="right" width="300" alt="A small card listing three questions, the answers it will use, and a Fill 3 fields button">

Open a form and a small card shows each question with the answer it will use. Press **Fill** and you're done.

- It matches questions with wording rules, so "WhatsApp number" and "Mobile" both get your phone.
- It works on ordinary web forms and on Google Forms text and multiple-choice questions.
- It never overwrites what you typed, and **never submits a form for you**.
- Questions it doesn't know can be answered in the panel and remembered for next time.

<br clear="right">

## What else it does

| | |
|---|---|
| **Page** | Summarise, list deadlines and eligibility, explain simply, rewrite, draft a reply, or add up selected numbers |
| **Dates** | Finds dates on the page, opens them in Google Calendar and sets reminders |
| **Later** | Saves a page with a note on why you saved it, and reminds you |
| **Quick box** | `18% of 4500`, `500 usd in inr`, `remind me to call mom tomorrow 6pm`, `my linkedin` |
| **Snippets** | Type `;bio` and a space in a text box to insert saved text |
| **Two modes** | Founder and Developer, each with its own job title, bio and answers |

The floating button can be dragged, turned off everywhere, or hidden on one site.

## Install

It isn't on the Chrome Web Store, so you build it yourself. You need [Node.js](https://nodejs.org) 22 or newer and an up-to-date Chrome.

```bash
git clone https://github.com/thejng/jng-sidekick.git
cd jng-sidekick
npm install
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Press **Load unpacked** and choose the `dist/chrome-mv3` folder.
3. Reload any tabs that were already open.
4. Open the panel with the floating button or `Alt+S`, then add your details under **My info**.

To start from a file, copy `example-info.json` to `my-info.json`, edit it, and use **My info → Load a file**. Git ignores `my-info.json`, so your details stay out of the repo.

## Privacy

Sidekick needs permission to read the pages you visit, because that is how it finds forms and dates. That reading happens on your computer.

- **Stored locally:** your details stay in Chrome's extension storage. They are **not encrypted**, so don't save passwords, card details or ID numbers.
- **Skipped fields:** passwords, one-time codes, card and bank details, and Aadhaar numbers are never filled.
- **Banks and payments:** it starts switched off on sites it recognises as banks or payment pages.
- **The only request it makes itself:** currency conversions ask [Frankfurter](https://frankfurter.dev) for a rate, sending just the two currency codes.
- **Links you press:** "Add to calendar" opens Google Calendar with the event filled in. "ChatGPT" and "Claude" only open those sites.

The writing and summary tools use Chrome's built-in AI model, which runs on your computer after a one-time download of a few GB. Without it, summaries pick out key sentences, and the other tools give you a prompt to copy.

## Not supported yet

- Google Forms checkboxes, dropdowns, grids and file uploads
- Attaching files such as a resume
- Reminders while Chrome is closed (missed ones appear when you next open it)

The built-in AI has only been tested with a stand-in model so far, not the real one.

## Development

Built with TypeScript, React and [WXT](https://wxt.dev). Date reading uses [chrono](https://github.com/wanasit/chrono).

```bash
npm run dev      # live reload
npm run check    # types
npm test         # logic tests
```

Browser tests drive your installed Chrome with a temporary blank profile:

```bash
npx wxt build --mode e2e
node tests/browser.mjs form
node tests/browser.mjs page
```

If Chrome isn't in the default Windows location, set `CHROME` to its path.

| Folder | What's inside |
|---|---|
| `lib/` | Field matching, dates, calculator, text, storage and AI |
| `entrypoints/` | Background worker, page button and card, side panel, toolbar popup |
| `tests/` | Logic tests and browser tests |

---

Made by [Jatin Narayan Gupta](https://github.com/thejng)
