# Online shop with Telegram ordering

A mobile-first product catalogue. Customers add products to a cart and place an order, and **each order is sent to your Telegram** (to you, or to a staff group). There's no customer login and no payment gateway: you confirm the order by phone or Telegram, the way most shops in Cambodia already work.

- Khmer / English, with prices in USD or riel
- Categories, search, out-of-stock items
- Delivery areas with fees, free delivery above an amount, pickup, and "share my location" (sends a Google Maps link)
- Cash on delivery or bank transfer (ABA/KHQR, where you send the QR on Telegram)
- Remembers a returning customer's name, phone and address on their phone
- The server recalculates every price from your product list, so customers can't change prices
- Limits each customer (by IP) to 5 orders a minute, so nobody can spam your Telegram

| Catalogue | Cart | Checkout | Done | Khmer / riel |
|---|---|---|---|---|
| ![](screenshots/1-catalogue.png) | ![](screenshots/3-cart.png) | ![](screenshots/4-checkout.png) | ![](screenshots/5-done.png) | ![](screenshots/6-khmer.png) |

## Run it

```bash
cd shop
npm install
npm run dev        # http://localhost:3001
```

Without Telegram settings it runs in **demo mode**: orders work but aren't sent anywhere. The order message is printed in the terminal instead.

## Make it yours

| What | Where |
|---|---|
| Shop name, Telegram username, phone, riel rate, delivery areas and fees, free-delivery amount, bank text | `shop.config.ts` |
| Products and categories | `data/products.ts` |
| Product photos | put them in `public/products/` and set `image: '/products/your-photo.jpg'` |
| Colours | `tailwind.config.js` (`brand`) |
| Wording | `lib/i18n.ts` |

## Connect Telegram (5 minutes)

1. In Telegram, open **@BotFather** and send `/newbot`. Pick a name. You'll get a **token** like `123456789:AAE...`.
2. Decide where orders should go:
   - **To you:** send any message to your new bot.
   - **To a staff group:** create a group, add the bot, and send a message in the group.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and find `"chat":{"id": ...}`. That number is your **chat ID**. Group IDs start with `-100`.
4. Copy `.env.example` to `.env.local` and fill in `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
5. Restart `npm run dev` and place a test order.

A message looks like this:

```
🛒 New order #261208-1TED
👤 Sok Dara
📞 012 345 678
💬 @sokdara
🚚 Delivery: Phnom Penh – city centre
📍 #12, St 271, Toul Tompoung, near the market
🗺 Open map
💳 Cash on delivery / pickup
Items
• 1 × Drinking water 500ml (case of 24) @ $3.50 = $3.50
• 1 × Jasmine rice (25 kg bag) @ $26.00 = $26.00
Subtotal: $29.50
Delivery: $1.00
Total: $30.50 (125,100៛)
```

## Put it online

Deploy the `shop` folder to **Vercel**: import the repo, set **Root Directory** to `shop`, and add the two `TELEGRAM_` variables. Then share the link on your Facebook page, in your Telegram channel bio, or as a QR code on your shop counter.

## Ideas for later

- Manage products from a Google Sheet or a small admin page instead of editing `data/products.ts`
- Save orders in a database (for example Supabase, which the CRM already uses) and add order-status buttons in Telegram
- Show a real KHQR code at checkout
