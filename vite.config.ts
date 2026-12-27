import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// A Content Security Policy for the built page. GitHub Pages cannot send headers, so the policy
// goes in a meta tag, and frame-ancestors, which works only as a header, is left out. The one
// inline script, which sets the theme before the first paint, is allowed by its hash. The dev
// server is left without a policy: it needs inline styles and its own websocket.
// The browser hashes the script as parsed, and HTML parsing turns CRLF into LF, so hash it that way
// (index.html may be checked out with Windows line endings).
async function sha256(text: string) {
  const parsed = text.replace(/\r\n?/g, '\n');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parsed));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

/** The hosts the page may reach when teacher tasks are switched on, and nothing when they are off. */
function firebaseSources(env: Record<string, string>) {
  if (!env.VITE_FIREBASE_API_KEY) return { script: [], frame: [], connect: [] };
  const project = env.VITE_FIREBASE_PROJECT_ID;
  const region = env.VITE_FUNCTIONS_REGION || 'europe-west1';
  const recaptcha = env.VITE_RECAPTCHA_SITE_KEY ? ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'] : [];
  return {
    // Google sign-in opens a pop-up on the project's auth domain and loads its helper from apis.google.com.
    script: ['https://apis.google.com', ...recaptcha],
    frame: [`https://${env.VITE_FIREBASE_AUTH_DOMAIN}`, ...(recaptcha.length ? ['https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'] : [])],
    connect: [
      'https://firestore.googleapis.com',
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
      ...(recaptcha.length ? ['https://content-firebaseappcheck.googleapis.com'] : []),
      // The AI helper: Gemini through Firebase AI Logic from the browser, or Claude through our function.
      ...(env.VITE_AI_HELPER === 'gemini' ? ['https://firebasevertexai.googleapis.com'] : []),
      ...(env.VITE_AI_HELPER === 'on' || env.VITE_AI_HELPER === 'claude' ? [`https://${region}-${project}.cloudfunctions.net`] : []),
    ],
  };
}

function contentSecurityPolicy(env: Record<string, string>): Plugin {
  const extra = firebaseSources(env);
  const list = (xs: string[]) => (xs.length ? ` ${xs.join(' ')}` : '');
  return {
    name: 'root-cause-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      async handler(html) {
        const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
        const hashes = await Promise.all(inline.map(async (code) => `'sha256-${await sha256(code)}'`));
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')}${list(extra.script)}`,
          "style-src 'self'",
          "img-src 'self' data:",
          "font-src 'self'",
          `connect-src 'self'${list(extra.connect)}`,
          ...(extra.frame.length ? [`frame-src${list(extra.frame)}`] : []),
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'none'",
        ].join('; ');
        const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
        if (!html.includes('<meta charset="UTF-8" />')) throw new Error('index.html: charset meta not found');
        return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${meta}`);
      },
    },
  };
}

// base './' keeps asset paths relative, so the build works on GitHub Pages
// under any repository name and from a plain static folder.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), contentSecurityPolicy(loadEnv(mode, process.cwd(), 'VITE_'))],
  build: { sourcemap: false },
}));
