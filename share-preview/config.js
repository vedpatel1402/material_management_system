const hostedUrl = 'https://gsvohqrprjzunyvzjtsv.supabase.co';
const hostedPublishableKey = 'sb_publishable_3X4oiWxJVaunXSQrw6fpCw_5OJsiPTA';

const localUrl = 'http://127.0.0.1:54321';
const localPublishableKey = 'PASTE_THE_PUBLISHABLE_KEY_FROM_SUPABASE_STATUS_HERE';

const useLocalSupabase =
  new URLSearchParams(window.location.search).get('backend') === 'local';

export const SUPABASE_URL =
  useLocalSupabase ? localUrl : hostedUrl;

export const SUPABASE_PUBLISHABLE_KEY =
  useLocalSupabase ? localPublishableKey : hostedPublishableKey;