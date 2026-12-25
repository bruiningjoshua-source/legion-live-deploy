import { isPaidOperation, PAID_LAUNCH_PAUSED } from '../../src/lib/paid-operations.mjs';

export function paymentWritesPaused() {
  return PAID_LAUNCH_PAUSED;
}

export function paidActionPaused(action) {
  return paymentWritesPaused() && isPaidOperation(action);
}
