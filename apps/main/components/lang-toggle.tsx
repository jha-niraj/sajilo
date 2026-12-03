"use client"

import { cn } from "@repo/ui/lib/utils"
import { Languages } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger } from "@repo/ui/components/ui/select"
import { useI18n } from "@/lib/i18n"
import { LANGS, type Lang } from "@/lib/dict"

const LABEL: Record<Lang, string> = { en: "English", ne: "नेपाली", mai: "Maithili" }

export function LangToggle({ onChange, className }: { onChange?: (lang: Lang) => void; className?: string }) {
    const { lang, setLang } = useI18n()
    const pick = (l: Lang) => {
        setLang(l)
        onChange?.(l)
    }
    return (
        <div className={cn("inline-flex rounded-full bg-paper-2 p-1 text-sm font-medium", className)} role="group" aria-label="Language">
            {LANGS.map((l) => (
                <button
                    key={l}
                    type="button"
                    onClick={() => pick(l)}
                    aria-pressed={lang === l}
                    className={cn(
                        "rounded-full px-3 py-1.5 transition-colors",
                        lang === l ? "bg-card text-ink shadow-sm" : "text-ink-3",
                    )}
                >
                    {LABEL[l]}
                </button>
            ))}
        </div>
    )
}

const SHORT: Record<Lang, string> = { en: "EN", ne: "NE", mai: "MAI" }

/** The same choice as a compact dropdown (short code in the header, full names in the list), for sign-in and sign-up. */
export function LangSelect({ className }: { className?: string }) {
    const { lang, setLang } = useI18n()
    return (
        <Select value={lang} onValueChange={(v) => setLang(v as Lang)}>
            <SelectTrigger
                aria-label={`Language: ${LABEL[lang]}`}
                className={cn(
                    "h-10 w-auto shrink-0 gap-1 rounded-full border-transparent bg-paper-2 px-3 text-[14px] font-semibold text-ink-2 shadow-none focus:ring-2 focus:ring-saffron",
                    className,
                )}
            >
                <Languages className="h-4 w-4 text-ink-3" aria-hidden />
                <span>{SHORT[lang]}</span>
            </SelectTrigger>
            <SelectContent align="end" className="rounded-2xl border-line bg-card">
                {LANGS.map((l) => (
                    <SelectItem key={l} value={l} className="min-h-11 rounded-xl text-[16px] text-ink focus:bg-paper-2 data-[state=checked]:bg-saffron-soft">
                        {LABEL[l]}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    )
}
