
import { createClient } from
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://kygnspesdvotqsnudbbu.supabase.co";
const SUPABASE_KEY = "sb_publishable_jbS4_dgykiSN4Zhauzvq8A_SVH-flEn";

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);
