import React from "react";
import { Star } from "lucide-react";

const Row = ({ size, className }) => (
  <span className={`flex ${className}`}>
    {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`${size} shrink-0 fill-current`} />)}
  </span>
);

// Five stars filled to the exact rating, e.g. 4.3.
export const Stars = ({ rating, size = "w-4 h-4" }) => (
  <span role="img" aria-label={`${rating} out of 5 stars`} className="relative inline-flex w-fit shrink-0">
    <Row size={size} className="text-stone-300 dark:text-stone-700" />
    <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(rating / 5) * 100}%` }}>
      <Row size={size} className="text-amber-500" />
    </span>
  </span>
);
