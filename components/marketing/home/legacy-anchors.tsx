"use client";

import { useEffect } from "react";

/** The home page used to hold these as sections. Old links still land. */
const MOVED: Record<string, string> = {
  "#pricing": "/pricing",
  "#how-it-works": "/how-it-works",
  "#automation": "/how-it-works",
};

export function LegacyAnchors() {
  useEffect(() => {
    const to = MOVED[window.location.hash];
    if (to) window.location.replace(to);
  }, []);
  return null;
}
