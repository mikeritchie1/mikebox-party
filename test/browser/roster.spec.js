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
        for(let i=0;i<(game==='pandemic'?3:1);i++)await request('add-bot');
        await request('set-ready',{ready:true});
        await request('start-game');
      },game);
      if(game==='pandemic'){
        if(mobile)await page.getByRole('button',{name:'Show table'}).click();
        const others=page.locator('.pandemic-opponent');
        await expect(others).toHaveCount(3);
        for(const other of await others.all()){
          await expect(other).toBeInViewport({ratio:.99});
          const hand=await other.locator('.pandemic-opponent-hand').boundingBox();
          const name=await other.locator('strong').boundingBox();
          expect(hand.x+hand.width<=name.x||name.x+name.width<=hand.x||hand.y+hand.height<=name.y||name.y+name.height<=hand.y).toBe(true);
        }
      }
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
