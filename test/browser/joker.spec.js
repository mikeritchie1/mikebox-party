import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {createGame} from '../../game.js';
const c=rank=>({id:`clubs-${rank}`,suit:'clubs',rank});
const j=color=>({id:`joker-${color}`,suit:'jokers',rank:color==='red'?16:15});
test('players choose valid transfer targets and a chained joker returns the next lead to its first player',async({browser})=>{
  const party=createPartyServer();await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${party.http.address().port}`;const contexts=[];const pages=[];
  try {
    for(const name of ['Alice','Bob','Carol','Dan']){
      const context=await browser.newContext();contexts.push(context);const page=await context.newPage();pages.push(page);
      if(name==='Alice'){
        await page.goto(base);await expect(page.locator('#connection')).toContainText('LIVE');
        await page.getByRole('button',{name:'Change name',exact:true}).click();await page.locator('#profile-name').fill(name);await page.getByRole('button',{name:'Save'}).click();
        await page.getByRole('button',{name:'Durak',exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();
      }else{
        const code=await pages[0].locator('.room-code').innerText();await page.goto(`${base}/?room=${code}`);
        await page.locator('#join-name').fill(name);await page.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
      }
      await expect(page.getByRole('button',{name:'Ready',exact:true})).toBeVisible();await page.getByRole('button',{name:'Ready',exact:true}).click();
      await expect(page.getByRole('button',{name:'Ready',exact:true})).toHaveAttribute('aria-pressed','true');
    }
    const spectatorContext=await browser.newContext();contexts.push(spectatorContext);const spectator=await spectatorContext.newPage();
    const code=await pages[0].locator('.room-code').innerText();await spectator.goto(`${base}/?watch=${code}`);
    await pages[0].getByRole('button',{name:'Play game'}).click();await expect(pages[1].locator('.hand')).toBeVisible();
    const room=[...party.rooms.values()][0],game=createGame(room.players);room.game=game;
    const hands=[[c(10)],[j('black'),{id:'spades-9',suit:'spades',rank:9}],[j('red'),c(11),c(12)],[c(8),c(9)]];
    game.players.forEach((p,i)=>{p.hand=hands[i];p.out=false;});
    Object.assign(game,{deck:[],trump:'hearts',table:[{attack:c(6),defense:null},{attack:c(7),defense:null}],actor:1,defender:1,attacker:0,refillAttacker:0,phase:'defend',limit:2,attackers:[0,2],transfers:[],leadJokers:[],jokerLeader:null});
    await pages[0].evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}));
    const ids=room.players.map(p=>p.id);
    await pages[1].locator('[data-card=joker-black]').click();await pages[1].locator('[data-action=durak-play-selected]').click();
    await expect(pages[1].locator('[data-player-choice]')).toHaveCount(2);
    await expect(pages[0].locator('.choice-player')).toHaveCount(2);
    await expect(spectator.locator('.choice-player')).toHaveCount(2);
    await expect(spectator.locator('[data-player-choice]')).toHaveCount(0);
    await expect(pages[0].locator('[data-player-choice]')).toHaveCount(0);
    await expect(pages[0].locator('.choice-player').first()).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
    await expect(pages[1].locator(`[data-player-choice="${ids[0]}"]`)).toHaveCount(0);
    await pages[1].locator(`[data-player-choice="${ids[2]}"]`).click();
    await expect(pages[0].locator(`.choice-player[data-choice-id="${ids[2]}"]`)).toHaveClass(/chosen/);
    await expect(spectator.locator(`.choice-player[data-choice-id="${ids[2]}"]`)).toHaveClass(/chosen/);
    await expect(pages[0].locator(`.choice-player[data-choice-id="${ids[2]}"] .avatar`)).toHaveCSS('animation-name','choice-bounce');
    await expect(pages[0].locator(`.choice-player[data-choice-id="${ids[3]}"]`)).toHaveCSS('filter','brightness(0.42)');
    expect(room.game.defender).toBe(1);
    await expect(pages[2].locator('.game-status')).toHaveText("You're being attacked");
    await pages[2].locator('[data-card=joker-red]').click();await pages[2].locator('[data-action=durak-play-selected]').click();await expect(pages[2].locator('[data-player-choice]')).toHaveCount(1);
    await pages[2].locator(`[data-player-choice="${ids[3]}"]`).click();
    await pages[3].locator('[data-card=clubs-8]').click();await pages[3].locator('[data-action=durak-play-selected]').click();await pages[3].locator('[data-card=clubs-9]').click();await pages[3].locator('[data-action=durak-play-selected]').click();
    await expect.poll(()=>pages[1].evaluate(()=>state.game.actorId)).toBe(ids[1]);
    await expect(pages[1].locator('.game-status')).toContainText('You can attack');
    expect(room.game.discard.length).toBe(6);
  }finally{for(const c of contexts)await c.close();await party.close();}
});
