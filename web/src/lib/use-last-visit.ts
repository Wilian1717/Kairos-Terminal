"use client";

import { useEffect, useSyncExternalStore } from "react";

// When you last opened the dashboard, kept in this browser only (nothing is sent anywhere).
const KEY = "kairos:last-visit";

// Read once per visit to the page: live updates re-render the page, and the
// "last visit" must not jump to a moment ago each time they do.
let previous: number | null | undefined;

function read(): number | null {
  if (previous === undefined) {
    const v = Number(window.localStorage.getItem(KEY));
    previous = Number.isFinite(v) && v > 0 ? v : null;
  }
  return previous;
}

let forget: ReturnType<typeof setTimeout> | undefined;

const noSubscribe = () => () => {};

/** The time (ms) you opened the dashboard before this visit, or null on a first visit. */
export function useLastVisit(): number | null {
  const prev = useSyncExternalStore(noSubscribe, read, () => null);
  useEffect(() => {
    clearTimeout(forget); // React's development double start: still the same visit
    read(); // keep the old value before saving the new one
    window.localStorage.setItem(KEY, String(Date.now()));
    return () => {
      // Leaving the page: the next visit reads the moment saved above
      forget = setTimeout(() => {
        previous = undefined;
      }, 0);
    };
  }, []);
  return prev;
}
