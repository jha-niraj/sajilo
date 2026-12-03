import { describe, expect, it } from "vitest"
import { replyLanguage, replyLanguageRule } from "./reply-language"

describe("replyLanguage", () => {
    it.each([
        ["Mohan Dairy lai naya customer thapa, daily 250", "ne-roman"],
        ["aaja kasle tiryo?", "ne-roman"],
        ["kati baki cha", "ne-roman"],
        ["Ram Kirana le 200 diyo", "ne-roman"],
        ["Shyam ko rin kati cha", "ne-roman"],
        ["आज कसले तिरेन?", "ne"],
        ["Who has not paid today?", "en"],
        ["Add Mohan Dairy as a new customer, 250 daily", "en"],
        ["How much is still out in loans?", "en"],
        ["आज किसने पैसा नहीं दिया?", "hi"],
        ["राम बहादुर ने कितना दिया है?", "hi"],
        ["आइ के नै देलक?", "mai"],
        ["राम बहादुर कतेक देलकै?", "mai"],
        ["aaj kisne paisa nahi diya?", "hi-roman"],
        ["sabse zyada kiska baaki hai", "hi-roman"],
        ["Ram Bahadur ne kitna diya", "hi-roman"],
    ])("%s -> %s", (text, want) => {
        expect(replyLanguage(text)).toBe(want)
    })

    // His chat of 3 Dec 2026: the last two fell to English.
    it.each([
        ["Aaja ko kati collection bhayo", "ne-roman"],
        ["Sita devi le aaja paisa diyo ki diyena", "ne-roman"],
        ["Euta customer add garun", "ne-roman"],
        ["naya customer thapnu paryo", "ne-roman"],
        ["Ram Babu ko daily aba 300 ho", "ne-roman"],
        ["Ram Bahadur paanch saya, Sita dui saya", "ne-roman"],
        ["Ram Babu ka phone 9812345678 hai", "hi-roman"],
        ["Add the customer", "en"],
        ["Let's record that.", "en"],
        ["aai katek bhel", "mai-roman"],
    ])("demo line %s -> %s", (text, want) => {
        expect(replyLanguage(text)).toBe(want)
    })

    it("a message with no language words keeps the language of the chat", () => {
        const previous = ["Aaja ko kati collection bhayo", "Sita devi le aaja paisa diyo ki diyena", "Euta customer add garun"]
        expect(replyLanguage("Niraj Jha 200", null, { previous })).toBe("ne-roman")
        expect(replyLanguage("Next please", null, { previous })).toBe("ne-roman")
        expect(replyLanguage("Niraj Jha 200", null, { previous: ["Who has not paid today?"] })).toBe("en")
        expect(replyLanguage("Niraj Jha 200", null, { previous: ["आज कसले तिरेन?"] })).toBe("ne")
        expect(replyLanguage("राम बहादुर पाँच सय", null, { previous: ["aaj kisne paisa nahi diya?"] })).toBe("ne")
        expect(replyLanguage("राम बहादुर पाँच", null, { previous: ["aaj kisne paisa nahi diya?"] })).toBe("hi")
        // He really writes English: English back, whatever came before.
        expect(replyLanguage("Who has not paid today?", null, { previous })).toBe("en")
    })

    it("with no history, a message with no language words follows the app", () => {
        expect(replyLanguage("Niraj Jha 200")).toBe("en")
        expect(replyLanguage("Niraj Jha 200", null, { app: "ne" })).toBe("ne-roman")
        expect(replyLanguage("Niraj Jha 200", null, { app: "mai" })).toBe("mai-roman")
    })

    it("Roman Nepali gets Devanagari back when the app is in Nepali", () => {
        expect(replyLanguageRule("ne-roman", false, "ne")).toContain("Devanagari script only")
        expect(replyLanguageRule("ne-roman", false, "en")).toContain("Roman Nepali")
        expect(replyLanguageRule("ne-roman", false, "mai")).toContain("Roman Nepali")
        expect(replyLanguageRule("mai-roman", false, "mai")).toContain("Maithili written in English letters")
        expect(replyLanguageRule("mai-roman", true, "mai")).toContain("Maithili, written in Devanagari")
    })

    it("the Nepali style shows everyday lines and bans Hindi and English filler", () => {
        const roman = replyLanguageRule("ne-roman", false)
        expect(roman).toContain("Sita Devi ko aajako Rs 200 aayo")
        expect(roman).toContain("no so, but")
        expect(replyLanguageRule("ne", false)).toContain("लेखिदिऊँ")
    })

    it("speaks Devanagari for Roman Nepali in voice", () => {
        expect(replyLanguageRule("ne-roman", true)).toContain("Devanagari")
        expect(replyLanguageRule("ne-roman", false)).toContain("Roman Nepali")
    })

    it("a spoken sentence with no telling words follows what Saaras heard", () => {
        expect(replyLanguage("राम बहादुर पाँच सौ", "hi-IN")).toBe("hi")
        expect(replyLanguage("राम बहादुर पाँच सय", "ne-IN")).toBe("ne")
        expect(replyLanguageRule("hi", true)).toContain("Hindi, written in Devanagari")
        expect(replyLanguageRule("hi-roman", false)).toContain("Hinglish")
        expect(replyLanguageRule("mai", true)).toContain("Maithili")
    })
})
