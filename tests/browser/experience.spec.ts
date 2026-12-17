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

test('reduced motion keeps the artwork still and opens the letter straight away',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await enterHome(page);
 await expect(page.getByRole('img',{name:/Friends carrying boxes/})).toHaveCSS('opacity','1');
 await expect(page.locator('.living-print')).toHaveAttribute('data-live','false');
 await page.getByRole('button',{name:'Open Bhuvi’s letter'}).click();
 await expect(page.getByRole('heading',{name:'So, I’m asking.'})).toBeVisible();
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
 await expect(page.getByRole('heading',{name:'So, I’m asking.'})).toBeVisible();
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
