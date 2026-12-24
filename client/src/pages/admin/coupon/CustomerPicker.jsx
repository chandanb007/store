import { useEffect, useState } from "react";
import { X } from "lucide-react";
import * as customerService from "../../../services/admin/customerService.js";

// Search customers and add them to the coupon's list.
export const CustomerPicker = ({ customers, onChange, inputClass }) => {
  const [search, setSearch] = useState("");
  const [found, setFound] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const term = search.trim();
    let stale = false;
    const timer = setTimeout(async () => {
      setFailed(false);
      if (term.length < 2) return setFound(null);
      try {
        const response = await customerService.findCustomers(term);
        if (!stale) setFound(response.data.data);
      } catch {
        if (!stale) setFailed(true);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [search]);

  const chosen = new Set(customers.map((c) => c.id));
  const add = ({ id, name, email }) => {
    onChange([...customers, { id, name, email }]);
    setSearch("");
    setFound(null);
  };

  return (
    <div className="space-y-2">
      <input
        type="search"
        aria-label="Find a customer"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        placeholder="Type a name, email or mobile"
        className={inputClass}
      />
      {failed && <p role="alert" className="text-xs text-red-700 dark:text-red-400">Customers couldn't be loaded. Try again.</p>}
      {found && (
        <ul className="max-h-44 overflow-y-auto rounded-lg border border-stone-200 dark:border-stone-700 divide-y divide-stone-100 dark:divide-stone-800">
          {found.length === 0 && <li className="px-3 py-2 text-xs text-stone-500 dark:text-stone-400">No customer matches.</li>}
          {found.map((customer) => (
            <li key={customer.id}>
              <button
                type="button"
                disabled={chosen.has(customer.id)}
                onClick={() => add(customer)}
                className="w-full text-left px-3 py-2 text-sm text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer disabled:cursor-default disabled:opacity-60 capitalize"
              >
                {customer.name}{" "}
                <span className="normal-case text-xs text-stone-500 dark:text-stone-400 break-all">
                  {chosen.has(customer.id) ? "Already added" : customer.email}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {customers.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
          {customers.map((customer) => (
            <li key={customer.id} title={customer.email} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-xs text-stone-800 dark:text-stone-200 capitalize">
              {customer.name}
              <button
                type="button"
                aria-label={`Remove ${customer.name}`}
                onClick={() => onChange(customers.filter((c) => c.id !== customer.id))}
                className="p-0.5 rounded-full hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
