import {expect,test,type APIRequestContext} from '@playwright/test';
import {enterHome} from './enter-home';

const join=(request:APIRequestContext,name:string,phone:string,again=false)=>request.post('/api/register',{data:{
 id:crypto.randomUUID(),again,bookings:[{mission:'04-remote',start:null,end:null}],
 profile:{name,phone,designation:'Moral Support Officer',consent:false,sharePhoto:false}
}});

test('a double sign-up is caught, and HQ can find and permanently delete it',async({page,request},info)=>{
 const mobile=info.project.name==='mobile',name=mobile?'Nila Rao':'Ishaan Bose',phone=mobile?'+91 98450 33441':'+91 98450 33442';
 const first=await join(request,name,phone);expect(first.ok()).toBeTruthy();

 await enterHome(page);
 await page.getByRole('button',{name:/Mission Control Operator/}).click();
 await page.getByRole('button',{name:'Find my crew timings'}).click();
 await page.getByRole('button',{name:'Count me in'}).click();
 await page.getByLabel('Display name').fill(name);
 await page.getByLabel('WhatsApp number').fill(phone);
 await page.getByRole('button',{name:'Preview crew pass'}).click();
 await page.getByRole('button',{name:/showing up/}).click();
 await expect(page.getByRole('heading',{name:'You’re already on the crew.'})).toBeVisible();
 await page.getByRole('button',{name:/different person/}).click();
 await expect(page.getByRole('heading',{name:/part of the village/i})).toBeVisible();
 const link=(await page.getByRole('link',{name:'Open your private schedule'}).getAttribute('href'))!;
 const number=(await page.locator('.pass-header .eyebrow').innerText()).match(/VLG-\d+/)![0];

 await page.goto('/hq');
 await page.getByRole('button',{name:/Review/}).click();
 const pair=page.locator('.double').filter({hasText:number});
 await expect(pair.getByText('Same name and number')).toBeVisible();
 await pair.getByRole('button',{name:'Delete '+name+', '+number}).click();
 const dialog=page.getByRole('dialog',{name:'Delete '+name+'?'});
 await expect(dialog.getByRole('button',{name:'Keep them'})).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(dialog).toBeHidden();
 await pair.getByRole('button',{name:'Delete '+name+', '+number}).click();
 await dialog.getByRole('button',{name:'Delete permanently'}).click();
 await expect(page.getByRole('status')).toHaveText(new RegExp(number+'.*was deleted'));
 await expect(page.locator('.directory')).not.toContainText(number);
 await expect(page.locator('.double').filter({hasText:name})).toHaveCount(0);
 expect((await request.get(link)).status()).toBe(404);
 expect((await request.get('/manage/'+(await first.json()).token)).ok()).toBeTruthy();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBe(0);
});

test('the passport turns its pages and the crew card flips',async({page,request},info)=>{
 const me=await (await join(request,'Passport Reader',info.project.name==='mobile'?'+91 98450 33551':'+91 98450 33552')).json();
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/manage/'+me.token);
 const book=page.getByRole('group',{name:/Passport pages/}),heading=book.locator('[aria-live]');
 await expect(heading).toHaveText(/Who you are/,{timeout:15_000});
 await book.getByRole('button',{name:'Next page'}).click();
 await expect(heading).toHaveText(/Stop 1/);
 await book.getByRole('button',{name:'Previous page'}).click();
 await expect(heading).toHaveText(/Who you are/);
 const flip=page.getByRole('button',{name:'Turn the card over'});
 await flip.click();await expect(flip).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.badge-back')).toHaveAttribute('aria-hidden','false');
 const audit=await page.evaluate(()=>({
  small:[...document.querySelectorAll('main *')].filter(node=>node.getClientRects().length&&!node.closest('svg')&&[...node.childNodes].some(child=>child.nodeType===3&&child.textContent?.trim())&&parseFloat(getComputedStyle(node).fontSize)<16).map(node=>node.textContent),
  wide:document.documentElement.scrollWidth-window.innerWidth
 }));
 expect(audit).toEqual({small:[],wide:0});expect(errors).toEqual([]);
});
