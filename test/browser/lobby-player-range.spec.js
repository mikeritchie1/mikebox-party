import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

for(const scenario of ['the initial state event is missed','browser storage is full']){
 test(`Host game opens the new lobby when ${scenario}`,async({page})=>{
  const party=createPartyServer();
  await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  try{
   await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=love-letter`);
   await expect(page.locator('#connection')).toContainText('LIVE');
   if(scenario==='the initial state event is missed'){
    await page.evaluate(()=>{
     const listener=socket.listeners('state')[0];
     socket.off('state',listener);
     socket.once('state',()=>socket.on('state',listener));
    });
   }else{
    await page.evaluate(()=>{
     Storage.prototype.setItem=()=>{throw new DOMException('Storage is full','QuotaExceededError');};
    });
   }
   await page.getByRole('button',{name:'Host game',exact:true}).click();
   await expect(page.locator('.room-code')).toBeVisible();
   const code=await page.locator('.room-code').innerText();
   await expect(page).toHaveURL(new RegExp(`[?]room=${code}$`));
   await expect(page.getByRole('button',{name:'Ready',exact:true})).toBeEnabled();
   await page.locator('[data-action=bot]').first().click();
   await expect(page.locator('.seat')).toHaveCount(2);
   expect(party.rooms.size).toBe(1);
  }finally{await page.goto('about:blank');await party.close();}
 });
}

test('all game lobbies show one supported player range beneath the title without filled-slot counts',async({browser})=>{
 const party=createPartyServer();await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${party.http.address().port}`;
 try{
  for(const [game,maximum]of [['durak',8],['shithead',8],['drawing',8],['pandemic',4],['love-letter',4]]){
   const context=await browser.newContext(),p=await context.newPage();
   try{
    await p.goto(`${base}/?game=${game}`);await p.getByRole('button',{name:'Host game',exact:true}).click();await expect(p.locator('.lobby-player-range')).toHaveText(`2–${maximum} players`);await expect(p.locator('.seats-heading,.minimum-players,.ll-lobby-note')).toHaveCount(0);await expect(p.locator('.empty-seat-slot')).toHaveCount(maximum-1);
    await expect(p.locator('.seat .avatar > i')).toHaveCount(0);
    for(const viewport of [{width:1440,height:900},{width:844,height:390},{width:390,height:844}]){await p.setViewportSize(viewport);await expect(p.locator('.lobby-player-range')).toBeVisible();const location=await p.locator('.lobby-player-range').evaluate(e=>{const r=e.getBoundingClientRect(),title=e.parentElement.querySelector('h1').getBoundingClientRect();return {below:r.top>=title.bottom,left:r.left,right:r.right,viewport:innerWidth};});expect(location.below).toBe(true);expect(location.left).toBeGreaterThanOrEqual(0);expect(location.right).toBeLessThanOrEqual(location.viewport);}
   }finally{await context.close();}
  }
 }finally{await party.close();}
});
