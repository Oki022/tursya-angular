/**
 * Settings for the production build, which is the public demo on GitHub Pages.
 * It has no real backend: requests to this address are answered inside the browser by the
 * fake Supabase API (app/demo/fake-supabase.ts). Nothing secret is here.
 * Locally, `ng serve` uses environment.development.ts with the Supabase *test* project instead.
 */
export const environment = {
  supabaseUrl: 'https://demo.tursya.invalid',
  supabaseKey: 'demo-publishable-key',
  demo: true,
};
