const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");
const { ENDPOINTS } = require("../helpers/access");
const { AREA_KEYS } = require("../../src/helpers/permissions");

// Ids that don't exist, so nothing is changed by asking.
const urlOf = (path) => path.replace(/:(id|productId|variantId)\b/g, "999999").replace(":index", "0").replace(":orderNumber", "ORD99999999")
  .replace("/reports/:type", "/reports/sales").replace("/templates/:event", "/templates/orderPlaced").replace(":key", "privacy");

describe("who can use each endpoint", () => {
  let store;
  let customer;
  let owner;
  before(async () => {
    store = await startStore();
    customer = await store.make.customer();
    owner = await store.make.owner();
  });
  const ask = ({ method, path }, options = {}) => store.api.request(method, urlOf(path), { body: method === "GET" ? undefined : {}, ...options });

  it("every endpoint is listed in helpers/access.js, and nothing else is", () => {
    const listed = ENDPOINTS.map((e) => e.route);
    assert.equal(new Set(listed).size, listed.length, "listed twice");
    assert.deepEqual([...store.routes].sort(), [...listed].sort());
  });

  for (const endpoint of ENDPOINTS) {
    const { route, access } = endpoint;
    const forStaff = !["public", "signed-in", "owner"].includes(access);

    it(`${route} (${access})`, async () => {
      const answers = {};
      if (access !== "public") {
        assert.equal((await ask(endpoint)).status, 401, "signed out");
        assert.equal((await ask(endpoint, { token: "not-a-token" })).status, 401, "a made-up token");
      }
      if (access === "owner" || forStaff) {
        assert.equal((await ask(endpoint, { as: customer })).status, 403, "a customer");
        const others = AREA_KEYS.filter((area) => !access.split(",").includes(area));
        assert.equal((await ask(endpoint, { as: await store.make.staff(...others) })).status, 403, "staff with every other area");
        answers.owner = await ask(endpoint, { as: owner });
      }
      if (forStaff) for (const area of access.split(",")) answers[`${area} staff`] = await ask(endpoint, { as: await store.make.staff(area) });
      if (access === "signed-in") answers.customer = await ask(endpoint, { as: customer });
      if (access === "public") answers.anyone = await ask(endpoint);

      for (const [who, reply] of Object.entries(answers)) {
        assert.ok(![401, 403].includes(reply.status), `${who} was refused: ${reply.status} ${reply.message}`);
        assert.ok(reply.status < 500, `${who} got a server error: ${reply.status} ${reply.message}`);
      }
    });
  }

  describe("a request without a body is answered, not a crash", () => {
    for (const endpoint of ENDPOINTS.filter((e) => e.method !== "GET")) {
      it(endpoint.route, async () => {
        const reply = await ask(endpoint, { body: undefined, as: endpoint.access === "signed-in" ? customer : owner });
        assert.ok(reply.status < 500, `${reply.status} ${reply.message}`);
      });
    }
  });

  it("answers 404 for an address that doesn't exist", async () => {
    assert.equal((await store.api.get("/api/nothing-here")).status, 404);
  });
});
