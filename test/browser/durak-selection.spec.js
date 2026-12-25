import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
const card=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});

test('Durak selects matching attacks and plays them together',async({page})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}`);await page.getByRole('button',{name:'Durak',exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();
  await page.locator('[data-action=bot]').first().click();await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();
  const g=party.rooms.get(await page.evaluate(()=>state.code)).game;
  g.players[0].hand=[card(6),card(6,'diamonds'),card(7)];g.players[1].hand=[card(8),card(9),card(10)];
  Object.assign(g,{actor:0,attacker:0,defender:1,refillAttacker:0,phase:'attack',table:[],passed:[],attackers:[0],taking:false,limit:3});g.activity++;
  await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(page.locator('.hand [data-card="clubs-6"]')).toBeVisible();
  await expect(page.locator('.hand .trump-dot')).toHaveCount(0);
  await expect(page.locator('.hand [data-card="clubs-6"]')).toHaveCSS('box-shadow',/240, 125, 114/);
  await page.locator('.hand [data-card="clubs-6"]').click({position:{x:8,y:8}});
  await expect(page.locator('.hand [data-card="clubs-6"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.hand [data-card="clubs-6"]')).toHaveCSS('outline-color','rgb(240, 125, 114)');
  await expect(page.locator('.hand [data-card="clubs-7"]')).toBeDisabled();
  await page.locator('.hand [data-card="diamonds-6"]').click({position:{x:8,y:8}});
  expect(g.table).toHaveLength(0);await page.locator('[data-action=durak-play-selected]').click();
  await expect.poll(()=>g.table.length).toBe(2);expect(g.table.map(pair=>pair.attack.id)).toEqual(['clubs-6','diamonds-6']);
  g.actor=0;g.defender=0;g.attacker=1;g.players[0].hand=[card(7,'hearts'),card(7)];g.table=[{attack:card(6,'spades'),defense:null}];g.trump='hearts';g.phase='defend';g.activity++;
  g.deck=[g.trumpCard];await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(page.locator('.hand [data-card="hearts-7"]')).toHaveCSS('box-shadow',/121, 216, 152/);
  await expect(page.locator('.hand [data-card="clubs-7"]')).toBeDisabled();
  await expect(page.locator('.draw-pile.last-trump .trump-under')).toHaveAttribute('aria-label','1 card in deck');
  await expect(page.locator('.draw-pile.last-trump .pile-count')).toHaveCount(0);
  await expect(page.locator('.durak-page .pile-caption').first()).toHaveCSS('font-style','italic');
 }finally{await page.goto('about:blank');await party.close();}
});
