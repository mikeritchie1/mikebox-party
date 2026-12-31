import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {createGame,makeDeck} from '../../game.js';

test('the Durak result syncs to phones and spectators, with host-only restart and lobby return',async({browser})=>{
  const party=createPartyServer();await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${party.http.address().port}`,contexts=[];
  try {
    const hostContext=await browser.newContext(),guestContext=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),watchContext=await browser.newContext();
    contexts.push(hostContext,guestContext,watchContext);
    const host=await hostContext.newPage(),guest=await guestContext.newPage(),watch=await watchContext.newPage();
    await host.goto(base);await expect(host.locator('#connection')).toContainText('LIVE');
    await host.getByRole('button',{name:'Change name',exact:true}).click();await host.locator('#profile-name').fill('Mike');await host.getByRole('button',{name:'Save',exact:true}).click();
    await host.getByRole('button',{name:'Durak',exact:true}).click();await host.getByRole('button',{name:'Host game',exact:true}).click();
    const code=await host.locator('.room-code').innerText();
    await guest.goto(`${base}/?room=${code}`);await guest.locator('#join-name').fill('Pixel');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    await guest.getByRole('button',{name:'Choose avatar',exact:true}).click();await guest.getByRole('button',{name:'cat',exact:true}).click();
    await expect(guest.locator('.profile-avatar')).toHaveText('🐱');
    await watch.goto(`${base}/?watch=${code}`);await expect(host.locator('.spectator-count')).toHaveText('1');
    for(const page of [host,guest]){await page.getByRole('button',{name:'Ready',exact:true}).click();await expect(page.getByRole('button',{name:'Ready',exact:true})).toHaveAttribute('aria-pressed','true');}
    await host.getByRole('button',{name:'Play game',exact:true}).click();await expect(guest.locator('.hand')).toBeVisible();
    const room=party.rooms.get(code),ids=room.players.map(p=>p.id),spectators=room.spectators.map(p=>p.id);
    async function finishGame(){
      const game=createGame(room.players);room.game=game;
      const cards=makeDeck(false,true),held=cards.filter(c=>['clubs-6','clubs-7','clubs-9'].includes(c.id));
      game.players[0].hand=held.filter(c=>c.id==='clubs-6');game.players[1].hand=held.filter(c=>c.id!=='clubs-6');
      Object.assign(game,{deck:[],discard:cards.filter(c=>!held.includes(c)),attacker:0,refillAttacker:0,defender:1,actor:0,phase:'attack',table:[],attackers:[0],passed:[],limit:2});
      await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}));
      await host.locator('[data-card=clubs-6]').click();await host.locator('[data-action=durak-play-selected]').click();
      const decodedDuration=await guest.evaluate(async()=>{
        window.originalPlaySound??=playSound;
        window.gameOverCueCount=0;
        playSound=buffer=>{
          if(buffer===gameOverSoundBuffer)window.gameOverCueCount++;
          return window.originalPlaySound(buffer);
        };
        window.finishReveal = new Promise(resolve => {
          const onState = ({game}) => {
            if (!game?.finished) return;
            socket.off('state',onState);
            const start=performance.now(), crown=app.querySelector('.opponent .finish-crown');
            const initiallyVisible=!!app.querySelector('.game-result');
            const observer=new MutationObserver(()=>{
              if(!app.querySelector('.game-result'))return;
              observer.disconnect();
              resolve({delay:performance.now()-start, place:crown?.dataset.place, crownWidth:crown?.offsetWidth, initiallyVisible});
            });
            observer.observe(app,{childList:true,subtree:true});
          };
          socket.on('state',onState);
        });
        return (await gameOverSoundBuffer)?.duration;
      });
      expect(decodedDuration).toBeGreaterThan(0);
      await guest.locator('[data-card=clubs-7]').click();await guest.locator('[data-action=durak-play-selected]').click();
      const reveal=await guest.evaluate(()=>window.finishReveal);
      expect(reveal).toMatchObject({place:'1',crownWidth:19,initiallyVisible:false});
      expect(reveal.delay).toBeGreaterThan(900);
      expect(await guest.evaluate(()=>window.gameOverCueCount)).toBe(1);
      for(const page of [host,guest,watch]){await expect(page.locator('.game-result h1')).toContainText('Pixel');await expect(page.locator('.game-result h1')).toContainText('is the Durak');await expect(page.locator('.result-announcement .avatar')).toHaveText('🐱');}
    }
    await finishGame();
    for(const page of [host,guest,watch]){
      const noOverlap=await page.locator('.game-result-content').evaluate(result=>{
        const r=result.getBoundingClientRect();
        return [...document.querySelectorAll('.opponents,.hand')].every(el=>{const a=el.getBoundingClientRect();return Math.min(r.right,a.right)-Math.max(r.left,a.left)<=1||Math.min(r.bottom,a.bottom)-Math.max(r.top,a.top)<=1;});
      });expect(noOverlap).toBe(true);
      await expect(page.locator('.opponent').first()).toHaveCSS('opacity','1');
      await expect(page.getByRole('button',{name:'Reactions',exact:true})).toBeVisible();
    }
    await host.getByRole('button',{name:'Spectators',exact:true}).click();
    await guest.getByRole('button',{name:'Reactions',exact:true}).click();await guest.getByRole('button',{name:'clap',exact:true}).click();
    await expect(host.locator('.floating-reaction[aria-label$="clap"]')).toBeVisible();
    await watch.getByRole('button',{name:'Reactions',exact:true}).click();await watch.getByRole('button',{name:'party',exact:true}).click();
    await expect(host.locator('.spectator-reaction[aria-label$="party"]')).toBeVisible();
    await expect(guest.locator('.spectator-reaction[aria-label$="party"]')).toBeVisible();
    for(const page of [guest,watch]){await expect(page.getByRole('button',{name:'Play again',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Go to lobby',exact:true})).toHaveCount(0);}
    expect(await guest.locator('.game-result-content').evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth})).toBe(true);
    await host.screenshot({path:'test-results/durak-result-desktop.png'});await guest.screenshot({path:'test-results/durak-result-phone.png'});
    await host.getByRole('button',{name:'Play again',exact:true}).click();
    for(const page of [host,guest,watch])await expect(page.locator('.game-result')).toHaveCount(0);
    expect(room.game.finished).toBe(false);expect(room.game.players.every(p=>p.hand.length===6)).toBe(true);
    expect(room.players.map(p=>p.id)).toEqual(ids);expect(room.spectators.map(p=>p.id)).toEqual(spectators);
    await finishGame();await host.getByRole('button',{name:'Go to lobby',exact:true}).click();
    for(const page of [host,guest,watch])await expect(page.locator('.seat strong')).toHaveText(['Mike','Pixel']);
    expect(room.players.map(p=>p.id)).toEqual(ids);expect(room.spectators.map(p=>p.id)).toEqual(spectators);
    expect(room.players.every(p=>!p.ready)).toBe(true);expect(room.game).toBe(null);
  }finally{for(const context of contexts)await context.close();await party.close();}
});

test('dashboard tiles animate between library screens and respect reduced motion',async({page})=>{
  await page.goto('/');await expect(page.locator('#connection')).toContainText('LIVE');
  await page.getByRole('button',{name:'Durak',exact:true}).click();await expect(page.locator('.host-tile')).toBeVisible();
  const tileAnimations=()=>page.evaluate(()=>document.getAnimations().filter(a=>a.animationName?.startsWith('tile-grid')||a.effect?.target?.matches?.('.simple-home>button')).length);
  await expect.poll(tileAnimations).toBeGreaterThan(0);
  await expect.poll(tileAnimations).toBe(0);
  await page.getByRole('button',{name:'Back to games',exact:true}).click();await expect(page.locator('.game-tile:not(:disabled)')).toHaveCount(10);
  await expect.poll(tileAnimations).toBeGreaterThan(0);await expect.poll(tileAnimations).toBe(0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.getByRole('button',{name:'Durak',exact:true}).click();await expect(page.locator('.host-tile')).toBeVisible();
  expect(await tileAnimations()).toBe(0);
});
