/*
 * Stand-ins for a mail server and an SMS company. They run on this computer
 * and keep what they're given: nothing is sent anywhere.
 */
const net = require("net");
const http = require("http");

const USER = "shop";
const PASSWORD = "test-mail-password";

/** mode: "ok", "refuse" (550), "busy" (421), "lost" (takes the message, then hangs up) */
const startMailServer = async () => {
  const mail = { mode: "ok", messages: [], attempts: 0 };
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket)).on("error", () => {});
    const say = (text) => socket.write(`${text}\r\n`);
    let buffer = "";
    let to = "";
    let reading = false;
    say("220 stand-in");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      for (;;) {
        const end = buffer.indexOf(reading ? "\r\n.\r\n" : "\r\n");
        if (end < 0) return;
        const text = buffer.slice(0, end);
        buffer = buffer.slice(end + (reading ? 5 : 2));
        if (reading) {
          reading = false;
          mail.messages.push({ to, text });
          if (mail.mode === "lost") { socket.destroy(); return; }
          say("250 OK kept");
        } else if (/^EHLO/i.test(text)) say("250-stand-in\r\n250 AUTH PLAIN");
        else if (/^AUTH PLAIN/i.test(text)) {
          const [, user, pass] = Buffer.from(text.slice(11), "base64").toString().split("\0");
          say(user === USER && pass === PASSWORD ? "235 OK" : "535 Wrong password");
        } else if (/^RCPT TO/i.test(text)) {
          mail.attempts += 1;
          to = /<(.*)>/.exec(text)[1];
          say({ refuse: "550 No such mailbox", busy: "421 Too many messages" }[mail.mode] ?? "250 OK");
        } else if (/^DATA/i.test(text)) { reading = true; say("354 Go on"); }
        else if (/^QUIT/i.test(text)) { say("221 Bye"); socket.end(); }
        else say("250 OK");
      }
    });
  });
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  server.unref();
  mail.settings = (values = {}) => ({ mode: "smtp", host: "127.0.0.1", port: server.address().port, secure: false, user: USER, pass: PASSWORD, fromName: "Test Store", fromEmail: "shop@store.internal", ...values });
  mail.stop = () => new Promise((resolve) => { server.close(resolve); for (const socket of sockets) socket.destroy(); });
  return mail;
};

/** mode: "ok", "refuse", "busy" (503), "lost" (hangs up). Answers wait for `hold`, if it's set. */
const startSmsCompany = async () => {
  const sms = { mode: "ok", requests: [], hold: null };
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url, "http://stand-in");
    sms.requests.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body });
    await sms.hold;
    if (sms.mode === "lost") { req.socket.destroy(); return; }
    const status = { refuse: 400, busy: 503 }[sms.mode] ?? 200;
    const answer = status === 200
      ? { return: true, request_id: "r1", wallet: "50.00", type: "success", message: "m1", sid: "SM1", status: "queued" }
      : { return: false, type: "error", message: "Not today" };
    res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(answer));
  });
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  server.unref();
  process.env.SMS_API_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  return sms;
};

module.exports = { startMailServer, startSmsCompany, PASSWORD };
