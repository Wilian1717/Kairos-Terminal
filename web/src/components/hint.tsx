"use client";

import { useId } from "react";

import { GLOSSARY, type TermKey } from "@/lib/glossary";

/** A small "?" that opens a plain-English explanation. Uses the browser's
 *  built-in popover: tap outside or press Esc to close. */
export function Hint({ term }: { term: TermKey }) {
  const id = useId();
  const t = GLOSSARY[term];
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={`What does "${t.word}" mean?`}
        className="ml-1 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-raised align-middle text-[10px] leading-none font-medium text-muted-foreground ring-1 ring-white/10 transition-colors hover:text-foreground"
      >
        ?
      </button>
      <span
        id={id}
        popover="auto"
        className="m-auto w-[min(88vw,22rem)] rounded-xl bg-popover p-4 text-left text-sm leading-relaxed font-normal text-foreground ring-1 ring-white/10 backdrop:bg-black/50"
      >
        <span className="mb-1 block font-medium">{t.word}</span>
        <span className="block text-muted-foreground">{t.text}</span>
      </span>
    </>
  );
}
