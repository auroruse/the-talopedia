// Where the editor's own server is (server/worker.js). Until it is deployed AT is empty, and the editor sends pull
// requests with a GitHub token as it always has. Once it is deployed, its address goes here; emptying it goes back.
const AT = '';
const env = import.meta.env || {};
/** Where saves go. Empty on the dev server unless PUBLIC_TALOPEDIA_SERVER (.env.development.local) names one. */
export const SERVER = env.PUBLIC_TALOPEDIA_SERVER ?? (env.DEV ? '' : AT);
/** Who signs people in: the Football Engine's registry. One session does for every Avium site on the same address. */
export const REGISTRY = 'https://avium-registry.avium.workers.dev';
