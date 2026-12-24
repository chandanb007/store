// Shows a policy page's plain text: "## " heading, "- " list item, an empty
// line starts a new paragraph. Never as HTML, so nothing in it can run.
const EMAIL = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/;
const withEmails = (text) =>
  text.split(EMAIL).map((part, i) => (i % 2 ? <a key={i} href={`mailto:${part}`} className="underline break-all">{part}</a> : part));

export const PolicyText = ({ text }) => {
  const blocks = [];
  let open = null; // the paragraph or list being filled
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const kind = !line ? null : line.startsWith("## ") ? "h" : line.startsWith("- ") ? "ul" : "p";
    if (kind === "h") blocks.push({ kind, lines: [line.slice(3)] });
    if (!kind || kind === "h") { open = null; continue; }
    if (open?.kind !== kind) blocks.push((open = { kind, lines: [] }));
    open.lines.push(kind === "ul" ? line.slice(2) : line);
  }
  return (
    <div className="space-y-4 leading-relaxed">
      {blocks.map(({ kind, lines }, i) => {
        if (kind === "h") return <h2 key={i} className="pt-3 text-lg font-bold text-stone-900 dark:text-white">{lines[0]}</h2>;
        if (kind === "ul") return <ul key={i} className="list-disc pl-5 space-y-1.5">{lines.map((l, n) => <li key={n}>{withEmails(l)}</li>)}</ul>;
        return <p key={i}>{lines.map((l, n) => <span key={n}>{n > 0 && <br />}{withEmails(l)}</span>)}</p>;
      })}
    </div>
  );
};
