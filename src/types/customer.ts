export interface Customer {
  id: string;
  businessId: string;
  name: string;
  mobile: string;
  createdAt: number;
  /** Set on the first bill when another customer referred this one. */
  referredByCustomerId?: string;
  /** Loyalty points balance as of the last bill that changed it (see availablePoints for expiry). */
  loyaltyPoints?: number;
  /** End of the day the balance expires, unless the customer earns more points before then. */
  loyaltyExpiresAtMs?: number;
  /** The invoice whose loyaltyTransactions doc set the balance above (ties the two for rules). */
  loyaltyLastInvoiceId?: string;
}
