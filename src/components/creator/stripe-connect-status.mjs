export async function fetchStripeConnectStatus(invoke) {
  const { data } = await invoke('stripeConnectStatus');
  if (data?.connected === false && !data.error) return { state: 'not_started', requirements: [] };

  if (data?.connected !== true || data.error || typeof data.onboarding_complete !== 'boolean' ||
      typeof data.payouts_enabled !== 'boolean' || !Array.isArray(data.requirements_due) ||
      !data.requirements_due.every((requirement) => typeof requirement === 'string' && requirement.length > 0)) {
    throw new Error('Unexpected Stripe Connect status response');
  }

  const requirements = [...new Set(data.requirements_due)];
  const state = requirements.length > 0
    ? 'action_required'
    : data.onboarding_complete && data.payouts_enabled ? 'stripe_enabled' : 'not_enabled';

  return { state, requirements };
}

export async function fetchStripeOnboardingUrl(invoke) {
  const { data } = await invoke('stripeConnectOnboard');
  if (data?.error || typeof data?.url !== 'string') throw new Error('Missing Stripe onboarding link');
  const url = new URL(data.url);
  if (url.origin !== 'https://connect.stripe.com' || url.username || url.password) {
    throw new Error('Unexpected Stripe onboarding link');
  }
  return url.href;
}
