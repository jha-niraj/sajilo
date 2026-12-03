export type ScanKind = "customers" | "collections" | "loans"

/** How his hand writes Devanagari digits, learnt from his notebook and the bank's deposit form. */
export const HANDWRITING_KEY = `His handwriting (every digit he writes is Devanagari, never Latin, even when it looks Latin):
- १ (1) looks like a Latin 9. So "900" is १०० (100) and "9x0234" is १५०२३४.
- ७ (7) looks like a Latin 6 (sometimes a 2). A digit shaped like a Latin 6 is his ७, not ६.
- ९ (9) looks like a Latin S or 5. In his hand a Latin-5 or S shape is ९, not ५.
- ८ (8) looks like a Latin T or c, sometimes close to a 2; his २ has a flat base.
- ६ (6) is the curly Devanagari ६, like a reversed 3 with a tail, never a Latin-6 shape.
- ५ (5) looks like a y or an x, or a 4 with two open arms and a straight tail. Compare any doubtful 5-like digit with his ५ elsewhere on the page (in amounts like ५० and १५०) before deciding.
- ४ (4) has a closed loop at the bottom, like an 8 open at the top.
- Ditto marks (॥, 11, " or ,,) in a cell mean: the same as the row above. Expand them; never read them as the number 11.`

const RULES = `Read the table from the image, row by row, top to bottom. The photo is the source of truth.
A second reader (OCR) also read this page; its text is given below. It writes Latin digits and maps his shapes, not his meaning: its 9 is usually his १; its 6 or 2 is usually his ७; its 5 can be his ५ or his ९ (look at the photo: ९ is S-like, ५ is y-like); its 11 is a ditto mark. Where it writes 4 or 5 it is usually right about ४ versus ५. Use it as a second opinion, never over what you clearly see.
Account numbers are 6 digits and usually rise down the page, often by one, in runs with big jumps between runs. Use that to settle a doubtful digit, never to invent one. Before answering, look at each place where one run ends and the next begins: if the two would join into one run by reading a single doubtful digit differently (for example 204056, 204057 followed by 204100 and 204101, where an S-shaped 5 is really ९: 204096, 204097, 204100), look at that digit in the photo again and choose the reading the photo supports.
Write names exactly as written, in Devanagari, with the place in brackets kept: "राम साह (बर्धवा)". Do not translate or correct spellings.
Dates are Bikram Sambat. A short year like ०८३ or 83 means 2083. Write a date as {"year":2083,"month":2,"day":1} (month 1 = Baishakh), or null.
Amounts are rupees as plain numbers.
For every row, list in "doubt" each field you are not sure of ("name", "account", "scheme", "amount", "date", "phone", "rate"), and say why in "note" in a few English words (for example "last digit 4 or 6"). Mark honestly: he checks the marked fields against the photo. A value copied by a ditto mark is not doubtful for that reason alone. "confidence" is "low" when anything in the row is doubtful.
Skip headings, totals and empty rows. Never invent a row. Return ONLY one JSON object.`

const SHAPES: Record<ScanKind, string> = {
    customers: `The page is a LIST OF CUSTOMERS: either his notebook (name (village) | खाता नं. account | a scheme number column, often ditto | daily amount | on the right page the date the account was opened, like ०८३।२।१) or the bank's deposit form (खाताधारीको नाम | योजना scheme | खाता नं० account | मूल्य वर्ग | जम्मा रकम).
On the deposit form the amount is a deposit total, not a daily amount: put it in "note" ("deposit Rs 2000") and leave dailyAmount null.
Return {"rows":[{"name":"...","accountNo":"150234","schemeNo":"12","dailyAmount":400,"openedOn":{"year":2083,"month":2,"day":1},"phone":null,"confidence":"high","doubt":[],"note":null}]} with Latin digits in accountNo, schemeNo and numbers.`,
    collections: `The page records PAST DAILY COLLECTIONS: who paid how much on which date. It may be a table with names as rows and dates as columns, or a list per day.
Return one row per (person, date) payment: {"rows":[{"name":"...","date":{"year":2083,"month":6,"day":12},"amount":200,"confidence":"high","doubt":[],"note":null}]}. If only day numbers are written, use the current BS year and month. Skip blank or zero cells.`,
    loans: `The page records MONEY HE LENT, usually with amount, date given, and interest as "Rs X per 100 per month" (सयकडा).
Return {"rows":[{"name":"...","amount":20000,"date":{"year":2083,"month":5,"day":3},"ratePer100":2,"phone":null,"confidence":"high","doubt":[],"note":null}]}. ratePer100 is null if not written.`,
}

export function photoSystemPrompt(kind: ScanKind): string {
    return `You read a photo of a page handwritten by a bank daily-savings collector in Nepal.\n\n${HANDWRITING_KEY}\n\n${RULES}\n\n${SHAPES[kind]}`
}

export function photoUserPrompt(bsToday: { year: number; month: number; day: number }, ocrText: string): string {
    const ocr = ocrText.trim() ? ocrText.slice(0, 20_000) : "(none)"
    return `Current BS date: ${bsToday.year}-${bsToday.month}-${bsToday.day}\n\nOCR TEXT (second opinion):\n${ocr}\n\nReturn only the JSON object.`
}
