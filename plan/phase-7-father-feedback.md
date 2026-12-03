# Phase 7 - after the first demo to my father (3 Dec 2026)

Status: built (6a0df34), final pass done 3 Dec 2026.

## Decisions
| Topic | Decision |
|---|---|
| Scan reader | Claude Opus 5.5 reads the photo, with Sarvam's text as a second opinion |
| Short / extra cash | A "Cash differences" list, settled later; customer totals never change by themselves |
| New customer field | योजना (scheme no.), optional |
| Munshi reply script | Roman Nepali in -> Roman Nepali out; Devanagari when he writes Devanagari or the app is set to नेपाली. Never a switch to English midway |
| Confirm by voice | Already works (user tested). Verify only, fix only what is found broken |
| Month PDF and CSV | His bank form first; the customers x days register stays as a second choice |
| Form row order | Asked before export: by account no. (default) or route order. Everyone active is listed, blank when nothing was paid |
| Recharge top | Title row: title, small saved icon, date. Below: NTC/Ncell and E-load/Card. Sticky |

## What was found
- **Scan** (job 13778ce0): Sarvam takes his १ for 9, ७ for 6 or 2, ९ for 5, and his ditto marks (॥) for "11". So 100 became 900 and 15xxxx became 95xxxx. The second step only ever saw that text, never the photo.
- Tests on the same photo, judged against our own reading (his father has not checked it):
  - Sonnet 5.5, photo only: many wrong account numbers.
  - Opus 5.5, photo only: good sequences, but ४ and ५ mixed up (400 -> 500).
  - Opus 5.5, photo + Sarvam text: all 20 amounts right. Account numbers still need review: row 1 looks like 150234 but came out 150236 and was not flagged; 1539xx came out 1535xx and 1548xx / 1547xx came out 1542xx (flagged on most rows, not all). Some names are doubtful.
  - So the photo-beside-the-row review is required, not a nice extra.
- **Munshi language** (chat of 3 Dec): "Euta customer add garun" had one known word out of four needed ones, and "Niraj Jha 200" has no language at all. Both fell to English.
- **Rs 50**: `collection_day.counted_cash` = 2900 against 2950 collected. Nothing reads it afterwards, and `/today/finish` only opens today.
- **Recharge skeleton**: draws two big buttons, then a full bar; the page has one row of small pills.
- **Customer calendar**: opened without `from=month`, so More is lit; the day's details open below the fold.

## Work

### 0. Foundation (first, one person, before the agents)
- Schema, additive only: `customer.scheme_no`; `collector_settings.branch`, `collector_code`; table `cash_settlement` (collector, date, amount, how: found / own_pocket / other, note).
- **The Neon database is shared with production: `db:push` runs only after a yes.** Review the SQL first.
- All new strings in en / ne / mai, so agents do not collide in `dict.ts`.

### A. Scan
- Read the photo from R2 with Opus and a handwriting key, plus Sarvam's text. No R2 or no Anthropic key: today's path, unchanged.
- Claim the job before the model call, so overlapping polls never pay twice. Longer timeout, with a clear "reading" state.
- Names stay in Devanagari, place in brackets kept. Ditto marks expand to the row above. New columns: scheme no. and opening date (BS -> Started on).
- Code checks, not the model: 6-digit account, duplicates, a break in a rising run, odd amounts. These and the model's own doubts are marked per field.
- Review: the photo stays visible with zoom while he edits; doubtful fields first; a "check all" count before Save.
- "Read again" on an old scan, so job 13778ce0 can be re-read. It never overwrites his edits without asking.
- Same reader for the bank form photo (name, scheme, account, amount).

### B. Closing the day and cash differences
- Finish shows the result plainly: "Rs 50 short, saved in Cash differences".
- Finish opens for any past day (`/today/finish?date=`), from the Month > days list: reopen, correct, recount, close.
- Cash differences list (Month and More): date, short or extra, open or settled. Settle: found it / paid from own pocket / fix an entry on that day / other with a note. Can be undone.
- Difference = counted - collected now + settlements, so correcting an entry clears it by itself. Pure function with tests.
- Offline like the rest (queued ops). Munshi can read it and settle it with a confirm card.

### C. Month PDF and CSV in the bank's form
- A4 portrait, like his photo: संकलकको नाम, शाखा, संकलकको कोड नं., मिति; columns खाताधारीको नाम, योजना, खाता नं०, मूल्य वर्ग (blank), जम्मा रकम; कुल जम्मा रकम; नगद विवरण (note count). 25 rows a page, total on the last page.
- Export sheet first: order (account no. / route), form or register, optional note count that must match the total.
- CSV with the same columns and order. Download and Share as a real PDF (reuse `lib/reports/pdf.ts`).
- Settings: branch and collector code.
- The logo and printed wording of the bank are not copied beyond these labels.

### D. Munshi
- Reply language: more Nepali words, and a message with no signal keeps the chat's last language. Script rule as decided. Tests use the real chat lines.
- Simpler Nepali in the prompt, with examples of everyday wording; spoken and typed.
- Check every tool on the demo account, and the confirm-by-voice path in chat and Talk. Look for the tool that failed in "Saathi/Munshi" (it may have been the internet).
- `addCustomer` / `editCustomer` learn scheme no.

### E. Screens
- Recharge top as decided; skeleton redrawn to match. Saved pill -> small icon on every page.
- All skeletons checked against their real page.
- Dot-matrix loader -> plain spinner everywhere in main and admin, then remove the component and its notes in CLAUDE.md.
- Sign-in header: language as a dropdown (shadcn Select), so "Daily collection, made easy" fits on one line.
- Customer calendar: softer green, tap on a day scrolls to its details, the right bottom tab is lit.
- Customer form and profile: scheme no.

### F. Final pass (after A-E are merged)
- Every screen in Chrome in a 360x640 iframe, en / ne / mai, skeleton and loaded. Never resize the window.
- Types, tests, build. CLAUDE.md updated.

## Agents
Foundation by the main session. Then A, B, C, D, E in parallel, each owning its own files (E owns `page-skeletons.tsx`, `customer-form.tsx`, `history-client.tsx`; C owns the Month export; B owns Finish and the Month days list, after C). The main session reviews, then does F itself.

## To ask my father
1. What do 78 (form) and 12 (notebook) in the number column mean? Assumed योजना.
2. Is मूल्य वर्ग always blank?
3. (Answered: his collector code is 748.)
4. The correct account numbers and names for the 20 rows of the scanned page. They become the test for the reader.
5. What is the last column on the notebook's right page (cut off in the photo)?
