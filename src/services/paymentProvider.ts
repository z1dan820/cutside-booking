import type { PaymentProvider } from '../types/database';

export interface PaymentProviderAdapter {
  readonly id: PaymentProvider;
  readonly requiresManualProofUpload: boolean;
  readonly displayName: string;
}

export const manualQrisAdapter: PaymentProviderAdapter = {
  id: 'manual_qris',
  requiresManualProofUpload: true,
  displayName: 'QRIS (Manual Verification)',
};

// Future payment gateways (Midtrans, Xendit, Stripe) can register adapters here
// without changing the booking flow or payments table schema.
export function getPaymentAdapter(provider: PaymentProvider): PaymentProviderAdapter {
  switch (provider) {
    case 'manual_qris':
    default:
      return manualQrisAdapter;
  }
}
