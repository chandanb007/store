// Store theme helpers: colour shades, contrast checks and applying the
// theme's CSS variables. Used by AppContext (the live site) and the admin
// Theme & Styling page (the preview and its checks).

export const THEME_DEFAULTS = {
    primaryGold: "#b89047",
    secondaryMaroon: "#2563eb",
    bgLight: "#f8fafc",
    bgDark: "#0b0f19",
    serifFont: "Outfit",
    radius: "12px",
    logoText: "CASA'LUX",
    logoSubtext: "TREASURES • EST. 2026",
    tagline: "Magnificent Living & Household Masterpieces",
    announcementEnabled: true,
    announcement: "✨ Celebratory Offer: Free shipping on all magnificent collections above ₹5,000 ✨",
    defaultMode: "system",
};

export const isHex = (value) => /^#[0-9a-fA-F]{6}$/.test(String(value ?? "").trim());

const hexToRgb = (hex) => {
    const n = parseInt(hex.slice(1),16);
    return { r: (n >> 16) & 255,g: (n >> 8) & 255,b: n & 255 };
};

const rgbToHex = (r,g,b) =>
    "#" + [r,g,b].map((v) => Math.round(Math.min(255,Math.max(0,v))).toString(16).padStart(2,"0")).join("");

// Positive percent mixes towards white, negative towards black.
export const shade = (hex,percent) => {
    if (!isHex(hex)) return hex;
    const { r,g,b } = hexToRgb(hex);
    const f = Math.abs(percent) / 100;
    return percent > 0
        ? rgbToHex(r + (255 - r) * f,g + (255 - g) * f,b + (255 - b) * f)
        : rgbToHex(r * (1 - f),g * (1 - f),b * (1 - f));
};

const STEPS = { 50: 90,100: 75,200: 55,300: 35,400: 15,500: 0,600: -15,700: -35,800: -55,900: -75 };

export const scale = (hex) =>
    Object.fromEntries(Object.entries(STEPS).map(([step,pct]) => [step,pct ? shade(hex,pct) : hex]));

const luminance = (hex) => {
    const { r,g,b } = hexToRgb(hex);
    const [R,G,B] = [r,g,b].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};

// WCAG contrast ratio, 1 to 21.
export const contrast = (a,b) => {
    if (!isHex(a) || !isHex(b)) return 1;
    const [hi,lo] = [luminance(a),luminance(b)].sort((x,y) => y - x);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
};

// The store's fixed text colours (Tailwind stone-900 / stone-100 / stone-950).
const TEXT_DARK = "#1c1917";
const TEXT_LIGHT = "#f5f5f4";
const BUTTON_TEXT = "#0c0a09";

/*
 * Readability checks, matching how the store uses each colour:
 * accent text is primary-600 in light mode and primary-400 in dark mode,
 * main buttons are primary-500 with near-black text, badges are secondary-500.
 * `min` is the WCAG AA level for that use (4.5 text, 3 large text / shapes).
 */
export const themeChecks = (config) => {
    const primary = scale(config.primaryGold);
    const secondary = scale(config.secondaryMaroon);
    const rows = [
        { id: "text-light",label: "Body text on the light background",fg: TEXT_DARK,bg: config.bgLight,min: 4.5 },
        { id: "text-dark",label: "Body text on the dark background",fg: TEXT_LIGHT,bg: config.bgDark,min: 4.5 },
        { id: "accent-light",label: "Accent text, light mode",fg: primary[600],bg: config.bgLight,min: 3 },
        { id: "accent-dark",label: "Accent text, dark mode",fg: primary[400],bg: config.bgDark,min: 3 },
        { id: "button",label: "Button label on the primary colour",fg: BUTTON_TEXT,bg: primary[500],min: 4.5 },
        { id: "secondary-light",label: "Secondary colour, light mode",fg: secondary[500],bg: config.bgLight,min: 3 },
        { id: "secondary-dark",label: "Secondary colour, dark mode",fg: secondary[300],bg: config.bgDark,min: 3 },
    ];
    return rows.map((row) => {
        const ratio = contrast(row.fg,row.bg);
        return { ...row,ratio,ok: ratio >= row.min };
    });
};

// Puts the theme on <html> as CSS variables (see index.css).
export const applyTheme = (config,root = document.documentElement) => {
    if (!config) return;
    root.style.setProperty("--font-serif-custom",`"${config.serifFont}", Georgia, serif`);
    root.style.setProperty("--radius-custom",config.radius);
    if (isHex(config.bgLight)) root.style.setProperty("--bg-light",config.bgLight);
    if (isHex(config.bgDark)) root.style.setProperty("--bg-dark",config.bgDark);
    if (isHex(config.primaryGold)) {
        for (const [step,value] of Object.entries(scale(config.primaryGold))) {
            root.style.setProperty(`--gold-${step}`,value);
        }
    }
    if (isHex(config.secondaryMaroon)) {
        for (const [step,value] of Object.entries(scale(config.secondaryMaroon))) {
            root.style.setProperty(`--maroon-${step}`,value);
        }
    }
};

// Loads a Google Fonts family once, under the given <link> id.
export const loadFont = (family,id = "custom-serif-family-head") => {
    if (!family) return;
    let link = document.getElementById(id);
    if (!link) {
        link = document.createElement("link");
        link.id = id;
        link.rel = "stylesheet";
        document.head.appendChild(link);
    }
    const href = `https://fonts.googleapis.com/css2?family=${family.trim().replace(/\s+/g,"+")}:wght@400;500;600;700&display=swap`;
    if (link.href !== href) link.href = href;
};
