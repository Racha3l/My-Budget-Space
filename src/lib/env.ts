import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. See README.md, "Environment variables".`,
    );
  }
  return value;
}

/** Server-only settings. Never import this from a client component. */
export const serverEnv = {
  get ynabToken() {
    return required("YNAB_ACCESS_TOKEN");
  },
  /** A YNAB budget id, or "last-used". */
  get ynabBudgetId() {
    return process.env.YNAB_BUDGET_ID || "last-used";
  },
  /**
   * Lets local tests point the app at a fake YNAB server. Ignored on Vercel,
   * so a stray setting can never send your token anywhere but YNAB.
   */
  get ynabApiBase() {
    if (process.env.VERCEL) return "https://api.ynab.com/v1";
    return process.env.YNAB_API_BASE || "https://api.ynab.com/v1";
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  /** Only this email may use the app, even if another user somehow exists. */
  get allowedEmail() {
    return required("ALLOWED_EMAIL").toLowerCase();
  },
};

export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  // Either name works: Supabase now calls it the publishable key.
  supabaseAnonKey: (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
};
