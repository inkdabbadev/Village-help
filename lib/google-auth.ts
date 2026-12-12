import {GoogleAuth,JWT,UserRefreshClient} from 'google-auth-library';

const env=process.env;
const scopes=['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/calendar.events'];
const usesDefaultCredentials=()=>env.GOOGLE_AUTH_MODE==='adc';
export const googleAuthConfigured=()=>usesDefaultCredentials()||Boolean(env.GOOGLE_SERVICE_ACCOUNT_EMAIL&&env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY);
export const sheetsReady=()=>googleAuthConfigured()&&Boolean(env.GOOGLE_SHEETS_SPREADSHEET_ID);
export const calendarReady=()=>googleAuthConfigured()&&Object.keys(env).some(key=>/^GOOGLE_CALENDAR_.+_ID$/.test(key)&&env[key]);

let defaultAuth:GoogleAuth|undefined;
let keyAuth:JWT|undefined;

export async function googleRequestHeaders() {
 if(usesDefaultCredentials()){
  defaultAuth??=new GoogleAuth({scopes});
  const client=await defaultAuth.getClient();
  if(client instanceof UserRefreshClient)throw new Error('Use Application Default Credentials with service-account impersonation.');
  return client.getRequestHeaders();
 }
 keyAuth??=new JWT({
  email:env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
  key:env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g,'\n'),
  scopes
 });
 return keyAuth.getRequestHeaders();
}
