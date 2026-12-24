import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useApp } from "../contexts/AppContext.jsx";
import { describePage } from "../services/seoService.js";

// The only parts after the "?" that change what a page is about. Others, such
// as the code in a tracking link, are never sent along.
const PARTS = ["search", "category", "minPrice", "maxPrice", "page"];
const addressOf = ({ pathname, search }) => {
  const query = new URLSearchParams([...new URLSearchParams(search)].filter(([key]) => PARTS.includes(key)));
  return `${pathname}${query.size ? `?${query}` : ""}`;
};

const clear = () => document.head.querySelectorAll("[data-seo]").forEach((element) => element.remove());
const add = (tag, attributes, text = "") => {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries({ ...attributes, "data-seo": "" })) element.setAttribute(name, value);
  element.textContent = text;
  document.head.append(element);
};

/**
 * The page's title, description and details for search engines. The server
 * decides them (services/seo/pages.js). It may have put them in the page
 * already; then this only starts with the next page.
 */
export const PageHead = () => {
  const location = useLocation();
  const { themeConfig } = useApp();
  const store = themeConfig?.logoText ?? "Store";
  const address = addressOf(location);
  const isAdmin = /^\/admin(\/|$)/.test(location.pathname);
  const filled = useRef(document.head.querySelector("[data-seo]") ? address : null);

  useEffect(() => {
    if (filled.current === address) return undefined;
    filled.current = null;
    if (isAdmin) {
      clear();
      document.title = `Admin | ${store}`;
      return undefined;
    }
    let current = true;
    describePage(address)
      .then(({ data: { data: page } }) => {
        // An older address of the page: the server's answer for the current one.
        if (page.redirect) return describePage(page.redirect).then((r) => r.data.data);
        return page;
      })
      .then((page) => {
        if (!current) return;
        clear();
        document.title = page.title;
        for (const [tag, attributes] of page.tags) add(tag, attributes);
        for (const data of page.data) add("script", { type: "application/ld+json" }, JSON.stringify(data));
      })
      .catch(() => {
        if (!current) return;
        clear(); // rather nothing than the last page's
        document.title = store;
      });
    return () => { current = false; };
  }, [address, isAdmin, store]);

  return null;
};
