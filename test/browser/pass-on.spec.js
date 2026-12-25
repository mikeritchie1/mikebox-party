import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {createGame} from '../../game.js';
const c=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});

test('matching ranks chain left and a matching trump explicitly chooses Defend or Pass on',async({browser})=>{
  test.setTimeout(60000);
  const server=createPartyServer({botDelay:60000});await new Promise(r=>server.http.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.http.address().port}`,contexts=[],pages=[];
  try{
    for(const name of ['Mike','Pixel','Ziggy','Nova']){
      const context=await browser.newContext();contexts.push(context);const p=await context.newPage();pages.push(p);
      if(pages.length===1){await p.goto(base);await p.getByRole('button',{name:'Durak',exact:true}).click();await p.getByRole('button',{name:'Host game',exact:true}).click();}
      else{const code=await pages[0].locator('.room-code').innerText();await p.goto(`${base}/?room=${code}`);await p.locator('#join-name').fill(name);await p.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();}
      await p.getByRole('button',{name:'Ready',exact:true}).click();
    }
    await pages[0].getByRole('button',{name:'Play game',exact:true}).click();await expect(pages[0].locator('.hand')).toBeVisible();
    const room=[...server.rooms.values()][0];
    async function reset(){
      const g=createGame(room.players);room.game=g;
      const hands=[[c(6),c(10)],[c(6,'hearts'),c(8)],[c(6,'diamonds'),c(11),c(12)],[c(7),c(8,'hearts'),c(10,'hearts'),c(13)]];
      g.players.forEach((p,i)=>{p.hand=hands[i];p.out=false;});
      Object.assign(g,{deck:[],trump:'hearts',attacker:0,refillAttacker:0,defender:1,actor:0,phase:'attack',table:[],attackers:[0,2],passed:[],limit:2});
      await pages[0].evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}));
      await pages[0].locator('[data-card=clubs-6]').click();await pages[0].locator('[data-action=durak-play-selected]').click();return g;
    }
    let g=await reset();await pages[1].locator('.hand [data-card=hearts-6]').click();await pages[1].locator('[data-action=durak-play-selected]').click();
    await expect(pages[1].getByRole('dialog')).toBeVisible();await expect(pages[1].getByRole('button',{name:'Defend',exact:true})).toBeVisible();
    await pages[1].getByRole('button',{name:'Pass on',exact:true}).click();
    expect(g.defender).toBe(2);expect(g.table.length).toBe(2);expect(g.table.every(p=>!p.defense)).toBe(true);
    await expect(pages[2].locator('.game-status')).toHaveText("You're being attacked");
    await pages[2].locator('[data-card=diamonds-6]').click();await pages[2].locator('[data-action=durak-play-selected]').click();
    expect(g.defender).toBe(3);expect(g.table.length).toBe(3);expect(g.refillAttacker).toBe(0);
    for(const p of pages)await expect.poll(()=>p.evaluate(()=>state.game.defenderId)).toBe(room.players[3].id);
    g=await reset();await pages[1].locator('.hand [data-card=hearts-6]').click();await pages[1].locator('[data-action=durak-play-selected]').click();await pages[1].getByRole('button',{name:'Defend',exact:true}).click();
    expect(g.defender).toBe(1);expect(g.table.length).toBe(1);expect(g.table[0].defense.id).toBe('hearts-6');
    await expect(pages[1].getByRole('dialog')).not.toBeVisible();
  }finally{for(const c of contexts)await c.close();await server.close();}
});
