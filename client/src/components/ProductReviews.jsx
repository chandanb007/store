import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Loader2, Star } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import * as reviewService from "../services/public/reviewService.js";
import { Stars } from "./Stars.jsx";

const MAX_COMMENT = 1000;
const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

const day = (date) => new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const plural = (n) => `${n} review${n === 1 ? "" : "s"}`;
const secondary = "px-4 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 text-sm font-semibold text-stone-700 dark:text-stone-200 cursor-pointer disabled:opacity-60";
const card = "rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5";

const ReviewForm = ({ review, onSave, onCancel }) => {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [comment, setComment] = useState(review?.comment ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!rating) {
      setError("Choose a rating from 1 to 5 stars.");
      return;
    }
    setSaving(true);
    setError(await onSave({ rating, comment: comment.trim() }) ?? "");
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-4`}>
      <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">{review ? "Edit your review" : "Write a review"}</h3>
      <fieldset>
        <legend className="text-sm text-stone-600 dark:text-stone-300 mb-1">Your rating</legend>
        <div className="flex items-center">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="p-1 cursor-pointer rounded has-focus-visible:ring-2 has-focus-visible:ring-stone-500">
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" aria-label={`${n} star${n === 1 ? "" : "s"}, ${LABELS[n]}`} />
              <Star className={`w-7 h-7 fill-current ${n <= rating ? "text-amber-500" : "text-stone-300 dark:text-stone-700"}`} />
            </label>
          ))}
          <span className="ml-2 text-sm text-stone-600 dark:text-stone-300">{LABELS[rating]}</span>
        </div>
      </fieldset>
      <label className="block text-sm text-stone-600 dark:text-stone-300">
        Your review (optional)
        <textarea
          rows={4}
          maxLength={MAX_COMMENT}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="mt-1 w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 p-3 text-sm text-stone-900 dark:text-stone-100"
        />
        {comment.length > MAX_COMMENT - 100 && <span className="text-xs">{MAX_COMMENT - comment.length} characters left</span>}
      </label>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" disabled={saving} className="px-4 py-2.5 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-sm font-bold cursor-pointer disabled:opacity-60 disabled:cursor-wait">
          {saving ? "Saving…" : "Save review"}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className={secondary}>Cancel</button>}
      </div>
    </form>
  );
};

export const ProductReviews = ({ productId, onSummary }) => {
  const { currentUser, addNotification } = useApp();
  const { hash, pathname, search } = useLocation();
  const section = useRef(null);
  const [data, setData] = useState(null);
  const [mine, setMine] = useState(null);
  const [status, setStatus] = useState("loading"); // loading, ready, more, error
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data: response } = await reviewService.getReviews(productId);
      setData(response.data);
      onSummary?.(response.data.summary);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let current = true;
    setMine(null);
    if (currentUser) {
      reviewService.getMyReview(productId).then((r) => current && setMine(r.data.data)).catch(() => {});
    }
    return () => {
      current = false;
    };
  }, [productId, currentUser?.id]);

  // Links to ".../product/1#reviews" land here once there is something to see.
  const loaded = data !== null;
  useEffect(() => {
    if (loaded && hash === "#reviews") section.current?.scrollIntoView();
  }, [loaded, hash]);

  const showMore = async () => {
    setStatus("more");
    try {
      const { data: response } = await reviewService.getReviews(productId, data.pagination.page + 1);
      const seen = new Set(data.reviews.map((r) => r.id));
      setData({ ...response.data, reviews: [...data.reviews, ...response.data.reviews.filter((r) => !seen.has(r.id))] });
    } catch {
      addNotification("error", "More reviews couldn't be loaded. Please try again.");
    }
    setStatus("ready");
  };

  // Returns an error message for the form, or nothing when saved.
  const save = async (review) => {
    try {
      const { data: response } = await reviewService.saveMyReview(productId, review);
      setMine({ canReview: true, review: response.data });
      setEditing(false);
      addNotification("success", "Your review has been saved.");
      load();
    } catch (error) {
      return error.response?.data?.message || "Your review couldn't be saved. Please try again.";
    }
  };

  const remove = async () => {
    if (!window.confirm("Delete your review?")) return;
    try {
      await reviewService.deleteMyReview(productId);
      setMine({ canReview: true, review: null });
      addNotification("info", "Your review has been deleted.");
      load();
    } catch (error) {
      addNotification("error", error.response?.data?.message || "Your review couldn't be deleted.");
    }
  };

  const summary = data?.summary;
  const own = mine?.review;
  const others = (data?.reviews ?? []).filter((r) => r.id !== own?.id);

  return (
    <section id="reviews" ref={section} className="scroll-mt-28 space-y-5">
      <h2 className="font-serif text-xl font-bold text-stone-900 dark:text-stone-100">Customer reviews</h2>

      {status === "loading" && <p role="status" className="flex items-center gap-2 text-sm text-stone-500"><Loader2 className="w-4 h-4 animate-spin" /> Loading reviews…</p>}
      {status === "error" && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          We couldn't load the reviews. <button type="button" onClick={load} className="underline font-semibold cursor-pointer">Try again</button>
        </p>
      )}

      {data && (
        <div className="grid md:grid-cols-[16rem_1fr] gap-8 items-start">
          <div className="space-y-4">
            {summary.reviewCount > 0 ? (
              <>
                <div className="flex items-center gap-3">
                  <span className="text-4xl font-bold text-stone-900 dark:text-white tabular-nums">{summary.rating}</span>
                  <div>
                    <Stars rating={summary.rating} />
                    <p className="text-sm text-stone-600 dark:text-stone-300">{plural(summary.reviewCount)}</p>
                  </div>
                </div>
                <dl className="space-y-1.5 text-sm text-stone-600 dark:text-stone-300">
                  {[5, 4, 3, 2, 1].map((n) => (
                    <div key={n} className="flex items-center gap-3">
                      <dt className="w-12 shrink-0">{n} star</dt>
                      <dd className="flex flex-1 items-center gap-3">
                        <span className="h-2 flex-1 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                          <span className="block h-full bg-amber-500" style={{ width: `${(summary.breakdown[n] / summary.reviewCount) * 100}%` }} />
                        </span>
                        <span className="w-6 text-right tabular-nums">{summary.breakdown[n]}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : (
              <p className="text-sm text-stone-600 dark:text-stone-300">No reviews yet.</p>
            )}
            {!currentUser ? (
              <p className="text-sm text-stone-600 dark:text-stone-300">
                Bought this?{" "}
                <Link to={`/account?next=${encodeURIComponent(`${pathname}${search}#reviews`)}`} className="font-semibold underline">Sign in</Link> to review it.
              </p>
            ) : (
              mine && !mine.canReview && (
                <p className="text-sm text-stone-600 dark:text-stone-300">You can review this once your order for it has been delivered.</p>
              )
            )}
          </div>

          <div className="space-y-4 min-w-0">
            {mine?.canReview && (!own || editing) && (
              <ReviewForm review={own} onSave={save} onCancel={own ? () => setEditing(false) : null} />
            )}
            {own && !editing && (
              <article className={`${card} space-y-2`}>
                <div className="flex flex-wrap items-center gap-3">
                  <Stars rating={own.rating} />
                  <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">Your review</h3>
                  <span className="text-sm text-stone-500 dark:text-stone-400">{day(own.createdAt)}</span>
                </div>
                {own.comment && <p className="text-sm leading-relaxed whitespace-pre-line break-words text-stone-700 dark:text-stone-300">{own.comment}</p>}
                {own.isHidden && <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">The store has hidden this review, so other shoppers can't see it.</p>}
                <div className="flex gap-3 pt-1">
                  <button type="button" onClick={() => setEditing(true)} className={secondary}>Edit</button>
                  {!own.isHidden && <button type="button" onClick={remove} className={secondary}>Delete</button>}
                </div>
              </article>
            )}
            {others.length > 0 && (
              <ul className="divide-y divide-stone-200 dark:divide-stone-800">
                {others.map((r) => (
                  <li key={r.id} className="py-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <Stars rating={r.rating} />
                      <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">{r.author}</span>
                      <span className="text-sm text-stone-500 dark:text-stone-400">{day(r.createdAt)}</span>
                    </div>
                    {r.comment && <p className="text-sm leading-relaxed whitespace-pre-line break-words text-stone-700 dark:text-stone-300">{r.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
            {data.pagination.hasNextPage && (
              <button type="button" onClick={showMore} disabled={status === "more"} className={secondary}>
                {status === "more" ? "Loading…" : "Show more reviews"}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
