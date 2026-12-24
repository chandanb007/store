/*
 * Used by `node --test` when testRunner.js starts it: writes one line of JSON
 * for everything worth showing, as it happens.
 */
const plain = (text) => String(text ?? "").replace(/\u001b\[[0-9;]*m/g, "");

module.exports = async function* report(source) {
  const open = new Map(); // file -> names of the groups we're in
  for await (const { type, data } of source) {
    if (type === "test:stderr" && data.file) yield `${JSON.stringify({ type: "output", file: data.file, text: plain(data.message) })}\n`;
    if (!["test:dequeue", "test:complete"].includes(type) || !data.file) continue;
    // The file itself counts as a test, named after its path.
    if (data.nesting === 0 && data.file.replace(/\\/g, "/").endsWith(data.name.replace(/\\/g, "/"))) {
      yield `${JSON.stringify({ type: type === "test:dequeue" ? "file-start" : "file-end", file: data.file, passed: data.details?.passed, ms: data.details?.duration_ms })}\n`;
      continue;
    }
    const names = open.get(data.file) ?? [];
    names.length = Math.min(names.length, data.nesting);
    open.set(data.file, names);
    if (type === "test:dequeue") {
      names[data.nesting] = data.name;
      continue;
    }
    const { passed, type: kind, duration_ms: ms, error } = data.details;
    // A group fails with its tests: only worth telling when its own setup broke.
    if (kind === "suite" && (passed || error?.failureType === "subtestsFailed")) continue;
    const cause = error?.cause;
    yield `${JSON.stringify({
      type: "test", file: data.file, group: names.slice(0, data.nesting), name: data.name, ms, line: data.line,
      status: data.skip !== undefined || data.todo !== undefined ? "skipped" : passed ? "passed" : "failed",
      error: passed ? null : plain(cause?.message ?? cause ?? error?.message),
      stack: passed ? null : plain(cause?.stack),
    })}\n`;
  }
};
