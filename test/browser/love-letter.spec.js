import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {CHARACTERS} from '../../games/love-letter.js';
let serial=0;
const card=value=>({id:`ll-browser-${serial++}`,value,name:CHARACTERS.find(c=>c.value===value).name});

test('classic Love Letter uses original cards, shared dimensions, private hands and mobile hand-only targeting',async({browser})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${party.http.address().port}`,contexts=[await browser.newContext({viewport:{width:1440,height:900}}),await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true}),await browser.newContext()];
 const [host,guest,tv]=await Promise.all(contexts.map(c=>c.newPage())),errors=[];
 for(const p of [host,guest,tv])p.on('pageerror',e=>errors.push(e.message));
 try{
  await host.goto(base);await host.getByRole('button',{name:'Love Letter',exact:true}).click();await host.getByRole('button',{name:'Host game',exact:true}).click();
  await expect(host.locator('.ll-lobby-note')).toContainText('16 cards');const code=await host.locator('.room-code').innerText();
  await guest.goto(`${base}/?room=${code}`);await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  await tv.goto(`${base}/?watch=${code}`);
  for(const p of [host,guest])await p.getByRole('button',{name:'Ready',exact:true}).click();await host.getByRole('button',{name:'Play game',exact:true}).click();
  await expect(host.locator('.ll-game')).toBeVisible();await expect(guest.locator('.ll-game')).toBeVisible();
  await expect(tv.locator('.hand')).toHaveCount(0);expect(await tv.evaluate(()=>state.game.hand)).toEqual([]);
  expect(await guest.evaluate(()=>state.game.players.every(p=>!('hand'in p)&&!('revealedHand'in p)))).toBe(true);
  await expect(host.locator('.hand .ll-card-face').first()).toHaveCSS('background-image',/love-letter\/cards.png/);
  const dimensions=await host.locator('.hand .ll-card').first().evaluate(e=>({w:e.offsetWidth,h:e.offsetHeight,shared:parseFloat(getComputedStyle(document.body).getPropertyValue('--hand-card-w'))}));expect(Math.abs(dimensions.h/dimensions.w-1.43)).toBeLessThan(.03);
  const room=party.rooms.get(code),g=room.game;const publish=async()=>{g.activity++;await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));};
  g.actor=1;g.players[0].hand=[card(6)];g.players[1].hand=[card(2),card(8)];g.setAside=[];g.deck=[card(4),card(3),card(1)];await publish();
  await guest.getByRole('button',{name:'Hand only',exact:true}).click();await expect(guest.locator('.game-table')).toBeHidden();await expect(guest.locator('.hand')).toBeVisible();
  await guest.locator('.hand .ll-card[aria-label="Play Priest (2)"]').click();
  // A single valid target resolves directly; the information remains private.
  await expect(guest.locator('.ll-private')).toContainText('King (6)');await expect(host.locator('.ll-private')).toHaveCount(0);await expect(tv.locator('.ll-private')).toHaveCount(0);
  await guest.getByRole('button',{name:'Show table',exact:true}).click();await expect(guest.locator('.game-table')).toBeVisible();
  g.actor=1;g.players[1].hand=[card(1),card(8)];g.players[0].hand=[card(6)];await publish();
  await guest.getByRole('button',{name:'Hand only',exact:true}).click();await guest.locator('.hand [aria-label="Play Guard (1)"]').click();
  await expect(guest.locator('.ll-choices')).toBeVisible();await guest.locator('[data-ll-target]').click();await expect(guest.locator('[data-ll-guess]')).toHaveCount(7);
  await guest.locator('[data-ll-guess="6"]').click();await expect(host.getByRole('button',{name:'Next round',exact:true})).toBeVisible();expect(g.roundWinners).toEqual([room.players[1].id]);
  await host.getByRole('button',{name:'Next round',exact:true}).click();await expect.poll(()=>g.round).toBe(2);expect(g.players[g.actor].id).toBe(room.players[1].id);
  await guest.setViewportSize({width:390,height:844});await expect(guest.locator('.hand')).toBeVisible();expect(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await guest.screenshot({path:'test-results/love-letter-portrait-hand.png'});
  await guest.getByRole('button',{name:'Show table',exact:true}).click();await guest.screenshot({path:'test-results/love-letter-portrait-table.png'});
  await host.getByRole('button',{name:'How to play',exact:true}).click();await expect(host.getByRole('dialog')).toContainText('Classic Tempest edition');await expect(host.locator('.ll-reference .ll-card')).toHaveCount(8);await host.getByRole('button',{name:'Close',exact:true}).click();
  g.phase='finished';g.finished=true;g.winners=[room.players[0].id];g.actor=-1;await publish();await expect(host.locator('.game-result')).toBeVisible();await expect(host.locator('.opponents')).toBeVisible();await expect(guest.locator('.result-actions')).toHaveCount(0);
  await host.getByRole('button',{name:'Restart',exact:true}).click();await expect(host.locator('.game-result')).toHaveCount(0);await expect(host.locator('.ll-game')).toBeVisible();
  await host.getByRole('button',{name:'Leave game',exact:true}).click();await host.getByRole('button',{name:'Return to lobby',exact:true}).click();await expect(host.locator('.ll-lobby-note')).toBeVisible();await expect(guest.locator('.ll-lobby-note')).toBeVisible();expect(errors).toEqual([]);
 }finally{for(const c of contexts)await c.close();await party.close();}
});

test('four-player Love Letter fits the desktop and phone board with the shared card sizes',async({page})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
 try{
  await page.addInitScript(()=>Object.defineProperty(navigator,'userAgent',{get:()=> 'iPhone'}));
  await page.goto(`http://127.0.0.1:${party.http.address().port}`);await page.getByRole('button',{name:'Love Letter',exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();for(let i=0;i<3;i++)await page.locator('[data-action=bot]').first().click();await expect(page.locator('.empty-seat-slot')).toHaveCount(0);
  await page.getByRole('button',{name:'Ready',exact:true}).click();await page.getByRole('button',{name:'Play game',exact:true}).click();await expect(page.locator('.opponent')).toHaveCount(3);
  for(const viewport of [{width:1440,height:900},{width:844,height:390},{width:568,height:320}]){
   await page.setViewportSize(viewport);await expect(page.locator('.ll-game')).toBeVisible();await expect(page.locator('.flying-card')).toHaveCount(0);
   const layout=await page.evaluate(()=>{const page=document.querySelector('.ll-game').getBoundingClientRect(),hand=document.querySelector('.hand').getBoundingClientRect(),table=document.querySelector('.ll-table').getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth,handBottom:hand.bottom,pageBottom:page.bottom,tableBottom:table.bottom,handTop:hand.top};});
   await expect.poll(()=>page.locator('.ll-public-cards').evaluateAll(es=>es.every(e=>{const r=e.getBoundingClientRect(),t=e.parentElement.getBoundingClientRect();return r.top>=t.top-1&&r.bottom<=t.bottom+1;}))).toBe(true);await page.screenshot({path:`test-results/love-letter-${viewport.width}.png`});expect(layout.overflow,JSON.stringify({viewport,layout})).toBe(false);expect(layout.handBottom).toBeLessThanOrEqual(layout.pageBottom+1);expect(layout.tableBottom).toBeLessThanOrEqual(layout.handTop+1);await page.screenshot({path:`test-results/love-letter-${viewport.width}.png`});
  }
  await page.setViewportSize({width:390,height:844});await expect(page.locator('.opponent')).toHaveCount(3);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(page.locator('.ll-game')).toBeVisible();await page.screenshot({path:'test-results/love-letter-four-player-portrait.png'});
 }finally{await page.goto('about:blank');await party.close();}
});
