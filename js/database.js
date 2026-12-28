import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://supabase.com/dashboard/project/avstwyeggocmzmnvfxjj';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_PMXbPp53lNQr-nTln7GgeQ_Zf2X4sq8';

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);
