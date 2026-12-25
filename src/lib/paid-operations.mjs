export const PAID_LAUNCH_PAUSED = true;

const paidOperations = new Set([
  'sendGift',
  'requestWithdrawal',
  'requestPayout',
  'processPayoutWithKyc',
  'stripeConnectOnboard',
  'stripeConnectStatus',
  'liveStripeTest',
  'retryPayment',
  'cancelSubscription',
  'createDenariiCheckout',
  'createTipCheckout',
  'createFanClubCheckout',
  'createCreatorMonetizationCheckout',
  'createBrandSubscription',
  'createHostSubscription',
  'createPPVCheckout',
  'createCampaignCheckout',
  'startStreamLottery',
  'enterStreamLottery',
  'drawStreamLottery',
  'claimDailyReward',
  'processCreatorReferral',
]);

export function isPaidOperation(action) {
  return paidOperations.has(action);
}
