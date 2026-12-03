export interface Customer {
  id: string;
  businessId: string;
  name: string;
  mobile: string;
  createdAt: number;
  /** Set on the first bill when another customer referred this one. */
  referredByCustomerId?: string;
}
