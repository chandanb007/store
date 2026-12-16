const fs = require("fs");

// The invoice's fonts, built into the page so no invoice waits for (or depends
// on) another website. "latin-ext" holds the ₹ sign.
const FACES = [
  ...[400, 500, 600, 700].map((weight) => ["Inter", "inter", weight]),
  ["Caveat", "caveat", 600],
];
const SUBSETS = {
  latin: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215",
  "latin-ext": "U+0100-0130,U+0132-0151,U+0154-02BA,U+02BD-02C5,U+02C7-02CC,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0",
};

let css = null;
const invoiceFonts = () => {
  css ??= FACES.flatMap(([family, name, weight]) =>
    Object.entries(SUBSETS).map(([subset, range]) => {
      const file = require.resolve(`@fontsource/${name}/files/${name}-${subset}-${weight}-normal.woff2`);
      const data = fs.readFileSync(file).toString("base64");
      return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${range}}`;
    }),
  ).join("");
  return css;
};

module.exports = { invoiceFonts };
