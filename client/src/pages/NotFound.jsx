import { Link } from "react-router-dom";

export const NotFound = () => (
  <div className="max-w-7xl mx-auto px-4 py-28 text-center space-y-4 text-stone-600 dark:text-stone-300">
    <h1 className="page-title">Page not found</h1>
    <p className="text-sm">The page may have been removed, or the link may be wrong.</p>
    <Link to="/shop" className="btn-primary capitalize">Browse products</Link>
  </div>
);
