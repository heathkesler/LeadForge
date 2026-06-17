const router    = require('express').Router();
const stripe    = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { query } = require('../db/pool');
const { authenticate } = require('../middleware/auth');

// ── Stripe webhook must receive the RAW body — mount before express.json() ──
// server.js mounts this file at /api/billing BEFORE json middleware for /webhook.
// All other routes use the JSON-parsed body.

// POST /api/billing/webhook  (no auth — Stripe signs it)
router.post('/webhook', async (req, res) => {
  const sig    = req.headers['stripe-signature'];
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.rawBody || req.body, sig, secret);
  } catch (err) {
    console.error('Webhook signature error:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        if (session.mode === 'subscription') {
          await activateSubscription(session.customer, session.subscription, session.metadata?.plan_id);
        }
        break;
      }
      case 'customer.subscription.updated': {
        const sub = event.data.object;
        await updateSubscription(sub);
        break;
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object;
        await query(
          `UPDATE users SET subscription_status='canceled', stripe_subscription_id=NULL,
           current_period_end=NULL WHERE stripe_customer_id=$1`,
          [sub.customer]
        );
        break;
      }
      case 'invoice.payment_failed': {
        const inv = event.data.object;
        await query(
          `UPDATE users SET subscription_status='past_due' WHERE stripe_customer_id=$1`,
          [inv.customer]
        );
        break;
      }
      case 'invoice.payment_succeeded': {
        const inv = event.data.object;
        if (inv.subscription) {
          await query(
            `UPDATE users SET subscription_status='active' WHERE stripe_customer_id=$1`,
            [inv.customer]
          );
        }
        break;
      }
    }
    res.json({ received: true });
  } catch (err) {
    console.error('Webhook handler error:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// All routes below require auth
router.use(authenticate);

// GET /api/billing/plans  — plans with Stripe price IDs
router.get('/plans', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT id, name, display_name, price_monthly, price_annual,
              leads_per_run, runs_per_month, token_budget_month, ai_model,
              features, stripe_price_id, stripe_price_id_annual
       FROM plans WHERE is_active=true ORDER BY price_monthly`
    );
    res.json({ plans: rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/billing/status  — current user's subscription
router.get('/status', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT u.subscription_status, u.current_period_end, u.trial_ends_at,
              u.stripe_customer_id, u.stripe_subscription_id,
              p.name AS plan_name, p.display_name AS plan_display,
              p.price_monthly, p.leads_per_run, p.runs_per_month
       FROM users u
       LEFT JOIN plans p ON p.id = u.plan_id
       WHERE u.id=$1`,
      [req.user.id]
    );
    res.json({ subscription: rows[0] || {} });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/billing/checkout  — create Stripe checkout session
router.post('/checkout', async (req, res) => {
  const { plan_id, interval = 'month' } = req.body;
  if (!plan_id) return res.status(400).json({ error: 'plan_id required' });

  try {
    const { rows } = await query('SELECT * FROM plans WHERE id=$1 AND is_active=true', [plan_id]);
    const plan = rows[0];
    if (!plan) return res.status(404).json({ error: 'Plan not found' });

    const priceId = interval === 'year' ? plan.stripe_price_id_annual : plan.stripe_price_id;
    if (!priceId) {
      return res.status(400).json({ error: `Stripe price not configured for ${plan.display_name} (${interval}). Add STRIPE_PRICE_${plan.name.toUpperCase()}_${interval.toUpperCase()} to your environment.` });
    }

    // Get or create Stripe customer
    let customerId = req.user.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: req.user.email,
        name:  [req.user.first_name, req.user.last_name].filter(Boolean).join(' ') || req.user.email,
        metadata: { user_id: req.user.id },
      });
      customerId = customer.id;
      await query('UPDATE users SET stripe_customer_id=$1 WHERE id=$2', [customerId, req.user.id]);
    }

    const origin = process.env.FRONTEND_URL?.split(',')[0] || 'http://localhost:3000';
    const session = await stripe.checkout.sessions.create({
      customer:   customerId,
      mode:       'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${origin}/pricing`,
      metadata:    { user_id: req.user.id, plan_id: String(plan_id) },
      subscription_data: {
        metadata: { user_id: req.user.id, plan_id: String(plan_id) },
        trial_period_days: plan.name === 'starter' ? 14 : undefined,
      },
    });

    res.json({ url: session.url, session_id: session.id });
  } catch (err) {
    console.error('Checkout error:', err);
    res.status(500).json({ error: err.message || 'Checkout creation failed' });
  }
});

// POST /api/billing/portal  — Stripe customer portal (manage/cancel subscription)
router.post('/portal', async (req, res) => {
  try {
    if (!req.user.stripe_customer_id) {
      return res.status(400).json({ error: 'No active subscription found' });
    }
    const origin = process.env.FRONTEND_URL?.split(',')[0] || 'http://localhost:3000';
    const session = await stripe.billingPortal.sessions.create({
      customer:   req.user.stripe_customer_id,
      return_url: `${origin}/dashboard`,
    });
    res.json({ url: session.url });
  } catch (err) {
    console.error('Portal error:', err);
    res.status(500).json({ error: err.message || 'Portal creation failed' });
  }
});

// ── Helpers ──────────────────────────────────────────────────────────────────

async function activateSubscription(customerId, subscriptionId, planIdMeta) {
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  const priceId = sub.items.data[0]?.price?.id;

  // Find matching plan by Stripe price ID
  const { rows: planRows } = await query(
    `SELECT id FROM plans WHERE stripe_price_id=$1 OR stripe_price_id_annual=$1`, [priceId]
  );
  const planId = planIdMeta || planRows[0]?.id;

  await query(
    `UPDATE users
     SET subscription_status   = 'active',
         stripe_subscription_id = $1,
         plan_id                = COALESCE($2, plan_id),
         current_period_end     = TO_TIMESTAMP($3)
     WHERE stripe_customer_id = $4`,
    [subscriptionId, planId, sub.current_period_end, customerId]
  );
}

async function updateSubscription(sub) {
  const priceId = sub.items.data[0]?.price?.id;
  const { rows: planRows } = await query(
    `SELECT id FROM plans WHERE stripe_price_id=$1 OR stripe_price_id_annual=$1`, [priceId]
  );
  const planId = planRows[0]?.id;

  await query(
    `UPDATE users
     SET subscription_status   = $1,
         stripe_subscription_id = $2,
         plan_id                = COALESCE($3, plan_id),
         current_period_end     = TO_TIMESTAMP($4)
     WHERE stripe_customer_id = $5`,
    [sub.status, sub.id, planId, sub.current_period_end, sub.customer]
  );
}

module.exports = router;
