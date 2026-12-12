import {defineConfig,devices} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';

mkdirSync('.village',{recursive:true});
writeFileSync('.village/browser-tsconfig.json',JSON.stringify({extends:'../tsconfig.json'}));
export default defineConfig({
 testDir:'./tests/browser',
 fullyParallel:false,
 workers:1,
 timeout:60_000,
 use:{baseURL:'http://127.0.0.1:3101',trace:'retain-on-failure'},
 projects:[
  {name:'mobile',use:{...devices['Pixel 7'],viewport:{width:390,height:844}}},
  {name:'desktop',use:{...devices['Desktop Chrome'],viewport:{width:1440,height:1000}}}
 ],
 webServer:{
  command:'npm run dev -- --port 3101',url:'http://127.0.0.1:3101/api/catalogue',
  env:{VILLAGE_BROWSER_TEST:'1',VILLAGE_DEMO_MEMORY:'1',VILLAGE_TOKEN_SECRET:'local-browser-test-secret-do-not-deploy',NEXT_PUBLIC_APP_URL:'',
   NEXT_PUBLIC_SUPABASE_URL:'',NEXT_PUBLIC_SUPABASE_ANON_KEY:'',SUPABASE_SERVICE_ROLE_KEY:'',WHATSAPP_DELIVERY_MODE:'manual'},reuseExistingServer:false,timeout:120_000
 }
});
