# API tests

```
npm test                 run everything (under a minute)
npm run test:coverage    the same, and show which code was used
node --test --test-force-exit test/api/orders.test.js     one file
```

Or use the API Tests page in the admin panel. Only the owner sees it, and only
with `DEV_MODE=TRUE` in `.env` and `NODE_ENV` not set to production. A new test
file shows up there by itself; its name on the page is set in
`src/services/devTests/testRunner.js`.

Nothing real is touched. Each file gets a new, empty database and its own
folders under `test/.tmp`, deleted afterwards. `.env` isn't read, the internet
can't be reached, and the tests refuse to start if the store opened any other
database. The store may stay running while they run.

| Folder | What is in it |
|---|---|
| `unit/` | Calculations: GST, cart totals, refunds, permissions, invoice numbers |
| `api/` | Real requests to the API, checking the answer and what was saved |
| `api/access.test.js` | Who may use every endpoint |
| `helpers/` | Starts the store, makes sample data, stands in for Razorpay |

## Adding a test

```js
const { startStore } = require("../helpers/app");
let api, make;
before(async () => { ({ api, make } = await startStore()); });

it("shows the cart", async () => {
  const shopper = await make.customer();
  await make.fillCart(shopper, [[await make.product({ price: 500 }), 2]]);
  const reply = await api.get("/api/cart", { as: shopper });
  assert.equal(reply.data.summary.subTotal, 1000);
});
```

A new endpoint also needs a line in `helpers/access.js`, saying who may use it.
Without one, `access.test.js` fails.

It needs tests of its own too. `npm test` and the API Tests page warn about every
endpoint that no test file but `access.test.js` gets a successful answer from.
It's a warning, not a failure. Being called once doesn't mean it's tested well:
check what came back and what was saved. The notes behind it are in
`test/.tmp/endpoints`, one for each file, renewed whenever that file runs.

## Leftovers

Test databases left by runs that were stopped halfway can be deleted from the Clear
Cache page in the admin panel (also only with `DEV_MODE=TRUE`).

## Covered so far

Every endpoint: who may use it, and that a request without a body doesn't crash it.

In full: sign-in, addresses, cart, coupons, checkout, payments, orders, returns,
products, photos, profile and category pictures, import, categories, wishlist, reviews, customers, tracking,
dashboard, reports, staff, policies, theme, GST settings, emails, SMS and bulk
messages. Mail servers and SMS companies are stand-ins (`helpers/providers.js`):
nothing is really sent.
