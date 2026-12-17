import type { NextConfig } from 'next';
const config: NextConfig = {
  ...(process.env.VILLAGE_BROWSER_TEST==='1'?{distDir:'.village/browser-next',typescript:{tsconfigPath:'.village/browser-tsconfig.json'}}:{}),
  devIndicators: false,
  agentRules: false,
  experimental: {agentUpgrade: false},
  serverExternalPackages: ['@electric-sql/pglite'],
  poweredByHeader: false,
  images: {minimumCacheTTL: 604800},
  outputFileTracingIncludes: {'/*': ['./public/fonts/*.otf','./public/fonts/*.woff','./public/moving-day.webp','./public/linen.webp','./supabase/migrations/*.sql']},
  outputFileTracingExcludes: {'/*': ['./.village/**/*','./test-results/**/*','./playwright-report/**/*','./tests/**/*']},
  async headers() { return [{source:'/:path*',headers:[
    {key:'Referrer-Policy', value:'no-referrer'},
    {key:'X-Content-Type-Options', value:'nosniff'},
    {key:'X-Frame-Options', value:'DENY'},
    {key:'Permissions-Policy', value:'camera=(self), microphone=(), geolocation=()'}
  ]},{source:'/:art(linen.webp|moving-day.webp|moving-day-map.png|fonts/poster-display.woff2|fonts/poster-italic.woff2|fonts/poster-roman.woff2)',headers:[
    {key:'Cache-Control', value:'public, max-age=604800, stale-while-revalidate=2592000'}
  ]}]; }
};
export default config;
