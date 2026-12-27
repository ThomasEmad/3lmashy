export type Role = "CUSTOMER" | "EXECUTOR" | "STAFF";

export type User = {
  id: number;
  phone: string;
  name: string;
  role: Role;
  staff_role: string;
  verification_status: string;
  is_phone_verified: boolean;
  risk_score: number;
  created_at: string;
};

export type FieldSpec = {
  key: string;
  label_ar: string;
  label_en: string;
  type: "text" | "long_text" | "integer" | "number" | "boolean" | "choice";
  required: boolean;
  max_length: number;
  options: string[];
};

export type Category = {
  id: number;
  slug: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  required_fields: FieldSpec[];
  requires_evidence: boolean;
  requires_qualification: boolean;
  sort_order: number;
  is_active: boolean;
};

export type StateHistoryRow = {
  id: number;
  from_status: string;
  to_status: string;
  actor: number | null;
  actor_name: string | null;
  actor_role: string;
  reason: string;
  created_at: string;
};

export type Offer = {
  id: number;
  executor: number;
  executor_name: string | null;
  executor_rating?: { average: number; count: number };
  amount_piasters: number;
  amount_egp: string;
  eta_minutes: number | null;
  message: string;
  status: string;
  created_at: string;
};

export type RankedOffer = {
  id: number;
  executor: number;
  executor_name: string;
  amount_piasters: number;
  amount_egp: string;
  eta_minutes: number | null;
  message: string;
  status: string;
  created_at: string;
  expires_at: string | null;
  score: number;
  factors: Record<string, number>;
  executor_rating: { average: number; count: number };
  executor_history: { completed: number; cancelled: number; is_new: boolean };
  rank: number;
};

export type Task = {
  id: number;
  title: string;
  status: string;
  category: number;
  category_slug: string;
  category_name_ar: string;
  customer: number;
  customer_name: string;
  budget_piasters: number;
  budget_egp: string;
  order_value_piasters: number;
  order_value_egp: string;
  is_demo?: boolean;
  agreed_amount_piasters?: number | null;
  pickup_address: string;
  destination_address: string;
  //: The map's own name for each end of the route, when it has one.
  pickup_place_name?: string;
  destination_place_name?: string;
  pickup_lat?: number | string | null;
  pickup_lng?: number | string | null;
  destination_lat?: number | string | null;
  destination_lng?: number | string | null;
  //: True when the API has already blurred the location for this viewer: the
  //: coordinates are the area, not the address, and no map may pin them finer.
  location_is_approximate?: boolean;
  scheduled_at: string | null;
  //: Set when the executor last told the customer they cannot reach them.
  unreachable_flagged_at?: string | null;
  //: When the customer's window to confirm a delivery runs out.
  confirm_deadline?: string | null;
  created_at: string;
  description?: string;
  //: What to do at the door, in the customer's own words.
  delivery_notes?: string;
  category_data?: Record<string, unknown>;
  category_data_spec?: FieldSpec[];
  weight_kg?: string | number | null;
  size_class?: string;
  is_custom_request?: boolean;
  approved_purchase_amount_piasters?: number;
  commission_piasters?: number;
  //: The site's cut of the executor's side, as a rate in basis points.
  commission_rate_bps?: number;
  service_fee_piasters?: number;
  fraud_review_origin?: string;
  intervention_origin?: string;
  accepted_offer?: number | null;
  state_history?: StateHistoryRow[];
  offers?: Offer[];
};

export type Paginated<T> = { count: number; next: string | null; previous: string | null; results: T[] };

export type ApiError = { code: string; message: string; details?: Record<string, unknown> };

export type Dashboard = {
  users: { total: number; by_role: Record<string, number>; pending_verification: number; unverified: number };
  tasks: {
    total: number;
    by_status: Record<string, number>;
    published: number;
    active: number;
    intervention_required: number;
    fraud_review: number;
    disputed: number;
    completed: number;
  };
  categories: { total: number; active: number };
};

export type NotificationRow = {
  id: number;
  kind: string;
  payload: Record<string, unknown>;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
};
