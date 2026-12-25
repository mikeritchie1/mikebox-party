import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
const card=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
async function host(p,base){
  await p.goto(base);await p.getByRole('button',{name:'Durak',exact:true}).click();await p.getByRole('button',{name:'Host game',exact:true}).click();
  await p.locator('[data-action=bot]').first().click();await p.locator('[data-action=ready]').click();await p.locator('[data-action=start]').click();await expect(p.locator('.hand .playing-card:visible')).toHaveCount(6);
}
const publish=async p=>{await p.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}));await p.evaluate(()=>Promise.all(document.querySelector('.hand').getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{}))));};
async function point(p,id){return p.locator(`.hand [data-card="${id}"]`).evaluate(e=>{const r=e.getBoundingClientRect(),next=e.nextElementSibling?.getBoundingClientRect(),sideways=document.body.classList.contains('phone-device')&&innerHeight>innerWidth;return {x:sideways?r.left+r.width/2:r.left+Math.min(r.width/2,next?(next.left-r.left)/2:r.width/2),y:sideways?r.top+Math.min(r.height/2,next?(next.top-r.top)/2:r.height/2):r.top+r.height/2,sideways};});}
async function swipe(p,cdp,id){
  const from=await point(p,id);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:from.x,y:from.y,id:1}]});
  await expect(p.locator('.hand-preview')).toHaveAttribute('data-card',id);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from.x+(from.sideways?52:0),y:from.y-(from.sideways?0:52),id:1}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
}

test('hold, browse and swipe selects a legal card before Play in either phone orientation',async({browser})=>{
  const server=createPartyServer({botDelay:60000});await new Promise(r=>server.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.http.address().port}`;
  const context=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),p=await context.newPage();
  try{
    await host(p,base);await p.evaluate(()=>{window.swipeMoves=[];const original=request;request=(event,data)=>{if(event==='move')window.swipeMoves.push(data);return original(event,data);};});
    const room=server.rooms.get(await p.evaluate(()=>state.code)),g=room.game,cdp=await context.newCDPSession(p);
    const reset=async()=>{g.players[0].hand=[card(6),card(8),card(10),card(9,'spades')];Object.assign(g,{actor:0,attacker:0,defender:1,refillAttacker:0,phase:'attack',table:[],passed:[],attackers:[0],taking:false,limit:6});g.activity++;await publish(p);await expect(p.locator('.hand .playing-card')).toHaveCount(4);await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await p.evaluate(()=>window.swipeMoves=[]);};
    for(const size of [{width:844,height:390},{width:390,height:844}]){
      await p.setViewportSize(size);await reset();
      const from=await point(p,'clubs-6'),to=await point(p,'clubs-10');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:from.x,y:from.y,id:1}]});await expect(p.locator('.hand-preview')).toHaveAttribute('data-card','clubs-6');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:to.x,y:to.y,id:1}]});await expect(p.locator('.hand-preview')).toHaveAttribute('data-card','clubs-10');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:to.x+(to.sideways?52:0),y:to.y-(to.sideways?0:52),id:1}]});
      await expect(p.locator('[data-action=durak-play-selected]')).toBeVisible();await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      expect(await p.evaluate(()=>window.swipeMoves.length)).toBe(0);await p.locator('[data-action=durak-play-selected]').click();
      expect(g.table[0].attack.id).toBe('clubs-10');await expect(p.locator('.hand .playing-card')).toHaveCount(3);expect(await p.evaluate(()=>window.swipeMoves.length)).toBe(1);
    }
    await p.setViewportSize({width:844,height:390});await reset();Object.assign(g,{actor:0,attacker:1,defender:0,phase:'defend',trump:'hearts',table:[{attack:card(10,'spades'),defense:null}],attackers:[1]});g.activity++;await publish(p);
    await swipe(p,cdp,'clubs-6');expect(g.table[0].defense).toBe(null);expect(await p.evaluate(()=>window.swipeMoves.length)).toBe(0);
    g.players[0].hand=[card(6,'hearts'),card(8)];g.table=[{attack:card(6),defense:null}];g.activity++;await publish(p);
    await swipe(p,cdp,'hearts-6');await p.locator('[data-action=durak-play-selected]').click();await expect(p.getByRole('button',{name:'Defend',exact:true})).toBeVisible();await p.getByRole('button',{name:'Pass on',exact:true}).click();expect(g.defender).toBe(1);
  }finally{await context.close();await server.close();}
});

test('status text stays between table cards and the private-hand timer across screen sizes',async({browser})=>{
  const server=createPartyServer({botDelay:60000});await new Promise(r=>server.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.http.address().port}`,contexts=[];
  try{
    for(const mobile of [false,true]){
      const context=await browser.newContext({viewport:mobile?{width:844,height:390}:{width:1280,height:720},isMobile:mobile,hasTouch:mobile});contexts.push(context);const p=await context.newPage();await host(p,base);
      const g=server.rooms.get(await p.evaluate(()=>state.code)).game;g.players[0].hand=[card(12),card(13),card(14)];
      Object.assign(g,{actor:0,attacker:1,defender:0,phase:'defend',trump:'diamonds',attackers:[1],table:Array.from({length:6},(_,i)=>({attack:card(6+i),defense:i<5?card(7+i,'diamonds'):null})),limit:6});g.activity++;await publish(p);
      for(const size of mobile?[{width:844,height:390},{width:568,height:320},{width:390,height:844}]:[{width:1280,height:720},{width:1440,height:900}]){
        await p.setViewportSize(size);
        await expect.poll(()=>p.evaluate(()=>{
          const s=cardRect(document.querySelector('.game-status')),t=cardRect(document.querySelector('.own-timer')),cards=[...document.querySelectorAll('.battlefield .table-card')].map(cardRect);
          return {above:Math.max(...cards.map(r=>r.y+r.h))<=s.y-3,below:s.y+s.h<=t.y-3};
        })).toEqual({above:true,below:true});
      }
    }
  }finally{for(const c of contexts)await c.close();await server.close();}
});
