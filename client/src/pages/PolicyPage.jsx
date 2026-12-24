import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PolicyText } from "../components/PolicyText.jsx";
import { getPolicy } from "../services/policyService.js";

const formatDate = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

/** A published policy page: /policies/privacy */
export const PolicyPage = () => {
  const { key } = useParams();
  const [page, setPage] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    setPage(null);
    setError("");
    getPolicy(key)
      .then((r) => current && setPage(r.data.data))
      .catch((err) => current && setError(err.response?.status === 404 ? "This page doesn't exist." : "The page couldn't be loaded. Please try again."));
    return () => { current = false; };
  }, [key]);

  return (
    <article className="max-w-3xl mx-auto px-4 sm:px-6 py-12 text-[15px] text-stone-700 dark:text-stone-300">
      {error && <div role="alert" className="space-y-3"><p>{error}</p><Link to="/" className="underline font-semibold">Go to the home page</Link></div>}
      {!page && !error && <p role="status">Loading…</p>}
      {page && (
        <>
          <h1 className="font-serif text-3xl font-bold text-stone-900 dark:text-white">{page.title}</h1>
          <p className="mt-2 mb-8 text-sm text-stone-500 dark:text-stone-400">Last updated {formatDate(page.updatedAt)}</p>
          <PolicyText text={page.text} />
        </>
      )}
    </article>
  );
};
