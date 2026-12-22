import {test,expect} from '@playwright/test';

test('game covers and code titles fit a wide phone dashboard with two columns in portrait',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');
 const expected=['durak','drawing','pandemic','shithead','love-letter','card-table'].map(id=>`/images/games/${id}.webp`).sort();
 for(const viewport of [{width:1440,height:900},{width:1280,height:720},{width:844,height:390},{width:568,height:320},{width:390,height:844},{width:320,height:568}]){
  await page.setViewportSize(viewport);await expect(page.locator('.game-cover')).toHaveCount(expected.length);
  await expect.poll(()=>page.locator('.game-cover').evaluateAll(images=>images.every(image=>image.complete&&image.naturalWidth===1254))).toBe(true);
  const layout=await page.evaluate(()=>{const grid=document.querySelector('.game-library'),r=grid.getBoundingClientRect(),heading=document.querySelector('.game-picker-top').getBoundingClientRect();return {left:r.left,right:r.right,headingLeft:heading.left,headingRight:heading.right,columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,images:[...grid.querySelectorAll('img')].map(i=>i.getAttribute('src')).sort(),fonts:[...grid.querySelectorAll('h2')].map(t=>getComputedStyle(t).fontFamily),titlesFit:[...grid.querySelectorAll('h2')].every(t=>t.scrollWidth<=t.clientWidth+1),tiles:[...grid.children].map(e=>{const t=e.getBoundingClientRect();return{x:t.x,y:t.y,w:t.width,h:t.height,bottom:t.bottom};}),overflow:document.documentElement.scrollWidth>innerWidth};});
  expect(Math.abs(layout.left-(viewport.width-layout.right))).toBeLessThan(1);expect(layout.left).toBeGreaterThanOrEqual(viewport.width<=900?9:23);if(viewport.width<=900)expect(layout.left).toBeLessThanOrEqual(11);expect(layout.headingLeft).toBe(layout.left);expect(layout.headingRight).toBe(layout.right);expect(layout.columns).toBe(viewport.height>viewport.width&&viewport.width<=900?2:4);expect(layout.images).toEqual(expected);expect(new Set(layout.fonts).size).toBe(1);expect(layout.titlesFit).toBe(true);expect(layout.overflow).toBe(false);expect(layout.tiles.every(t=>(viewport.width<=900||Math.abs(t.w-t.h)<1)&&t.bottom<=viewport.height+1)).toBe(true);
  await page.screenshot({path:`test-results/generated-dashboard-${viewport.width}.png`});
 }
 // A larger future catalog must remain capped at eight with four portrait rows.
 await page.evaluate(()=>{gameCatalog.push(...Array.from({length:9},(_,i)=>({id:'durak',title:`Practice ${i+1}`})));dashboardViewKey=null;renderHome();});
 await expect(page.locator('.game-library>button')).toHaveCount(8);expect(await page.locator('.game-library>button').evaluateAll(es=>es.every(e=>e.getBoundingClientRect().bottom<=innerHeight+1))).toBe(true);expect(await page.locator('.game-library>button').evaluateAll(tiles=>new Set(tiles.map(t=>t.offsetTop)).size)).toBe(4);
 await page.getByRole('button',{name:'Next games',exact:true}).click();await expect(page.locator('.game-library>button')).toHaveCount(expected.length+1);await expect(page.getByRole('button',{name:'Next games',exact:true})).toBeDisabled();await page.getByRole('button',{name:'Previous games',exact:true}).click();await expect(page.locator('.game-library>button')).toHaveCount(8);
});
