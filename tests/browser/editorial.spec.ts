import {expect,test} from '@playwright/test';
import {dayLabel,dayPart,timeLabel} from '../../lib/domain';
import {randomUUID} from 'node:crypto';
import {enterHome} from './enter-home';

test('mobile booking recovers from a real conflict and keeps note consent separate',async({page,request},info)=>{
 test.skip(info.project.name!=='mobile','Run the conflict once.');
 const start=new Date(Math.ceil((Date.now()+7*86400000)/1800000)*1800000).toISOString();
 const second=new Date(Date.parse(start)+1800000).toISOString();
 for(const time of [start,second]){
  const block=await request.post('/api/hq',{data:{action:'block',start:time,location:'a',capacity:1,open:true}});
  expect(block.ok()).toBeTruthy();
 }
 await enterHome(page);
 await page.getByRole('button',{name:/Senior Box Engineer/}).click();
 await page.getByRole('button',{name:'Find my crew timings'}).click();
 await page.getByRole('button',{name:dayLabel(start,true),exact:true}).click();
 await page.getByRole('button',{name:'30 min',exact:true}).click();
 await page.getByRole('button',{name:new RegExp('^'+dayPart(start))}).click();
 await page.getByRole('button',{name:timeLabel(start)+' 1 spot',exact:true}).click();
 await page.getByRole('button',{name:'Count me in'}).click();
 await page.getByLabel('Display name').fill('A friend with bubble wrap');
 await page.getByLabel('WhatsApp number').fill('+91 98231 24689');
 await page.getByRole('button',{name:'Preview crew pass'}).click();
 const competitor=await request.post('/api/register',{data:{
  id:randomUUID(),bookings:[{mission:'01-boxes',start,end:second}],
  profile:{name:'Another friend',phone:'+91 98765 49031',designation:'Box Engineer',consent:false,sharePhoto:false}
 }});
 expect(competitor.ok()).toBeTruthy();
 await page.getByRole('button',{name:/showing up/}).click();
 await expect(page.getByRole('alert').filter({hasText:'just filled up'})).toBeVisible();
 await page.getByRole('button',{name:dayLabel(second,true),exact:true}).click();
 await page.getByRole('button',{name:new RegExp('^'+dayPart(second))}).click();
 await page.getByRole('button',{name:timeLabel(second)+' 1 spot',exact:true}).click();
 await page.getByRole('button',{name:'Count me in'}).click();
 await expect(page.getByLabel('Display name')).toHaveValue('A friend with bubble wrap');
 await page.getByRole('button',{name:'Preview crew pass'}).click();
 await page.getByRole('button',{name:/showing up/}).click();
 await expect(page.getByRole('heading',{name:/part of the village/i})).toBeVisible();
 await page.getByText('Leave a note for Bhuvi',{exact:true}).click();
 await page.getByLabel('Your note').fill('Save me a spot for the first cup of chai.');
 const consent=page.getByRole('checkbox',{name:/public village wall/});
 await expect(consent).not.toBeChecked();
 await page.getByRole('button',{name:'Leave my note'}).click();
 await expect(page.getByText('Your note is tucked away for Bhuvi.')).toBeVisible();
 expect((await (await request.get('/api/story')).json()).wall).toHaveLength(0);
 await consent.check();
 await page.getByRole('button',{name:'Save changes'}).click();
 await expect(page.getByText(/Note saved for Bhuvi to review/)).toBeVisible();
 expect((await (await request.get('/api/story')).json()).wall).toHaveLength(0);
 await page.goto('/hq/guestbook');
 await page.getByRole('button',{name:'Publish on wall'}).click();
 await expect(page.getByRole('status')).toContainText('Note published.');
 await enterHome(page);
 await expect(page.getByText('Save me a spot for the first cup of chai.')).toBeVisible();
});
