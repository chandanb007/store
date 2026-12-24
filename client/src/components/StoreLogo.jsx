import React from "react";

// The store's mark. Its colour is the text colour of where it is used.
export const StoreLogo = ({ className = "w-9 h-9" }) => (
  <svg viewBox="14 14 72 72" aria-hidden="true" className={`shrink-0 fill-none stroke-current ${className}`} strokeLinecap="round" strokeLinejoin="round">
    <path d="M30 74 V48 C30 37 39 31 50 31 C61 31 70 37 70 48 V74" strokeWidth="4.5" />
    <path d="M40 74 V50 C40 44 44 41 50 41 C56 41 60 44 60 50 V74" strokeWidth="2.5" opacity=".6" />
    <path d="M50 31 V22 M24 74 H76" strokeWidth="4.5" />
    <path d="M50 50 L54 57 L50 64 L46 57 Z" className="fill-current" strokeWidth="1" />
  </svg>
);
