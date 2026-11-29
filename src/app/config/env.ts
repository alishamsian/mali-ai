// Inlined at build time from .env by scripts/babel-plugin-inline-env.js.
declare const process: {
  env: { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; UPDATE_MANIFEST_URL?: string; APP_DOWNLOAD_URL?: string };
};

export const env = {
  supabaseUrl: process.env.SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
  /** HTTPS URL of update.json (scripts/release.sh uploads one per release); empty turns update checks off. */
  updateManifestUrl: process.env.UPDATE_MANIFEST_URL ?? '',
  /** Optional HTTPS download page, used only by the direct-distribution build. */
  appDownloadUrl: process.env.APP_DOWNLOAD_URL ?? '',
};
