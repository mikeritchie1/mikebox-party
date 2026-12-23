import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

for(const [game,title] of [['durak','Durak'],['shithead','Shithead'],['love-letter','Love Letter'],['card-table','Card Table']]){
  test(title+' deals cards in order before enabling play',async({browser})=>{
    test.setTimeout(45000);
    const server=createPartyServer({botDelay:60000,setupScale:.2});
    await new Promise(resolve=>server.http.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+server.http.address().port;
    const context=await browser.newContext({viewport:{width:1440,height:900}});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try{
      await page.goto(base);
      await page.getByRole('button',{name:title,exact:true}).click();
      await page.getByRole('button',{name:'Host game',exact:true}).click();
      await page.getByRole('button',{name:/Add bot to empty slot/}).first().click();
      await page.evaluate(()=>{
        window.dealStates=[];window.dealFlights=[];
        socket.on('state',s=>{
          if(!s.game?.setupDeal)return;
          const setup=s.game.setupDeal;
          window.dealStates.push({count:setup.count,current:setup.current,hand:s.game.hand.length,
            players:(s.game.players||Object.entries(s.game.handCounts).map(([id,count])=>({id,count}))).map(p=>({id:p.id,count:p.count,faceDownCount:p.faceDownCount,faceUp:p.faceUp?.length})),
            legal:s.game.legal.length,timer:s.game.timer,deck:s.game.deckCount});
          requestAnimationFrame(()=>{
            const flight=document.querySelector('[data-flight-kind=setup-deal]');
            if(flight)window.dealFlights.push(setup.current?.zone);
          });
        });
      });
      await page.getByRole('button',{name:'Ready',exact:true}).click();
      await page.getByRole('button',{name:'Play game',exact:true}).click();
      await expect(page.locator('.card-setup-notice')).toBeVisible();
      await expect(page.locator('.card-setup-notice')).toHaveCount(0,{timeout:20000});
      const observed=await page.evaluate(()=>({states:window.dealStates,flights:window.dealFlights}));
      expect(observed.states[0].count).toBe(0);
      expect(observed.states[0].hand).toBe(0);
      expect(observed.states[0].players.every(p=>p.count===0)).toBe(true);
      expect(observed.states.every(s=>s.legal===0&&s.timer===null)).toBe(true);
      const counts=[...new Set(observed.states.map(s=>s.count))];
      expect(counts).toEqual(Array.from({length:counts.length},(_,i)=>i));
      const events=observed.states.filter(s=>s.current).map(s=>s.current);
      expect(events.some(event=>event.zone==='hand')).toBe(true);
      expect(observed.flights.length).toBeGreaterThan(0);
      if(game==='shithead'){
        expect(events.filter(e=>e.zone==='faceDown')).toHaveLength(6);
        expect(events.filter(e=>e.zone==='faceUp')).toHaveLength(6);
        expect(events.findIndex(e=>e.zone==='faceUp')).toBeGreaterThan(events.findLastIndex(e=>e.zone==='faceDown'));
        expect(observed.flights).toContain('faceDown');
        expect(observed.flights).toContain('faceUp');
        expect(observed.flights).toContain('hand');
      }
      if(game==='love-letter'){
        expect(events[0].zone).toBe('reserve');
        expect(events.filter(e=>e.zone==='setAside')).toHaveLength(3);
        expect(events.filter(e=>e.zone==='hand')).toHaveLength(3);
        expect(observed.flights).toContain('reserve');
        expect(observed.flights).toContain('setAside');
        const code=await page.evaluate(()=>state.code);
        const round=server.rooms.get(code).game;
        round.phase='round-over';round.actor=-1;round.roundWinners=[round.players[0].id];
        await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
        await page.getByRole('button',{name:'Next round',exact:true}).click();
        await expect(page.locator('.card-setup-notice')).toBeVisible();
        expect(await page.evaluate(()=>state.game.hand.length)).toBe(0);
        await expect(page.locator('.card-setup-notice')).toHaveCount(0,{timeout:10000});
        expect(round.round).toBe(2);
      }
      expect(errors).toEqual([]);
    }finally{await context.close();await server.close();}
  });
}
