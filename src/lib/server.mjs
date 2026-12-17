// Where the editor's own server is (server/worker.js). With AT empty the editor goes back to sending pull
// requests with a GitHub token.
const AT = 'https://avium-talopedia.avium.workers.dev';
const env = import.meta.env || {};
/** Where saves go. Empty on the dev server unless PUBLIC_TALOPEDIA_SERVER (.env.development.local) names one. */
export const SERVER = env.PUBLIC_TALOPEDIA_SERVER ?? (env.DEV ? '' : AT);
/** Who signs people in: the Football Engine's registry. One session does for every Avium site on the same address. */
export const REGISTRY = 'https://avium-registry.avium.workers.dev';
