import { useEffect, useState } from "react";
import { getPolicies } from "../services/policyService.js";

/** The published policy pages, { pages: [{ key, title }], deliveryTime }. Empty until loaded. */
export const usePolicies = () => {
  const [policies, setPolicies] = useState({ pages: [], deliveryTime: null });
  useEffect(() => {
    let current = true;
    getPolicies().then((r) => current && setPolicies(r.data.data)).catch(() => {});
    return () => { current = false; };
  }, []);
  return policies;
};
