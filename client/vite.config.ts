import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

// What the built store may load: its own files, the API (and its product
// photos), Google Fonts, the home page photo and Razorpay's payment window. Anything else, such as an
// injected script from another site, is blocked by the browser.
const contentSecurityPolicy = (apiUrl: string) => {
  const api = new URL(apiUrl || 'http://localhost:5000').origin;
  return [
    "default-src 'self'",
    // api.razorpay.com too: its script loads the payment options as a script.
    "script-src 'self' https://checkout.razorpay.com https://api.razorpay.com",
    "frame-src https://api.razorpay.com https://checkout.razorpay.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    `img-src 'self' data: blob: ${api} https://images.unsplash.com`,
    `connect-src 'self' ${api} https://api.razorpay.com https://lumberjack.razorpay.com`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://api.razorpay.com",
  ].join('; ');
};

// For `npm run preview`. A real host (nginx, Netlify...) should send the same
// headers, plus Content-Security-Policy as a header with frame-ancestors 'none'.
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self "https://api.razorpay.com")',
};

// The server makes these two from the products it has.
const searchFiles = (apiUrl: string) =>
  Object.fromEntries(['/robots.txt', '/sitemap.xml'].map((file) => [file, new URL(apiUrl || 'http://localhost:5000').origin]));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        // Only in the built site: the development server needs inline scripts.
        name: 'content-security-policy',
        apply: 'build',
        transformIndexHtml: (html) =>
          html.replace(
            '<meta charset="UTF-8" />',
            `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(env.VITE_API_URL)}" />`,
          ),
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Only this computer can open the development server.
      host: 'localhost',
      headers: securityHeaders,
      proxy: searchFiles(env.VITE_API_URL),
    },
    preview: {
      host: 'localhost',
      headers: securityHeaders,
      proxy: searchFiles(env.VITE_API_URL),
    },
    build: {
      // Source maps would publish the original code; leave them out.
      sourcemap: false,
    },
  };
});
