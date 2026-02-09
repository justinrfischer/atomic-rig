# Stripe Setup Guide — Image-to-3D Credits

## 1. Create a Stripe Account

1. Go to [https://dashboard.stripe.com/register](https://dashboard.stripe.com/register)
2. Complete signup and email verification
3. **Stay in Test Mode** (toggle in the top-right of the dashboard) until ready for production

---

## 2. Get Your API Keys

1. Go to **Developers → API keys** ([https://dashboard.stripe.com/test/apikeys](https://dashboard.stripe.com/test/apikeys))
2. Copy the **Secret key** (starts with `sk_test_...`)
3. Add to `.env.local`:
   ```
   STRIPE_SECRET_KEY=sk_test_YOUR_KEY_HERE
   ```

---

## 3. Create the Three Credit Pack Products

Create each product in **Products → Add product** ([https://dashboard.stripe.com/test/products/create](https://dashboard.stripe.com/test/products/create)):

### Starter Pack
- **Name:** Starter Pack (25 Credits)
- **Description:** 25 generation credits for Image-to-3D ($0.20/generation)
- **Pricing model:** One time
- **Price:** $5.00 USD
- After creating, copy the **Price ID** (starts with `price_...`)

### Creator Pack (Recommended)
- **Name:** Creator Pack (60 Credits)
- **Description:** 60 generation credits for Image-to-3D ($0.17/generation) — Best Value
- **Pricing model:** One time
- **Price:** $10.00 USD
- Copy the **Price ID**

### Pro Pack
- **Name:** Pro Pack (175 Credits)
- **Description:** 175 generation credits for Image-to-3D ($0.14/generation)
- **Pricing model:** One time
- **Price:** $25.00 USD
- Copy the **Price ID**

Add all three Price IDs to `.env.local`:
```
STRIPE_PRICE_STARTER=price_XXXXX
STRIPE_PRICE_RECOMMENDED=price_XXXXX
STRIPE_PRICE_PRO=price_XXXXX
```

---

## 4. Set Up the Webhook (Local Development)

### Option A: Stripe CLI (Recommended for local dev)

1. Install the Stripe CLI:
   ```bash
   brew install stripe/stripe-cli/stripe
   ```

2. Login:
   ```bash
   stripe login
   ```

3. Forward events to your local server:
   ```bash
   stripe listen --forward-to localhost:3000/api/stripe-webhook
   ```

4. The CLI will print a **webhook signing secret** (starts with `whsec_...`). Add to `.env.local`:
   ```
   STRIPE_WEBHOOK_SECRET=whsec_YOUR_SIGNING_SECRET
   ```

5. **Keep the `stripe listen` terminal running** while testing purchases.

### Option B: Dashboard Webhook (Production / Vercel)

1. Go to **Developers → Webhooks** → **Add endpoint**
2. **Endpoint URL:** `https://your-domain.com/api/stripe-webhook`
3. **Events to listen to:**
   - `checkout.session.completed`
4. After creating, copy the **Signing secret** → add as `STRIPE_WEBHOOK_SECRET`

---

## 5. Complete `.env.local`

Your `.env.local` should now include these Stripe variables:

```env
# Stripe
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_STARTER=price_...
STRIPE_PRICE_RECOMMENDED=price_...
STRIPE_PRICE_PRO=price_...
```

---

## 6. Test the Flow

1. Start the dev server: `npm run dev`
2. In a separate terminal: `stripe listen --forward-to localhost:3000/api/stripe-webhook`
3. Open the Image-to-3D panel → click "Buy Credits"
4. Select a pack → you'll be redirected to Stripe Checkout
5. Use test card: `4242 4242 4242 4242` (any future exp, any CVC, any zip)
6. After payment, you'll be redirected back and credits should appear

### Stripe Test Cards
| Card Number | Result |
|---|---|
| `4242 4242 4242 4242` | Success |
| `4000 0000 0000 3220` | 3D Secure required |
| `4000 0000 0000 0002` | Declined |

---

## 7. Production Checklist

- [ ] Switch Stripe dashboard from Test → Live mode
- [ ] Re-create products/prices in Live mode (or copy from Test)
- [ ] Update all `sk_test_` / `price_` env vars to live values
- [ ] Set up production webhook endpoint on your deployed URL
- [ ] Update `STRIPE_WEBHOOK_SECRET` with the production signing secret
- [ ] Remove any test data from `user_credits` table
