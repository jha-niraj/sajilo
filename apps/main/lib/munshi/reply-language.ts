import { detectLang } from "@/lib/voice/parse"

export type ReplyLanguage = "ne" | "hi" | "mai" | "ne-roman" | "hi-roman" | "en"

// Common Nepali words as typed in English letters. Grammar words (lai, le, ko, cha) carry most of it;
// the rest are the bookkeeping verbs and nouns he uses with Munshi.
const NEPALI_ROMAN = new Set(
    (
        "cha chha chaina chhaina ho haina hoina thiyo thyo bhayo bhaena bhako bhaeko garnu garnus garnuhos gara garde gardinu " +
        "gareko garyo diyo dinu dinus deu dey diye diyeko liyo linu linus lyau tiryo tirnu tireko tirena tiryena tirne " +
        "rupaiya rupiya kati kasle kasko kaslai kun kunai kina kaha kahile kasari kasto aaja aja ajako hijo bholi parsi " +
        "lai le ma maa bata dekhi samma pani ni ra ani tara hajur dai didi baini sahuji sathi mero hamro tapai timi " +
        "thapa thapnu thapdinu thapne naya nayaa purano baki baaki bakee rin rinn sapati byaj byaaj sawa saba sabai dherai thorai " +
        "aru arko pasal bandh chhuttyau mahinako dinko patak jamma ghatau ghataunu " +
        "hataunu hatau metau metaunu sachyau milau sodh bhana bhannu herna hera dekhau dekhaunu chahiyo chahincha parchha parcha " +
        "aayo aaeko gayo gaeko basyo rakh rakha rakhnu rakhdinu hunchha huncha hos hola holaa"
    ).split(/\s+/),
)

// Hindi typed in English letters (Hinglish), as a hackathon tester would type it.
const HINDI_ROMAN = new Set(
    (
        "hai hain tha thi the kya kitna kitni kitne kaun kisne kisko kiska kab kahan kyun kaise diya diye di liya liye " +
        "nahi nahin mat aaj kal mera mere meri tum aap apna karo karna karke kar raha rahe rahi hua hui hue chahiye batao bataiye " +
        "wala wale wali abhi sab sabhi log mein bhi aur lekin yeh woh ye wo isko usko inko unko sabse zyada jyada kam baad pehle " +
        "rupaye dena lena dedo dijiye haan accha acha theek thik bolo sunao dikhao hatao"
    ).split(/\s+/),
)

/**
 * Which language and script to answer in, decided in code: models drift toward one language otherwise.
 * Devanagari is told apart by its words (Hindi "है/दिया/कितना", Nepali "छ/दियो/कति", Maithili "छै/देलक/कतेक");
 * `heard` is the language Saaras detected for a spoken sentence, used when the words are not decisive.
 */
export function replyLanguage(text: string, heard?: string | null): ReplyLanguage {
    const hint = heard?.startsWith("hi") ? "hi" : heard?.startsWith("mai") ? "mai" : heard?.startsWith("en") ? "en" : "ne"
    if (/[ऀ-ॿ]/.test(text)) {
        const l = detectLang(text, hint === "en" ? "ne" : hint)
        return l === "en" ? "ne" : l
    }
    const words = text.toLowerCase().match(/[a-z]+/g) ?? []
    const ne = words.filter((w) => NEPALI_ROMAN.has(w)).length
    const hi = words.filter((w) => HINDI_ROMAN.has(w)).length
    // One hit in a short message ("mohan lai thapa") is enough; longer English sentences need more.
    const enough = (n: number) => n >= 2 || (n === 1 && words.length <= 4)
    if (enough(hi) && hi > ne) return "hi-roman"
    if (enough(ne)) return "ne-roman"
    return "en"
}

const NAME: Record<"ne" | "hi" | "mai", string> = { ne: "Nepali", hi: "Hindi", mai: "Maithili" }

// One line in each, so the model hears the difference: the three share a script but not their words.
const STYLE: Record<"ne" | "hi" | "mai", string> = {
    ne: 'Simple Nepali, never Hindi: "सबैभन्दा धेरै मोहन लालको बाँकी छ, एक हजार रुपैयाँ।"',
    hi: 'Simple Hindi, never Nepali: "सबसे ज़्यादा मोहन लाल का बाकी है, एक हज़ार रुपये।"',
    mai: 'Simple Maithili, never Nepali or Hindi (Maithili words: छै, छथि, अछि, देलनि, केकर, सभसँ, बेसी, टाका, आइ, काल्हि): "सभसँ बेसी मोहन लालक बाँकी छन्हि, एक हजार टाका।"',
}

export function replyLanguageRule(lang: ReplyLanguage, voice: boolean): string {
    if (lang === "en") return "\n\nREPLY LANGUAGE FOR THIS MESSAGE: English. Do not reply in Nepali or Hindi."
    const base = lang === "hi-roman" ? "hi" : lang === "ne-roman" ? "ne" : lang
    // Spoken replies go through a voice that reads Devanagari only.
    if (voice || lang === base) {
        return `\n\nREPLY LANGUAGE FOR THIS MESSAGE: ${NAME[base]}, written in Devanagari script only (no English letters except a name he used in English). ${STYLE[base]}`
    }
    if (base === "hi") {
        return (
            "\n\nREPLY LANGUAGE FOR THIS MESSAGE: Hindi written in English letters (Hinglish), the way he typed it, " +
            'e.g. "Ram Kirana ka aaj Rs 200 mark karne ke liye taiyaar hai. Save karun?" No Devanagari, no Nepali.'
        )
    }
    return (
        "\n\nREPLY LANGUAGE FOR THIS MESSAGE: Nepali written in English letters (Roman Nepali), the way he typed it, " +
        'e.g. "Ram Kirana ko aaja Rs 200 tireko mark garne tayari gare. Save garum?" ' +
        "No Devanagari and no English sentences. Names and amounts stay as they are."
    )
}
