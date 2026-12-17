import {ExternalAccountClient,GoogleAuth,JWT,UserRefreshClient,type BaseExternalAccountClient} from 'google-auth-library';
import {getVercelOidcToken} from '@vercel/oidc';

const env=process.env;
const scopes=['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/calendar.events'];
const usesDefaultCredentials=()=>env.GOOGLE_AUTH_MODE==='adc';
// Vercel proves which project is calling, so no key file is needed.
const usesVercel=()=>env.GOOGLE_AUTH_MODE==='vercel';
const providerPattern=/^projects\/\d+\/locations\/global\/workloadIdentityPools\/[\w-]+\/providers\/[\w-]+$/;
export function googleProblem(){
 if(usesDefaultCredentials()&&env.VERCEL)return 'GOOGLE_AUTH_MODE=adc only works on your own computer. Set it to vercel and follow the Google setup in the README.';
 if(usesVercel()&&!providerPattern.test(env.GOOGLE_WORKLOAD_PROVIDER||''))return 'GOOGLE_WORKLOAD_PROVIDER is missing or incomplete.';
 if(usesVercel()&&!env.GOOGLE_SERVICE_ACCOUNT_EMAIL)return 'GOOGLE_SERVICE_ACCOUNT_EMAIL is missing.';
 return null;
}
export const googleAuthConfigured=()=>usesDefaultCredentials()||usesVercel()||Boolean(env.GOOGLE_SERVICE_ACCOUNT_EMAIL&&env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY);
export const sheetsReady=()=>googleAuthConfigured()&&Boolean(env.GOOGLE_SHEETS_SPREADSHEET_ID);
export const calendarReady=()=>googleAuthConfigured()&&Object.keys(env).some(key=>/^GOOGLE_CALENDAR_.+_ID$/.test(key)&&env[key]);

let defaultAuth:GoogleAuth|undefined;
let keyAuth:JWT|undefined;
let vercelAuth:BaseExternalAccountClient|null|undefined;

export async function googleRequestHeaders() {
 if(usesDefaultCredentials()){
  defaultAuth??=new GoogleAuth({scopes});
  const client=await defaultAuth.getClient();
  if(client instanceof UserRefreshClient)throw new Error('Use Application Default Credentials with service-account impersonation.');
  return client.getRequestHeaders();
 }
 if(usesVercel()){
  vercelAuth??=ExternalAccountClient.fromJSON({
   type:'external_account',audience:'//iam.googleapis.com/'+env.GOOGLE_WORKLOAD_PROVIDER,
   subject_token_type:'urn:ietf:params:oauth:token-type:jwt',token_url:'https://sts.googleapis.com/v1/token',
   service_account_impersonation_url:'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+env.GOOGLE_SERVICE_ACCOUNT_EMAIL+':generateAccessToken',
   subject_token_supplier:{getSubjectToken:()=>getVercelOidcToken()}
  });
  if(!vercelAuth)throw new Error('Google sign-in could not be prepared.');
  vercelAuth.scopes=scopes;
  return vercelAuth.getRequestHeaders();
 }
 keyAuth??=new JWT({
  email:env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
  key:env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g,'\n'),
  scopes
 });
 return keyAuth.getRequestHeaders();
}
