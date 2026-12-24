const { SHIPPING_CHARGE } = require("../../helpers/cartHelper.js");
const { paymentMethods } = require("../payments/paymentSettings.js");

/*
 * The standard wording of each policy page, written from the owner's answers
 * and from what the store really does (the delivery charge, the payment
 * methods, when an order can be cancelled). If that behaviour changes, change
 * the wording here too.
 *
 * Plain text: "## " starts a heading, "- " a list item, an empty line a new
 * paragraph. The browser never treats it as HTML.
 */
const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
const days = (n) => `${n} ${n === 1 ? "day" : "days"}`;
const workingDays = (from, to) => (from === to ? `${from} working ${from === 1 ? "day" : "days"}` : `${from}–${to} working days`);
const onlyCod = () => paymentMethods().every((method) => method === "COD");
const address = (a) => `${a.address}`;
const reach = (a) => `email ${a.email} or call ${a.phone}`;

const complaints = (a) => `## Complaints
Our grievance officer is ${a.grievanceOfficer}. To raise a complaint, ${reach(a)}, and include your order number if you have one. We confirm that we received it within 48 hours and settle it within one month.`;

const PAGES = [
  {
    key: "contact",
    title: "Contact us",
    text: (a, store) => `We're happy to help with orders, deliveries, returns and anything else about ${store}.

- Email: ${a.email}
- Phone: ${a.phone}${a.hours ? `\n- Hours: ${a.hours}` : ""}

Have your order number ready if you're asking about an order. You'll find it in your confirmation and under "Orders and tracking" in your account.

## Who we are
${store} is run by ${a.businessName}.
${address(a)}${a.gstin ? `\nGSTIN: ${a.gstin}` : ""}

${complaints(a)}`,
  },
  {
    key: "shipping",
    title: "Shipping policy",
    text: (a) => `## Where we deliver
We deliver to addresses in India.

## Delivery charge
Delivery costs ${rupees(SHIPPING_CHARGE)} per order, unless you use a coupon that gives free delivery. The charge is shown before you place your order.

## Delivery time
Orders usually arrive within ${workingDays(a.deliveryMin, a.deliveryMax)} of being placed. Working days leave out Sundays and public holidays. Remote areas, bad weather or strikes can cause delays.

## Following your order
You can see how far your order has got under "Orders and tracking" in your account.

## If something goes wrong
If your order hasn't arrived in time, or the parcel is damaged when it comes, ${reach(a)}. Check that the address and phone number on your order are right: we can't deliver to an address that is incomplete.`,
  },
  {
    key: "refunds",
    title: "Cancellation and refund policy",
    text: (a) => `## Cancelling an order
You can cancel an order yourself, free of charge, under "Orders and tracking" in your account for as long as its status is "Order placed". After that, contact us as soon as you can: we can still cancel it until it is shipped.

## Returns
${a.returnDays > 0
    ? `You can return an item within ${days(a.returnDays)} of delivery. It has to be unused and in its original packaging, with any labels still on.

- Ask for the return first: choose "Return items" on the order under "Orders and tracking" in your account. We'll answer and tell you where to send it.
- ${a.returnPaidBy === "store" ? "We pay for sending it back." : "You pay for sending it back, unless the item was damaged, faulty or not what you ordered."}`
    : "We don't take back items because you changed your mind. This doesn't apply to items that arrive damaged, faulty or not as ordered."}

## Damaged, faulty or wrong items
Tell us within ${days(a.damageDays)} of delivery: choose "Return items" on the order in your account and add photos, or ${reach(a)}. We'll replace it or give you your money back, including the delivery charge, and it costs you nothing to send back.

## Refunds
We refund you within ${days(a.refundDays)} of ${a.returnDays > 0 ? "getting the item back" : "agreeing to the refund"}. ${onlyCod()
    ? "As orders are paid on delivery, we send the money to your bank account or UPI ID. You can enter your UPI ID with the return request."
    : "The money goes back to the payment method you used. For orders paid on delivery, we send it to your bank account or UPI ID."}

If you cancel an order you haven't paid for yet, there is nothing to refund.${onlyCod() ? "" : " If you cancel an order you paid online, before we start packing it, we send the money back right away. Banks usually take 5 to 7 working days to show it."}

${complaints(a)}`,
  },
  {
    key: "privacy",
    title: "Privacy policy",
    text: (a, store) => `This page explains what ${store}, run by ${a.businessName}, does with your personal information.

## What we collect
- Your account: name, email, mobile number if you give it, and your password in scrambled form. We can't read your password.
- Your orders: what you bought, the delivery name, address and phone number, and how the order was paid.
- What you save or write: your addresses, cart, wishlist and product reviews.
- Your network address, for a short time, to stop misuse such as password guessing.

${onlyCod() ? "Orders are paid on delivery. We don't ask for card or bank details on this website, except for the account to send a refund to." : "Online payments are handled by Razorpay. We give it your name, email, phone number and the amount, and it asks you for the payment details. We don't see or keep your full card details."}

## What we use it for
- To deliver your orders, send updates about them and make invoices.
- To run your account and answer your questions.
- To send you offers. You can stop these at any time in your account or with the unsubscribe link in the message.
- To keep accounts and meet our legal duties.

Reviews show your first name and the first letter of your last name.

## Who we share it with
We don't sell your information. We share only what is needed with:

- delivery companies, to bring you your order
- the companies that host this website and send our emails and text messages
- the authorities, when the law requires it

Our pages load fonts, and in some places photos, from other companies such as Google. Those companies receive your network address when a page opens.

## What is stored in your browser
We keep your sign-in, cart, wishlist and display settings in your browser, so the website works when you come back. We don't use advertising trackers.

## How long we keep it
We keep your account until you ask us to delete it. Orders and invoices are kept for as long as tax and accounting law requires.

## Your choices
You can change your name and phone number in your account. To get a copy of your information, correct it, delete your account or withdraw your consent, email ${a.email}.

This website isn't meant for anyone under 18 without a parent or guardian.

${complaints(a)}`,
  },
  {
    key: "terms",
    title: "Terms and conditions",
    text: (a, store) => `These terms apply when you use ${store} or order from it. ${store} is run by ${a.businessName}, ${address(a).replace(/\s*\n\s*/g, ", ")}.

## Your account
Give correct details and keep your password to yourself. Tell us straight away if you think someone else is using your account. We may block accounts that are used for fraud or misuse.

## Products and prices
Prices are in Indian rupees. We try to show products as they are, but colours can look a little different on your screen. If a price or description is clearly wrong, we may cancel the order and refund anything you paid.

## Orders and payment
Your order is complete when you see the confirmation page. We may have to cancel an order, for example if an item turns out to be out of stock or we can't deliver to the address. You then get back anything you paid.

${onlyCod() ? "You pay when your order is delivered." : "You can pay with the methods shown at checkout. An order that is to be paid online is cancelled if it isn't paid within 30 minutes."} Coupons can't be exchanged for cash and may have their own conditions.

## Delivery, cancellation and returns
See our shipping policy and our cancellation and refund policy. They are part of these terms.

## Reviews
Write honestly and only about products you know. We may hide reviews that are offensive, false or advertising.

## Responsibility
We are responsible for delivering what you ordered in good condition. We aren't responsible for delays or losses caused by things we can't control. Nothing here takes away the rights the law gives you as a consumer.

## Law
Indian law applies. Disputes go to the courts in ${a.courtCity}.

We may update these terms. The version on this page when you order is the one that applies.

## Questions
To reach us, ${reach(a)}.`,
  },
];

module.exports = { PAGES, SHIPPING_CHARGE };
