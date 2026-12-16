import { apiCaller, callerUser } from "@/lib/server/api";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { getStripe, getOrCreateStripeCustomer } from "@/lib/stripe";
import { PLUS_COMING_SOON, PLUS_ON_SALE } from "@/lib/plus";

/**
 * POST /api/stripe/checkout: start an Ostracon+ checkout. Refused with 403
 * `not_on_sale` until Phase G (src/lib/plus.ts PLUS_ON_SALE, F.31).
 */
export async function POST(request: Request) {
  try {
    const caller = await apiCaller(request);
    if ("response" in caller) return caller.response;
    if (!PLUS_ON_SALE) {
      return NextResponse.json({ error: PLUS_COMING_SOON, code: "not_on_sale" }, { status: 403 });
    }
    const { supabase, user } = callerUser(caller.ctx);

    const { priceId } = await request.json();

    if (!priceId) {
      return NextResponse.json(
        { error: "Price ID is required" },
        { status: 400 },
      );
    }

    // Stripe customer id lives in the owner-only profile_private table
    const { data: profile } = await supabase
      .from("profile_private")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle();

    const customerId = await getOrCreateStripeCustomer(
      user.id,
      user.email || "",
      profile?.stripe_customer_id || null,
    );

    // Save Stripe customer ID if new
    // (stripe_customer_id is protected in the database: service role only)
    if (!profile?.stripe_customer_id) {
      const { error: saveError } = await createAdminClient()
        .from("profile_private")
        .upsert({ user_id: user.id, stripe_customer_id: customerId });
      if (saveError) {
        console.error("Error saving Stripe customer id:", saveError);
      }
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3080";

    const session = await getStripe().checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${siteUrl}/settings/subscription?success=true`,
      cancel_url: `${siteUrl}/settings/subscription?cancelled=true`,
      metadata: {
        supabase_user_id: user.id,
      },
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Error creating checkout session:", error);
    return NextResponse.json(
      { error: "Failed to create checkout session" },
      { status: 500 },
    );
  }
}
