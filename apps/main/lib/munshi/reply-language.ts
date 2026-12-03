import { detectLang } from "@/lib/voice/parse"

export type ReplyLanguage = "ne" | "hi" | "mai" | "ne-roman" | "hi-roman" | "mai-roman" | "en"
export type AppLanguage = "ne" | "en" | "mai"

const words = (s: string) => new Set(s.trim().split(/\s+/))

// Common Nepali words as typed in English letters. Grammar words (lai, le, ko, cha) carry most of it;
// the rest are the bookkeeping verbs, polite forms and number words he uses with Munshi.
const NEPALI_ROMAN = words(`
    cha chha xa chhan chhu chhau chaina chhaina xaina chhainan ho haina hoina thiyo thyo thiye bhayo bhaena bhayena bhako bhaeko bhaisakyo
    garnu garnus garnuhos garnuhola gara garde gardinu gardinus gardeu garidinu garidinus garun garum garau garaun garne gareko garyo garera garchu
    paryo parne parchha parcha pardaina parchha chahiyo chahincha chahindaina chaidaina sakyo sakiyo sakincha sakdina
    diyo diyena dinu dinus dinuhos dinuhunchha deu dey diye diyeko diera liyo linu linus lyau liyera aayo aayena aaeko gayo gayena gaeko basyo
    tiryo tirnu tireko tirena tiryena tirne tirchha uthyo uthena uthaunu uthaideu
    thapa thapnu thapnus thapdinu thapdinus thapidinu thapidinus thapne thapum thapau thapideu
    rakh rakha rakhnu rakhnus rakhdinu rakhidinu rakhum rakhau rakhideu lekha lekhnu lekhnus lekhidinu lekhideu lekhum lekhiyo
    hataunu hatau hataideu metau metaunu sachyau milau milaunu sodh sodhnu bhana bhannu bhannus herna hera hernus dekhau dekhaunu dekhaunus
    sunau sunaunu bataunu bataunus chadhau chadhaunu halnu haldeu haldinu banau banaunu banaidinu banaideu saru sarnu saridinu saardeu
    bechyo bechnu becheko bechne bechera kine kinyo kineko kinnu kinera kholnu khola kholdinu kholidinu firta pharkayo farkayo
    hunchha huncha hunxa hunna hos hola holaa rahechha raichha
    euta ekta duita tinta charta paanchta dui saya sae hajar hajaar pachas bis
    rupaiya rupiya kati katti kasle kasko kaslai kun kunai kina kaha kahile kasari kasto kehi kei kohi
    aaja aja ajako aajako hijo hijoko bholi parsi ahile ahilesamma aba pheri feri ajhai
    ko lai le ma maa bata dekhi samma pani ni ra ani tara ki hajur dai didi baini sahuji sathi
    mero malai maile hamro hami hamile tapai tapain tapaai tapailai timi timro usko uslai usle unko unle unlai yo tyo yesko tesko
    naya nayaa purano baki baaki bakee rin rinn sapati byaj byaaj sawa saba sabai sabaiko dherai thorai alikati ekdam
    aru arko pasal banda bandh chhuttyau mahina mahinako dinko patak jamma ghatau ghataunu grahak hisab hisaab kitab nagad
`)

// Hindi typed in English letters (Hinglish), as a hackathon tester would type it.
const HINDI_ROMAN = words(`
    hai hain tha thi kya kitna kitni kitne kaun kisne kisko kiska kiski kab kahan kyun kaise diya diye di liya liye
    nahi nahin aaj mera mere meri mujhe hum hamara humko tum tumhara aap aapka apna
    karo karna karke kariye karenge karunga kardo kar raha rahe rahi hua hui hue hoga hogi gaya gayi chahiye
    batao bataiye dikhao dijiye dedo dena lena bolo sunao hatao jodo likho mitao badlo rakho
    wala wale wali abhi sab sabhi mein bhi aur lekin yeh woh isko usko inko unko uska uski uske iska iski inka unka
    sabse zyada jyada baad pehle phir fir sirf bas naam ka
    rupaye haan accha acha theek teen sau hazaar hazar pachaas bees
`)

// Maithili typed in English letters, as the app's own Maithili screens are written.
const MAITHILI_ROMAN = words(`
    chhai chhaik chhathi chhathin achhi chhi chhal chhalai chhalaik aai aaik aajuk kaalhi kalhi kailh kaili katek kateka kekar kekra
    delak delkai delthin deliyai delal lelak lelthin lel bhel bhelai bhelaik gel gelai nai hamar hamra ahan ahaan ahank apan
    sabh sabhak besi beshi taka okar okra ekar ekra ehi ohi karu karab karbai kahu kahiyau jodu rakhu rakhal likhu dalu badlu
    kichhu kono dosar pahine ekhan takhan jait sakait bhetal dokan karja udhar
`)

// English function words: a real English sentence has several. Nouns like "customer" or "add" are not
// counted, he mixes those into Nepali ("euta customer add garun").
const ENGLISH = words(`
    the a an is are was were has have had do does did what who whom which when where why how much many
    please can could will would should shall i me my you your he his she her it its we our they their them
    this that these those to of in on for from with and or but not yes no today yesterday tomorrow
    there here all any some still more than been be am as new give show tell let lets
`)

const romanWords = (text: string) => text.toLowerCase().match(/[a-z]+/g) ?? []

/** The language a message clearly is, or null when its words do not say (a name and a number). */
function signal(text: string, heard?: string | null): ReplyLanguage | null {
    const hint = heard?.startsWith("hi") ? "hi" : heard?.startsWith("mai") ? "mai" : heard?.startsWith("ne") ? "ne" : null
    if (/[ऀ-ॿ]/.test(text)) {
        // detectLang falls back to its second argument when no word decides, so two different
        // fallbacks agreeing means the words did decide.
        const a = detectLang(text, "ne")
        const b = detectLang(text, "hi")
        if (a === b && a !== "en") return a
        return hint ?? null
    }
    const w = romanWords(text)
    const count = (set: Set<string>) => w.filter((x) => set.has(x)).length
    const ne = count(NEPALI_ROMAN)
    const hi = count(HINDI_ROMAN)
    const mai = count(MAITHILI_ROMAN)
    const en = count(ENGLISH)
    // One hit in a short message ("mohan lai thapa"), or one with no other language in it, is enough;
    // longer English sentences need more.
    const others = (n: number) => ne + hi + mai + en - n
    const enough = (n: number) => n >= 2 || (n === 1 && (w.length <= 4 || others(n) === 0))
    if (enough(hi) && hi > ne && hi >= mai) return "hi-roman"
    if (enough(mai) && mai > ne) return "mai-roman"
    if (enough(ne) && ne >= en) return "ne-roman"
    if (en >= 2 && en > ne + hi + mai) return "en"
    if (enough(ne)) return "ne-roman"
    if (en >= 1 && !ne && !hi && !mai && w.length >= 3) return "en"
    return null
}

/**
 * Which language and script to answer in, decided in code: models drift toward one language otherwise.
 * Devanagari is told apart by its words (Hindi "है/दिया/कितना", Nepali "छ/दियो/कति", Maithili "छै/देलक/कतेक");
 * `heard` is the language Saaras detected for a spoken sentence, used when the words are not decisive.
 * A message with no telling words ("Niraj Jha 200") keeps the language of his earlier messages
 * (`previous`, oldest first), and only with none of those falls to the app's language.
 */
export function replyLanguage(text: string, heard?: string | null, o: { previous?: string[]; app?: AppLanguage } = {}): ReplyLanguage {
    const now = signal(text, heard)
    if (now) return now
    const devanagari = /[ऀ-ॿ]/.test(text)
    for (const earlier of [...(o.previous ?? [])].reverse()) {
        const l = signal(earlier)
        if (!l) continue
        // He switched script (Devanagari now, Roman before): keep the language, follow the script.
        if (devanagari) return l === "en" ? "ne" : (l.replace("-roman", "") as ReplyLanguage)
        return l
    }
    if (devanagari) return "ne"
    return o.app === "ne" ? "ne-roman" : o.app === "mai" ? "mai-roman" : "en"
}

const NAME: Record<"ne" | "hi" | "mai", string> = { ne: "Nepali", hi: "Hindi", mai: "Maithili" }

// Everyday collector wording, so the model copies how people talk rather than translating word for word.
const STYLE: Record<"ne" | "hi" | "mai", string> = {
    ne:
        "Plain everyday Nepali as a collector talks in the bazaar, never Hindi words (no का/की/के, है, नहीं, और, लेकिन, अभी, उसका, तैयार) and no English filler (no so, but, and, ok, done). " +
        "Short sentences, the verb at the end. Not word-for-word from English; no bookish words (सङ्कलन, बचत गर्नु, प्रविष्ट). " +
        "Speak to him politely (भन्नुस्, हेर्नुहुन्छ?), never तिमी forms. Nepali words for: missed day = नदिएको दिन, each = जनाको, loan = सापटी, profit = नाफा, weekdays = आइतबार...शनिबार. Examples of good replies:\n" +
        "- आज रु २,९५० उठ्यो। गनेको पैसा रु २,९०० छ, रु ५० कम छ।\n" +
        "- रमेशले आज दिएन। राम बाबु र हरि प्रसादको पसल बन्द थियो।\n" +
        "- सीता देवीको आजको रु २०० आयो। तर ३ दिनको रु ६०० बाँकी छ।\n" +
        "- अब राम बाबुकहाँ जाने, दिनको रु २००।\n" +
        "- नयाँ ग्राहकको नाम र दिनको कति हो?\n" +
        "- राम बहादुरको आजको रु ५०० लेखिदिऊँ?\n" +
        "- लेखियो।",
    hi: 'Simple Hindi, never Nepali: "सबसे ज़्यादा मोहन लाल का बाकी है, एक हज़ार रुपये।"',
    mai: 'Simple Maithili, never Nepali or Hindi (Maithili words: छै, छथि, अछि, देलनि, केकर, सभसँ, बेसी, टाका, आइ, काल्हि): "सभसँ बेसी मोहन लालक बाँकी छन्हि, एक हजार टाका।"',
}

// The same lines in English letters, the way he types Nepali on the phone.
const NEPALI_ROMAN_STYLE =
    "Plain everyday Nepali, never Hindi words (no ka/ki/ke, hai, nahi, aur, lekin, abhi, uska, taiyaar) and no English filler (no so, but, and, ok, done). " +
    "Short sentences, the verb at the end, spelled the common way (chha, bhayo, garne), only English letters. " +
    "Speak to him politely (bhannus, hernuhunchha?), never timi forms. Nepali words for: missed day = nadiyeko din, each = janako, loan = sapati, profit = nafa, Friday = Sukrabar. Examples of good replies:\n" +
    "- Aaja Rs 2,950 uthyo. Ganeko paisa Rs 2,900 chha, Rs 50 kam chha.\n" +
    "- Ramesh le aaja diyena. Ram Babu ra Hari Prasad ko pasal banda thiyo.\n" +
    "- Sita Devi ko aajako Rs 200 aayo. Tara 3 din ko Rs 600 baaki chha.\n" +
    "- Aba Ram Babu kaha jane, din ko Rs 200.\n" +
    "- Naya grahak ko naam ra din ko kati ho?\n" +
    "- Niraj Jha, din ko Rs 200, line ko antim ma thapne. Thapidiu?\n" +
    "- Lekhiyo."

/** `app` is the app's language: Roman Nepali in gets Devanagari back when the app is set to Nepali. */
export function replyLanguageRule(lang: ReplyLanguage, voice: boolean, app: AppLanguage = "en"): string {
    if (lang === "en") return "\n\nREPLY LANGUAGE FOR THIS MESSAGE: English. Do not reply in Nepali or Hindi."
    const base = lang === "hi-roman" ? "hi" : lang === "ne-roman" ? "ne" : lang === "mai-roman" ? "mai" : lang
    // Spoken replies go through a voice that reads Devanagari only.
    if (voice || lang === base || (lang === "ne-roman" && app === "ne")) {
        const spoken = voice ? " Spoken: amounts in words, not digits (दुई सय रुपैयाँ)." : ""
        return `\n\nREPLY LANGUAGE FOR THIS MESSAGE: ${NAME[base]}, written in Devanagari script only (no English letters except a name he used in English).${spoken} ${STYLE[base]}`
    }
    if (base === "hi") {
        return (
            "\n\nREPLY LANGUAGE FOR THIS MESSAGE: Hindi written in English letters (Hinglish), the way he typed it, " +
            'e.g. "Ram Kirana ka aaj Rs 200 mark karne ke liye taiyaar hai. Save karun?" No Devanagari, no Nepali.'
        )
    }
    if (base === "mai") {
        return (
            "\n\nREPLY LANGUAGE FOR THIS MESSAGE: Maithili written in English letters, the way he typed it, " +
            'e.g. "Ram Kirana ke aaj Rs 200 jama karbai? Haan kahu." No Devanagari, no Nepali or Hindi words, no English sentences.'
        )
    }
    return (
        "\n\nREPLY LANGUAGE FOR THIS MESSAGE: Nepali written in English letters (Roman Nepali), the way he typed it. " +
        "No Devanagari and no English sentences. Names and amounts stay as they are. " +
        NEPALI_ROMAN_STYLE
    )
}
