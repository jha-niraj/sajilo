"use client";

import { LoaderCircle } from "lucide-react";
import { cn } from "../../lib/utils";

export function Spinner({
    size = 16,
    className,
    label = "Loading",
}: {
    size?: number;
    className?: string;
    label?: string;
}) {
    return (
        <LoaderCircle
            role="status"
            aria-label={label}
            width={size}
            height={size}
            className={cn("shrink-0 animate-spin", className)}
        />
    );
}
