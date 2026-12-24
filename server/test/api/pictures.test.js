const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const sharp = require("sharp");
const { startStore } = require("../helpers/app");
const { form, photo, uploads } = require("../helpers/forms");

let api, prisma, make, red, blue;
before(async () => {
  ({ api, prisma, make } = await startStore());
  [red, blue] = [await photo("red"), await photo("blue")];
});
const image = (content = red, type, name = "me.png") => form({}, [["image", name, content, type]]);
const fileOf = (url) => url.replace("http://api.test/", "");
const userRow = (id) => prisma.user.findUnique({ where: { id } });

describe("your own photo", () => {
  const mine = "/api/auth/me/photo";
  it("can be added by customers, staff and the owner", async () => {
    for (const as of [await make.customer(), await make.staff("orders"), await make.owner()]) {
      const reply = await api.post(mine, { as, form: image() });
      assert.equal(reply.status, 200);
      assert.match(reply.data.photo, /^http:\/\/api\.test\/uploads\/people\/\d{4}\/\d\d\/[0-9a-f-]+\.webp$/, "never the name it was sent with");
      assert.equal(reply.data.password, undefined);
      assert.ok(fs.existsSync(fileOf(reply.data.photo)));
      assert.equal((await api.get("/api/auth/me", { as })).data.photo, reply.data.photo);
      const signedIn = await api.post("/api/auth", { body: { email: as.email, password: make.PASSWORD } });
      assert.equal(signedIn.data.user.photo, reply.data.photo);
    }
  });
  it("is made square and loses the details phones put inside", async () => {
    const as = await make.customer();
    const wide = await sharp({ create: { width: 900, height: 500, channels: 3, background: "green" } })
      .withExif({ IFD0: { Make: "Secret phone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "18/1 31/1 0/1" } }).jpeg().toBuffer();
    assert.ok((await sharp(wide).metadata()).exif);
    const { data } = await api.post(mine, { as, form: image(wide, "image/jpeg") });
    const saved = await sharp(fs.readFileSync(fileOf(data.photo))).metadata();
    assert.deepEqual([saved.format, saved.width, saved.height, saved.exif], ["webp", 480, 480, undefined]);
  });
  it("replaces the old file, and can be removed", async () => {
    const as = await make.customer();
    const first = (await api.post(mine, { as, form: image(red) })).data.photo;
    const second = (await api.post(mine, { as, form: image(blue) })).data.photo;
    assert.notEqual(first, second);
    assert.deepEqual([fs.existsSync(fileOf(first)), fs.existsSync(fileOf(second))], [false, true]);
    const reply = await api.delete(mine, { as });
    assert.deepEqual([reply.status, reply.data.photo], [200, null]);
    assert.ok(!fs.existsSync(fileOf(second)));
    assert.equal((await userRow(as.id)).photo, null);
    assert.equal((await api.delete(mine, { as })).status, 200, "nothing to remove is fine");
  });
  it("refuses anything that isn't a photo, and keeps the one before", async () => {
    const as = await make.customer();
    const { photo: kept } = (await api.post(mine, { as, form: image() })).data;
    const before = uploads();
    const bad = [
      form({ image: "text" }), image(Buffer.from("not a photo")), image(Buffer.from("<svg/>"), "image/svg+xml"),
      image(Buffer.alloc(5 * 1024 * 1024 + 1)), form({}, [["image", "a.png", red], ["image", "b.png", red]]),
    ];
    for (const [i, body] of bad.entries()) {
      const reply = await api.post(mine, { as, form: body });
      assert.equal(reply.status, 400, `case ${i}`);
      assert.ok(reply.message);
    }
    assert.deepEqual(uploads(), before);
    assert.equal((await api.get("/api/auth/me", { as })).data.photo, kept);
  });
  it("stays when the name is changed", async () => {
    const as = await make.customer();
    const { data } = await api.post(mine, { as, form: image() });
    assert.equal((await api.patch("/api/auth/me", { as, body: { firstName: "Meera" } })).data.photo, data.photo);
    assert.equal((await api.patch("/api/auth/me", { as, body: { photo: "uploads/x.webp" } })).status, 400);
  });
});

describe("photos changed by the store", () => {
  const url = (user) => `/api/admin/customers/${user.id}/photo`;
  it("staff can add and remove a customer's", async () => {
    const [staff, shopper] = [await make.staff("customers"), await make.customer()];
    const { status, data } = await api.post(url(shopper), { as: staff, form: image() });
    assert.equal(status, 200);
    assert.equal((await api.get(`/api/admin/customers/${shopper.id}`, { as: staff })).data.photo, data.photo);
    const { customers } = (await api.get(`/api/admin/customers?search=${shopper.email}`, { as: staff })).data;
    assert.equal(customers[0].photo, data.photo);
    const blocked = await api.patch(`/api/admin/customers/${shopper.id}/status`, { as: staff, body: { isEnabled: false } });
    assert.equal(blocked.data.photo, data.photo);
    assert.equal((await api.delete(url(shopper), { as: staff })).status, 200);
    assert.equal((await userRow(shopper.id)).photo, null);
  });
  it("only the owner can change the team's", async () => {
    const [owner, staff, other] = [await make.owner(), await make.staff("customers"), await make.staff("orders")];
    for (const person of [owner, other]) {
      assert.equal((await api.post(url(person), { as: staff, form: image() })).status, 404);
      assert.equal((await api.delete(url(person), { as: staff })).status, 404);
    }
    const { data } = await api.post(url(other), { as: owner, form: image() });
    const { team } = (await api.get("/api/admin/staff", { as: owner })).data;
    assert.equal(team.find((m) => m.id === other.id).photo, data.photo);
  });
  it("answers 404 for someone who isn't there", async () => {
    const as = await make.owner();
    const before = uploads().length;
    assert.equal((await api.post("/api/admin/customers/999999/photo", { as, form: image() })).status, 404);
    assert.equal((await api.delete("/api/admin/customers/999999/photo", { as })).status, 404);
    assert.equal(uploads().length, before);
  });
});

describe("where a person's photo shows", () => {
  it("next to their reviews, orders and on Stats Overview", async () => {
    const owner = await make.owner();
    const item = await make.product();
    const order = await make.order({ lines: [[item, 1]], status: "DELIVERED" });
    const { photo: url } = (await api.post("/api/auth/me/photo", { as: order.shopper, form: image() })).data;
    assert.ok([200, 201].includes((await api.put(`/api/reviews/product/${item.product.id}/mine`, { as: order.shopper, body: { rating: 5, comment: "Lovely" } })).status));

    const [review] = (await api.get(`/api/reviews/product/${item.product.id}`)).data.reviews;
    assert.deepEqual([review.photo, review.author], [url, "Test P."]);
    assert.equal((await api.get("/api/reviews/recent")).data[0].photo, url);
    assert.equal((await api.get("/api/admin/reviews", { as: owner })).data.reviews[0].customer.photo, url);
    assert.equal((await api.get(`/api/admin/orders/${order.id}`, { as: owner })).data.user.photo, url);
    const { recentCustomers } = (await api.get("/api/admin/dashboard", { as: owner })).data;
    assert.equal(recentCustomers.find((c) => c.id === order.shopper.id).photo, url);
  });
});

describe("category pictures", () => {
  const ADMIN = "/api/admin/category";
  let as;
  before(async () => { as = await make.staff("products"); });
  const picture = (content = red) => [["image", "Lamps.png", content]];
  const add = async (name, files = picture()) => (await api.post(ADMIN, { as, form: form({ name, isEnabled: true }, files) }));

  it("are saved with a new category and shown in the store", async () => {
    const { status, data } = await add("Pictured lamps");
    assert.equal(status, 201);
    assert.match(data.image, /^http:\/\/api\.test\/uploads\/categories\/.+\.webp$/);
    assert.equal((await api.get(`${ADMIN}/${data.id}`, { as })).data.image, data.image);
    const find = (reply) => reply.data.categories.find((c) => c.id === data.id);
    assert.equal(find(await api.get(ADMIN, { as })).image, data.image);
    assert.equal(find(await api.get("/api/category")).image, data.image);
    await make.product({ categoryId: data.id });
    assert.equal(find(await api.get("/api/product")).image, data.image);
  });
  it("are optional", async () => {
    const { status, data } = await add("Plain lamps", []);
    assert.deepEqual([status, data.image], [201, null]);
    await api.post("/api/admin/product", { as, form: form({ title: "Pictured lamp", categoryId: data.id, isEnabled: true, variants: [{ price: 5, qty: 1 }] }, [["primaryImages", "lamp.png", red]]) });
    const shown = (await api.get("/api/product")).data.categories.find((c) => c.id === data.id);
    assert.deepEqual([shown.count, shown.image], [1, null], "never a product's photo");
  });
  it("can be replaced, kept and removed when editing", async () => {
    const { data } = await add("Changing lamps");
    const put = async (fields, files) => (await api.put(`${ADMIN}/${data.id}`, { as, form: form({ name: "Changing lamps", ...fields }, files) }));
    const next = (await put({}, picture(blue))).data.image;
    assert.notEqual(next, data.image);
    assert.deepEqual([fs.existsSync(fileOf(data.image)), fs.existsSync(fileOf(next))], [false, true]);
    assert.equal((await put({ description: "Bright" })).data.image, next, "not touched by other changes");
    assert.equal((await api.post(`${ADMIN}/${data.id}/status`, { as, body: { isEnabled: false } })).data.image, next);
    assert.equal((await put({ removeImage: true })).data.image, null);
    assert.ok(!fs.existsSync(fileOf(next)));
  });
  it("leave nothing behind when the category isn't saved", async () => {
    const { data } = await add("Taken lamps");
    const before = uploads();
    assert.equal((await add("Taken lamps")).status, 400);
    assert.equal((await add("No")).status, 400);
    assert.equal((await add("Broken lamps", picture(Buffer.from("no photo")))).status, 400);
    assert.equal(await prisma.category.count({ where: { name: "Broken lamps" } }), 0);
    const reply = await api.put(`${ADMIN}/${data.id}`, { as, form: form({ name: "Renamed lamps" }, picture(Buffer.from("no photo"))) });
    assert.equal(reply.status, 400);
    assert.equal((await prisma.category.findUnique({ where: { id: data.id } })).name, "Taken lamps");
    assert.deepEqual(uploads(), before);
  });
});
