import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
for(const game of ['Durak','Shithead'])test(`${game} shares host-only deck controls and deals two independent decks to eight players`,async({browser})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${party.http.address().port}`,contexts=[await browser.newContext(),await browser.newContext(),await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true})],host=await contexts[0].newPage(),guest=await contexts[1].newPage(),browse=await contexts[2].newPage();
 try{
  await host.goto(base);await host.getByRole('button',{name:game,exact:true}).click();await host.getByRole('button',{name:'Host game',exact:true}).click();const code=await host.locator('.room-code').innerText();
  await guest.goto(`${base}/?room=${code}`);await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  if(game==='Shithead'){await host.getByRole('button',{name:'Increase decks'}).click();await expect(host.locator('#shithead-starting-hand')).toHaveText('46');await host.getByRole('button',{name:'Decrease starting hand'}).click();await expect(guest.locator('#shithead-starting-hand')).toHaveText('45');await host.getByRole('button',{name:'Decrease decks'}).click();await expect(host.locator('#shithead-starting-hand')).toHaveText('20');}
  for(let n=0;n<6;n++)await host.locator('[data-action=bot]').first().click();
  await expect(host.getByLabel('Number of decks')).toHaveText('1');await expect(host.getByRole('button',{name:'Decrease decks'})).toBeDisabled();await expect(guest.getByRole('button',{name:'Increase decks'})).toBeDisabled();
  await host.getByRole('button',{name:'Increase decks'}).click();await expect(guest.getByLabel('Number of decks')).toHaveText('2');await expect(host.getByRole('button',{name:'Increase decks'})).toBeDisabled();
  expect(await host.evaluate(()=>state.deckSize)).toBe(game==='Durak'?108:104);
  expect(await host.evaluate(()=>request('set-options',{...state.options,decks:3}).then(()=>false,()=>true))).toBe(true);
  expect(await guest.evaluate(()=>request('set-options',{...state.options,decks:1}).then(()=>false,()=>true))).toBe(true);
  if(game==='Shithead'){
   await expect(host.locator('#shithead-starting-hand')).toHaveText('7');await host.getByRole('button',{name:'Decrease starting hand'}).click();await expect(host.locator('#shithead-starting-hand')).toHaveText('6');
  }
  await host.getByRole('button',{name:'Decrease decks'}).click();await expect(guest.getByLabel('Number of decks')).toHaveText('1');if(game==='Shithead')await expect(host.locator('#shithead-starting-hand')).toHaveText('0');
  await host.getByRole('button',{name:'Increase decks'}).click();await expect(guest.getByLabel('Number of decks')).toHaveText('2');
  await host.locator('[data-action=ready]').click();await guest.locator('[data-action=ready]').click();await host.locator('[data-action=start]').click();await expect(host.locator('.hand')).toBeVisible();
  const g=party.rooms.get(code).game,cards=game==='Durak'?[...g.deck,...g.players.flatMap(p=>p.hand)]:[...g.unused,...g.players.flatMap(p=>[...p.hand,...p.faceUp,...p.faceDown])];
  expect(cards).toHaveLength(game==='Durak'?108:104);expect(new Set(cards.map(c=>c.id)).size).toBe(cards.length);expect(cards.some(c=>c.id.endsWith('-deck-2'))).toBe(true);await expect(host.locator('.hand .playing-card')).toHaveCount(game==='Durak'?6:7);
  if(game==='Shithead'){
   await browse.goto(base);await browse.getByRole('button',{name:'Shithead',exact:true}).click();const tile=browse.locator(`.room-tile[data-code="${code}"]`);await expect(tile).toBeVisible();await expect(tile).toHaveCSS('background-color','rgb(73, 50, 85)');expect(await tile.evaluate(e=>getComputedStyle(e).backgroundImage)).toContain('129, 93, 154');await browse.screenshot({path:'test-results/shithead-purple-room.png'});
  }
 }finally{for(const context of contexts)await context.close();await party.close();}
});
