function providerOrigin(raw:string){
 const url=new URL(raw);
 if(url.protocol!=='https:'||!/(^|\.)green-?api\.com$/.test(url.hostname)||
    url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null;
 return url.origin;
}

export function greenConfiguration(env:Record<string,string|undefined>=process.env){
 const {GREEN_API_URL, GREEN_API_MEDIA_URL, GREEN_API_INSTANCE_ID, GREEN_API_INSTANCE_TOKEN}=env;
 if(env.WHATSAPP_DELIVERY_MODE!=='green'||
    !GREEN_API_INSTANCE_ID||!/^[1-9]\d{0,11}$/.test(GREEN_API_INSTANCE_ID)||
    !GREEN_API_INSTANCE_TOKEN||!/^[\w-]+$/.test(GREEN_API_INSTANCE_TOKEN))return null;
 try{
  const api=providerOrigin(GREEN_API_URL||'');
  const media=providerOrigin(GREEN_API_MEDIA_URL||'https://media.green-api.com');
  // Vercel publishes its own production address, so a forgotten setting doesn't silently stop the cards.
  const app=new URL(env.NEXT_PUBLIC_APP_URL||(env.VERCEL_PROJECT_PRODUCTION_URL?'https://'+env.VERCEL_PROJECT_PRODUCTION_URL:''));
  if(!api||!media||app.protocol!=='https:'||app.username||app.password)return null;
  const instance=GREEN_API_INSTANCE_ID;
  const key=GREEN_API_INSTANCE_TOKEN;
  return {instance,appOrigin:app.origin,endpoint:(operation:'sendMessage'|'getStateInstance'|'sendFileByUpload')=>
   (operation==='sendFileByUpload'?media:api)+'/waInstance'+instance+'/'+operation+'/'+key};
 }catch{return null;}
}

export function greenCardUpload(chatId:string,number:string,caption:string,bytes:Uint8Array){
 const body=new FormData();
 body.set('chatId',chatId);
 body.set('caption',caption);
 body.set('file',new Blob([new Uint8Array(bytes)],{type:'image/png'}),number+'-crew-card.png');
 return body;
}

export const greenMessageId=(instance:string,id:string)=>'green:'+instance+':'+id;

export function greenDeliveryStatus(status:string){
 if(['sent','delivered','read'].includes(status))return status;
 if(['failed','noAccount','notInGroup'].includes(status))return 'failed';
 return null;
}
