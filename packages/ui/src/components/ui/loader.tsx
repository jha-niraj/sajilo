"use client";

import { Spinner } from "./spinner";

interface LoaderProps {
    /** Visual size in px (default 32) */
    size?: number;
    /** Ignored: left from the dot-matrix loader so older call sites still compile */
    dotSize?: number;
    /** Optional wrapper className */
    className?: string;
    /** Aria label (default "Loading") */
    label?: string;
}

/** Full-page centred loader */
export function PageLoader({ label = "Loading" }: { label?: string }) {
    return (
        <div className="flex min-h-screen items-center justify-center bg-white dark:bg-neutral-950">
            <Spinner size={32} label={label} className="text-neutral-500" />
        </div>
    );
}

/** Inline / inline-flex loader for buttons, cards, etc. */
export function Loader({ size = 32, className, label = "Loading" }: LoaderProps) {
    return (
        <span className={className ? `inline-flex ${className}` : "inline-flex"}>
            <Spinner size={size} label={label} />
        </span>
    );
}

/** Centred loader for a section/card (not full page) */
export function SectionLoader({ label = "Loading" }: { label?: string }) {
    return (
        <div className="flex h-40 w-full items-center justify-center">
            <Spinner size={28} label={label} className="text-neutral-500" />
        </div>
    );
}

export function InlineLoader({ size = 24, className }: { size?: number; className?: string }) {
    return <Loader size={size} className={className} />;
}
