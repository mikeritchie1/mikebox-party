import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {createGame,makeDeck} from '../../game.js';

test('aligned dashboards, fixed lobby controls, phase bars, Pass badges and final-trump draw animation',async({browser})=>{
  const party=createPartyServer();await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${party.http.address().port}`,contexts=[];
  try{
    const hc=await browser.newContext(),dc=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),rc=await browser.newContext();contexts.push(hc,dc,rc);
    const host=await hc.newPage(),defender=await dc.newPage(),right=await rc.newPage();
    await host.emulateMedia({reducedMotion:'reduce'});await host.goto(base);await expect(host.locator('#connection')).toContainText('LIVE');
    await expect(host.getByRole('heading',{name:'Pick a Game',exact:true})).toBeVisible();
    for(const size of [{width:1280,height:720},{width:390,height:844}]){
      await host.setViewportSize(size);const tile=await host.locator('.durak-tile').evaluate(e=>({x:e.offsetLeft,y:e.offsetTop,width:e.offsetWidth,height:e.offsetHeight}));
      await host.getByRole('button',{name:'Durak',exact:true}).click();await expect(host.locator('.host-tile')).toBeVisible();
      expect(await host.locator('.host-tile').evaluate(e=>({x:e.offsetLeft,y:e.offsetTop,width:e.offsetWidth,height:e.offsetHeight}))).toEqual(tile);
      await host.getByRole('button',{name:'Back to games',exact:true}).click();await expect(host.locator('.game-tile:not(:disabled)')).toHaveCount(10);
    }
    await host.setViewportSize({width:1280,height:720});await host.emulateMedia({reducedMotion:'no-preference'});
    await host.getByRole('button',{name:'Durak',exact:true}).click();await host.getByRole('button',{name:'Host game',exact:true}).click();
    await expect(host.locator('.seat-ready')).toHaveCount(0);
    expect(await host.locator('.lobby-controls').evaluate(e=>[...e.children].map(c=>c.dataset.action))).toEqual(['leave','rules','toggle-role','ready','start']);
    const buttons=await host.locator('.lobby-controls').evaluate(e=>[...e.children].map(c=>({x:c.offsetLeft,w:c.offsetWidth})));
    await host.locator('[data-action=toggle-role]').click();await expect(host.getByRole('button',{name:'Ready',exact:true})).toBeDisabled();
    expect(await host.locator('.lobby-controls').evaluate(e=>[...e.children].map(c=>({x:c.offsetLeft,w:c.offsetWidth})))).toEqual(buttons);
    await host.locator('[data-action=toggle-role]').click();await expect(host.getByRole('button',{name:'Ready',exact:true})).toBeEnabled();
    await host.evaluate(()=>request('set-options',{...state.options,startingHand:2}));const code=await host.locator('.room-code').innerText();
    for(const [page,name] of [[defender,'Defender'],[right,'Right']]){
      await page.goto(`${base}/?room=${code}`);await page.locator('#join-name').fill(name);await page.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();await expect(page.getByRole('button',{name:'Ready',exact:true})).toBeVisible();
    }
    for(const page of [host,defender,right]){await page.getByRole('button',{name:'Ready',exact:true}).click();await expect(page.getByRole('button',{name:'Ready',exact:true})).toHaveAttribute('aria-pressed','true');}
    expect(await host.locator('.seat.has-kick').evaluateAll(seats=>seats.every(s=>{const tick=s.querySelector('.seat-ready').getBoundingClientRect(),kick=s.querySelector('.icon-button').getBoundingClientRect();return tick.right<kick.left&&Math.abs(tick.top+tick.height/2-kick.top-kick.height/2)<1}))).toBe(true);
    await expect(host.getByRole('button',{name:'Play game',exact:true})).toHaveCSS('background-color','rgb(241, 205, 101)');
    await host.screenshot({path:'test-results/lobby-ready-gold.png'});
    await host.getByRole('button',{name:'Play game',exact:true}).click();await expect(defender.locator('.hand')).toBeVisible();
    const room=party.rooms.get(code),g=createGame(room.players,undefined,room.options),all=makeDeck(false,true),card=id=>all.find(c=>c.id===id);
    room.game=g;const ids=room.players.map(p=>p.id);
    g.players[0].hand=['clubs-6','clubs-10'].map(card);g.players[1].hand=['clubs-7','clubs-11'].map(card);g.players[2].hand=['clubs-8','clubs-12'].map(card);
    const held=g.players.flatMap(p=>p.hand.map(c=>c.id));g.deck=[card('hearts-14')];g.trump='hearts';g.trumpCard=g.deck[0];g.discard=all.filter(c=>!held.includes(c.id)&&c.id!=='hearts-14');
    Object.assign(g,{actor:0,attacker:0,refillAttacker:0,defender:1,phase:'attack',table:[],passed:[],limit:2,attackers:[0,2]});
    await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}));
    await expect(host.locator('.draw-pile.last-trump .trump-under')).toBeVisible();await expect(host.locator('.draw-pile>.card-back')).toHaveCount(0);
    await host.locator('[data-card=clubs-6]').click();await host.locator('[data-action=durak-play-selected]').click();await expect(defender.locator('.own-timer')).toBeVisible();
    expect(await defender.evaluate(()=>state.game.timer.duration)).toBe(30000);
    const scale=()=>defender.locator('.own-timer>span').evaluate(e=>new DOMMatrixReadOnly(getComputedStyle(e).transform).a);
    const first=await scale();await expect.poll(scale).toBeLessThan(first-.004);
    expect(await defender.locator('.own-timer').evaluate(e=>e.offsetHeight)).toBeGreaterThan(await host.locator(`[data-player-id="${ids[1]}"] .turn-timer`).evaluate(e=>e.offsetHeight));
    await expect(host.locator('[data-action=pass]')).toHaveCount(0);
    await defender.screenshot({path:'test-results/defense-countdown-phone.png'});
    await defender.locator('[data-card=clubs-7]').click();await defender.locator('[data-action=durak-play-selected]').click();await expect(host.locator('[data-action=pass]')).toBeVisible();
    expect(await host.evaluate(()=>state.game.timer.duration)).toBe(30000);const deadline=room.turnEndsAt;
    await host.locator('[data-action=pass]').click();await expect(defender.locator(`[data-player-id="${ids[0]}"] .passed-badge`)).toBeVisible();
    await expect(host.locator('.own-timer')).toHaveCount(0);
    expect(await host.locator(`[data-player-id="${ids[2]}"] .turn-timer`).evaluate(e=>{const a=e.getBoundingClientRect(),b=e.firstElementChild.getBoundingClientRect();return {top:Math.round((b.top-a.top)*100)/100,height:Math.round(b.height*100)/100,barHeight:a.height,margin:getComputedStyle(e.firstElementChild).marginTop}})).toEqual({top:0,height:4,barHeight:4,margin:'0px'});
    expect(room.turnEndsAt).toBe(deadline);await host.screenshot({path:'test-results/attack-pass-badge.png'});
    await right.locator('[data-action=pass]').click();await expect(host.locator('.flying-card[data-draw-card=hearts-14]')).toBeVisible();
    await expect(host.locator('.hand [data-card=hearts-14]')).toBeVisible();await expect(host.locator('.flying-card')).toHaveCount(0);
    expect(g.deck.length).toBe(0);expect(g.players[0].hand.some(c=>c.id==='hearts-14')).toBe(true);
    await expect(host.locator('.trump-under')).toHaveCount(0);await expect(host.locator('.draw-pile .pile-count')).toHaveText('0');
    expect(await host.locator('.hand').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    // Draw the same final stock card on a phone held vertically (the board rotates).
    await defender.setViewportSize({width:390,height:844});
    g.players[1].hand=['clubs-6','clubs-10'].map(card);g.players[2].hand=['clubs-7','clubs-11'].map(card);g.players[0].hand=['clubs-8','clubs-12'].map(card);
    g.deck=[card('hearts-14')];g.discard=all.filter(c=>!g.players.some(p=>p.hand.includes(c))&&c.id!=='hearts-14');
    Object.assign(g,{actor:1,attacker:1,refillAttacker:1,defender:2,phase:'attack',table:[],passed:[],limit:2,attackers:[1,0]});g.activity++;
    await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}));
    await defender.locator('[data-card=clubs-6]').click();await defender.locator('[data-action=durak-play-selected]').click();await right.locator('[data-card=clubs-7]').click();await right.locator('[data-action=durak-play-selected]').click();
    await defender.locator('[data-action=pass]').click();await host.locator('[data-action=pass]').click();
    await expect(defender.locator('.flying-card[data-draw-card=hearts-14]')).toBeVisible();
    await expect(defender.locator('.hand [data-card=hearts-14]')).toBeVisible();
    await expect(defender.locator('.flying-card')).toHaveCount(0);
    expect(await defender.locator('.hand').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);

  }finally{for(const context of contexts)await context.close();await party.close();}
});
