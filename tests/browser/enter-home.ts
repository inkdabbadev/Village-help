import type {Page} from '@playwright/test';

/** Opens the site, reads the welcome letter and goes in. The letter opens without its animation to save time. */
export async function enterHome(page:Page){
 const still=await page.evaluate(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/');
 await page.getByRole('button',{name:'Open Bhuvi’s letter'}).click();
 const enter=page.getByRole('button',{name:'Come on in'});
 await enter.waitFor();
 if(!still)await page.emulateMedia({reducedMotion:null});
 await enter.click();
 await page.locator('#invitation').waitFor();
}
