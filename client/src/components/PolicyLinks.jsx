import { Fragment } from "react";
import { Link } from "react-router-dom";
import { usePolicies } from "../helpers/usePolicies.js";

/** "By … you agree to our terms and privacy policy." Nothing while none of these pages is published. */
export const PolicyLinks = ({ before, keys, className = "" }) => {
  const pages = usePolicies().pages.filter((page) => keys.includes(page.key));
  if (!pages.length) return null;
  return (
    <p className={className}>
      {before}{" "}
      {pages.map(({ key, title }, i) => (
        <Fragment key={key}>
          {i > 0 && (i === pages.length - 1 ? " and " : ", ")}
          {/* A new tab, so a half-filled form isn't lost. */}
          <Link to={`/policies/${key}`} target="_blank" className="underline">{title.toLowerCase()}</Link>
        </Fragment>
      ))}.
    </p>
  );
};
