// Existing Hub trial plus the dedicated, live nutrition payment link.
const PAID_NUTRITION_LINK = "plink_1UllfPDf4WF8dJDLYWOSjEMs";
const PAID_NUTRITION_PRICE = "price_1UllfGDf4WF8dJDLTzhMkRPB";

export function eligibleHubCheckout(session, expectedPriceId) {
  const link = typeof session.payment_link === "string"
    ? session.payment_link : session.payment_link?.id;
  const paidNutrition = link === PAID_NUTRITION_LINK;
  const priceId = paidNutrition ? PAID_NUTRITION_PRICE : expectedPriceId;
  const status = session.subscription?.status;
  const match = !!priceId && session.line_items?.data?.some(item => item.price?.id === priceId);
  const paymentEligible = paidNutrition
    ? status === "active" && session.payment_status === "paid"
    : (status === "active" && session.payment_status === "paid")
      || (status === "trialing" && session.payment_status === "no_payment_required");
  if (session.livemode !== true || session.status !== "complete" ||
      session.mode !== "subscription" || !match || !paymentEligible) return null;
  return { priceId, status, paidNutrition };
}
