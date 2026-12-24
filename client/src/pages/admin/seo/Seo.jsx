import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ExternalLink, SearchCheck } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as seoService from "../../../services/seoService.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton } from "../notifications/styles.js";

const messageOf = (err) => err.response?.data?.message || "The connection was lost. Please try again.";

const Check = ({ ok, children }) => (
  <li className="flex gap-2">
    {ok ? <CheckCircle2 aria-label="Done" className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" /> : <AlertTriangle aria-label="To do" className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />}
    <div className="min-w-0">{children}</div>
  </li>
);

const Todo = ({ list, done, todo, linkTo }) => (
  <Check ok={!list.count}>
    {list.count ? todo(list.count) : done}
    {list.count > 0 && (
      <span className="block text-xs break-words">
        {list.items.map((item, i) => (
          <span key={item.id}>{i > 0 && ", "}<Link to={linkTo(item)} className="underline">{item.name}</Link></span>
        ))}
        {list.count > list.items.length && ` and ${list.count - list.items.length} more`}
      </span>
    )}
  </Check>
);
const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

/** How the store looks on Google, and what is left to do. */
export const Seo = () => {
  const { addNotification } = useApp();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    seoService.getOverview().then((r) => { setData(r.data.data); setForm(r.data.data.settings); }).catch((err) => setError(messageOf(err)));
  }, []);
  if (error) return <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>;
  if (!data) return <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Loading…</p>;

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      const { data: reply } = await seoService.saveSettings(form);
      setData(reply.data);
      setForm(reply.data.settings);
      addNotification("success", reply.message);
    } catch (err) {
      setProblem(messageOf(err));
    }
    setBusy(false);
  };
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });
  const { todo } = data;

  return (
    <div className="max-w-4xl space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <div>
        <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><SearchCheck className="w-5 h-5 text-gold-700 dark:text-gold-400" /> SEO</h1>
        <p>How your store looks on Google and when someone shares a link. Product, category and policy pages fill theirs in by themselves.</p>
      </div>
      {data.settings.hidden && <p className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900">Your store is hidden from search engines. Switch this off below before you open.</p>}

      <form noValidate onSubmit={save} className={`${panelClass} p-4 sm:p-5 space-y-4`}>
        <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">Your home page on Google</h2>
        <div className="rounded-xl border border-stone-200 bg-white p-4 font-sans">
          <p className="text-xs text-stone-600 break-all">{data.storeUrl}</p>
          <p className="text-lg leading-snug text-blue-800 break-words">{form.title.trim() || data.defaults.title}</p>
          <p className="text-stone-600 break-words">{form.description.trim() || data.defaults.description}</p>
        </div>
        <label className="block">
          <span className={labelClass}>Title</span>
          <input value={form.title} onChange={set("title")} maxLength={70} placeholder={data.defaults.title} className={inputClass} />
          <span className={`${hintClass} block`}>Leave empty to use your store name and tagline. Google shows about 60 characters; you have {form.title.length}.</span>
        </label>
        <label className="block">
          <span className={labelClass}>Description</span>
          <textarea rows={3} value={form.description} onChange={set("description")} maxLength={200} placeholder={data.defaults.description} className={inputClass} />
          <span className={`${hintClass} block`}>What you sell and why to buy from you. Google shows about 155 characters; you have {form.description.length}.</span>
        </label>
        <div className="grid sm:grid-cols-2 gap-3">
          <label>
            <span className={labelClass}>Google Search Console code</span>
            <input value={form.googleCode} onChange={set("googleCode")} maxLength={300} className={inputClass} />
            <span className={`${hintClass} block`}>Choose "HTML tag" there and paste the tag here.</span>
          </label>
          <label>
            <span className={labelClass}>Bing Webmaster Tools code</span>
            <input value={form.bingCode} onChange={set("bingCode")} maxLength={300} className={inputClass} />
            <span className={`${hintClass} block`}>Optional. Paste their "HTML Meta Tag" here.</span>
          </label>
        </div>
        <label className="flex items-start gap-2 cursor-pointer">
          <input type="checkbox" checked={form.hidden} onChange={(e) => setForm({ ...form, hidden: e.target.checked })} className="w-4 h-4 mt-0.5 accent-gold-600" />
          <span><span className="font-semibold text-stone-900 dark:text-stone-100">Hide my store from search engines</span><span className={`${hintClass} block`}>For a store that isn't ready yet. If it's already on Google, it will disappear from there.</span></span>
        </label>
        {problem && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{problem}</p>}
        <button type="submit" disabled={busy} className={primaryButton}>{busy ? "Saving…" : "Save"}</button>
      </form>

      <section className={`${panelClass} p-4 sm:p-5 space-y-3`}>
        <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">Checklist</h2>
        <ul className="space-y-3">
          <Check ok={data.addressReady}>
            {data.addressReady ? <>Search engines are given {data.storeUrl}.</> : <>Search engines can't reach {data.storeUrl}. Once your store is online, set <code>STORE_URL</code> in the server's .env file to its https address.</>}
          </Check>
          <Check ok={data.servesStore}>
            {data.servesStore ? "Links shared on WhatsApp and Facebook show each product's name and photo." : <>Links shared on WhatsApp and Facebook won't show the product yet. When you put the store online, set <code>SERVE_STORE=TRUE</code> in the server's .env file.</>}
          </Check>
          <Check ok={Boolean(data.settings.googleCode)}>
            {data.settings.googleCode ? "Your Google Search Console code is in place." : "Once your store is online, add it to Google Search Console and paste its code above."}
          </Check>
          <Check ok={data.pages > 0}>
            {data.pages > 0 ? `${many(data.pages, "page")} in your sitemap.` : "Your sitemap is empty."}{" "}
            <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-1">Open it <ExternalLink className="w-3 h-3" /></a>
            <span className="block text-xs">It updates itself. Give Google this address in Search Console: <span className="break-all">{data.storeUrl}/sitemap.xml</span></span>
          </Check>
          <Todo list={todo.noPhoto} done="Every product has a photo." todo={(n) => `${many(n, "product")} without a photo:`} linkTo={(p) => `/admin/products/${p.id}`} />
          <Todo list={todo.shortText} done="Every product has a proper description." todo={(n) => `${many(n, "product")} with a very short description:`} linkTo={(p) => `/admin/products/${p.id}`} />
          <Todo list={todo.categories} done="Every category has a description." todo={(n) => `${many(n, "category", "categories")} without a description:`} linkTo={() => "/admin/categories"} />
        </ul>
      </section>
    </div>
  );
};
