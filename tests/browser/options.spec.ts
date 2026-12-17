import {expect,test,type APIRequestContext,type Page} from '@playwright/test';
import sharp from 'sharp';
import {enterHome} from './enter-home';

/* Walks every control a person can press, on the public site, the passport and Moving HQ. */
test.describe.configure({timeout:150_000});
let trouble:string[]=[];
test.beforeEach(({page})=>{
 trouble=[];
 page.on('pageerror',error=>trouble.push(error.message));
 page.on('console',message=>{if(message.type()==='error'&&!/Failed to load resource/.test(message.text()))trouble.push(message.text());});
});
test.afterEach(()=>{expect(trouble,'errors in the browser console').toEqual([]);});

const steady=(page:Page)=>expect(page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).resolves.toBeLessThanOrEqual(0);
const pressed=(page:Page,name:string|RegExp)=>expect(page.getByRole('button',{name}).first()).toHaveAttribute('aria-pressed','true');
async function join(request:APIRequestContext,name:string,phone:string,bookings:unknown[]){
 const response=await request.post('/api/register',{data:{id:crypto.randomUUID(),again:true,bookings,profile:{name,phone,designation:'Keeper of the Packing Tape',consent:false,sharePhoto:false}}});
 expect(response.ok(),await response.text()).toBeTruthy();
 return response.json() as Promise<{token:string;crew:{id:string;number:string;bookings:{id:string}[]}}>;
}

test('every choice on the invitation responds',async({page})=>{
 await enterHome(page);
 const motion=page.locator('.motion-toggle');
 await motion.click();await expect(page.locator('.village-home')).toHaveAttribute('data-motion','paused');
 await motion.click();await expect(page.locator('.village-home')).toHaveAttribute('data-motion','playing');

 const stops=page.locator('.atlas-stop');
 for(let i=0;i<await stops.count();i++){
  await stops.nth(i).click();
  await expect(stops.nth(i)).toHaveAttribute('aria-pressed','true');
  const link=page.locator('.atlas-detail a');
  await expect(page.locator((await link.getAttribute('href'))!)).toHaveCount(1);
 }

 const cards=page.locator('.identity-ticket');
 await page.getByRole('button',{name:'From my corner'}).click();
 await expect(cards).toHaveCount(1);
 await page.getByRole('button',{name:'I’ll be there'}).click();
 await expect(cards).toHaveCount(7);
 await page.getByRole('button',{name:'Show me everything'}).click();
 await expect(cards).toHaveCount(4);
 await page.getByRole('button',{name:'Meet the rest of the crew'}).click();
 await expect(cards).toHaveCount(8);
 for(let i=0;i<8;i++){
  await cards.nth(i).click();
  await expect(cards.nth(i)).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.identity-ticket[aria-pressed=true]')).toHaveCount(1);
  await expect(page.locator('.crew-next')).toContainText(await cards.nth(i).locator('strong').innerText());
 }
 await cards.nth(7).click();
 await expect(page.locator('.crew-next')).toHaveCount(0);
 await page.getByRole('button',{name:'Show fewer identities'}).click();
 await expect(cards).toHaveCount(4);

 for(const place of ['Old House','Office / Studio','New House']){
  const card=page.locator('.destination').filter({has:page.getByRole('heading',{name:place,exact:true})});
  await card.getByRole('button').first().click();
  await expect(page.locator('.crew-filter')).toContainText(place);
  await page.getByRole('button',{name:'Show the whole crew'}).click();
  await expect(page.locator('.crew-filter')).toHaveCount(0);
 }
 await page.locator('.remote-route').getByRole('button').click();
 await expect(page.locator('.crew-filter')).toBeVisible();
 await steady(page);
});

test('every booking choice works, from place and date to portrait',async({page},info)=>{
 const mobile=info.project.name==='mobile';
 await enterHome(page);
 await page.locator('.identity-ticket').first().click();
 await page.getByRole('button',{name:'Find my crew timings'}).click();

 const place=page.getByLabel('Where shall we meet?'),role=page.getByLabel('What’s your superpower?');
 await expect(page.getByRole('heading',{name:/When can I steal you/})).toBeVisible();
 for(const option of await place.locator('option').evaluateAll(all=>all.map(o=>(o as HTMLOptionElement).value))){
  await place.selectOption(option);
  for(const mission of await role.locator('option:not([disabled])').evaluateAll(all=>all.map(o=>(o as HTMLOptionElement).value))){
   await role.selectOption(mission);await expect(role).toHaveValue(mission);
  }
 }
 const flexible=page.getByLabel('I can help remotely on a flexible schedule');
 await flexible.uncheck();await expect(page.getByRole('heading',{name:'Choose a date'})).toBeVisible();
 await flexible.check();await expect(page.getByRole('heading',{name:'Choose a date'})).toBeHidden();
 await page.getByRole('button',{name:'Add another time'}).click();
 await place.selectOption('a');

 const dates=page.locator('.date-tickets button');
 // Other tests may open extra days after these four.
 expect((await dates.locator('strong').allTextContents()).slice(0,4)).toEqual(['18','19','20','21']);
 for(const date of await dates.all()){await date.click();await expect(date).toHaveAttribute('aria-pressed','true');}
 await dates.nth(2).click();
 for(const stay of ['30 min','1 hour','2 hours','3 hours']){await page.getByRole('button',{name:stay,exact:true}).click();await pressed(page,stay);}
 await page.getByRole('button',{name:'Custom'}).click();
 const blocks=page.getByLabel('Number of 30-minute blocks');
 await blocks.fill('99');await expect(blocks).toHaveValue('24');
 await blocks.fill('0');await expect(blocks).toHaveValue('1');
 await blocks.fill('3');
 for(const part of ['Late night','Morning','Afternoon','Evening']){
  await page.locator('.day-parts button',{hasText:part}).click();
  await expect(page.locator('.slot-grid').first().getByRole('button').first()).toBeVisible();
 }
 const slots=page.locator('.slot-grid').first().getByRole('button');
 await slots.nth(1).click();
 await page.getByRole('button',{name:'Add another time'}).click();
 await expect(page.locator('.bag-item')).toHaveCount(2);
 await page.locator('.day-parts button',{hasText:'Morning'}).click();
 await slots.nth(2).click();
 await page.getByRole('button',{name:'Add another time'}).click();
 await expect(page.locator('.bag-item')).toHaveCount(3);
 await page.locator('.bag-item').last().getByRole('button',{name:/^Remove/}).click();
 await expect(page.locator('.bag-item')).toHaveCount(2);
 await steady(page);
 await page.getByRole('button',{name:'Count me in'}).click();

 const designation=page.getByLabel('Crew designation'),before=await designation.inputValue();
 await page.getByRole('button',{name:'Shuffle designation'}).click();
 await expect(designation).not.toHaveValue(before);
 await page.getByRole('button',{name:'Back',exact:true}).click();
 await expect(page.locator('.bag-item')).toHaveCount(2);
 await page.getByRole('button',{name:'Count me in'}).click();
 await page.getByRole('button',{name:'Preview crew pass'}).click();
 await expect(page.getByLabel('Display name')).toBeFocused();
 await page.getByLabel('Display name').fill('Every Option '+info.project.name);
 await page.getByLabel('WhatsApp number').fill('12');
 await page.getByText('Anything else Bhuvi should know?').click();
 await page.getByLabel('Notes').fill('Knows every button');
 await page.getByLabel('Skills or special assistance').fill('Patience');
 await page.getByLabel('Additional availability').fill('Sunday');
 await page.getByLabel(/WhatsApp updates/).check();
 await page.getByRole('button',{name:'Preview crew pass'}).click();

 const upload=page.getByLabel('Upload photo',{exact:true});
 await upload.setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('not a picture')});
 await expect(page.getByRole('alert').filter({hasText:/photo|picture|JPG/i})).toBeVisible();
 await upload.setInputFiles({name:'me.png',mimeType:'image/png',buffer:await sharp({create:{width:700,height:900,channels:3,background:'#467b87'}}).png().toBuffer()});
 const filter=page.getByLabel('Filter');
 for(const name of await filter.locator('option').allTextContents()){await filter.selectOption(name);await expect(filter).toHaveValue(name);}
 for(const [slider,value] of [['Zoom','1.9'],['Horizontal','20'],['Vertical','80']])await page.getByLabel(slider).fill(value);
 await page.getByRole('button',{name:'Reset framing'}).click();
 await expect(page.getByLabel('Zoom')).toHaveValue('1');
 await page.getByLabel(/Include my photo/).check();
 await page.getByRole('button',{name:'Remove photo'}).click();
 await expect(filter).toHaveCount(0);

 // A number that can't exist sends them back to fix it, with everything else still filled in.
 await page.getByRole('button',{name:/showing up/}).click();
 await expect(page.getByRole('alert').filter({hasText:'valid WhatsApp number'})).toBeVisible();
 await page.getByLabel('WhatsApp number').fill(mobile?'98860 11221':'98860 11222');
 await expect(page.getByLabel('Display name')).toHaveValue(/Every Option/);
 await page.getByRole('button',{name:'Preview crew pass'}).click();
 await page.getByRole('button',{name:/showing up/}).click();
 await expect(page.getByRole('heading',{name:/part of the village/i})).toBeVisible();
 await expect(page.locator('.timings>li')).toHaveCount(2);
 await steady(page);
});

test('every choice on the passport works, ending with deleting their own data',async({page,request},info)=>{
 const mobile=info.project.name==='mobile';
 const {slots}=await (await request.get('/api/catalogue')).json();
 const slot=slots['08-fuel'][mobile?150:156];
 const {token,crew}=await join(request,'Passport Walker',mobile?'+919886022331':'+919886022332',[{mission:'08-fuel',start:slot.start,end:slot.end}]);
 page.on('dialog',dialog=>void dialog.accept());
 await page.goto('/manage/'+token);

 await page.getByRole('button',{name:'Next page'}).click();
 const next=page.getByRole('button',{name:'Next page'});
 while(await next.isEnabled())await next.click();
 const previous=page.getByRole('button',{name:'Previous page'});
 while(await previous.isEnabled())await previous.click();
 await page.getByRole('button',{name:'Turn the card over'}).click();await pressed(page,'Turn the card over');
 await page.getByRole('button',{name:'Turn the card over'}).click();

 const actions=page.locator('.pass-actions');
 for(const [name,file] of [['Download private pass',/private-pass\.png$/],['Download story card',/story\.png$/]] as const){
  const download=page.waitForEvent('download');
  await actions.getByRole('button',{name}).click();
  expect((await download).suggestedFilename()).toMatch(file);
  await expect(actions.getByRole('button',{name})).toBeEnabled();
 }
 for(const [name,type] of [['Pass for this booking','image/png'],['Add to my calendar','text/calendar']]){
  const reply=await request.get((await page.getByRole('link',{name}).getAttribute('href'))!);
  expect(reply.status()).toBe(200);expect(reply.headers()['content-type']).toContain(type);
 }
 const screen=await request.get('/api/card?variant=pass&inline=1&key='+token),full=await request.get('/api/card?variant=pass&key='+token);
 expect(screen.headers()['content-type']).toBe('image/webp');
 expect((await screen.body()).length).toBeLessThan((await full.body()).length/3);

 await page.getByText('Leave a note for Bhuvi').click();
 await page.getByLabel('Your note').fill('May the kettle be the first thing unpacked.');
 await page.getByLabel(/public village wall/).check();
 await page.getByRole('button',{name:'Leave my note'}).click();
 await expect(page.getByText('Note saved for Bhuvi to review')).toBeVisible();
 await page.getByLabel(/public village wall/).uncheck();
 await page.getByRole('button',{name:'Save changes'}).click();
 await expect(page.getByText('tucked away for Bhuvi')).toBeVisible();
 await page.getByRole('button',{name:'Remove note'}).click();
 await expect(page.getByText('Your note was removed.')).toBeVisible();

 await page.getByText('Privacy and preferences').click();
 await page.getByRole('button',{name:'Turn on WhatsApp updates'}).click();
 await page.getByRole('button',{name:'Turn off WhatsApp updates'}).click();
 await expect(page.getByRole('button',{name:'Turn on WhatsApp updates'})).toBeVisible();
 await steady(page);

 await page.getByRole('link',{name:'Add another time'}).first().click();
 await page.waitForURL('**/book');
 await page.getByLabel('Where shall we meet?').selectOption('d');
 await page.getByRole('button',{name:'Count me in'}).click();
 await page.getByRole('button',{name:/showing up/}).click();
 await expect(page.locator('.timings>li')).toHaveCount(2);

 await page.goto('/manage/'+token);
 await page.getByText('Privacy and preferences').click();
 await page.getByRole('button',{name:'Delete my personal data'}).click();
 await expect(page.getByRole('heading',{name:'Your profile was removed.'})).toBeVisible();
 expect((await request.get('/manage/'+token)).status()).toBe(404);
 const left=JSON.stringify(await (await request.get('/api/hq')).json());
 expect(left).not.toContain('Passport Walker');
 expect((await request.post('/api/hq',{data:{action:'erase',crew:crew.id}})).ok()).toBeTruthy();
});

test('every Moving HQ section, filter and action works',async({page,request},info)=>{
 const mobile=info.project.name==='mobile',name='Desk Regular '+(mobile?'One':'Two');
 const {slots}=await (await request.get('/api/catalogue')).json();
 const at=(n:number)=>({mission:'07-logistics',start:slots['07-logistics'][n].start,end:slots['07-logistics'][n+1].end});
 const base=mobile?20:40,{crew}=await join(request,name,mobile?'+919886033441':'+919886033442',[at(base),at(base+5),at(base+10)]);
 page.on('dialog',dialog=>void dialog.accept());
 await page.goto('/hq');
 const tab=(label:string|RegExp)=>page.getByRole('navigation',{name:'Moving HQ sections'}).getByRole('button',{name:label}).click();
 const saved=async()=>{await expect(page.getByRole('status')).toHaveText('Saved.');};
 const detail=page.getByRole('region',{name:'Booking detail'});
 await page.getByRole('button',{name:'Refresh'}).click();

 await tab('Crew directory');
 const search=page.getByRole('searchbox');
 for(const words of [name,crew.number,mobile?'33441':'33442']){await search.fill(words);await expect(page.locator('.directory>li')).toHaveCount(1);}
 await search.fill('nobody at all');await expect(page.getByText('No crew members match')).toBeVisible();
 await search.fill(name);
 expect((await request.get((await page.locator('.directory').getByRole('link',{name:'Crew pass'}).getAttribute('href'))!)).status()).toBe(200);

 await page.getByRole('button',{name:'View profile and bookings'}).click();
 await detail.getByRole('button',{name:'Check in'}).click();await saved();
 await detail.getByRole('button',{name:/check ?out/i}).click();await expect(detail).toContainText('checked out');
 await detail.getByRole('button',{name:/complete/i}).click();await expect(detail).toContainText('completed');
 await detail.getByRole('button',{name:'Edit attendance or booking'}).click();
 await detail.getByLabel('Check-in').fill('2026-12-01T09:00');await detail.getByLabel('Checkout').fill('2026-12-01T11:30');
 await detail.getByRole('button',{name:'Save changes'}).click();await expect(detail).toContainText('2.50 hours');

 const bookings=detail.locator('.staff-booking');
 await expect(bookings).toHaveCount(3);
 await bookings.nth(1).click();
 await detail.getByRole('button',{name:/no.?show/i}).click();await expect(detail.locator('p',{hasText:'no show'}).first()).toBeVisible();
 await bookings.nth(2).click();
 await detail.getByRole('button',{name:'Edit attendance or booking'}).click();
 const reserve=detail.locator('form').filter({hasText:'Reschedule or reassign'});
 await reserve.getByLabel('Mission').selectOption('02-cables');
 await reserve.getByRole('button',{name:'Save changes'}).click();await expect(detail).toContainText('Studio');
 await detail.getByRole('button',{name:/cancel/i}).click();await expect(detail).toContainText('cancelled');
 await detail.getByRole('button',{name:'Close details'}).click();await expect(detail).toBeHidden();

 await tab('Master calendar');
 await page.getByLabel('Date').fill('2026-12-18');
 for(const view of ['three','agenda','day']){await page.getByLabel('View').selectOption(view);await steady(page);}
 await page.getByLabel('View').selectOption('agenda');
 for(const status of ['confirmed','checked_in','checked_out','completed','no_show','cancelled',''])await page.getByLabel('Status').selectOption(status);
 await page.getByLabel('Status').selectOption('no_show');
 await expect(page.locator('.agenda')).toContainText(name);
 await page.getByLabel('Location').selectOption('a');
 await expect(page.locator('.agenda')).not.toContainText(name);
 await page.getByLabel('Mission').selectOption('05-kitchen');

 await tab('Attendance desk');
 await page.getByLabel('Location desk').selectOption('b');
 await page.getByLabel('Crew number').fill(crew.number);
 await page.getByRole('button',{name:'Look up'}).click();
 await expect(page.locator('.staff-booking').filter({hasText:name}).first()).toBeVisible();
 await page.getByLabel('Crew number').fill('VLG-999999');
 await page.getByRole('button',{name:'Look up'}).click();
 await expect(page.getByRole('status')).toContainText('No bookings found');

 await tab('Capacity');
 const limit=page.locator('.capacity-row').first(),number=limit.locator('input'),was=await number.inputValue();
 await number.fill('9');await limit.getByRole('button').click();await saved();
 await number.fill(was);await limit.getByRole('button').click();await saved();
 const hours=page.locator('form').filter({hasText:'Save operating hours'});
 for(const open of ['no','yes']){
  await hours.getByLabel('Location').selectOption('c');
  await hours.getByLabel('Starts at').fill('2026-12-21T02:00');await hours.getByLabel('Ends at').fill('2026-12-21T03:00');
  await hours.getByLabel('Availability').selectOption(open);
  await hours.getByRole('button').click();await saved();
  const closed=(await (await request.get('/api/catalogue')).json()).slots['03-nest'].find((s:{start:string})=>Date.parse(s.start)===Date.parse('2026-12-21T02:00+05:30'));
  expect(closed.state==='closed').toBe(open==='no');
 }
 const editor=page.locator('details').filter({hasText:'Studio details'});
 await editor.locator('summary').click();
 await editor.getByLabel('Arrival instructions').fill('Ring twice');
 await editor.getByRole('button',{name:'Save location'}).click();await saved();
 const mission=page.locator('form.summary-ticket').filter({hasText:'Save mission'}).first();
 for(const completed of [true,false]){await mission.getByLabel('Completed').setChecked(completed);await mission.getByRole('button').click();await saved();}

 await tab('Integrations');
 await page.getByRole('button',{name:'Retry failed syncs'}).click();await saved();
 await tab('Daily briefing');
 await page.getByLabel('Briefing date').fill('2026-12-19');
 await expect(page.getByLabel('Daily briefing')).toHaveValue(/19 December/);
 await tab('Overview');
 await expect(page.locator('.metrics>div')).toHaveCount(7);
 await steady(page);
 for(const path of ['/hq/guestbook','/hq/aftermove']){await page.goto(path);await expect(page.getByRole('heading',{level:1})).toBeVisible();await steady(page);}
});

test('delete works from the booking and the directory, and every way out cancels it',async({page,request},info)=>{
 const mobile=info.project.name==='mobile',flex=[{mission:'04-remote',start:null,end:null}];
 const people=await Promise.all(['Anu Leaves','Biju Leaves','Chitra Stays'].map((name,i)=>join(request,name+(mobile?' M':' D'),(mobile?'+91988604455':'+91988604456')+i,flex)));
 await page.goto('/hq');
 const dialog=page.getByRole('dialog'),directory=page.locator('.directory');
 await page.getByRole('navigation',{name:'Moving HQ sections'}).getByRole('button',{name:'Crew directory'}).click();
 const row=(i:number)=>directory.locator('>li').filter({hasText:people[i].crew.number});

 const ways=[()=>dialog.getByRole('button',{name:'Keep them'}).click(),()=>page.keyboard.press('Escape'),()=>page.mouse.click(4,4)];
 for(const leave of ways){
  await row(0).getByRole('button',{name:/^Delete/}).click();
  await expect(dialog).toBeVisible();
  await leave();
  await expect(dialog).toBeHidden();
 }
 expect((await request.get('/manage/'+people[0].token)).ok()).toBeTruthy();

 await row(0).getByRole('button',{name:/^Delete/}).click();
 await dialog.getByRole('button',{name:'Delete permanently'}).dblclick();
 await expect(page.getByRole('status')).toContainText(people[0].crew.number+') was deleted');

 await row(1).getByRole('button',{name:'View profile and bookings'}).click();
 await page.getByRole('region',{name:'Booking detail'}).getByRole('button',{name:'Delete crew member'}).click();
 // Someone else deletes them first: the dialog explains instead of failing silently.
 expect((await request.post('/api/hq',{data:{action:'erase',crew:people[1].crew.id}})).ok()).toBeTruthy();
 await dialog.getByRole('button',{name:'Delete permanently'}).click();
 await expect(dialog.getByRole('alert')).toContainText('already been deleted');
 await dialog.getByRole('button',{name:'Keep them'}).click();
 await page.getByRole('button',{name:'Refresh'}).click();
 await expect(row(1)).toHaveCount(0);

 for(const gone of people.slice(0,2)){
  expect((await request.get('/manage/'+gone.token)).status()).toBe(404);
  expect((await request.get('/api/card?variant=pass&key='+gone.token)).status()).toBe(404);
  const again=await request.post('/api/hq',{data:{action:'erase',crew:gone.crew.id}});
  expect(again.status()).toBe(409);expect((await again.json()).error).toContain('already been deleted');
 }
 await expect(row(2)).toHaveCount(1);
 expect((await request.get('/manage/'+people[2].token)).ok()).toBeTruthy();
});
