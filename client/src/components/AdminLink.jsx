import { Link } from "react-router-dom";
import { useApp } from "../contexts/AppContext.jsx";
import { canOpen } from "../helpers/access.js";

/** A link to an admin page. Plain content for staff who can't open that page. */
export const AdminLink = ({ to, children, className, ...props }) => {
  const { currentUser } = useApp();
  return canOpen(currentUser, to)
    ? <Link to={to} className={className} {...props}>{children}</Link>
    : <span className={className?.replace(/\S*(hover:|text-gold|cursor-pointer)\S*/g, "")}>{children}</span>;
};
