/*
 * Reads and writes the small part of Excel files this page needs. An .xlsx
 * file is a zip of XML files, which browsers can unpack themselves.
 */
const text = new TextDecoder();
const bytes = (value) => new TextEncoder().encode(value);

/* ---------------------------------------------------------------- reading */
const unzip = async (buffer) => {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("not a zip");
  const files = new Map();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i -= 1) {
    const nameLength = view.getUint16(at + 28, true);
    files.set(text.decode(new Uint8Array(buffer, at + 46, nameLength)), {
      method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (name) => {
    const file = files.get(name);
    if (!file) return null;
    const from = file.start + 30 + view.getUint16(file.start + 26, true) + view.getUint16(file.start + 28, true);
    const data = new Uint8Array(buffer, from, file.size);
    const content = file.method === 0 ? data : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
    return new DOMParser().parseFromString(text.decode(content), "application/xml");
  };
};

const all = (node, tag) => [...node.getElementsByTagNameNS("*", tag)];
// The text of a cell, without the reading aids Japanese files carry.
const textOf = (node) => all(node, "t").filter((t) => t.parentNode.localName !== "rPh").map((t) => t.textContent).join("");
const columnIndex = (ref) => [...ref.replace(/\d+/g, "")].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;

const readXlsx = async (buffer) => {
  const open = await unzip(buffer);
  const book = await open("xl/workbook.xml");
  const id = all(book, "sheet")[0].getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? all(book, "sheet")[0].getAttribute("r:id");
  const target = all(await open("xl/_rels/workbook.xml.rels"), "Relationship").find((r) => r.getAttribute("Id") === id).getAttribute("Target");
  const sheet = await open(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  const strings = await open("xl/sharedStrings.xml");
  const shared = strings ? all(strings, "si").map(textOf) : [];
  const grid = [];
  all(sheet, "row").forEach((row, index) => {
    const cells = [];
    all(row, "c").forEach((cell, i) => {
      const type = cell.getAttribute("t");
      const value = all(cell, "v")[0]?.textContent ?? "";
      const ref = cell.getAttribute("r");
      let content = value;
      if (type === "s") content = shared[Number(value)] ?? "";
      else if (type === "inlineStr") content = textOf(cell);
      else if (type === "b") content = value === "1" ? "Yes" : "No";
      else if (type === "e") content = "";
      else if (type !== "str" && value !== "") content = String(Number(Number(value).toPrecision(15))); // 1299.0000000000002
      cells[ref ? columnIndex(ref) : i] = content;
    });
    grid[(Number(row.getAttribute("r")) || index + 1) - 1] = Array.from(cells, (c) => c ?? "");
  });
  return Array.from(grid, (row) => row ?? []);
};

const readCsv = (buffer) => {
  let content;
  try {
    content = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    content = new TextDecoder("windows-1252").decode(buffer); // how Excel saves plain CSV
  }
  content = content.replace(/^\uFEFF/, "");
  const firstLine = content.split(/\r?\n/, 1)[0];
  const separator = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const grid = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < content.length; i += 1) {
    const c = content[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (content[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === separator || c === "\n") {
      grid.at(-1).push(cell.replace(/\r$/, ""));
      cell = "";
      if (c === "\n") grid.push([]);
    } else cell += c;
  }
  grid.at(-1).push(cell);
  return grid;
};

export const isSheet = (file) => /\.(xlsx|csv|xls|xlsm|ods|numbers|tsv)$/i.test(file.name);

/** The first sheet of a file as rows of text. */
export const readSheetFile = async (file) => {
  if (!/\.(xlsx|xlsm|csv|tsv)$/i.test(file.name)) throw new Error(`${file.name}: save it as an Excel (.xlsx) or CSV file first, then choose it again.`);
  if (file.size > 5 * 1024 * 1024) throw new Error(`${file.name} is larger than 5 MB. Split it into smaller sheets.`);
  const buffer = await file.arrayBuffer();
  if (/\.(csv|tsv)$/i.test(file.name)) return readCsv(buffer);
  try {
    return await readXlsx(buffer);
  } catch {
    throw new Error(`${file.name} couldn't be opened. If it has a password, remove it, then save it again as .xlsx.`);
  }
};

/* ---------------------------------------------------------------- writing */
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (data) => {
  let c = 0xffffffff;
  for (const byte of data) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const zip = (files) => {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [name, content] of files) {
    const [title, data] = [bytes(name), bytes(content)];
    const fields = (view, at) => {
      view.setUint16(at, 20, true); // version
      view.setUint16(at + 2, 0x0800, true); // names are UTF-8
      view.setUint16(at + 8, 0x0021, true); // 1 Jan 1980
      view.setUint32(at + 10, crc32(data), true);
      view.setUint32(at + 14, data.length, true);
      view.setUint32(at + 18, data.length, true);
      view.setUint16(at + 22, title.length, true);
    };
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    fields(local, 4);
    // version, flags, method, time, date, crc...: the date sits at +8 of `fields`
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    fields(central, 6);
    central.setUint32(42, offset, true);
    parts.push(local.buffer, title, data);
    directory.push(central.buffer, title);
    offset += 30 + title.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
};

const escape = (value) =>
  // eslint-disable-next-line no-control-regex
  String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const letter = (index) => String.fromCharCode(65 + index); // up to 26 columns
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";

// Styles: 0 plain, 1 bold title, 2 text (keeps "007" and "10-12" as typed), 3 wrapped.
const sheetXml = ({ columns, rows }) => {
  const cell = (value, r, c, style) => {
    if (value === "" || value === null || value === undefined) return "";
    const ref = `${letter(c)}${r}`;
    return typeof value === "number" ? `<c r="${ref}" s="0"><v>${value}</v></c>` : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
  };
  const style = (column) => (column.wrap ? 3 : column.number ? 0 : 2);
  return `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${
    columns.map((column, i) => `<col min="${i + 1}" max="${i + 1}" width="${column.width ?? 14}" style="${style(column)}" customWidth="1"/>`).join("")
  }</cols><sheetData><row r="1">${columns.map((column, i) => cell(column.title, 1, i, 1)).join("")}</row>${
    rows.map((row, i) => `<row r="${i + 2}">${row.map((value, c) => cell(value, i + 2, c, style(columns[c]))).join("")}</row>`).join("")
  }</sheetData></worksheet>`;
};

/** Downloads an Excel file. sheets: [{ name, columns: [{ title, width, number, wrap }], rows }] */
export const downloadXlsx = (filename, sheets) => {
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const blob = zip([
    ["[Content_Types].xml", `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${escape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${XML}<Relationships xmlns="${PACKAGE}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rIdStyles" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ]);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};
