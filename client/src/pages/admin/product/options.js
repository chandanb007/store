// The options of a product being edited, e.g. Size (S, M) and Color (Red).
//
//   options: [{ id, name, values: ["S", "M"] }]
//   rows:    what is sold, one per combination; values: { [option id]: "S" }
//
// Rows are only added or removed for the value that changed, so prices and
// stock already typed for other rows are never lost.
let lastKey = 0;
export const newKey = () => `k${(lastKey += 1)}`;

export const newRow = (fields = {}) => ({
  key: newKey(), values: {}, price: "", salePrice: "", qty: "", sku: "", material: "", style: "", images: [], ...fields,
});
export const newOption = (name = "") => ({ id: newKey(), name, values: [] });

export const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const rowName = (row, options) => options.map((o) => row.values[o.id]).filter(Boolean).join(" / ");

const without = (values, id) => Object.fromEntries(Object.entries(values).filter(([key]) => key !== id));
const comboKey = (values, options) => JSON.stringify(options.map((o) => values[o.id] ?? null));
// The first row of each combination.
const distinct = (rows, options) => {
  const seen = new Map();
  for (const row of rows) {
    const key = comboKey(row.values, options);
    if (!seen.has(key)) seen.set(key, row);
  }
  return [...seen.values()];
};
// A new combination starts with the price of a similar one, never its stock.
const like = (row, values) => newRow({ values, price: row.price, salePrice: row.salePrice, material: row.material, style: row.style });
const sorted = (rows, options) => {
  const rank = (row) => options.map((o) => o.values.indexOf(row.values[o.id]));
  return [...rows].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    const i = x.findIndex((n, at) => n !== y[at]);
    return i < 0 ? 0 : x[i] - y[i];
  });
};

export const addValue = ({ options, rows }, id, text) => {
  const value = text.trim();
  const option = options.find((o) => o.id === id);
  if (!value || option.values.some((v) => same(v, value))) return { options, rows };
  const nextOptions = options.map((o) => (o.id === id ? { ...o, values: [...o.values, value] } : o));
  // The first value describes what is already there.
  if (option.values.length === 0) {
    return { options: nextOptions, rows: rows.map((row) => ({ ...row, values: { ...row.values, [id]: value } })) };
  }
  const others = options.filter((o) => o.id !== id);
  const added = distinct(rows, others).map((row) => like(row, { ...row.values, [id]: value }));
  return { options: nextOptions, rows: sorted([...rows, ...added], nextOptions) };
};

export const removeOption = ({ options, rows }, id) => {
  const nextOptions = options.filter((o) => o.id !== id);
  return { options: nextOptions, rows: distinct(rows.map((row) => ({ ...row, values: without(row.values, id) })), nextOptions) };
};

export const removeValue = ({ options, rows }, id, value) => {
  const option = options.find((o) => o.id === id);
  if (option.values.length === 1) {
    const cleared = removeOption({ options, rows }, id);
    return { options: options.map((o) => (o.id === id ? { ...o, values: [] } : o)), rows: cleared.rows };
  }
  const left = rows.filter((row) => row.values[id] !== value);
  if (left.length === 0) return { options, rows }; // the only one on sale
  return { options: options.map((o) => (o.id === id ? { ...o, values: o.values.filter((v) => v !== value) } : o)), rows: left };
};

export const renameValue = ({ options, rows }, id, from, text) => {
  const to = text.trim();
  const option = options.find((o) => o.id === id);
  if (!to || to === from || option.values.some((v) => v !== from && same(v, to))) return { options, rows };
  return {
    options: options.map((o) => (o.id === id ? { ...o, values: o.values.map((v) => (v === from ? to : v)) } : o)),
    rows: rows.map((row) => (row.values[id] === from ? { ...row, values: { ...row.values, [id]: to } } : row)),
  };
};

// Removing the last row with a value removes the value too.
export const removeRow = ({ options, rows }, key) => {
  if (rows.length === 1) return { options, rows };
  const left = rows.filter((row) => row.key !== key);
  return {
    rows: left,
    options: options.map((o) => ({ ...o, values: o.values.filter((v) => left.some((row) => row.values[o.id] === v)) })),
  };
};

// Combinations that aren't on sale, as { [option id]: value }.
export const missing = ({ options, rows }) => {
  const used = options.filter((o) => o.values.length);
  if (used.length < 2) return [];
  const have = new Set(rows.map((row) => comboKey(row.values, used)));
  return used
    .reduce((combos, o) => combos.flatMap((c) => o.values.map((v) => ({ ...c, [o.id]: v }))), [{}])
    .filter((values) => !have.has(comboKey(values, used)));
};
export const addMissing = (state) => ({
  options: state.options,
  rows: sorted([...state.rows, ...missing(state).map((values) => like(state.rows[0], values))], state.options),
});
