import type { NextConfig } from 'next';
const config: NextConfig = {
  ...(process.env.VILLAGE_BROWSER_TEST==='1'?{distDir:'.village/browser-next',typescript:{tsconfigPath:'.village/browser-tsconfig.json'}}:{}),
  devIndicators: false,
  agentRules: false,
  experimental: {agentUpgrade: false},
  serverExternalPackages: ['@electric-sql/pglite'],
  poweredByHeader: false,
  outputFileTracingIncludes: {'/*': ['./public/fonts/*.otf','./supabase/migrations/*.sql']},
  outputFileTracingExcludes: {'/*': ['./.village/**/*','./test-results/**/*','./playwright-report/**/*','./tests/**/*']},
  async headers() { return [{source:'/:path*',headers:[
    {key:'Referrer-Policy', value:'no-referrer'},
    {key:'X-Content-Type-Options', value:'nosniff'},
    {key:'X-Frame-Options', value:'DENY'},
    {key:'Permissions-Policy', value:'camera=(self), microphone=(), geolocation=()'}
  ]}]; }
};
export default config;
