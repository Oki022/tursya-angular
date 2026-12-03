import { environment } from '../../environments/environment';

/**
 * True in the public demo build (GitHub Pages): there is no real backend, the app talks to a
 * fake Supabase API inside the browser (see app/demo). Locally, environment.development.ts has
 * no "demo" field, so the app uses the real Supabase test project.
 *
 * Read through a cast on purpose: the local environment file may not declare the field at all.
 */
export const DEMO_MODE = (environment as { demo?: boolean }).demo === true;
