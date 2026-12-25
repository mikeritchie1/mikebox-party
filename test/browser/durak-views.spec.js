import {test, expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

test('Durak spectators sit around the table while a phone animates its private hand', async ({browser}) => {
  const party = createPartyServer({botDelay: 60000});
  await new Promise(resolve => party.http.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${party.http.address().port}`;
  const mobile = await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
  const desktop = await browser.newContext({viewport:{width:1280,height:720}});
  try {
    await mobile.addInitScript(() => sessionStorage.setItem('mikebox-hand-only','true'));
    const phone = await mobile.newPage(), tv = await desktop.newPage();
    await phone.goto(`${base}/?game=durak`);
    await phone.getByRole('button',{name:'Host game',exact:true}).click();
    for (let slot = 2; slot <= 4; slot++) {
      await phone.getByRole('button',{name:`Add bot to empty slot ${slot}`,exact:true}).click();
    }
    const code = await phone.locator('.room-code').innerText();
    await tv.goto(`${base}/?watch=${code}`);
    const trackDeal=page=>page.evaluate(()=>{
      window.dealCounts=[];
      const observer=new MutationObserver(()=>{
        const hand=app.querySelector('.durak-page .hand');
        const backs=app.querySelector('.durak-page .opponent-count');
        if(!hand&&!backs)return;
        const count=hand?hand.querySelectorAll('.playing-card:not([hidden]):not(.draw-arriving)').length:Number(backs.textContent);
        if(window.dealCounts.at(-1)!==count)window.dealCounts.push(count);
        if(count===6)observer.disconnect();
      });
      observer.observe(app,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','class']});
    });
    await Promise.all([trackDeal(phone),trackDeal(tv)]);
    await phone.getByRole('button',{name:'Ready',exact:true}).click();
    await phone.getByRole('button',{name:'Play game',exact:true}).click();
    await expect(phone.locator('body')).toHaveClass(/hand-only/);
    await expect(phone.locator('.durak-page')).toHaveAttribute('data-opening','waiting');
    await expect(phone.locator('.turn-timer')).toHaveCount(0);
    await expect(phone.locator('.game-status')).toHaveText('Dealing cards…');
    await expect(phone.locator('.hand .playing-card:visible')).toHaveCount(0);
    const dealt = phone.locator('.flying-card[data-draw-card]').first();
    await expect(dealt).toBeAttached();
    await expect(dealt).toHaveClass(/playing-card/);
    await expect(dealt).toHaveAttribute('data-flip','draw');
    await expect(dealt.locator('.flight-flip-side.card-back')).toHaveCount(1);
    const dealtId=await dealt.getAttribute('data-draw-card');
    const reserved=phone.locator(`.hand [data-card="${dealtId}"]`);
    await expect(reserved).toHaveClass(/draw-arriving/);
    const reservedPosition=await reserved.evaluate(node=>cardRect(node));
    const stockFlight=tv.locator('.flying-card[data-flight-kind="deal"]').first();
    await expect(stockFlight).toBeAttached();
    await expect(stockFlight).not.toHaveAttribute('data-flip','draw');
    expect(await stockFlight.evaluate(node=>{
      const deck=document.querySelector('.draw-pile>.card-back'),frames=node.getAnimations()[0].effect.getKeyframes();
      return !!deck&&node.classList.contains('card-back')&&getComputedStyle(node).boxShadow==='none'&&Math.abs(node.offsetWidth-deck.offsetWidth)<=1&&getComputedStyle(node).backgroundColor===getComputedStyle(deck).backgroundColor&&new DOMMatrix(frames.at(-1).transform).a<1;
    })).toBe(true);
    expect(await dealt.evaluate(card => {
      const animation = card.getAnimations()[0];
      const frame = animation.effect.getKeyframes()[0];
      const y = frame.translate ? parseFloat(frame.translate.split(' ')[1]) : new DOMMatrix(frame.transform).m42;
      return parseFloat(card.style.top) + y + card.offsetHeight <= 0;
    })).toBe(true);
    await expect(reserved).not.toHaveClass(/draw-arriving/);
    const landedPosition=await reserved.evaluate(node=>cardRect(node));
    expect(Math.abs(reservedPosition.x-landedPosition.x)).toBeLessThan(1);
    await expect(tv.locator('.opponents:not(.opponents-bottom) .opponent')).toHaveCount(2);
    await expect(tv.locator('.opponents-bottom .opponent')).toHaveCount(2);
    await expect(tv.locator('.hand')).toHaveCount(0);
    for (const viewport of [{width:720,height:380},{width:1280,height:720}]) {
      await tv.setViewportSize(viewport);
      await tv.getByRole('button',{name:'Hide top bar',exact:true}).click();
      await expect.poll(()=>tv.locator('.durak-page').evaluate(element => {
        const [top,bottom] = [...element.querySelectorAll('.opponents')];
        const topRow = top.getBoundingClientRect(), bottomRow = bottom.getBoundingClientRect();
        const avatars = [top,bottom].map(row => [...row.querySelectorAll('.avatar')].map(a=>a.getBoundingClientRect()));
        const field = element.querySelector('.battlefield').getBoundingClientRect();
        const cards = [...bottom.querySelectorAll('.opponent-cards')].map(c=>c.getBoundingClientRect());
        const topInset=avatars[0][0].top, bottomInset=innerHeight-avatars[1][0].bottom;
        return avatars[0][0].left < avatars[0][1].left && avatars[1][0].left > avatars[1][1].left
          && field.top>=topRow.bottom-1 && field.bottom<=bottomRow.top+1
          && avatars[1].every(a=>a.top>=bottomRow.top&&a.bottom<=bottomRow.bottom)
          && cards.every((c,i)=>c.top>=bottomRow.top&&c.bottom<=avatars[1][i].top)
          && topInset>=14&&bottomInset>=14&&Math.abs(topInset-bottomInset)<1
          && Math.abs(avatars[0][0].left-avatars[1][1].left)<1;
      })).toBe(true);
      await tv.getByRole('button',{name:'Show top bar',exact:true}).click();
    }
    await expect(phone.locator('.flying-card')).toHaveCount(0);
    for(const page of [phone,tv]){
      await expect.poll(()=>page.evaluate(()=>window.dealCounts)).toEqual([0,1,2,3,4,5,6]);
    }

    const game = party.rooms.get(code).game;
    const card = (suit, rank) => ({id:`${suit}-${rank}`,suit,rank});
    game.players[0].hand = Array.from({length:24},(_,i)=>card(i<12?'diamonds':'hearts',i%12+2));
    Object.assign(game,{actor:0,attacker:0,defender:1,attackers:[0],phase:'attack',taking:true,
      table:[{attack:card('clubs',6),defense:null}],passed:[],limit:6});
    game.activity++;
    await phone.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
    for (const viewport of [{width:568,height:320},{width:390,height:844}]) {
      await phone.setViewportSize(viewport);
      await expect.poll(()=>phone.evaluate(()=>{
        const cards=[...document.querySelectorAll('.hand .playing-card')].map(cardRect);
        const rail=cardRect(document.querySelector('.game-actions'));
        const left=Math.min(...cards.map(c=>c.x)),right=Math.max(...cards.map(c=>c.x+c.w));
        return left>=0&&right<rail.x&&Math.abs((left+right)/2-rail.x/2)<9;
      })).toBe(true);
    }
    await phone.setViewportSize({width:844,height:390});
    await expect(tv.locator('.battlefield [data-visible-card="clubs-6"]')).toBeVisible();
    expect(await tv.evaluate(()=>{
      const pair=app.querySelector('.battlefield .card-pair'),target=pair.querySelector('.table-card').cloneNode(true);
      target.classList.add('cover-card');target.removeAttribute('data-visible-card');pair.append(target);
      const end=cardRect(target),flight=flyTableCard({id:'test',suit:'clubs',rank:7},{...end,x:end.x-100},end,'play',0,target,card,600,'reveal');
      flight.animation.finish();const landed=cardRect(flight.node),same=['x','y','w','h'].every(key=>Math.abs(landed[key]-end[key])<1);
      flight.animation.cancel();target.remove();return same;
    })).toBe(true);

    await phone.evaluate(()=>document.querySelector('[data-card="diamonds-6"]').click());
    expect(await phone.locator('.turn-actions').evaluate(node=>[...node.children].at(-1).dataset.action)).toBe('durak-play-selected');
    await phone.locator('[data-action=durak-play-selected]').click();
    await expect(phone.locator('.flying-card[data-flight-kind="play"]')).toBeAttached();
    expect(await phone.locator('.flying-card[data-flight-kind="play"]').evaluate(card=>
      parseFloat(card.style.top)+card.offsetHeight<0)).toBe(true);
    await expect(tv.locator('.flying-card[data-flight-kind="play"]')).toBeAttached();
    await expect(tv.locator('.flying-card[data-flight-kind="play"]')).toHaveAttribute('data-flip','reveal');
    await expect(tv.locator('.flying-card[data-flight-kind="play"] .flight-flip-side.card-back')).toHaveCount(1);
    expect(await tv.locator('.flying-card[data-flight-kind="play"]').evaluate(node=>{
      const [motion,flip]=node.getAnimations(),frames=motion.effect.getKeyframes();
      const dx=parseFloat(frames[0].translate),angle=flip.effect.getKeyframes()[1].rotate;
      return frames.at(-1).translate==='0px' && (dx<0?angle==='y 90deg':angle==='y -90deg');
    })).toBe(true);
    expect(await tv.locator('.battlefield [data-visible-card="clubs-6"]').evaluate(card=>
      card.getAnimations().some(animation=>animation.effect.getTiming().duration===660))).toBe(true);

    Object.assign(game,{actor:0,refillAttacker:0,taking:false,phase:'attack',passed:[],
      table:[{attack:card('clubs',6),defense:card('spades',6)}],
      deck:[card('clubs',14),card('spades',14)]});
    game.options.startingHand=24;
    game.activity++;
    await phone.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
    await phone.getByRole('button',{name:'Pass',exact:true}).click();
    await expect(tv.locator('.flying-card[data-flight-kind="discard"]').first()).toHaveClass(/card-back/);
    await expect(tv.locator('.pile-count-overlay')).toHaveCount(2);
    expect(await tv.locator('.pile-count-overlay').first().evaluate(node=>+getComputedStyle(node).zIndex)).toBeGreaterThan(40);
    await expect(tv.locator('.flying-card[data-flight-kind="discard"]').first()).toHaveCSS('box-shadow','none');
    await expect(tv.locator('.flying-card[data-flight-kind="discard"]').first()).toHaveAttribute('data-flip','discard');
    await expect(tv.locator('.flying-card[data-flight-kind="discard"] .flight-flip-side.playing-card').first()).toHaveCount(1);
    await expect(phone.locator('.flying-card[data-draw-card="clubs-14"]')).toBeAttached();
    await expect(phone.locator('.flying-card[data-draw-card="clubs-14"]')).toHaveClass(/playing-card/);
    await expect(phone.locator('.hand .playing-card:visible')).toHaveCount(23);
    await expect.poll(()=>phone.locator('.hand .playing-card').evaluateAll(cards=>cards.some(card=>
      card.getAnimations().some(animation=>animation.id==='card-reflow')))).toBe(true);
    await expect(phone.locator('.hand .playing-card:visible')).toHaveCount(24);

    Object.assign(game,{actor:0,attacker:0,refillAttacker:0,defender:1,attackers:[0],taking:true,phase:'attack',passed:[],
      table:[{attack:card('clubs',6),defense:card('spades',6)},{attack:card('clubs',7),defense:null}],deck:[]});
    game.players[1].hand=[card('spades',8),card('spades',9)];
    game.activity++;
    const [hostId,defenderId]=game.players.map(player=>player.id);
    const defenderCount=tv.locator(`[data-player-id="${defenderId}"] .opponent-count`);
    await phone.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
    await expect(defenderCount).toHaveText('2');
    await tv.evaluate(()=>{
      window.passCues=0;
      const play=playReadySound;
      playReadySound=()=>{window.passCues++;return play();};
    });
    await phone.getByRole('button',{name:'Done',exact:true}).click();
    await expect(tv.locator(`[data-player-id="${hostId}"] .passed-badge`)).toBeVisible();
    await expect.poll(()=>tv.evaluate(()=>window.passCues)).toBe(1);
    await expect(tv.locator('.battlefield .card-pair')).toHaveCount(2);
    await expect(tv.locator('.flying-card[data-flight-kind="collect"]')).toHaveCount(0);
    const pickup=tv.locator('.flying-card[data-flight-kind="collect"]').first();
    await expect(pickup).toHaveClass(/card-back/);
    expect(await pickup.evaluate(node=>{const source=node.getAnimations()[0].effect.getKeyframes()[0];return Math.abs(parseFloat(node.style.width)-parseFloat(source.transform.match(/scale\(([^,]+)/)?.[1]||1)*parseFloat(node.style.width))<1;})).toBe(true);
    await expect(pickup).toHaveAttribute('data-flip','collect');
    await expect(pickup.locator('.flight-flip-side.playing-card')).toHaveCount(1);
    await expect(defenderCount).toHaveText('2');
    await expect(defenderCount).toHaveText('5');

    await tv.getByRole('button',{name:'Hide top bar',exact:true}).click();
    game.winners=[game.players[0].id,game.players[2].id];
    await phone.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
    await expect(tv.locator('.finish-crown')).toHaveCount(2);
    await expect.poll(()=>tv.locator('.finish-crown').evaluateAll(crowns=>crowns.every(crown=>{
      const badge=crown.getBoundingClientRect(),row=crown.closest('.opponents').getBoundingClientRect();
      return badge.top>=row.top+4&&badge.bottom<=row.bottom-4&&badge.bottom<=innerHeight-4;
    }))).toBe(true);
  } finally {
    await mobile.close();
    await desktop.close();
    await party.close();
  }
});
