import {test,expect} from '@playwright/test';

for(const mobile of [false,true])test(`shared player layout on ${mobile?'phone':'desktop'}`,async({browser})=>{
  test.setTimeout(90000);
  const context=await browser.newContext(mobile?{viewport:{width:844,height:390},isMobile:true,hasTouch:true}:{viewport:{width:1280,height:800}});
  try{
    const page=await context.newPage();
    await page.goto('/');
    await page.waitForFunction(()=>socket.connected);
    for(const game of ['durak','shithead','love-letter','drawing','pandemic','card-table']){
      await page.evaluate(async game=>{
        await request('create-room',{game,name:'One'});
        await request('add-bot');
        await request('set-ready',{ready:true});
        await request('start-game');
      },game);
      const seat=page.locator('[data-player-id]').filter({hasText:'Chip'}).first();
      await expect(seat,game).toBeVisible();
      const metrics=await seat.evaluate(node=>{
        const avatar=node.querySelector('.avatar'),label=node.querySelector('strong');
        const a=avatar.getBoundingClientRect(),n=label.getBoundingClientRect();
        return [Math.round(a.width),Math.round(a.height),getComputedStyle(label).fontSize,
          Math.abs(n.left+n.width/2-a.left-a.width/2)<1,n.top>=a.bottom-1];
      });
      expect.soft(metrics,game).toEqual(mobile?[34,34,'10px',true,true]:[56,56,'15px',true,true]);
      await page.evaluate(()=>request('leave-room'));
    }
  }finally{await context.close();}
});
