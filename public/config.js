// Where the game server lives.
// Leave empty when the server itself serves this site (npm start, Render, Railway, Fly...).
// When the site is on static hosting (Netlify), put your server address here, e.g.
//   window.IG_SERVER = "https://imposter-guys.onrender.com";
// The live site (imposterguys.com) talks to the Railway game server. Everywhere else (localhost,
// preview builds) this stays empty, so VITE_SERVER_URL or the same address is used instead.
window.IG_SERVER = /(^|\.)imposterguys\.com$/.test(location.hostname) ? "https://imposter-guys-production.up.railway.app" : "";
