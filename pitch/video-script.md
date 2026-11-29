# Sajilo - demo video script (2:50)

Record on the live app, **sajilo.gurukulhq.com**, signed in as the demo book (phone 9503517330, PIN 3110, collector "Ram Prasad Jha"). Use a real Android phone with screen recording set to **device audio + microphone**, so Munshi's voice is in the video. Talk to the camera only in parts 1 and 4; in the middle, show the screen while you speak to Munshi.

Speak Hindi in the demo so the judges follow every line; one Nepali line shows it works in both.

## 1. The problem (0:00 - 0:25)
Screen: the landing page hero, then scroll slowly through the Story.

> "This is my father. Every evening from four to eight he walks shop to shop collecting small daily savings, Rs 50 here, Rs 500 there, and writes every rupee twice in a red notebook. At night the bag of cash has to match the book. In India the same work is done by pigmy agents, bank mitras and every kirana with an udhaar book. They all write. None of them want to type."

## 2. The solution in one line (0:25 - 0:38)
Screen: sign in with the PIN, land on Munshi (the sky orb), tap it once.

> "Sajilo is a ledger you talk to. Tap once and just talk. Nothing is saved until you say haan."

## 3. Demo (0:38 - 2:30)
Tap the orb **once**. It keeps listening until you stop, so do not tap between lines. Let each reply play, and cut the silences when you edit.

| At | Moment | You say | What happens |
|---|---|---|---|
| 0:38 | Where do I start | "Aaj pehle kiske paas jaana hai?" | "Agla Ram Bahadur, 500." (answered on the phone, instantly) |
| 0:48 | Two entries, a look-alike name | "Ram Bahadur paanch sau, Sita do sau" | Two cards in the sheet; it asks "Sita Devi ya Sita Kumari?" |
| | | "Sita Kumari" ... "haan" | Both saved; the Undo bar shows |
| 1:08 | Next shop | "Agla" ... "haan" | Ram Babu's card at his Rs 200, saved |
| 1:18 | A mistake is one word | "Galti" | Ram Babu's save is undone |
| 1:25 | It catches a repeat | "Ram Bahadur paanch sau" ... "nahi" | "Already saved today, again?"; the card goes |
| 1:38 | Udhaar on recharge | "Bikash ko do sau recharge udhaar" ... "NTC load" ... "haan" | Asks NTC or Ncell, load or card; saved as udhaar |
| 1:55 | Ask anything (Claude) | "Sabse zyada kiska baaki hai?" | Spoken in Hindi: Mohan Lal, Rs 1,000, then the next two |
| 2:05 | Same thing in Nepali | "Aaja kasle tireko chhaina?" | Answers in Nepali, with the list on screen |
| 2:12 | Change a customer by voice | "Ramesh ka phone 9812345678 hai" ... "haan" | A Confirm card "Change Ramesh, phone 98..."; saved |
| 2:22 | Close the day | "Aaj ka hisaab band karo" ... say the amount it tells you ... "haan" | The day is closed |

Optional, only if you are under time: turn on airplane mode, say "Hari Prasad teen sau" ... "haan", show "1 waiting", turn it off and it syncs.

## 4. Why it matters and what's next (2:30 - 2:50)
Screen: the Today list, then the printed month register, then back to you.

> "Nothing saves without his haan, look-alike names are always asked, repeats are caught, and anything can be undone. It understands Hindi, Nepali and Maithili. Next month my father runs his whole book on it, then ten collectors from his branch, then a pigmy-agent pilot here in Bengaluru with Kannada. Sajilo: he says it, Sajilo writes it."

## Checklist before recording
- Right before you record: `pnpm --filter @repo/db db:seed-demo`. The book starts fresh: nobody has paid today, and Mohan Lal owes the most.
- Do one dry run, then re-seed before the real take. The take changes the book: entries, Ramesh's phone and the closed day.
- App language English. Allow the microphone. Keep the phone about 20 cm from your mouth, in a quiet room.
- On loudspeaker, if Munshi cuts itself off, lower the phone volume a little or use earphones with a mic.
- For the optional offline step: tap "Get offline voice" on Munshi once while online.
- Upload to YouTube as Unlisted. Check the length is 3:00 or less.
