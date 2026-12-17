import {expect,test,type Page} from '@playwright/test';
import sharp from 'sharp';
import jsQR from 'jsqr';
import {dayLabel,dayPart} from '../../lib/domain';
import {enterHome} from './enter-home';

async function chooseCrew(page:Page,role:RegExp,place?:string){
 await page.getByRole('button',{name:role}).click();
 if(place){
  await page.locator('.destination').filter({has:page.getByRole('heading',{name:place,exact:true})})
   .getByRole('button',{name:'Choose my timings'}).click();
 }else{
  await page.getByRole('button',{name:'Choose my remote timings'}).click();
 }
}

test('mobile-first reservation, private PNG, story PNG, calendar and QR desk',async({page,request},info)=>{
 const start=new Date(Math.ceil((Date.now()+4*86400000)/1800000)*1800000+2*1800000);
 const end=new Date(start.getTime()+1800000);
 const location='a';
 await request.get('/api/catalogue');
 const capacity=await request.post('/api/hq',{data:{action:'block',start:start.toISOString(),location,capacity:8,open:true}});
 expect(capacity.ok()).toBeTruthy();
 await enterHome(page);
 await expect(page.getByRole('heading',{level:1})).toHaveText(/It takes a village to move a Bhuvi/i);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(await page.evaluate(()=>innerWidth));
 await expect(page.getByText('“Machi, you just have to ask.”')).toBeAttached();
 await chooseCrew(page,/Senior Box Engineer/,'Old House');
 const day=dayLabel(start.toISOString(),true);
 await page.getByRole('button',{name:day,exact:true}).click();
 await page.getByRole('button',{name:'30 min',exact:true}).click();
 await page.getByRole('button',{name:new RegExp('^'+dayPart(start.toISOString()))}).click();
 const clock=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit',hour12:true}).format(start);
 await page.getByRole('button',{name:new RegExp(clock+' Help needed','i')}).click();
 await page.getByRole('button',{name:'Count me in'}).click();
 await page.getByLabel('Display name').fill('A Friend With A Very Long Name Who Came To Help '+info.project.name);
 await page.getByLabel('WhatsApp number').fill(info.project.name==='mobile'?'+1 415 555 2671':'+91 98765 43210');
 await page.getByRole('button',{name:'Preview crew pass'}).click();
 await expect(page.getByRole('heading',{name:'Say cardboard!'})).toBeVisible();
 if(info.project.name==='mobile'){
  await page.evaluate(()=>{Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:()=>Promise.reject(new DOMException('Denied','NotAllowedError'))}});});
  await page.getByRole('button',{name:'Open camera'}).click();
  await expect(page.getByRole('alert').filter({hasText:'Camera unavailable'})).toBeVisible();
 }
 await page.getByRole('button',{name:/showing up/}).click();
 await expect(page.getByRole('heading',{name:/part of the village/i})).toBeVisible();
 await expect.poll(()=>page.getByRole('img',{name:'Your printed crew pass'}).evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBe(840);
 await expect(page.getByText('Sending it on WhatsApp is manual.',{exact:false})).toBeVisible();
 if(info.project.name==='desktop'){
  await page.route('**/api/card?variant=pass&key=*',route=>route.fulfill({status:503,body:'{}'}),{times:1});
  await page.getByRole('button',{name:'Download private pass'}).click();
  await expect(page.getByRole('status')).toContainText('card couldn’t be prepared');
 }
 const link=await page.getByRole('link',{name:'Open your private schedule'}).getAttribute('href');
 const token=link!.split('/').at(-1)!;
 const pass=await request.get('/api/card?variant=pass&key='+token);
 expect(pass.status()).toBe(200);
 const image=await sharp(await pass.body()).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const qr=jsQR(new Uint8ClampedArray(image.data),image.info.width,image.info.height);
 expect(qr?.data).toMatch(/^[\da-f-]{36}\.[\w-]{43}$/);
 expect(qr?.data).not.toContain(token);
 const story=await request.get('/api/card?variant=story&key='+token);
 expect(story.status()).toBe(200);
 const storyMeta=await sharp(await story.body()).metadata();
 expect([storyMeta.width,storyMeta.height]).toEqual([1080,1920]);
 const whatsapp=await page.getByRole('link',{name:'Share the news on WhatsApp'}).getAttribute('href');
 expect(whatsapp).toMatch(/^https:\/\/wa\.me\/\?text=/);
 expect(whatsapp).not.toContain(token);
 await page.evaluate(()=>{
  Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
  Object.defineProperty(navigator,'share',{configurable:true,value:async(data:ShareData)=>{
   document.documentElement.dataset.sharedPass=data.files?.[0]?.name;
  }});
 });
 await page.getByRole('button',{name:'Share story pass'}).click();
 await expect(page.locator('html')).toHaveAttribute('data-shared-pass',/^VLG-\d+-story\.png$/);
 expect((await request.get('/api/card?variant=pass')).status()).toBe(404);
 const ics=await request.get((await page.getByRole('link',{name:'Add to my calendar'}).getAttribute('href'))!);
 expect(await ics.text()).toContain('END:VEVENT');
 expect((await ics.text()).includes(end.toISOString().slice(0,10).replaceAll('-',''))).toBeTruthy();
 const scan=await request.get('/api/hq?scan='+encodeURIComponent(qr!.data));
 expect((await scan.json()).bookings[0].mission).toBe('Operation Box It Up');
 expect((await request.get('/api/hq?desk=b&scan='+encodeURIComponent(qr!.data))).status()).toBe(404);
 expect((await request.get('/api/hq?scan='+encodeURIComponent(qr!.data+'.forged'))).status()).toBe(400);
 await page.goto(link!);
 await expect(page.getByRole('heading',{name:/Village Passport/i})).toBeVisible();
 await page.getByRole('link',{name:'Add another time'}).click();
 await expect(page.getByRole('heading',{name:/When can I steal you/i})).toBeVisible();
});

test('uploading and deleting a portrait updates the private pass',async({page,request},info)=>{
 test.skip(info.project.name!=='mobile','Run the upload path once.');
 const portrait=await sharp({create:{width:420,height:520,channels:3,background:'#5943b4'}}).jpeg().toBuffer();
 await enterHome(page);
 await chooseCrew(page,/Mission Control Operator/);
 await page.getByRole('button',{name:'Count me in'}).click();
 await page.getByLabel('Display name').fill('Portrait Volunteer');
 await page.getByLabel('WhatsApp number').fill('+91 92000 56789');
 await page.getByRole('button',{name:'Preview crew pass'}).click();
 await page.getByLabel('Upload photo').setInputFiles({name:'portrait.jpg',mimeType:'image/jpeg',buffer:portrait});
 await expect(page.getByAltText('Portrait on your crew pass')).toBeVisible();
 await page.getByRole('button',{name:/showing up/}).click();
 await expect(page.getByRole('heading',{name:/part of the village/i})).toBeVisible();
 const link=await page.getByRole('link',{name:'Open your private schedule'}).getAttribute('href');
 const token=link!.split('/').at(-1)!;
 const pass='/api/card?variant=pass&key='+token;
 const story='/api/card?variant=story&key='+token;
 const withPhoto=await (await request.get(pass)).body();
 const storyBefore=await (await request.get(story)).body();
 await page.goto(link!);
 await page.getByText('Privacy and preferences',{exact:true}).click();
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Remove my photo'}).click();
 await expect(page.getByRole('status')).toContainText('uses Boxu');
 expect((await (await request.get(pass)).body()).equals(withPhoto)).toBe(false);
 expect((await (await request.get(story)).body()).equals(storyBefore)).toBe(true);
});

test('photo capture releases the camera and a failed photo upload leaves the booking saved',async({page,browserName},info)=>{
 test.skip(info.project.name!=='mobile','Run the mobile camera path once.');
 test.skip(browserName==='webkit','The WebKit test build cannot simulate a camera feed.');
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
   const ctx=canvas.getContext('2d')!;ctx.fillStyle='#c43d30';ctx.fillRect(0,0,640,480);
   const feed=canvas.captureStream(12);const track=feed.getVideoTracks()[0];
   const stop=track.stop.bind(track);
   track.stop=()=>{document.documentElement.dataset.cameraStopped='true';stop();};
   const interval=setInterval(()=>{if(track.readyState==='ended'){clearInterval(interval);return;}ctx.fillRect(0,0,20,20);},90);
   return feed;
  }}});
 });
 await page.route('**/api/manage',route=>route.fulfill({status:503,body:'{}'}));
 await enterHome(page);
 await chooseCrew(page,/Mission Control Operator/);
 await page.getByRole('button',{name:'Count me in'}).click();
 await page.getByLabel('Display name').fill('Someone at Mission Control');
 await page.getByLabel('WhatsApp number').fill('+91 91234 56789');
 await page.getByRole('button',{name:'Preview crew pass'}).click();
 await page.getByRole('button',{name:'Open camera'}).click();
 await expect(page.locator('video')).toBeVisible();
 await page.waitForFunction(()=>Boolean(document.querySelector('video')?.videoWidth));
 await page.getByRole('button',{name:'Take photo'}).click();
 await expect(page.getByAltText('Your current portrait')).toBeVisible();
 await expect(page.locator('html')).toHaveAttribute('data-camera-stopped','true');
 await page.getByRole('button',{name:/showing up/}).click();
 await expect(page.getByRole('heading',{name:/part of the village/i})).toBeVisible();
 await expect(page.getByText('Your booking is saved. Boxu is on your pass', {exact:false})).toBeVisible();
});
