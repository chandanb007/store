import React,{ useEffect,useMemo,useRef,useState } from 'react';
import { photo } from "../utils/photo.js";
import { useApp } from '../contexts/AppContext.jsx';
import {
  Palette,
  Type,
  RotateCcw,
  Save,
  Sparkles,
  Check,
  CheckCircle2,
  AlertTriangle,
  Store,
  Megaphone,
  Sun,
  Moon,
  Monitor,
  Undo2,
  Loader2,
  Eye,
  ShoppingCart,
  Heart,
  Search,
} from 'lucide-react';
import { getPublicProducts } from '../services/public/productService.js';
import { THEME_DEFAULTS,isHex,scale,themeChecks,loadFont } from '../utils/theme.js';

// Each preset passes every readability check below (checked with themeChecks).
const PRESETS = [
  {
    name: "Modern Luminary",
    description: "Brushed champagne bronze with cobalt accents.",
    primaryGold: "#b89047",secondaryMaroon: "#2563eb",bgLight: "#f8fafc",bgDark: "#0b0f19",serifFont: "Outfit",radius: "12px",
  },
  {
    name: "Heritage Gold",
    description: "Antique gold and deep maroon on warm ivory.",
    primaryGold: "#c19a2e",secondaryMaroon: "#800020",bgLight: "#fdfcf8",bgDark: "#0c0a09",serifFont: "Playfair Display",radius: "16px",
  },
  {
    name: "Scandinavian Sage",
    description: "Warm oak and sage green with soft, round corners.",
    primaryGold: "#c29047",secondaryMaroon: "#2d6a27",bgLight: "#f4f6f0",bgDark: "#0c150c",serifFont: "Manrope",radius: "24px",
  },
  {
    name: "Obsidian & Ember",
    description: "Fiery orange and garnet on a stark neutral ground.",
    primaryGold: "#f97316",secondaryMaroon: "#9f1239",bgLight: "#ffffff",bgDark: "#09090b",serifFont: "Space Grotesk",radius: "8px",
  },
  {
    name: "Saffron & Slate",
    description: "Golden saffron with industrial slate.",
    primaryGold: "#ca8a04",secondaryMaroon: "#475569",bgLight: "#f8fafc",bgDark: "#0f172a",serifFont: "Lexend",radius: "16px",
  },
  {
    name: "Mono Luxe",
    description: "Brushed metal greys and sharp, square edges.",
    primaryGold: "#a1a1aa",secondaryMaroon: "#52525b",bgLight: "#ffffff",bgDark: "#0a0a0a",serifFont: "Sora",radius: "0px",
  },
];

const PRESET_KEYS = ["primaryGold","secondaryMaroon","bgLight","bgDark","serifFont","radius"];

// Must match HEADING_FONTS on the server.
const FONTS = [
  ["Serif",["Playfair Display","Cormorant Garamond","Lora","Cinzel","Prata","DM Serif Display"]],
  ["Sans-serif",["Outfit","Manrope","Space Grotesk","Lexend","Sora"]],
];

const COLOR_FIELDS = [
  ["primaryGold","Primary colour","Buttons, prices, links and highlights."],
  ["secondaryMaroon","Secondary colour","Badges, tags and small details."],
  ["bgLight","Light background","Store page background in light mode."],
  ["bgDark","Dark background","Store page background in dark mode."],
];

const pick = (config) => Object.fromEntries(Object.keys(THEME_DEFAULTS).map((key) => [key,config?.[key] ?? THEME_DEFAULTS[key]]));

const Card = ({ icon: Icon,title,description,children }) => (
  <section className="bg-white dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800/50 p-6 rounded-2xl shadow-xs space-y-4">
    <div>
      <h3 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
        <Icon className="w-5 h-5 text-gold-500" />
        {title}
      </h3>
      {description && <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{description}</p>}
    </div>
    {children}
  </section>
);

const Label = ({ children,htmlFor,hint }) => (
  <label htmlFor={htmlFor} className="block">
    <span className="text-[11px] uppercase font-bold tracking-wider text-stone-500 dark:text-stone-300">{children}</span>
    {hint && <span className="block text-[11px] text-stone-400 normal-case tracking-normal font-normal">{hint}</span>}
  </label>
);

const inputClass =
  "w-full text-sm py-2 px-3 border rounded-lg bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-gold-500/30";

const ColorField = ({ id,label,hint,value,onChange,onValidity }) => {
  // The text box can hold a half-typed colour; only valid ones are applied.
  const [text,setText] = useState(value);
  useEffect(() => setText(value),[value]);
  const valid = isHex(text);
  useEffect(() => onValidity?.(valid),[valid]);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} hint={hint}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={isHex(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="w-11 h-10 p-1 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg cursor-pointer shrink-0"
        />
        <input
          id={id}
          type="text"
          value={text}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            let next = e.target.value.trim();
            if (next && !next.startsWith("#")) next = `#${next}`;
            setText(next);
            if (isHex(next)) onChange(next.toLowerCase());
          }}
          onBlur={() => !valid && setText(value)}
          aria-invalid={!valid}
          className={`${inputClass} font-mono uppercase ${valid ? "border-stone-200 dark:border-stone-700" : "border-red-400 focus:ring-red-400/30"}`}
        />
      </div>
      {!valid && <p className="text-[11px] text-red-600">Use six hex digits, like #b89047.</p>}
    </div>
  );
};

/* ------------------------------------------------------------------ Preview */

// A small copy of the storefront, drawn with the colours exactly as the
// store uses them (accent text 600 in light mode, 400 in dark mode).
const StorePreview = ({ config,mode }) => {
  // The store's two newest products.
  const [products,setProducts] = useState([]);
  useEffect(() => {
    getPublicProducts({ pageSize: 2 }).then((r) => setProducts(r.data.data.products)).catch(() => {});
  },[]);
  const p = scale(isHex(config.primaryGold) ? config.primaryGold : THEME_DEFAULTS.primaryGold);
  const s = scale(isHex(config.secondaryMaroon) ? config.secondaryMaroon : THEME_DEFAULTS.secondaryMaroon);
  const dark = mode === "dark";
  const bg = dark ? config.bgDark : config.bgLight;
  const text = dark ? "#f5f5f4" : "#1c1917";
  const muted = dark ? "#a8a29e" : "#78716c";
  const surface = dark ? "rgba(28,25,23,0.85)" : "#ffffff";
  const border = dark ? "#292524" : "#e7e5e4";
  const accent = dark ? p[400] : p[600];
  const r = parseInt(config.radius) || 0;
  const font = `"${config.serifFont}", Georgia, serif`;

  return (
    <div className="overflow-hidden border border-stone-200 dark:border-stone-800 rounded-2xl text-left" style={{ background: bg,color: text }}>
      {config.announcementEnabled && config.announcement && (
        <div className="px-3 py-1.5 text-center text-[9px] font-semibold uppercase tracking-widest truncate" style={{ background: dark ? "#0c0a09" : "#1c1917",color: dark ? p[200] : p[400] }}>
          {config.announcement}
        </div>
      )}
      <div className="flex items-center justify-between gap-3 px-4 py-3" style={{ borderBottom: `1px solid ${border}`,background: dark ? "rgba(12,10,9,0.85)" : "rgba(255,255,255,0.85)" }}>
        <div className="min-w-0">
          <div className="text-sm font-bold tracking-[0.08em] truncate" style={{ fontFamily: font,color: dark ? p[100] : text }}>
            {config.logoText || "Store name"}
          </div>
          {config.logoSubtext && (
            <div className="text-[7px] uppercase tracking-[0.25em] font-extrabold truncate" style={{ color: accent }}>{config.logoSubtext}</div>
          )}
        </div>
        <div className="flex items-center gap-2" style={{ color: muted }}>
          <Search className="w-3.5 h-3.5" />
          <Heart className="w-3.5 h-3.5" />
          <ShoppingCart className="w-3.5 h-3.5" />
        </div>
      </div>

      <div className="px-4 pt-5 pb-3 text-center">
        <div className="text-[8px] uppercase tracking-widest font-bold" style={{ color: accent }}>New collection</div>
        <div className="mt-1 text-base font-bold leading-snug" style={{ fontFamily: font }}>{config.tagline || "Your tagline"}</div>
      </div>

      <div className="grid grid-cols-2 gap-3 px-4 pb-4">
        {products.map(({ id,title,image,variants }) => {
          const option = [...variants].sort((a,b) => (a.discountedPrice ?? a.price) - (b.discountedPrice ?? b.price))[0];
          const price = option?.discountedPrice ?? option?.price;
          const badge = option && price < option.price ? `-${Math.round((1 - price / option.price) * 100)}%` : null;
          return (
          <div key={id} className="overflow-hidden" style={{ background: surface,border: `1px solid ${border}`,borderRadius: r * 1.33 }}>
            <div className="relative h-16" style={{ background: dark ? "#1c1917" : "#f5f5f4" }}>
              {image && <img src={photo(image, 800)} alt="" className="w-full h-full object-cover" />}
              {badge && (
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-wider text-white" style={{ background: s[500],borderRadius: r * 0.5 }}>
                  {badge}
                </span>
              )}
            </div>
            <div className="p-2 space-y-1">
              <div className="text-[10px] font-bold truncate" style={{ fontFamily: font }}>{title}</div>
              <div className="text-[10px] font-bold" style={{ color: accent }}>{price != null ? `₹${Number(price).toLocaleString("en-IN")}` : "Price not set"}</div>
              <div className="py-1 text-center text-[8px] font-bold uppercase tracking-wider" style={{ background: p[500],color: "#0c0a09",borderRadius: r * 0.67 }}>
                Add to cart
              </div>
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
};

/* --------------------------------------------------------------------- Page */

export const AdminTheme = () => {
  const { themeConfig,updateThemeConfig,resetThemeConfig,theme } = useApp();
  const saved = useMemo(() => pick(themeConfig),[themeConfig]);
  const [config,setConfig] = useState(saved);
  const [previewMode,setPreviewMode] = useState(theme === "dark" ? "dark" : "light");
  const [saving,setSaving] = useState(false);
  const [confirmReset,setConfirmReset] = useState(false);
  const [badColors,setBadColors] = useState({});

  const isDirty = JSON.stringify(config) !== JSON.stringify(saved);
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;

  // When the saved theme arrives from the server (or is saved), show it,
  // unless the admin is in the middle of editing.
  useEffect(() => {
    if (!dirtyRef.current) setConfig(saved);
  },[saved]);

  // Preview the chosen heading font before it's saved.
  useEffect(() => {
    loadFont(config.serifFont,"theme-preview-font");
  },[config.serifFont]);

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    const onLeave = (e) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload",onLeave);
    return () => window.removeEventListener("beforeunload",onLeave);
  },[]);

  const set = (key,value) => setConfig((prev) => ({ ...prev,[key]: value }));
  const checks = useMemo(() => themeChecks(config),[config]);
  const failing = checks.filter((c) => !c.ok);
  const nameMissing = !config.logoText.trim();
  const colorTyping = Object.values(badColors).some(Boolean);
  const canSave = isDirty && !saving && !nameMissing && !colorTyping && COLOR_FIELDS.every(([key]) => isHex(config[key]));

  const handleSave = async () => {
    setSaving(true);
    const ok = await updateThemeConfig(config);
    setSaving(false);
    if (ok) dirtyRef.current = false;
  };

  const handleReset = async () => {
    setSaving(true);
    const ok = await resetThemeConfig();
    setSaving(false);
    if (ok) {
      dirtyRef.current = false;
      setConfig(pick(THEME_DEFAULTS));
      setConfirmReset(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-gold-500/25 pb-5">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100">Theme & Styling</h1>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            How the storefront looks for every visitor. Try changes in the preview, then save to publish them.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-[11px] font-semibold flex items-center gap-1 ${isDirty ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`} role="status">
            {isDirty ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            {isDirty ? "Unsaved changes" : "Live on the store"}
          </span>
          <button
            type="button"
            onClick={() => setConfig(saved)}
            disabled={!isDirty || saving}
            className="px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl text-stone-600 dark:text-stone-300 text-xs font-bold flex items-center gap-1.5 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-40"
          >
            <Undo2 className="w-4 h-4" /> Discard
          </button>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            disabled={saving}
            className="px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl text-stone-600 dark:text-stone-300 text-xs font-bold flex items-center gap-1.5 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-40"
          >
            <RotateCcw className="w-4 h-4" /> Reset to defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="px-5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 bg-gold-500 hover:bg-gold-600 text-stone-950 disabled:bg-stone-200 disabled:text-stone-500 dark:disabled:bg-stone-800 dark:disabled:text-stone-500 disabled:cursor-not-allowed"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save & publish
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls */}
        <div className="lg:col-span-7 space-y-6">
          <Card icon={Sparkles} title="Presets" description="Start from a ready-made look; every one passes the readability checks. Your store name and texts are kept.">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PRESETS.map((preset) => {
                const selected = PRESET_KEYS.every((key) => config[key] === preset[key]);
                return (
                  <button
                    key={preset.name}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setConfig((prev) => ({ ...prev,...Object.fromEntries(PRESET_KEYS.map((k) => [k,preset[k]])) }))}
                    className={`p-3.5 rounded-xl text-left border transition ${selected
                      ? "border-gold-500 ring-2 ring-gold-500/25 bg-gold-50 dark:bg-stone-950/40"
                      : "border-stone-200 dark:border-stone-800 hover:border-gold-400"
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-stone-900 dark:text-stone-100" style={{ fontFamily: `"${preset.serifFont}", serif` }}>{preset.name}</span>
                      {selected && <span className="p-0.5 bg-gold-500 text-stone-950 rounded-full"><Check className="w-3 h-3" /></span>}
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 mb-2">{preset.description}</p>
                    <div className="flex gap-1.5 items-center">
                      {["primaryGold","secondaryMaroon","bgLight","bgDark"].map((key) => (
                        <span key={key} className="w-5 h-5 rounded border border-stone-300/60 dark:border-stone-600" style={{ backgroundColor: preset[key] }} />
                      ))}
                      <span className="ml-auto text-[10px] text-stone-400">{preset.serifFont} • {preset.radius}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card icon={Palette} title="Colours" description="Lighter and darker shades are made from each colour automatically.">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {COLOR_FIELDS.map(([key,label,hint]) => (
                <ColorField key={key} id={`color-${key}`} label={label} hint={hint} value={config[key]} onChange={(value) => set(key,value)} onValidity={(valid) => setBadColors((prev) => ({ ...prev,[key]: !valid }))} />
              ))}
            </div>

            {/* Readability */}
            <div className={`mt-2 rounded-xl border p-4 ${failing.length ? "border-amber-300 bg-amber-50/60 dark:border-amber-800/60 dark:bg-amber-950/20" : "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20"}`}>
              <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                {failing.length ? <AlertTriangle className="w-4 h-4 text-amber-600" /> : <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                {failing.length ? `${failing.length} colour pair${failing.length > 1 ? "s are" : " is"} hard to read` : "All colour pairs are easy to read"}
              </div>
              <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                Contrast as the store uses each colour (WCAG AA: 4.5 for text, 3 for large text and shapes). You can still save; this is a warning.
              </p>
              <ul className="mt-3 space-y-1.5">
                {checks.map((check) => (
                  <li key={check.id} className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-200">
                    <span className="flex shrink-0 rounded overflow-hidden border border-stone-300/60 dark:border-stone-600" aria-hidden="true">
                      <span className="w-6 h-5 flex items-center justify-center text-[9px] font-bold" style={{ background: check.bg,color: check.fg }}>Aa</span>
                    </span>
                    <span className="flex-1">{check.label}</span>
                    <span className="tabular-nums font-mono">{check.ratio.toFixed(1)}:1</span>
                    <span className={`w-16 flex items-center gap-1 font-semibold ${check.ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
                      {check.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                      {check.ok ? "Pass" : `Need ${check.min}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>

          <Card icon={Type} title="Fonts & shape">
            <div className="space-y-1.5">
              <Label htmlFor="heading-font" hint="Used for the store name, headings and product names.">Heading font</Label>
              <select id="heading-font" value={config.serifFont} onChange={(e) => set("serifFont",e.target.value)} className={`${inputClass} border-stone-200 dark:border-stone-700`}>
                {FONTS.map(([group,fonts]) => (
                  <optgroup key={group} label={group}>
                    {fonts.map((font) => <option key={font} value={font}>{font}</option>)}
                  </optgroup>
                ))}
              </select>
              <p className="pt-1 text-xl text-stone-900 dark:text-stone-100" style={{ fontFamily: `"${config.serifFont}", Georgia, serif` }}>
                {config.logoText || "Store name"} ₹1,234
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <Label htmlFor="radius" hint="Buttons, cards and images on the storefront.">Corner roundness</Label>
                <span className="font-mono text-xs font-bold bg-stone-100 dark:bg-stone-800 px-2 py-0.5 rounded text-stone-700 dark:text-stone-300">{config.radius}</span>
              </div>
              <input
                id="radius"
                type="range"
                min="0"
                max="32"
                step="2"
                value={parseInt(config.radius) || 0}
                onChange={(e) => set("radius",`${e.target.value}px`)}
                className="w-full accent-gold-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-stone-400">
                <span>Square</span><span>Soft</span><span>Round</span>
              </div>
            </div>
          </Card>

          <Card icon={Store} title="Store identity" description="Shown in the header, the browser tab and the footer.">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="logo-text">Store name</Label>
                <input id="logo-text" value={config.logoText} maxLength={30} onChange={(e) => set("logoText",e.target.value)} aria-invalid={nameMissing} className={`${inputClass} ${nameMissing ? "border-red-400" : "border-stone-200 dark:border-stone-700"}`} />
                {nameMissing && <p className="text-[11px] text-red-600">The store needs a name.</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="logo-subtext">Line under the name</Label>
                <input id="logo-subtext" value={config.logoSubtext} maxLength={40} placeholder="Leave empty to hide" onChange={(e) => set("logoSubtext",e.target.value)} className={`${inputClass} border-stone-200 dark:border-stone-700`} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex justify-between">
                  <Label htmlFor="tagline">Tagline</Label>
                  <span className="text-[10px] text-stone-400">{config.tagline.length}/120</span>
                </div>
                <input id="tagline" value={config.tagline} maxLength={120} onChange={(e) => set("tagline",e.target.value)} className={`${inputClass} border-stone-200 dark:border-stone-700`} />
              </div>
            </div>
          </Card>

          <Card icon={Megaphone} title="Announcement bar" description="The strip above the store header, for offers and notices.">
            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" checked={config.announcementEnabled} onChange={(e) => set("announcementEnabled",e.target.checked)} className="w-4 h-4 accent-gold-500" />
              <span className="text-sm text-stone-700 dark:text-stone-200">Show the announcement bar</span>
            </label>
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <Label htmlFor="announcement">Message</Label>
                <span className="text-[10px] text-stone-400">{config.announcement.length}/160</span>
              </div>
              <input id="announcement" value={config.announcement} maxLength={160} disabled={!config.announcementEnabled} onChange={(e) => set("announcement",e.target.value)} className={`${inputClass} border-stone-200 dark:border-stone-700 disabled:opacity-50`} />
            </div>
          </Card>

          <Card icon={Monitor} title="Light or dark for new visitors" description="Visitors can still switch with the sun/moon button; their choice is remembered.">
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Default mode">
              {[["system","Match their device",Monitor],["light","Light",Sun],["dark","Dark",Moon]].map(([value,label,Icon]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={config.defaultMode === value}
                  onClick={() => set("defaultMode",value)}
                  className={`flex flex-col items-center gap-1 p-3 rounded-xl border text-xs font-semibold transition ${config.defaultMode === value
                    ? "border-gold-500 ring-2 ring-gold-500/25 text-stone-900 dark:text-stone-100"
                    : "border-stone-200 dark:border-stone-700 text-stone-500 hover:border-gold-400"
                    }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>
          </Card>
        </div>

        {/* Preview */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Eye className="w-4 h-4 text-gold-500" /> Preview
              {isDirty && <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">not saved yet</span>}
            </h3>
            <div className="flex rounded-lg border border-stone-200 dark:border-stone-700 overflow-hidden" role="radiogroup" aria-label="Preview mode">
              {[["light","Light",Sun],["dark","Dark",Moon]].map(([value,label,Icon]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={previewMode === value}
                  onClick={() => setPreviewMode(value)}
                  className={`px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1 ${previewMode === value ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900" : "text-stone-500"}`}
                >
                  <Icon className="w-3 h-3" /> {label}
                </button>
              ))}
            </div>
          </div>
          <StorePreview config={config} mode={previewMode} />
          <p className="text-[11px] text-stone-400">
            The admin area keeps its own look; colours and fonts also apply to admin accents.
          </p>
        </div>
      </div>

      {confirmReset && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => !saving && setConfirmReset(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 p-6 shadow-xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="reset-title">
            <h3 id="reset-title" className="font-serif text-lg font-bold text-stone-900 dark:text-white">Reset the store's appearance?</h3>
            <p className="mt-2 text-sm text-stone-500">
              Colours, fonts, store name, tagline and the announcement go back to the defaults for every visitor, straight away.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={saving} onClick={() => setConfirmReset(false)} className="px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-sm text-stone-700 dark:text-stone-200">
                Keep current
              </button>
              <button type="button" disabled={saving} onClick={handleReset} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium disabled:opacity-60">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Reset to defaults
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
