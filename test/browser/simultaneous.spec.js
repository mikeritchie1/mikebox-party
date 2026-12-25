import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {createGame,makeDeck} from '../../game.js';

test('neighbors add together, crowded cards fit, and lobby controls stay fixed',async({browser})=>{
  const party=createPartyServer();await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${party.http.address().port}`,contexts=[],pages=[];
  try{
    for(const [i,name] of ['Left','Defender','Right'].entries()){
      const context=await browser.newContext(i===1?{viewport:{width:844,height:390},isMobile:true,hasTouch:true}:{});contexts.push(context);
      const page=await context.newPage();pages.push(page);
      if(!i){await page.goto(base);await expect(page.locator('#connection')).toContainText('LIVE');await page.getByRole('button',{name:'Durak',exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();}
      else{const code=await pages[0].locator('.room-code').innerText();await page.goto(`${base}/?room=${code}`);await page.locator('#join-name').fill(name);await page.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();}
      const ready=page.getByRole('button',{name:'Ready',exact:true}),role=page.locator('[data-action=toggle-role]');
      const readyBox=await ready.boundingBox();await ready.click();await expect(ready).toHaveAttribute('aria-pressed','true');expect(await ready.boundingBox()).toEqual(readyBox);
      await ready.click();await expect(ready).toHaveAttribute('aria-pressed','false');expect(await ready.boundingBox()).toEqual(readyBox);
      const roleBox=await role.boundingBox();await role.click();await expect(role).toHaveText('Spectating');expect(await role.boundingBox()).toEqual(roleBox);
      await role.click();await expect(role).toHaveText('Playing');expect(await role.boundingBox()).toEqual(roleBox);
      await ready.click();await expect(ready).toHaveAttribute('aria-pressed','true');
    }
    const [left,defender,right]=pages;await left.getByRole('button',{name:'Play game',exact:true}).click();await expect(defender.locator('.hand')).toBeVisible();
    const room=[...party.rooms.values()][0],g=createGame(room.players),cards=makeDeck(false,true),c=id=>cards.find(c=>c.id===id);
    room.game=g;const hands=[['clubs-6','diamonds-6','clubs-10'],['clubs-7','diamonds-7','spades-7','hearts-7'],['spades-6','hearts-6','diamonds-10']];
    g.players.forEach((p,i)=>{p.hand=hands[i].map(c);p.out=false;});
    Object.assign(g,{deck:cards.filter(c=>!hands.flat().includes(c.id)),trump:'hearts',trumpCard:c('hearts-14'),attacker:0,refillAttacker:0,defender:1,actor:0,phase:'attack',table:[],attackers:[0,2],passed:[],limit:4});
    const publish=()=>left.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}));
    await publish();await expect(defender.locator('.opponent.is-attacking')).toHaveCount(2);
    await left.locator('[data-card=clubs-6]').click();
    expect(g.table).toHaveLength(0);await left.locator('[data-action=durak-play-selected]').click();
    await expect(left.locator('[data-card=diamonds-6]')).toBeEnabled();await expect(right.locator('[data-card=spades-6]')).toBeEnabled();
    await Promise.all([left.locator('[data-card=diamonds-6]').click(),right.locator('[data-card=spades-6]').click()]);
    await left.locator('[data-action=durak-play-selected]').click();await right.locator('[data-card=spades-6]').click();await right.locator('[data-card=hearts-6]').click();await right.locator('[data-action=durak-play-selected]').click();await expect(defender.locator('.card-pair')).toHaveCount(4);
    const controls=await defender.locator('.game-actions .rail-button').evaluateAll(bs=>bs.map(b=>({w:b.offsetWidth,h:b.offsetHeight})));
    expect(controls).toHaveLength(3);expect(controls.every(r=>r.w===controls[0].w&&r.h===controls[0].h)).toBe(true);
    for(const id of ['spades-7','hearts-7','clubs-7','diamonds-7']){await defender.locator(`[data-card=${id}]`).click();await defender.locator('[data-action=durak-play-selected]').click();}
    await expect.poll(()=>g.discard.length).toBe(8);
    const ordinary=makeDeck(false,false),jokers=cards.filter(c=>c.suit==='jokers');
    g.players[0].hand=ordinary.slice(0,16);g.players[1].hand=ordinary.slice(16,19);g.players[2].hand=ordinary.slice(19,22);
    Object.assign(g,{deck:ordinary.slice(32),discard:[],trump:'spades',trumpCard:ordinary.at(-1),attacker:0,refillAttacker:0,defender:1,actor:1,phase:'defend',table:[{attack:ordinary[22],defense:ordinary[28]}],transfers:[],passed:[],limit:6,attackers:[0,2]});
    await publish();const widths=[];for(const page of pages)widths.push(await page.locator('.battlefield .table-card').first().evaluate(e=>e.offsetWidth));
    g.table=ordinary.slice(22,28).map((attack,i)=>({attack,defense:i<4?ordinary[28+i]:null}));g.transfers=jokers.map(card=>({card,fromId:room.players[0].id,toId:room.players[1].id}));
    await publish();
    for(const [i,page] of pages.entries()){
      await expect(page.locator('.card-pair')).toHaveCount(6);
      const sizes=await page.locator('.battlefield .table-card').evaluateAll(cs=>cs.map(c=>({w:c.offsetWidth,h:c.offsetHeight})));
      expect(sizes.every(c=>c.w<=widths[i]&&c.w===sizes[0].w&&c.h===sizes[0].h)).toBe(true);
      expect(await page.locator('.hand').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
      expect(await page.locator('.hand .playing-card:not([hidden])').evaluateAll(cs=>cs.every(c=>c.offsetWidth===cs[0].offsetWidth))).toBe(true);
      const fit=await page.locator('.battlefield').evaluate(e=>{const r=e.getBoundingClientRect();return [...e.children].every(c=>{const b=c.getBoundingClientRect();return b.left>=r.left&&b.right<=r.right+1})});expect(fit).toBe(true);
      expect(await page.evaluate(()=>{const d=document.querySelector('.discard-pile').getBoundingClientRect(),s=document.querySelector('.trump-label').getBoundingClientRect(),p=document.querySelector('.draw-pile').getBoundingClientRect();return s.left>=0&&d.bottom<s.top&&s.bottom<=p.top})).toBe(true);
    }
    await left.screenshot({path:'test-results/crowded-table-desktop.png'});
    [g.players[0].hand,g.players[1].hand]=[g.players[1].hand,g.players[0].hand];await publish();
    await expect(defender.locator('.hand .playing-card')).toHaveCount(16);
    expect(await defender.locator('.hand').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await defender.screenshot({path:'test-results/crowded-table-phone.png'});
    await defender.setViewportSize({width:390,height:844});
    expect(await defender.locator('.hand').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await defender.screenshot({path:'test-results/crowded-table-portrait.png'});
    await left.setViewportSize({width:1000,height:650});await expect.poll(()=>left.locator('.hand').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  }finally{for(const context of contexts)await context.close();await party.close();}
});
