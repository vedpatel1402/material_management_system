// Add the project's Supabase URL and publishable key here.
// These values are safe for a browser; never put a service_role/secret key here.
const useLocalSupabase = new URLSearchParams(window.location.search).get('backend') === 'local';

const hostedUrl = 'https://gsvohqrprjzunyvzjtsv.supabase.co';
const hostedPublishableKey = 'sb_publishable_3X4oiWxJVaunXSQrw6fpCw_5OJsiPTA';
const localUrl = 'http://127.0.0.1:54321';
const localPublishableKey = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

// Add ?backend=local to the URL to run QA against the Docker-backed local stack.
export const SUPABASE_URL = useLocalSupabase ? localUrl : hostedUrl;
export const SUPABASE_PUBLISHABLE_KEY = useLocalSupabase ? localPublishableKey : hostedPublishableKey;
