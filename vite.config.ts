import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // ALLOWED_HOSTS in .env (gitignored), comma-separated
  const env = loadEnv(mode, process.cwd(), '');
  const allowedHosts = (env.ALLOWED_HOSTS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    base: './',
    server: { host: true, allowedHosts },
    preview: { host: true, allowedHosts },
  };
});
