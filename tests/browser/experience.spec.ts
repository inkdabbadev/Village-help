import {expect,test} from '@playwright/test';
import {enterHome} from './enter-home';

test('the letter opens, skips ahead, goes back and returns focus',async({page,browserName})=>{
 await enterHome(page);
 const letter=page.locator('#letter');
 await page.getByRole('link',{name:'Read my letter'}).click();
 await expect(letter).toHaveAttribute('data-phase','open',{timeout:20_000});
 await expect(page.getByRole('article')).toBeFocused();
 await expect(page.getByText('“Machi, you just have to ask.”')).toBeVisible();
 await page.getByRole('button',{name:'Put it back'}).click();
 await expect(letter).toHaveAttribute('data-phase','closed',{timeout:20_000});
 await expect(page.getByRole('button',{name:'Open Bhuvi’s letter'})).toBeFocused();
 await page.getByRole('button',{name:'Open Bhuvi’s letter'}).click();
 await expect(letter).not.toHaveAttribute('data-phase',/closed|open$/);
 await page.waitForTimeout(1200);
 await letter.click();
 await expect(letter).toHaveAttribute('data-phase','open',{timeout:browserName==='webkit'?5000:1500});
});

test('opening the letter never stretches the picture or moves the border',async({page})=>{
 await page.goto('/');
 await page.locator('#letter[data-lit=true]').waitFor();
 await page.evaluate(()=>{
  const picture=document.querySelector<HTMLCanvasElement>('.letter-canvas')!,letter=document.querySelector('#letter') as HTMLElement;
  const top=document.querySelector('.poster-frame')!,foot=document.querySelector('.poster-foot')!,seen:[number,number,number,string][]=[];
  Object.assign(window,{seen});
  const look=()=>{const box=picture.getBoundingClientRect();seen.push([picture.width/box.width/(picture.height/box.height),top.getBoundingClientRect().top,foot.getBoundingClientRect().bottom,letter.dataset.phase!]);requestAnimationFrame(look);};
  look();
 });
 await page.getByRole('button',{name:'Open Bhuvi’s letter'}).click();
 await expect(page.locator('#letter')).toHaveAttribute('data-phase','open',{timeout:30_000});
 const seen=await page.evaluate(()=>(window as unknown as {seen:[number,number,number,string][]}).seen);
 expect(seen.length).toBeGreaterThan(5);
 for(const [stretch] of seen)expect(Math.abs(stretch-1)).toBeLessThan(.03);
 expect(new Set(seen.map(([,top])=>Math.round(top))).size).toBe(1);
 // The bottom of the border starts moving from where it was, and ends where the letter does.
 const first=seen.findIndex(([,,,phase])=>phase==='opening'),end=await page.locator('#letter').evaluate(letter=>letter.getBoundingClientRect().bottom);
 expect(seen[first][2]-seen[0][2]).toBeLessThanOrEqual((end-seen[0][2])*.5+1);
 await expect.poll(()=>page.locator('.poster-foot').evaluate(foot=>foot.getBoundingClientRect().bottom)).toBeCloseTo(end,0);

 // Scrolling moves the border with the letter. A change in screen height, as when a phone hides its bar, leaves it alone.
 const size=()=>page.evaluate(()=>['.poster-frame','.poster-foot'].map(part=>{const box=document.querySelector(part)!.getBoundingClientRect();return [Math.round(box.top+scrollY),Math.round(box.height)];}).join());
 const before=await size(),view=page.viewportSize()!;
 await page.evaluate(()=>window.scrollTo({top:9999,behavior:'instant'}));
 expect(await size()).toBe(before);
 if(view.width<861){await page.setViewportSize({width:view.width,height:view.height-90});expect(await size()).toBe(before);}
});

test('the first screen arrives complete, and the 3D envelope lands exactly on the drawn one',async({page,browser,baseURL})=>{
 const plain=await browser.newContext({javaScriptEnabled:false}),first=await plain.newPage();
 const answer=(await first.goto(baseURL+'/'))!,asked=(answer.headers().link||'')+await answer.text();
 await expect(first.locator('.envelope-face')).toBeVisible();
 expect(await first.locator('.poster-frame').evaluate(frame=>getComputedStyle(frame).borderImageSource)).toContain('data:image/svg+xml');
 // The two lettering fonts are asked for before anything else, in a response header or in the page.
 for(const font of ['display','italic'])expect(asked.split(/(?=<)/).some(part=>part.includes('/fonts/poster-'+font+'.woff2')&&part.includes('preload'))).toBe(true);
 await plain.close();

 await page.goto('/');
 await page.locator('#letter[data-lit=true]').waitFor();
 const drawn=page.locator('.envelope-face');
 await expect(drawn).toBeHidden();
 const gap=await page.evaluate(()=>{
  const face=document.querySelector('.envelope-face')!.getBoundingClientRect(),mark=document.querySelector('.envelope-slot')!.getBoundingClientRect();
  return Math.hypot(face.x+face.width/2-mark.x-mark.width/2,face.y+face.height/2-mark.y-mark.height/2);
 });
 expect(gap).toBeLessThan(1);
});

test('reduced motion keeps the artwork still and opens the letter straight away',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await enterHome(page);
 await expect(page.getByRole('img',{name:/Friends carrying boxes/})).toHaveCSS('opacity','1');
 await expect(page.locator('.living-print')).toHaveAttribute('data-live','false');
 await page.getByRole('button',{name:'Open Bhuvi’s letter'}).click();
 await expect(page.getByRole('heading',{name:'Hey,'})).toBeVisible();
});

test('the invitation has no microtext and never scrolls sideways',async({page})=>{
 await enterHome(page);
 const audit=await page.evaluate(()=>({
  small:[...document.querySelectorAll('body *')].filter(node=>node.getClientRects().length&&[...node.childNodes].some(child=>child.nodeType===3&&child.textContent?.trim())&&parseFloat(getComputedStyle(node).fontSize)<16).map(node=>node.textContent),
  wide:document.documentElement.scrollWidth-window.innerWidth
 }));
 expect(audit).toEqual({small:[],wide:0});
});

test('the letter greets a visitor first, then leads to the homepage',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Bhuvi has a letter for you.'})).toBeVisible();
 await expect(page.locator('#invitation')).toHaveCount(0);
 await page.getByRole('button',{name:'Open Bhuvi’s letter'}).click();
 await expect(page.getByRole('heading',{name:'Hey,'})).toBeVisible();
 await page.getByRole('button',{name:'Come on in'}).click();
 await expect(page.getByRole('heading',{level:1})).toHaveText(/It takes a village/);
 // The letter is still on the homepage, sealed and ready to read again.
 await page.getByRole('link',{name:'Read my letter'}).click();
 await expect(page.getByRole('button',{name:'Put it back'})).toBeVisible();
 await expect(page.locator('#invitation')).toBeAttached();
});

test('the letter stands alone even when the address points further down the page',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/#missions');
 await expect(page.getByRole('heading',{name:'Bhuvi has a letter for you.'})).toBeVisible();
 await expect(page.locator('#missions')).toHaveCount(0);
 expect(await page.evaluate(()=>{window.scrollTo(0,500);return window.scrollY;})).toBe(0);
 await page.getByRole('button',{name:'Open Bhuvi’s letter'}).click();
 await page.getByRole('button',{name:'Come on in'}).click();
 await expect(page.locator('#invitation')).toBeInViewport();
 expect(await page.evaluate(()=>window.scrollY)).toBe(0);
});
