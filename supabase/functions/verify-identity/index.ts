// Supabase Edge Function (Deno). Deploy with:  supabase functions deploy verify-identity
// Keep "Verify JWT" ON (the default): the platform then rejects calls without a valid user token before this code runs.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions automatically.
import { handle } from "./core.ts";

Deno.serve((req: Request) =>
  handle(req, {
    SUPABASE_URL: Deno.env.get("SUPABASE_URL")!,
    SUPABASE_ANON_KEY: Deno.env.get("SUPABASE_ANON_KEY")!,
    SUPABASE_SERVICE_ROLE_KEY: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  })
);
