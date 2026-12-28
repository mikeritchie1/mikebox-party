import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {createGame,COLORS,DATA,infectCity} from '../../games/pandemic.js';

async function setup(browser,{checkDeal=false,sharedHands=false,scale=1,trackSetup=false,bots=0,phoneBoard=false}={}){
  const server=createPartyServer({botDelay:60000,timerScale:scale});await new Promise(r=>server.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.http.address().port}`;
  const contexts=[await browser.newContext({viewport:{width:1440,height:900}}),await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),await browser.newContext()];
  if(!phoneBoard)await contexts[1].addInitScript(()=>sessionStorage.setItem('mikebox-pandemic-board','false'));
  const [host,phone,tv]=await Promise.all(contexts.map(c=>c.newPage())),errors=[];for(const p of [host,phone,tv])p.on('pageerror',e=>errors.push(e.message));
  await host.goto(base);await host.getByRole('button',{name:'Pandemic',exact:true}).click();await host.getByRole('button',{name:'Host game',exact:true}).click();
  await expect(host.locator('.empty-seat-slot')).toHaveCount(3);await expect(host.locator('.lobby-player-range')).toHaveText('2–4 players');
  const code=await host.locator('.room-code').innerText();await phone.goto(`${base}/?room=${code}`);await phone.locator('#join-name').fill('Pixel');await phone.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  await expect(host.locator('#pandemic-shared-hands')).toBeChecked();
  await expect(host.getByLabel('Difficulty',{exact:true})).toHaveText('Easy \u00b7 4 epidemics');
  if(!sharedHands){
    await host.locator('#pandemic-private-hands').check();
    await expect(phone.locator('#pandemic-private-hands')).toBeChecked();
  }
  await host.getByRole('button',{name:'Harder difficulty'}).click();
  await expect(phone.getByLabel('Difficulty',{exact:true})).toHaveText('Medium \u00b7 5 epidemics');
  await expect(phone.locator(sharedHands?'#pandemic-shared-hands':'#pandemic-private-hands')).toBeChecked();
  await expect(phone.getByRole('button',{name:'Harder difficulty'})).toBeDisabled();await tv.goto(`${base}/?watch=${code}`);
  for(let i=0;i<bots;i++)await host.getByRole('button',{name:/Add bot to empty slot/}).first().click();
  if(trackSetup)await tv.evaluate(()=>{
    window.setupSeen=[];window.setupMotions=new Set();window.setupMarkers={};window.infectionSounds=[];
    window.epidemicEntrance=null;
    window.cardSound=kind=>{
      if(document.querySelector('.pandemic-setup-flight[data-motion="infection"]'))window.infectionSounds.push(kind);
    };
    new MutationObserver(()=>{
      const entrance=document.querySelector('[data-setup-step="epidemics"]');
      if(entrance&&!window.epidemicEntrance){
        const frames=selector=>entrance.querySelector(selector).getAnimations()[0]?.effect.getKeyframes();
        const cards=frames('.pandemic-setup-epidemics'),stock=frames('.pandemic-setup-stacks');
        if(cards&&stock)window.epidemicEntrance={cards,stock};
      }
      const banner=document.querySelector('.pandemic-checklist[aria-label="Setup checklist"] .pandemic-checklist-detail');
      if(banner){
        const title=banner.querySelector('strong').textContent;
        if(!(title in window.setupMarkers)){
          window.setupMarkers[title]=[...document.querySelectorAll('.outbreak-marker,.infection-marker')].map(marker=>({
            piece:marker.dataset.piece,
            animated:marker.getAnimations().some(animation=>animation.effect.getKeyframes().some(frame=>frame.transform==='scale(1.35)'))
          }));
        }
        if(window.setupSeen.at(-1)!==banner.textContent.trim())window.setupSeen.push(banner.textContent.trim());
        if(document.querySelector('.pandemic-setup-flight,.pandemic-piece-flight.cube'))window.setupMotions.add(title);
      }
    }).observe(document.querySelector('#app'),{childList:true,subtree:true});
  });
  if(checkDeal)await tv.evaluate(()=>{
    window.dealSounds=0;
    window.cardSound=kind=>{if(kind==='deal')window.dealSounds++;};
    new MutationObserver((_,observer)=>{
      const flights=[...document.querySelectorAll('[data-motion=deal]')];
      if(!flights.length)return;
      window.openingDeal=flights.map(flight=>({
        recipient:flight.dataset.recipient,
        slot:Number(flight.dataset.slot),
        frames:flight.getAnimations()[0].effect.getKeyframes().length,
        delay:flight.getAnimations()[0].effect.getTiming().delay,
        duration:flight.getAnimations()[0].effect.getTiming().duration,
        faceDown:!!flight.querySelector('.pandemic-card-back')
      }));
      observer.disconnect();
    }).observe(document.querySelector('#app'),{childList:true,subtree:true});
  });
  for(const p of [host,phone])await p.getByRole('button',{name:'Ready',exact:true}).click();await host.getByRole('button',{name:'Play game',exact:true}).click();
  if(trackSetup){
    await expect(tv.locator('.pandemic-checklist[aria-label="Setup checklist"] .pandemic-checklist-detail strong')).toHaveText('Set up Pandemic');
    await expect(tv.locator('.map-pawn,.research-station,.city-cubes rect')).toHaveCount(0);
    await expect(host.locator('.pandemic-hand .pandemic-card')).toHaveCount(0);
    await expect(tv.locator('.pandemic-opponent-card')).toHaveCount(0);
    await expect(phone.locator('.pandemic-checklist')).toHaveCount(0);
    await expect.poll(()=>tv.locator('.pandemic-checklist').evaluate(panel=>({
      overflow:panel.scrollHeight-panel.clientHeight,
      clipped:[...panel.querySelectorAll('li span')].filter(label=>label.scrollWidth>label.clientWidth).map(label=>label.textContent),
    }))).toEqual({overflow:0,clipped:[]});
  }
  if(checkDeal){
    const deal=tv.locator('[data-motion=deal]');
    await expect.poll(()=>tv.evaluate(()=>window.openingDeal?.length)).toBe(8);
    const opening=await tv.evaluate(()=>window.openingDeal);
    expect(opening).toHaveLength(8);
    expect(opening.map(card=>card.recipient)).toEqual(Array.from({length:8},(_,i)=>opening[i%2].recipient));
    expect(opening[0].recipient).not.toBe(opening[1].recipient);
    expect(opening.map(card=>card.slot)).toEqual([0,0,1,1,2,2,3,3]);
    expect(opening.every((card,i)=>card.faceDown&&card.frames===2&&Math.abs(card.delay-opening[0].delay-i*card.duration)<1)).toBe(true);
    await expect(tv.locator('.pandemic-opponent-count').first()).toHaveText('4');
    await expect(deal).toHaveCount(0);
    expect(await tv.evaluate(()=>window.dealSounds)).toBe(8);
  }
  await expect(tv.locator('.pandemic-map')).toBeVisible();
  await expect(tv.locator('.pandemic-hand-area')).toHaveCount(0);
  await expect(tv.locator('[data-action="pandemic-view"]')).toHaveCount(0);
  for(const p of phoneBoard?[host]:[host,phone]){
    await expect(p.locator('.pandemic-hand')).toBeVisible();
    await expect(p.locator('.pandemic-map')).toHaveCount(0);
    await expect(p.locator('.pandemic-checklist')).toHaveCount(0);
    await expect(p.getByRole('button',{name:'Show board',exact:true})).toBeVisible();
  }
  if(phoneBoard)await expect(phone.locator('.pandemic-board .pandemic-map')).toBeVisible();
  await phone.screenshot({path:'test-results/pandemic-controller.png'});
  const room=server.rooms.get(code);
  const publish=()=>host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}));
  function fixture(){
    const g=createGame(room.players,undefined,{difficulty:4,openHands:false});room.game=g;
    for(const c of Object.values(g.cubes))for(const color of COLORS)c[color]=0;g.supply=Object.fromEntries(COLORS.map(c=>[c,24]));
    g.actor=0;g.players[0].role='operations-expert';g.players[1].role='researcher';g.players[0].hand=['atlanta','chicago','forecast'];g.players[1].hand=['tokyo','paris'];
    return g;
  }
  return {server,contexts,host,phone,tv,room,publish,fixture,errors,close:async()=>{for(const c of contexts)await c.close();await server.close();}};
}

test('all city cards share the atlas template and locate each city on the map',async({browser})=>{
  const x=await setup(browser);
  const {host,phone,tv,fixture,publish}=x;
  try{
    const game=fixture();
    game.cubes.atlanta={blue:3,yellow:3,black:2,red:0};
    game.cubes.chicago.blue=1;
    game.supply.blue-=4;game.supply.yellow-=3;game.supply.black-=2;
    await publish();
    const map=tv.locator('.pandemic-map');
    const infectedCity=map.getByRole('img',{name:'Chicago, 1 disease cubes'});
    await infectedCity.locator('.city-dot').click({timeout:5000});
    await expect(infectedCity.locator('.city-cubes rect')).toHaveCount(1);
    await expect(infectedCity.locator('.city-cube-count')).toHaveText('1');
    await expect(map.locator('[data-city="atlanta"] .city-cube-count')).toHaveText('8');
    await expect(map.locator('[data-city="london"] .city-cube-count')).toHaveCount(0);
    await expect(tv.locator('.pandemic-inline-panel,.pandemic-card-preview,dialog[open]')).toHaveCount(0);
    await expect(map.locator(':scope > circle,.geo-leader')).toHaveCount(0);
    const wrapRoutes=map.locator('.pandemic-wrap-route');
    await expect(wrapRoutes).toHaveCount(3);
    for(const [left,right] of [['San Francisco','Tokyo'],['San Francisco','Manila'],['Los Angeles','Sydney']]){
      const route=wrapRoutes.filter({has:tv.getByText(`To ${right}`,{exact:true})});
      await expect(route.locator('text')).toHaveText([`To ${right}`,`From ${left}`,`To ${left}`,`From ${right}`]);
    }
    await tv.screenshot({path:'test-results/pandemic-city-map.png'});
    const {positions,collisions,offshore}=await map.locator('.pandemic-city-node').evaluateAll(async nodes=>{
      const world=await (await fetch('/games/pandemic/world.svg')).text();
      const outline=new DOMParser().parseFromString(world,'image/svg+xml').querySelector('path');
      const land=new Path2D(outline.getAttribute('d'));
      const canvas=document.createElement('canvas').getContext('2d');
      const cities=nodes.map(node=>{
        const {e:x,f:y}=node.transform.baseVal.getItem(0).matrix;
        const label=node.querySelector('.pandemic-city-name').getBBox();
        return {id:node.dataset.city,x,y,label:{left:x+label.x,top:y+label.y,right:x+label.x+label.width,bottom:y+label.y+label.height}};
      });
      const collisions=[];
      for(const [index,a] of cities.entries())for(const b of cities.slice(index+1)){
        if(Math.hypot(a.x-b.x,a.y-b.y)<32)collisions.push(`${a.id} and ${b.id} markers`);
        if(a.label.left<b.label.right&&b.label.left<a.label.right&&a.label.top<b.label.bottom&&b.label.top<a.label.bottom){
          collisions.push(`${a.id} and ${b.id} names`);
        }
      }
      for(const a of cities)for(const b of cities){
        const {left,top,right,bottom}=a.label;
        if(Math.hypot(Math.max(left-b.x,0,b.x-right),Math.max(top-b.y,0,b.y-bottom))<12){
          collisions.push(`${a.id} name and ${b.id} marker`);
        }
      }
      const offshore=cities.filter(({x,y})=>!canvas.isPointInPath(land,x,y)).map(city=>city.id);
      return {positions:cities,collisions,offshore};
    });
    expect(collisions).toEqual([]);
    expect(offshore).toEqual([]);
    for(const [id,sizes] of [['atlanta',[6,2]],['chicago',[1]]]){
      const rows=await map.locator(`[data-city="${id}"] .city-cubes rect`).evaluateAll(cubes=>{
        const grouped=new Map();
        for(const cube of cubes){
          const {x,y,width}=cube.getBBox();
          if(!grouped.has(y))grouped.set(y,[]);
          grouped.get(y).push(x+width/2);
        }
        return [...grouped.values()].map(centers=>({size:centers.length,center:(Math.min(...centers)+Math.max(...centers))/2}));
      });
      expect(rows).toEqual(sizes.map(size=>({size,center:0})));
    }
    for(const {id,x,y} of positions){
      const {latitude,longitude}=DATA.atlas.locations[id];
      const pinX=640+longitude*1280/360;
      const pinY=380-800/Math.PI*Math.asinh(Math.tan(latitude*Math.PI/225));
      const displacement=Math.hypot(x-pinX,y-pinY);
      expect(displacement,id).toBeLessThan(30);
      if(id==='sydney')expect(displacement).toBeLessThan(.001);
    }
    game.players[0].role='medic';
    const cities=DATA.cities;
    game.players[0].hand=[...cities.map(city=>city.id),'forecast'];
    await publish();
    const hand=host.locator('.pandemic-hand'),cards=hand.locator('.pandemic-atlas-card');
    await expect(cards).toHaveCount(48);
    await expect(hand.locator('.pandemic-card:not(.pandemic-atlas-card)')).toHaveCount(1);
    const largeHand=await hand.evaluate(hand=>{
      const cards=[...hand.querySelectorAll('.pandemic-card')].map(card=>card.getBoundingClientRect());
      const bounds=hand.getBoundingClientRect();
      return {leftGap:cards[0].left-bounds.left,rightGap:bounds.right-cards.at(-1).right,overlap:cards[0].right-cards[1].left};
    });
    expect(largeHand.leftGap).toBeGreaterThanOrEqual(-1);
    expect(largeHand.rightGap).toBeGreaterThanOrEqual(-1);
    expect(Math.abs(largeHand.leftGap-largeHand.rightGap)).toBeLessThan(2);
    expect(largeHand.overlap).toBeGreaterThan(0);
    await expect.poll(()=>cards.locator('img').evaluateAll(flags=>flags.every(flag=>flag.naturalWidth>0))).toBe(true);
    const markers=await cards.locator('.pandemic-atlas-marker .pandemic-atlas-current').evaluateAll(nodes=>nodes.map(node=>[node.getAttribute('cx'),node.getAttribute('cy')].join(',')));
    expect(new Set(markers).size).toBe(cities.length);
    const london=hand.getByRole('button',{name:'London card',exact:true});
    await expect(london.locator('.pandemic-atlas-flag')).toHaveAttribute('src','/games/pandemic/flags/gb.png');
    await expect(london.locator('.pandemic-atlas-stats')).toContainText('68,526,000');
    await expect(london.locator('.pandemic-atlas-stats')).toContainText('283.2');
    game.players[0].hand=['london','madrid','tokyo'];
    await publish();
    await host.screenshot({path:'test-results/pandemic-blue-atlas.png'});
    await london.click();
    await expect(london).toHaveAttribute('aria-pressed','true');
    await expect(london).toHaveCSS('transform','matrix(1, 0, 0, 1, 0, -12)');
    await expect(host.locator('.pandemic-card-preview')).toBeVisible();
    await expect(host.locator('.pandemic-card-preview button')).toHaveCount(0);
    expect(game.players[0].city).toBe('atlanta');
    await host.locator('.pandemic-actions [data-p-action=play-card]').click();
    await expect(host.locator('.pandemic-map')).toHaveCount(0);
    await expect(host.locator('.pandemic-action-list')).toHaveCount(0);
    await expect(host.locator('.pandemic-actions').getByRole('button',{name:'Share knowledge',exact:true})).toBeDisabled();
    await host.locator('.pandemic-actions').getByRole('button',{name:'Direct flight',exact:true}).click();
    await expect.poll(()=>game.players[0].city).toBe('london');
    await expect(host.locator('.pandemic-card-preview')).toHaveCount(0);
    game.players[0].role='operations-expert';
    game.stations.push('london');
    await publish();
    await hand.getByRole('button',{name:'Madrid card',exact:true}).click();
    await host.locator('.pandemic-actions [data-p-action=play-card]').click();
    await expect(host.locator('.pandemic-card-preview')).toHaveCount(0);
    await expect(host.locator('.pandemic-action-list')).toHaveCount(0);
    await host.getByRole('button',{name:'Show board',exact:true}).click();
    await expect(host.locator('.pandemic-flight-route')).toBeVisible();
    const destination=host.getByRole('button',{name:'Direct flight to Madrid',exact:true});
    await expect(destination).toHaveClass(/pandemic-city-flight/);
    await destination.click();
    await host.getByRole('button',{name:'Hand only',exact:true}).click();
    await expect.poll(()=>game.players[0].city).toBe('madrid');
    expect(game.operationsUsed).toBe(false);
    game.players[0].hand.push('airlift');
    await publish();
    await host.getByRole('button',{name:'Airlift card',exact:true}).click();
    await host.locator('.pandemic-actions [data-p-action=play-card]').click();
    await expect(host.locator('.choice-player')).toHaveCount(2);
    await host.getByRole('button',{name:'Choose yourself'}).click();
    await host.getByRole('textbox',{name:'Filter actions'}).fill('Tokyo');
    await host.locator('.pandemic-action-list').getByRole('button',{name:/Tokyo$/}).click();
    await expect.poll(()=>game.players[0].city).toBe('tokyo');
    await expect(host.locator('.pandemic-map')).toHaveCount(0);
    game.players[0].role='dispatcher';
    await publish();
    await host.getByRole('button',{name:'Game actions',exact:true}).click();
    await host.locator('[data-p-action=action-group][data-type=drive]').click();
    await host.locator(`[data-player-choice="${game.players[1].id}"]`).click();
    await expect(host.locator('.pandemic-action-list').getByRole('button',{name:/→ Chicago$/})).toBeVisible();
    await host.keyboard.press('Escape');
    game.players[1].hand.push('one-quiet-night');
    await publish();
    const quietNight=phone.getByRole('button',{name:'One Quiet Night card',exact:true});
    await expect(quietNight).toBeVisible();
    const bounds=await quietNight.boundingBox();
    const xPos=bounds.x+bounds.width/2,yPos=bounds.y+bounds.height/2;
    const touch=await phone.context().newCDPSession(phone);
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:xPos,y:yPos}]});
    await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:xPos,y:yPos-60}]});
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await touch.detach();
    expect(game.quietNight).toBe(false);
    await quietNight.tap();
    await phone.locator('.pandemic-actions [data-p-action=play-card]').tap();
    await expect.poll(()=>game.quietNight).toBe(true);
    await expect(phone.locator('.pandemic-card-preview')).toHaveCount(0);
    game.players[1].hand.push('government-grant');
    game.stations=['atlanta','london','paris','tokyo','chicago','new-york'];
    await publish();
    await phone.getByRole('button',{name:'Government Grant card',exact:true}).tap();
    await phone.locator('.pandemic-actions [data-p-action=play-card]').tap();
    await expect(phone.getByRole('heading',{name:/Government Grant/})).toBeVisible();
    await phone.getByRole('textbox',{name:'Filter actions'}).fill('Sydney');
    await phone.locator('.pandemic-action-list').getByRole('button',{name:'Sydney',exact:true}).tap();
    await phone.getByRole('heading',{name:'Choose a station to move'}).waitFor();
    await phone.locator('.pandemic-action-list').getByRole('button',{name:/move station from Atlanta/}).tap();
    await expect.poll(()=>game.stations.includes('sydney')).toBe(true);
    expect(game.stations).not.toContain('atlanta');
    expect(x.errors).toEqual([]);
  }finally{await x.close();}
});

test('Pandemic shares its four-seat lobby, role actions, card consent, private hands, turn phases and reactions',async({browser})=>{
  test.setTimeout(60000);const x=await setup(browser,{checkDeal:true});const {host,phone,tv,room,fixture,publish}=x;
  try{
    const g=fixture();g.playerDeck=['madrid','london',...g.playerDeck.filter(id=>!['madrid','london'].includes(id))];await publish();
    await expect(tv.locator('.pandemic-city-node')).toHaveCount(48);await expect(host.locator('.pandemic-own-role')).toContainText('Operations Expert');
    await expect(tv.locator('.pandemic-opponent-card.face-up')).toHaveCount(0);
    expect(await tv.evaluate(()=>state.game.hand.length)).toBe(0);expect(await host.evaluate(()=>state.game.players.find(p=>p.id!==state.selfId).hand)).toBeUndefined();
    await host.getByRole('button',{name:'Game actions',exact:true}).click();await expect(host.locator('.pandemic-reference-card button')).toHaveCount(8);
    await expect(host.locator('#pandemic-actions-panel h2 small')).toHaveText('4 left');
    await host.locator('#pandemic-actions-panel').evaluate(panel=>Promise.all(panel.getAnimations().map(animation=>animation.finished)));
    const referenceLayout=await host.locator('.pandemic-inline-panel').evaluate(panel=>{
      const bounds=panel.getBoundingClientRect(),page=panel.parentElement.getBoundingClientRect();
      return {centered:Math.abs(bounds.left+bounds.width/2-page.left-page.width/2)<2,
        fits:panel.scrollHeight<=panel.clientHeight,ratio:bounds.width/bounds.height};
    });
    expect(referenceLayout.centered).toBe(true);
    expect(referenceLayout.fits).toBe(true);
    expect(referenceLayout.ratio).toBeGreaterThan(2);
    await host.screenshot({path:'test-results/pandemic-actions.png'});
    await host.locator('[data-p-action=action-group][data-type=drive]').click();await expect(host.locator('.pandemic-inline-panel')).toContainText('Drive / ferry');
    await expect(host.getByRole('dialog')).toHaveCount(0);
    await host.locator('.pandemic-action-list').getByRole('button',{name:/Chicago/}).click();
    expect(g.players[0].city).toBe('chicago');expect(g.actionsLeft).toBe(3);
    await expect(host.locator('#pandemic-actions-left')).toHaveText('3 left');
    await expect(tv.locator('.pandemic-checklist [aria-current="step"] > b')).toHaveText('1/4');
    await expect(tv.locator(`.pandemic-piece-flight.pawn[data-target="pawn-${g.players[0].id}"]`)).toHaveCount(1);
    await host.getByRole('button',{name:'Game actions',exact:true}).click();await host.locator('[data-p-action=action-group][data-type=build]').click();await host.locator('.pandemic-action-list [data-p-action=execute]').first().click();expect(g.stations).toContain('chicago');
    const stations=tv.locator('[data-focus-metric="stations"]');
    await expect(stations.locator('.pandemic-focus-before small')).toHaveText('Research stations');
    await expect(stations.locator('.pandemic-focus-before .in-supply')).toHaveCount(5);
    await expect(stations.locator('.pandemic-focus-after .in-supply')).toHaveCount(4);
    await expect(tv.locator('.pandemic-piece-flight.station[data-target="station-chicago"]')).toHaveCount(1);
    await expect(tv.getByRole('img',{name:'4 research stations remaining'}).locator('.in-supply')).toHaveCount(4);
    await host.getByRole('button',{name:'Game actions',exact:true}).click();await host.locator('[data-p-action=action-group][data-type=drive]').click();await host.locator('.pandemic-action-list').getByRole('button',{name:/Atlanta/}).click();
    await host.getByRole('button',{name:'Game actions',exact:true}).click();await host.locator('[data-p-action=action-group][data-type=share]').click();await host.locator('[data-player-choice]').click();
    await host.locator('.pandemic-action-list [data-p-action=execute]').filter({hasText:'Request'}).click();
    await expect(phone.locator('.pandemic-pending')).toBeVisible();await phone.getByRole('button',{name:'Share Tokyo',exact:true}).click();
    expect(g.players[0].hand).toContain('tokyo');expect(g.phase).toBe('draw');
    const actionHistory=tv.getByRole('list',{name:'Actions taken'});
    await expect(actionHistory.locator('li')).toHaveText([
      /travels to Chicago/,/Research station built in Chicago/,/travels to Atlanta/,/shares Tokyo/
    ]);
    await expect(tv.locator('.pandemic-checklist li[data-state="complete"] > b')).toHaveText('4/4');
    await expect(tv.locator('.pandemic-checklist [aria-current="step"]')).toHaveText('Draw cards0/2');
    await tv.evaluate(()=>{
      const observer=new MutationObserver(()=>{
        const draws=[...document.querySelectorAll('[data-motion=private]')];
        if(draws.length!==2)return;
        window.privateDraws=draws.map(draw=>{
          const {delay,duration}=draw.getAnimations()[0].effect.getTiming();
          return {delay,duration};
        });
        observer.disconnect();
      });
      observer.observe(document.querySelector('#app'),{childList:true,subtree:true});
    });
    await expect(host.getByRole('button',{name:/Draw 2 cards|Infect city/})).toHaveCount(0);
    await expect(tv.locator('.pandemic-checklist [aria-current="step"]')).toHaveText('Infect cities0/2');
    await expect(tv.locator('.pandemic-checklist li[data-state="complete"] > b')).toHaveText(['4/4','2/2']);
    await expect(host.locator('.pandemic-hand').getByRole('button',{name:'Madrid card'})).toBeVisible();
    await expect(host.locator('.pandemic-hand').getByRole('button',{name:'London card'})).toBeVisible();
    await expect(host.locator('.pandemic-hand-area.active .pandemic-card').first()).toHaveCSS('outline-style','solid');
    await expect.poll(()=>tv.evaluate(()=>window.privateDraws?.length)).toBe(2);
    const [firstDraw,secondDraw]=await tv.evaluate(()=>window.privateDraws);
    expect(secondDraw.delay).toBeGreaterThanOrEqual(firstDraw.delay+firstDraw.duration);
    await expect.poll(()=>g.actor,{timeout:10000}).toBe(1);
    const lastInfection=DATA.cities.find(city=>city.id===g.infectionDiscard.at(-1)).name;
    await expect(tv.locator('[data-pile=infection-discard] strong')).toHaveText(lastInfection);
    await expect(actionHistory).toHaveCount(0);
    await expect(host.locator('.pandemic-hand-area.active')).toHaveCount(0);
    await expect(phone.locator('.pandemic-hand-area.active .pandemic-card').first()).toHaveCSS('outline-style','solid');
    await host.getByRole('button',{name:'Forecast card',exact:true}).click();
    await host.locator('.pandemic-actions [data-p-action=play-card]').click();
    await expect(host.locator('.pandemic-forecast')).toBeVisible();
    const discardFlight=tv.locator('[data-motion=play][data-discard=player][data-card-id=forecast]');
    await expect(discardFlight).toHaveCount(1);
    await expect(tv.locator('[data-pile=player-discard] strong')).toHaveText('Forecast');await expect(phone.locator('.pandemic-forecast')).toHaveCount(0);
    expect(await phone.evaluate(()=>state.game.forecast.cards)).toBeUndefined();
    await host.locator('[data-p-action=forecast-down]').first().click();await host.getByRole('button',{name:'Confirm order',exact:true}).click();await expect(host.locator('.pandemic-forecast')).toHaveCount(0);
    await expect(phone.locator('.pandemic-map')).toHaveCount(0);
    await expect(phone.getByRole('button',{name:'Zoom map in',exact:true})).toHaveCount(0);
    await phone.getByRole('button',{name:'Reactions',exact:true}).click();await phone.getByRole('button',{name:'smile',exact:true}).click();await expect(tv.locator('.floating-reaction')).toBeVisible();
    await phone.getByRole('button',{name:'Close reactions',exact:true}).click();
    await host.screenshot({path:'test-results/pandemic-desktop.png'});await phone.screenshot({path:'test-results/pandemic-phone.png'});
    await phone.setViewportSize({width:390,height:844});await expect(phone.locator('.pandemic-hand')).toBeVisible();
    expect(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1)).toBe(true);
    await phone.screenshot({path:'test-results/pandemic-portrait.png'});await phone.setViewportSize({width:844,height:390});await expect(phone.locator('.pandemic-hand')).toBeVisible();expect(x.errors).toEqual([]);expect(room.game.turn).toBe(2);
  }finally{await x.close();}
});

async function expectDirectInfectionFlight(page){
  await page.waitForFunction(()=>{
    const flight=document.querySelector('[data-motion="infection"][data-discard="infection"]');
    const frames=flight?.getAnimations()[0]?.effect.getKeyframes();
    if(![2,4].includes(frames?.length))return false;
    if(frames.length===4&&(!flight.querySelector('.pandemic-flight-flip')||frames[1].transform!==frames[2].transform))return false;
    const board=flight.parentElement.getBoundingClientRect();
    return ['infection','infection-discard'].every((pile,index)=>{
      const target=document.querySelector(`[data-pile="${pile}"]`).getBoundingClientRect();
      const transform=new DOMMatrix(frames[index?frames.length-1:0].transform);
      const width=flight.offsetWidth,height=flight.offsetHeight;
      return Math.abs(board.left+transform.e+width/2-target.left-target.width/2)<1&&
        Math.abs(board.top+transform.f+height/2-target.top-target.height/2)<1&&
        Math.abs(transform.a*width-target.width)<1&&Math.abs(transform.d*height-target.height)<1;
    });
  },null,{timeout:10000});
}

test('Pandemic presents setup in order before opening the first turn',async({browser})=>{
  test.setTimeout(60000);
  const {tv,host,room,errors,close}=await setup(browser,{scale:.35,trackSetup:true});
  try{
    await expect(host.locator('.pandemic-map-frame')).toHaveCount(0);
    await expect(host.locator('.pandemic-player-content')).toHaveAttribute('inert','');
    await expectDirectInfectionFlight(tv);
    await expect(tv.locator('.pandemic-checklist[aria-label="Setup checklist"] .pandemic-checklist-detail strong')).toHaveText(/ starts$/,{timeout:30000});
    const reveal=tv.getByRole('region',{name:'Starting player reveal'});
    const comparison=await reveal.locator('.pandemic-starter-seat').evaluateAll(seats=>seats.map(seat=>({
      id:seat.dataset.starterId,winner:seat.dataset.starterWinner,population:seat.querySelector('.pandemic-population')?.textContent,
      moving:seat.querySelector('.pandemic-starter-avatar').getAnimations().length>0
    })));
    expect(comparison).toEqual(room.game.players.map((player,index)=>({
      id:player.id,winner:String(index===room.game.actor),
      population:DATA.cities.find(city=>city.id===room.game.startingCards[index])?.population.toLocaleString('en-US'),
      moving:true
    })));
    await expect(tv.locator('.pandemic-checklist [aria-current="step"]')).toHaveText('First player');
    await expect(tv.locator('.pandemic-checklist li[data-state="complete"]')).toHaveCount(7);
    const setupBox=await tv.locator('.pandemic-checklist').boundingBox();
    await expect(tv.locator('[data-pile="player"] .pile-count')).toHaveText(String(room.game.playerDeck.length));
    await expect(tv.locator('.pandemic-checklist[aria-label="Setup checklist"]')).toHaveCount(0,{timeout:5000});
    const play=tv.getByRole('complementary',{name:'Turn checklist'});
    await expect(play).toContainText('Play phase');
    expect(await play.boundingBox()).toEqual(setupBox);
    const stages=await tv.evaluate(()=>window.setupSeen);
    const entrance=await tv.evaluate(()=>window.epidemicEntrance);
    expect(entrance.cards[0].opacity).toBe('0');
    expect(entrance.cards[0].transform).toMatch(/^translateY\(/);
    expect(entrance.cards.find(frame=>frame.transform==='none').offset)
      .toBeLessThan(entrance.stock.find(frame=>frame.opacity==='1').offset);
    expect(stages[0]).toContain('Set up Pandemic');
    const markers=await tv.evaluate(()=>window.setupMarkers);
    expect(markers['Set up Pandemic']).toEqual([]);
    expect(markers['Set up Atlanta']).toEqual([]);
    expect(markers['Place the outbreak token']).toEqual([{piece:'outbreak',animated:true}]);
    expect(markers['Place the infection rate token']).toEqual([
      {piece:'outbreak',animated:false},{piece:'infection-rate',animated:true}
    ]);
    await expect(tv.locator('.outbreak-marker')).toHaveAttribute('cx','10');
    await expect(tv.locator('.rate-steps > span').first().locator('.infection-marker')).toHaveCount(1);
    const deal=stages.findIndex(text=>text.startsWith('Deal starting hands'));
    expect(deal).toBeGreaterThan(0);
    expect(stages.findIndex(text=>text.startsWith('Place the pawns'))).toBeGreaterThan(deal);
    expect(stages.filter(text=>text.startsWith('Infect ')).map(text=>Number(text.match(/Place (\d)/)[1]))).toEqual([3,3,3,2,2,2,1,1,1]);
    expect(stages.filter(text=>text.startsWith('Draw an infection card'))).toHaveLength(9);
    expect(stages.filter(text=>text.startsWith('Discard the infection card'))).toHaveLength(0);
    expect(stages.findIndex(text=>text.startsWith('5 Epidemic cards'))).toBeGreaterThan(stages.findLastIndex(text=>text.startsWith('Infect ')));
    expect(stages.filter(text=>text.startsWith('Shuffle an Epidemic into pile'))).toHaveLength(5);
    expect(stages.filter(text=>text.startsWith('Stack pile'))).toHaveLength(5);
    const motions=await tv.evaluate(()=>[...window.setupMotions]);
    expect(motions).toContain('Draw an infection card');
    expect(motions.filter(title=>title.startsWith('Infect '))).toHaveLength(9);
    expect(motions.filter(title=>title.startsWith('Stack pile'))).toHaveLength(5);
    expect(await tv.evaluate(()=>window.infectionSounds)).toEqual(Array.from({length:9},()=>['deal','discard']).flat());
    expect(errors).toEqual([]);
  }finally{await close();}
});

test('Pandemic shows shared hands and animates cubes out of and back into the supply',async({browser})=>{
  const {host,phone,tv,fixture,publish,close}=await setup(browser,{sharedHands:true});
  try{
    await expect(tv.locator('.pandemic-opponent-card.face-up')).toHaveCount(8);
    await expect(phone.locator('.pandemic-hand-roster .pandemic-opponent-card.face-up')).toHaveCount(4);
    const game=fixture();
    game.options.openHands=true;
    game.phase='infection';
    game.infectionsRemaining=1;
    game.infectionDiscard=game.infectionDiscard.filter(id=>id!=='atlanta');
    game.infectionDeck=['atlanta',...game.infectionDeck.filter(id=>id!=='atlanta')];
    await publish();
    const seat=phone.locator('.pandemic-hand-seat').first();
    const thumbnail=seat.locator('.pandemic-opponent-card').filter({hasText:'Chicago'});
    await expect(thumbnail.locator('.pandemic-atlas-stats')).toBeVisible();
    const ratio=await thumbnail.evaluate(card=>card.offsetHeight/card.offsetWidth);
    expect(ratio).toBeCloseTo(1.4,1);
    await thumbnail.click();
    await expect(seat.locator('.pandemic-opponent-hand')).toHaveAttribute('aria-pressed','true');
    await expect(phone.locator('.pandemic-hand')).toBeVisible();
    await expect(phone.locator('.pandemic-actions [data-p-action=play-card]')).toHaveCount(0);
    await expect(phone.getByRole('dialog')).toHaveCount(0);
    await expect(phone.locator('.pandemic-expanded-hand .pandemic-card')).toHaveCount(3);
    await phone.keyboard.press('Escape');
    await expectDirectInfectionFlight(tv);
    const motions=await tv.locator('[data-motion=infection],.pandemic-piece-flight.cube').evaluateAll(flights=>flights.map(flight=>{
      const {delay,duration}=flight.getAnimations()[0].effect.getTiming();
      return {delay,end:delay+duration};
    }));
    expect(motions).toHaveLength(2);
    expect(motions[1].delay).toBeGreaterThanOrEqual(motions[0].end);
    const cube=tv.locator('[data-piece="cube-atlanta-blue-0"]');
    await expect(tv.locator('.pandemic-piece-flight.cube[data-target="cube-atlanta-blue-0"]')).toHaveCount(1);
    await expect(cube).toBeHidden();
    const blue=tv.locator('[data-focus-metric="blue"]');
    await expect(blue.locator('.pandemic-focus-before small')).toHaveText('24');
    await expect(blue.locator('.pandemic-focus-after small')).toHaveText('23');
    await expect(blue.locator('.pandemic-focus-after')).toBeVisible();
    const centered=await blue.evaluate(panel=>{
      const box=panel.getBoundingClientRect(),page=panel.parentElement.getBoundingClientRect();
      return Math.abs(box.left+box.width/2-page.left-page.width/2)<2&&box.width>panel.offsetWidth*2;
    });
    expect(centered).toBe(true);
    await tv.screenshot({path:'test-results/pandemic-metric-focus.png'});
    await expect(cube).toBeVisible();
    const cityCount=tv.locator('[data-city="atlanta"] .city-cube-count');
    await expect(cityCount).toHaveText('1');
    await expect(blue).toHaveCount(0);
    await phone.getByRole('button',{name:'Game actions',exact:true}).click();
    await phone.locator('[data-p-action=action-group][data-type=treat]').click();
    await phone.locator('.pandemic-action-list [data-p-action=execute]').first().click();
    await expect(tv.locator('.pandemic-piece-flight.cube[data-target="supply-blue-23"]')).toHaveCount(1);
    await expect(tv.locator('[data-piece="supply-blue-23"].in-supply')).toBeVisible();
    await expect(cube).toHaveCount(0);
    await expect(cityCount).toHaveCount(0);
  }finally{await close();}
});

test('Pandemic keeps enlarged supplies clear of a central destination city',async({browser})=>{
  const {host,tv,fixture,publish,close}=await setup(browser,{scale:.25});
  const clearOfKhartoum=async(metric)=>{
    const focus=tv.locator(`[data-focus-metric="${metric}"]`);
    await expect(focus).toBeAttached();
    expect(await focus.evaluate(panel=>{
      const animation=panel.getAnimations().find(animation=>animation.effect.getKeyframes().length===4);
      const pose=new DOMMatrix(animation.effect.getKeyframes()[1].transform);
      const page=panel.parentElement;
      const board=page.getBoundingClientRect();
      const x=board.left+panel.offsetLeft+panel.offsetWidth/2+pose.e;
      const y=board.top+panel.offsetTop+panel.offsetHeight/2+pose.f;
      const width=panel.offsetWidth*pose.a,height=panel.offsetHeight*pose.d;
      return Math.abs(x-board.left-board.width/2)>8&&
        [...page.querySelectorAll('[data-city="khartoum"] :is(.city-ring,.pandemic-city-name)')].every(node=>{
          const city=node.getBoundingClientRect();
          return x+width/2<city.left-8||x-width/2>city.right+8||y+height/2<city.top-8||y-height/2>city.bottom+8;
        });
    })).toBe(true);
  };
  try{
    let game=fixture();
    game.phase='infection';game.infectionsRemaining=1;game.infectionDeck=['khartoum'];game.infectionDiscard=[];
    await publish();
    await clearOfKhartoum('yellow');
    await expect(tv.locator('[data-focus-metric="yellow"]')).toHaveCount(0);
    game=fixture();game.players[0].city='khartoum';game.players[0].role='operations-expert';
    await publish();
    await host.getByRole('button',{name:'Game actions',exact:true}).click();
    await host.locator('[data-p-action=action-group][data-type=build]').click();
    await host.locator('.pandemic-action-list [data-p-action=execute]').click();
    await clearOfKhartoum('stations');
  }finally{await close();}
});

test('Pandemic fans out stacked public hands and fits both pile pairs on the map',async({browser})=>{
  const {host,phone,tv,fixture,publish,close}=await setup(browser,{sharedHands:true,bots:2});
  try{
    const game=fixture();
    game.options.openHands=true;
    for(const [index,player] of game.players.entries())player.hand=DATA.cities.slice(index*8,index*8+8).map(city=>city.id);
    await publish();
    const seats=tv.locator('.pandemic-opponent');
    await expect(seats).toHaveCount(4);
    for(const seat of await seats.all()){
      await expect(seat.locator('.pandemic-opponent-card')).toHaveCount(8);
      const layout=await seat.evaluate(node=>{
        const mini=node.querySelector('.pandemic-opponent-hand');
        const cards=[...mini.querySelectorAll('.pandemic-opponent-card')].map(card=>card.getBoundingClientRect());
        return {below:mini.getBoundingClientRect().top>node.querySelector('.pandemic-player-info').getBoundingClientRect().bottom,
          rows:new Set(cards.map(card=>card.top)).size,overlap:cards[0].right>cards[1].left};
      });
      expect(layout).toEqual({below:true,rows:1,overlap:true});
    }
    {
      const layout=await tv.locator('.pandemic-page').evaluate(page=>{
        const rect=selector=>page.querySelector(selector).getBoundingClientRect();
        const map=rect('.pandemic-map-frame'),board=page.getBoundingClientRect();
        const infection=rect('[data-pile-pair="infection"]'),player=rect('[data-pile-pair="player"]');
        const right=page.querySelector('.pandemic-side-rail.right');
        const left=page.querySelector('.pandemic-side-rail.left');
        const stacked=rail=>{
          const [first,second]=[...rail.querySelectorAll(':is(.pandemic-opponent,.pandemic-empty-seat)')].map(seat=>seat.getBoundingClientRect());
          return second.top>=first.bottom&&second.top-first.bottom<25;
        };
        const fits=(kind,box)=>{
          const anchor=rect(`[data-pile-anchor="${kind}"]`);
          return box.left>=anchor.left-1&&box.right<=anchor.right+1&&box.top>=anchor.top-1&&box.bottom<=anchor.bottom+1;
        };
        const decks=['infection','player'].map(kind=>rect(`[data-pile="${kind}"]`));
        const discards=['infection','player'].map(kind=>rect(`[data-pile="${kind}-discard"]`));
        const close=(a,b)=>Math.abs(a-b)<1;
        const citiesClear=[...page.querySelectorAll('.pandemic-city-name')].every(label=>{
          const city=label.getBoundingClientRect();
          return [infection,player].every(pile=>pile.left>=city.right||pile.right<=city.left||pile.top>=city.bottom||pile.bottom<=city.top);
        });
        return {infectionReadable:decks[0].width>=24,mapHeight:map.top===board.top&&map.bottom===board.bottom,
          matchingCards:close(decks[0].width,decks[1].height)&&close(decks[0].height,decks[1].width)&&
            close(decks[0].width,decks[0].height*1.4)&&decks.every((deck,i)=>close(deck.width,discards[i].width)&&close(deck.height,discards[i].height)),
          infectionFits:fits('infection',infection),playerFits:fits('player',player),pilesSplit:infection.bottom<player.top,citiesClear,
          belowMetrics:infection.top>=rect('.pandemic-metrics').bottom,
          seatsStacked:stacked(left)&&stacked(right)};
      });
      expect(layout).toEqual({infectionReadable:true,mapHeight:true,matchingCards:true,infectionFits:true,playerFits:true,pilesSplit:true,citiesClear:true,belowMetrics:true,seatsStacked:true});
    }
    await expect(tv.locator('.pandemic-page button')).toHaveCount(0);
    await tv.locator('.pandemic-side-rail.left .pandemic-player-info').first().click();
    await expect(tv.locator('.pandemic-expanded-hand')).toHaveCount(0);
    const roster=phone.getByRole('group',{name:'Shared hands'});
    const sharedHands=roster.locator('[data-p-action=view-hand]');
    await expect(sharedHands).toHaveCount(3);
    const handArea=phone.locator('.pandemic-hand-area');
    expect((await roster.boundingBox()).y).toBeLessThan((await handArea.boundingBox()).y);
    for(const seat of await roster.locator('.pandemic-hand-seat').all()){
      await expect(seat.locator('.avatar')).toBeVisible();
      await expect(seat.locator('strong').first()).not.toBeEmpty();
      await expect(seat.locator('.pandemic-opponent-card')).toHaveCount(8);
      const identity=await seat.locator('.pandemic-hand-identity').boundingBox();
      const miniHand=await seat.locator('.pandemic-opponent-hand').boundingBox();
      const slot=await seat.boundingBox();
      expect(miniHand.x).toBeGreaterThanOrEqual(identity.x+identity.width);
      expect(Math.abs(identity.y+identity.height/2-miniHand.y-miniHand.height/2)).toBeLessThan(3);
      expect(slot.height).toBeLessThan(55);
    }
    await sharedHands.first().press('Enter');
    const expanded=phone.locator('.pandemic-expanded-hand');
    await expect(expanded.locator('.pandemic-card')).toHaveCount(8);
    await expect(expanded).toBeFocused();
    await expect.poll(()=>expanded.evaluate(panel=>panel.getAnimations().every(animation=>animation.playState==='finished'))).toBe(true);
    const mini=await roster.locator('.pandemic-opponent-card').first().boundingBox();
    const enlarged=await expanded.locator('.pandemic-card').first().boundingBox();
    expect(enlarged.width).toBeGreaterThan(mini.width*2);
    expect(await expanded.evaluate(panel=>panel.scrollWidth>panel.clientWidth&&parseFloat(getComputedStyle(panel).gap)>0)).toBe(true);
    const panel=await expanded.boundingBox();
    const touch=await phone.context().newCDPSession(phone);
    const y=Math.round(panel.y+panel.height/2),x=Math.round(panel.x+panel.width*.75);
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    for(const delta of [30,75,130]){
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-delta,y}]});
    }
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect.poll(()=>expanded.evaluate(panel=>panel.scrollLeft)).toBeGreaterThan(0);
    await phone.keyboard.press('Escape');
    await expect(sharedHands.first()).toBeFocused();
    await expect(expanded).toHaveCount(0);
    await expect(phone.locator('.pandemic-hand .pandemic-card')).toHaveCount(8);
    await sharedHands.last().click();
    await expect(expanded.locator('.pandemic-card')).toHaveCount(8);
    expect(await phone.evaluate(()=>{
      document.querySelector('.pandemic-page').click();
      return document.querySelector('.pandemic-expanded-hand')?.getAnimations().some(animation=>animation.id==='table-zoom-return');
    })).toBe(true);
    await expect(expanded).toHaveCount(0);
    await expect(phone.locator('.pandemic-hand .pandemic-card')).toHaveCount(8);
    await phone.screenshot({path:'test-results/pandemic-shared-player.png'});
    game.options.openHands=false;
    await publish();
    await expect(roster).toHaveCount(0);
    await expect(tv.locator('.pandemic-opponent-card')).toHaveCount(32);
    await expect(tv.locator('.pandemic-opponent-card.face-up')).toHaveCount(0);
    await expect(host.getByRole('dialog')).toHaveCount(0);
  }finally{await close();}
});

test('Pandemic exposes epidemic event windows, cure-card selection, shared victory and host-only restart/lobby return',async({browser})=>{
  test.setTimeout(60000);const x=await setup(browser);const {host,phone,tv,fixture,publish,room}=x;
  try{
    let g=fixture();g.players[0].hand=['resilient-population'];g.playerDeck=['epidemic-1','madrid',...g.playerDeck.filter(id=>!['epidemic-1','madrid'].includes(id))];g.infectionDeck=['tokyo','paris','london'];g.infectionDiscard=['chicago'];
    g.cubes.london.blue=3;g.supply.blue-=3;
    await publish();await host.getByRole('button',{name:'Game actions'}).click();await host.getByRole('button',{name:'End actions',exact:true}).click();
    await expect(tv.locator('.pandemic-checklist li[data-state="complete"]')).toHaveText('Take actions0/4');
    const infection=tv.locator('[data-focus-metric="infection"]');
    const outbreaks=tv.locator('[data-focus-metric="outbreak"]');
    await expect(infection.locator('.pandemic-focus-before')).toHaveAttribute('aria-label',/step 1 of 7/);
    await expect(infection.locator('.pandemic-focus-after')).toHaveAttribute('aria-label',/step 2 of 7/);
    await expect(outbreaks.locator('.pandemic-focus-before small')).toHaveText('Outbreaks 0/8');
    await expect(outbreaks.locator('.pandemic-focus-after small')).toHaveText('Outbreaks 1/8');
    await expect(tv.locator('.pandemic-piece-flight.marker[data-target="outbreak"]')).toBeVisible({timeout:10000});
    await expect(tv.locator('.pandemic-piece-flight.marker[data-target="infection-rate"]')).toBeVisible({timeout:10000});
    await expect(infection).toHaveCount(0);
    await expect(host.getByRole('button',{name:'Intensify',exact:true})).toBeVisible();expect(g.infectionDiscard).toContain('london');
    await host.getByRole('button',{name:'Resilient Population card',exact:true}).click();await host.locator('.pandemic-actions [data-p-action=play-card]').click();await host.locator('.pandemic-action-list button').filter({hasText:'London'}).click();
    expect(g.removedInfections).toContain('london');await host.getByRole('button',{name:'Intensify',exact:true}).click();expect(g.infectionDeck).not.toContain('london');
    g=fixture();g.players[0].role='scientist';g.players[0].hand=['atlanta','chicago','montreal','new-york'];g.cures.red=g.cures.yellow=g.cures.black=true;await publish();
    await host.getByRole('button',{name:'Atlanta card',exact:true}).click();
    await host.locator('.pandemic-actions [data-p-action=play-card]').click();
    await host.getByRole('button',{name:'Discover the blue cure'}).click();
    await expect(host.getByRole('checkbox',{name:'Atlanta'})).toBeChecked();
    for(const box of await host.locator('[data-cure-card]').all())await box.check();await host.getByRole('button',{name:'Discover cure',exact:true}).click();
    const cure=tv.locator('[data-focus-metric="blue"]');
    await expect(cure.locator('.pandemic-focus-before .pandemic-focus-caption')).toHaveText('Blue (Uncured)');
    await expect(cure.locator('.pandemic-focus-after .pandemic-focus-caption')).toHaveText('Blue (Eradicated)');
    await expect(cure).toHaveCount(0,{timeout:12000});
    for(const p of [host,phone,tv])await expect(p.locator('.game-result')).toContainText('Humanity wins!');
    expect(await phone.getByRole('button',{name:'Play again',exact:true}).count()).toBe(0);
    await host.getByRole('button',{name:'Play again',exact:true}).click();for(const p of [host,phone,tv])await expect(p.locator('.game-result')).toHaveCount(0);
    g=room.game;g.outbreaks=7;g.players.forEach(p=>p.role='researcher');g.cubes.atlanta.blue=3;g.supply.blue-=3;infectCity(g,'atlanta','blue');await publish();
    for(const p of [host,phone,tv])await expect(p.locator('.game-result')).toContainText('The outbreak wins');
    await host.getByRole('button',{name:'Go to lobby',exact:true}).click();for(const p of [host,phone,tv])await expect(p.locator('.seat')).toHaveCount(2);
    await expect(host.locator('.empty-seat-slot')).toHaveCount(2);expect(x.errors).toEqual([]);
  }finally{await x.close();}
});

test('Pandemic players can switch between their hand and the board without changing the spectator view',async({browser})=>{
  const {host,phone,tv,fixture,publish,errors,close}=await setup(browser,{scale:.25});
  try{
    const game=fixture();
    game.playerDiscard=['airlift'];
    await publish();
    for(const [page,card] of [[host,'atlanta'],[phone,'tokyo']]){
      await expect(page.locator(`.pandemic-hand [data-card-id="${card}"]`)).toBeVisible();
      await page.getByRole('button',{name:'Show board',exact:true}).click();
      await expect(page.locator('.pandemic-board .pandemic-map')).toBeVisible();
      expect(await page.locator('.pandemic-board').evaluate(board=>
        Math.abs(board.getBoundingClientRect().bottom-board.querySelector('.pandemic-map').getBoundingClientRect().bottom)
      )).toBeLessThan(1);
      await expect(page.locator(`.pandemic-board .pandemic-hand [data-card-id="${card}"]`)).toBeVisible();
      await expect(page.locator('.pandemic-board .pandemic-opponent')).toHaveCount(1);
      await expect(page.locator('.pandemic-opponent [data-card-id]')).toHaveCount(0);
      const role=page.locator('.pandemic-own-role');
      const face=await role.locator('article').innerHTML();
      await role.click({position:{x:12,y:12}});
      const preview=page.locator('.pandemic-role-preview article');
      await expect(preview).toBeVisible();
      expect(await preview.innerHTML()).toBe(face);
      const portrait=await preview.evaluate(card=>{
        const image=card.querySelector('img'),rules=card.querySelector('ul');
        return {aspect:image.offsetWidth/image.offsetHeight,sameWidth:image.offsetWidth===rules.offsetWidth,
          rulesFit:rules.scrollHeight<=rules.clientHeight+1&&rules.offsetTop+rules.offsetHeight<=card.clientHeight+1};
      });
      expect(portrait).toMatchObject({aspect:expect.closeTo(2,1),sameWidth:true,rulesFit:true});
      await page.keyboard.press('Escape');
    }
    expect(await host.locator('.pandemic-board').evaluate(board=>{
      const card=board.querySelector('.pandemic-hand .pandemic-card').getBoundingClientRect();
      const city=board.querySelector('[data-city="buenos-aires"] .pandemic-city-name').getBoundingClientRect();
      return {visibleShare:(board.getBoundingClientRect().bottom-card.top)/card.height,belowCity:card.top>city.bottom};
    })).toMatchObject({visibleShare:expect.closeTo(.5,1),belowCity:true});
    const discard=host.locator('[data-pile="player-discard"]'),face=discard.locator('.pandemic-card');
    const beforeHover=await face.boundingBox();
    const discardBox=await discard.boundingBox();
    const hit={x:discardBox.x+discardBox.width/2,y:discardBox.y+discardBox.height*.85};
    await host.mouse.move(hit.x,hit.y);
    expect(await face.boundingBox()).toEqual(beforeHover);
    await host.mouse.click(hit.x,hit.y);
    await expect(host.locator('.pandemic-table-card')).toContainText('Airlift');
    await host.keyboard.press('Escape');
    await expect(host.locator('.pandemic-table-card')).toHaveCount(0);
    await expect(tv.locator('.pandemic-spectating .pandemic-map')).toBeVisible();
    await expect(tv.locator('.pandemic-hand')).toHaveCount(0);
    await expect(tv.locator('[data-action="pandemic-view"]')).toHaveCount(0);

    await expect(host.locator('[data-city="atlanta"]')).toHaveClass(/pandemic-city-current/);
    await expect(host.locator('.pandemic-route-active')).not.toHaveCount(0);
    await host.getByRole('button',{name:'Select Chicago for Drive'}).press('Enter');
    await expect(host.locator('.pandemic-city-reachable')).toHaveCount(1);
    expect(game.players[0].city).toBe('atlanta');
    await host.getByRole('button',{name:'Drive to Chicago'}).click();
    await expect(host.locator(`.pandemic-piece-flight.pawn[data-target="pawn-${game.players[0].id}"]`)).toBeAttached();
    await expect.poll(()=>game.players[0].city).toBe('chicago');
    await expect(host.locator(`[data-pawn-city="chicago"] [data-pawn="${game.players[0].id}"]`)).toBeVisible();
    await host.getByRole('button',{name:'Chicago card',exact:true}).click();
    await expect(tv.locator('.pandemic-staged-card')).toHaveCount(0);
    await host.locator('[data-p-action=play-card]').click();
    await expect(tv.getByRole('complementary',{name:'Playing Chicago'})).toBeVisible();
    expect(game.players[0].city).toBe('chicago');
    await expect(host.locator('.pandemic-city-reachable')).toHaveCount(47);
    expect(await host.locator('.pandemic-routes path:not(.pandemic-route-active)').count()).toBe(0);
    await host.getByRole('button',{name:'Select Atlanta for Charter flight'}).press('Enter');
    await expect(tv.locator('[data-motion=play][data-card-id=chicago]')).toBeAttached();
    await expect.poll(()=>game.players[0].city).toBe('atlanta');
    await host.getByRole('button',{name:'Hand only',exact:true}).click();
    await expect(host.locator('.pandemic-hand-mode [data-card-id="atlanta"]')).toBeVisible();
    await expect(host.locator('.pandemic-map')).toHaveCount(0);
    await expect(phone.locator('.pandemic-board .pandemic-map')).toBeVisible();
    expect(errors).toEqual([]);
  }finally{await close();}
});

test('Pandemic opens the full board on phones and supports pinch zoom and panning',async({browser})=>{
  const {phone,room,fixture,publish,errors,close}=await setup(browser,{scale:.25,phoneBoard:true});
  try{
    const game=fixture();
    game.actor=1;
    game.players[1].role='operations-expert';
    game.players[1].city='tokyo';
    room.hostId=game.players[1].id;
    await publish();
    await expect(phone.locator('.pandemic-board [data-card-id="tokyo"]')).toBeVisible();
    const board=phone.locator('.pandemic-board');
    for(const viewport of [{width:844,height:390},{width:667,height:375},{width:390,height:844}]){
      await phone.setViewportSize(viewport);
      await expect.poll(()=>board.evaluate(page=>{
        const sideways=innerHeight>innerWidth;
        const box=page.getBoundingClientRect();
        const bounds=selector=>page.querySelector(selector).getBoundingClientRect();
        const bottom=rect=>sideways?box.right-rect.left:rect.bottom-box.top;
        const right=rect=>sideways?rect.bottom-box.top:rect.right-box.left;
        const map=bounds('.pandemic-map'),checklist=bounds('.pandemic-checklist'),hand=bounds('.pandemic-hand-area');
        const card=bounds('.pandemic-hand .pandemic-card'),metrics=bounds('.pandemic-metrics');
        const deck=bounds('[data-pile="player"]');
        const handAboveDeck=[...page.querySelectorAll('.pandemic-hand .pandemic-card')].some(card=>{
          const rect=card.getBoundingClientRect();
          const left=Math.max(rect.left,deck.left),right=Math.min(rect.right,deck.right);
          const top=Math.max(rect.top,deck.top),bottom=Math.min(rect.bottom,deck.bottom);
          return left<right&&top<bottom&&document.elementFromPoint((left+right)/2,(top+bottom)/2)?.closest('.pandemic-card')===card;
        });
        const height=sideways?box.width:box.height;
        return {
          mapAtBottom:Math.abs(bottom(map)-height)<1,
          checklistAtBottom:Math.abs(bottom(checklist)-height)<1,
          cardsClearOfChecklist:right(checklist)<(sideways?hand.top-box.top:hand.left-box.left),
          cardsOnMap:bottom(card)>height&&bottom(card)<height+card[sideways?'width':'height']/2&&right(card)>right(checklist),
          handAboveDeck,
          trackersAtTop:(sideways?box.right-metrics.right:metrics.top-box.top)<8&&Math.min(metrics.width,metrics.height)<62,
          compactStations:[...page.querySelectorAll('.pandemic-station-grid > svg')].every(svg=>svg.clientWidth===12&&svg.clientHeight===12),
        };
      })).toEqual({mapAtBottom:true,checklistAtBottom:true,cardsClearOfChecklist:true,cardsOnMap:true,handAboveDeck:true,trackersAtTop:true,compactStations:true});
    }
    await phone.setViewportSize({width:844,height:390});
    const cdp=await phone.context().newCDPSession(phone);
    const camera=()=>board.evaluate(page=>{
      const transform=new DOMMatrix(getComputedStyle(page).transform);
      return {scale:transform.a,x:transform.e};
    });
    const rail=phone.locator('.pandemic-phone-board > .pandemic-actions');
    const railPosition=await rail.boundingBox();
    const pause=rail.getByRole('button',{name:'Pause game'});
    const pausePosition=await pause.boundingBox();
    const reset=rail.getByRole('button',{name:'Reset board view'});
    await expect(reset).toBeHidden();
    const gesture=async(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const pinch=async(distances)=>{
      for(const [index,distance] of distances.entries()){
        await gesture(index?'touchMove':'touchStart',[{x:420-distance,y:154,id:1},{x:420+distance,y:154,id:2}]);
      }
      await gesture('touchEnd',[]);
    };
    await pinch([30,45,65,90,120]);
    await expect.poll(async()=>(await camera()).scale).toBeGreaterThan(1.2);
    expect(await rail.boundingBox()).toEqual(railPosition);
    const before=await camera();
    await gesture('touchStart',[{x:430,y:150}]);
    for(const x of [400,370,340,300]){
      await gesture('touchMove',[{x,y:150}]);
      expect(await rail.boundingBox()).toEqual(railPosition);
    }
    await gesture('touchEnd',[]);
    await expect.poll(async()=>(await camera()).x).toBeLessThan(before.x-10);
    await pinch([130,95,60,35,15]);
    await expect.poll(async()=>(await camera()).scale).toBeLessThan(.95);
    await expect(reset).toBeVisible();
    expect((await reset.boundingBox()).y).toBeLessThan(pausePosition.y);
    expect(await pause.boundingBox()).toEqual(pausePosition);
    expect(await board.locator('.pandemic-hand [data-card-id="tokyo"]').evaluate(card=>
      card.getBoundingClientRect().bottom<=card.closest('.pandemic-phone-board').getBoundingClientRect().bottom
    )).toBe(true);
    await reset.click();
    await expect.poll(camera).toEqual({x:0,scale:1});
    await expect(reset).toBeHidden();
    expect(await phone.evaluate(()=>visualViewport.scale)).toBe(1);

    const reactions=rail.getByRole('button',{name:'Reactions',exact:true});
    const reactionsPosition=await reactions.boundingBox();
    await phone.getByRole('button',{name:'Tokyo card',exact:true}).click();
    await expect(rail.getByRole('button',{name:'Play',exact:true})).toHaveClass(/pandemic-action-ready/);
    expect(await reactions.boundingBox()).toEqual(reactionsPosition);
    expect((await rail.boundingBox()).height).toBeGreaterThan(railPosition.height);
    const preview=board.getByLabel('Selected card');
    const previewBox=await preview.boundingBox();
    await phone.mouse.move(previewBox.x+30,previewBox.y+30);
    await phone.mouse.down();
    await phone.mouse.move(previewBox.x+90,previewBox.y+55);
    await phone.mouse.up();
    expect((await preview.boundingBox()).x).toBeCloseTo(previewBox.x+60,0);
    await phone.mouse.click(390,105);
    await expect(preview).toHaveCount(0);
    await phone.getByRole('button',{name:'Tokyo card',exact:true}).click();
    expect((await preview.boundingBox()).x).toEqual(previewBox.x);
    await phone.keyboard.press('Escape');
    await phone.getByRole('button',{name:'Game actions',exact:true}).click();
    await phone.locator('[data-p-action=action-group][data-type=build]').click();
    await phone.locator('.pandemic-action-list [data-p-action=execute]').click();
    await expect.poll(()=>game.stations).toContain('tokyo');
    await expect(board.locator('.pandemic-metrics').getByRole('img',{name:'4 research stations remaining'})).toBeVisible();
    await expect(board.locator('.pandemic-metric-focus')).toHaveCount(0);

    game.phase='draw';
    game.playerDeck=['madrid','london',...game.playerDeck.filter(id=>!['madrid','london'].includes(id))];
    await publish();
    await expect(board.locator('.pandemic-hand [data-card-id="madrid"]')).toHaveClass(/p-arriving/);
    await expect.poll(()=>board.locator('.pandemic-hand [data-card-id="tokyo"]').evaluate(card=>
      card.getAnimations().some(animation=>animation.id==='card-reflow')
    )).toBe(true);
    await expect(board.locator('.pandemic-hand [data-card-id="madrid"]')).toBeVisible();

    await phone.getByRole('button',{name:'Hand only',exact:true}).click();
    await expect(phone.locator('.pandemic-hand-mode [data-card-id="tokyo"]')).toBeVisible();
    await phone.reload();
    await expect(phone.locator('.pandemic-hand-mode [data-card-id="tokyo"]')).toBeVisible();
    await phone.getByRole('button',{name:'Show board',exact:true}).click();
    await expect(board).toBeVisible();
    expect(errors).toEqual([]);
  }finally{await close();}
});

test('Pandemic spectators and players can cycle the shared setup speed',async({browser})=>{
  const {tv,phone,host,room,close}=await setup(browser,{phoneBoard:true});
  try{
    const actions=phone.getByRole('button',{name:'Game actions'});
    await actions.click();
    const panel=phone.getByRole('complementary',{name:'Game action options'});
    await expect(panel.getByRole('button',{name:'End actions'})).toBeDisabled();
    await expect(panel.locator('.pandemic-reference-card button:disabled')).toHaveCount(8);
    await tv.waitForFunction(()=>document.querySelectorAll('[data-motion="deal"]').length>0);
    await phone.getByRole('button',{name:'Pause setup'}).click();
    for(const page of [tv,phone,host])await expect(page.getByRole('button',{name:'Resume setup'})).toBeVisible();
    const frozenAt=room.game.presentation.pausedAt;
    const pausedElapsed=await host.evaluate(()=>state.game.setup.elapsed);
    const frozenStep=await tv.locator('.pandemic-checklist-detail').innerText();
    const flight=tv.locator('[data-motion="deal"]').first();
    const frozenTransform=await flight.evaluate(card=>getComputedStyle(card).transform);
    await actions.click();
    await expect(panel).toHaveCount(0);
    await actions.click();
    await expect(panel).toBeVisible();
    await expect.poll(()=>Date.now()-frozenAt).toBeGreaterThan(1200);
    expect(await host.evaluate(()=>state.game.setup.elapsed)).toBe(pausedElapsed);
    expect(await tv.locator('.pandemic-checklist-detail').innerText()).toBe(frozenStep);
    expect(await flight.evaluate(card=>getComputedStyle(card).transform)).toBe(frozenTransform);
    await tv.getByRole('button',{name:'Resume setup'}).click();
    const width=await tv.getByRole('button',{name:/Setup speed ×1/}).evaluate(button=>button.offsetWidth);
    for(const speed of [1,2,3,1,2]){
      const screen=speed===1?tv:phone;
      await screen.getByRole('button',{name:`Setup speed ×${speed}. Change speed for everyone`}).click();
      const next=speed%3+1;
      for(const page of [tv,phone,host]){
        await expect(page.getByRole('button',{name:`Setup speed ×${next}. Change speed for everyone`})).toBeVisible();
      }
      await expect(tv.getByRole('button',{name:/Setup speed/})).toHaveCSS('width',`${width}px`);
    }
    await expect(tv.getByRole('button',{name:/Setup speed/})).toHaveCount(0,{timeout:9000});
    await expect(tv.getByRole('complementary',{name:'Turn checklist'})).toBeVisible();
    await expect(panel).toBeVisible();
  }finally{await close();}
});

test('Pandemic keeps private hands on player devices and the full board on the spectator screen',async({browser})=>{
  test.setTimeout(60000);const x=await setup(browser);
  const {host,phone,tv,fixture,publish}=x;
  try{
    const game=fixture();
    game.outbreaks=3;game.infectionRate=4;game.supply.blue=19;
    game.playerDiscard=['chicago','airlift'];
    game.infectionDiscard=['atlanta','chicago'];
    await host.evaluate(()=>{window.pandemicTestSounds=[];window.cardSound=kind=>window.pandemicTestSounds.push(kind);});await publish();
    await tv.screenshot({path:'test-results/pandemic-spectator.png'});
    await host.screenshot({path:'test-results/pandemic-table.png'});
    await expect(tv.locator('.pandemic-opponent-count')).toHaveCount(2);
    await expect(tv.locator('.pandemic-hand')).toHaveCount(0);
    await expect(tv.getByRole('button',{name:'Hand only'})).toHaveCount(0);
    await expect(host.locator('.pandemic-hand-mode .pandemic-hand')).toBeVisible();
    await expect(host.locator('.pandemic-own-role .pandemic-character-card')).toBeVisible();
    await expect(tv.locator('.pandemic-checklist-detail small')).toContainText('starts in Atlanta.');
    await expect(tv.locator('.pandemic-checklist-detail strong')).toHaveText(/has 4 actions left/);
    await expect(tv.locator('.pandemic-checklist [aria-current="step"]')).toHaveText('Take actions0/4');
    const checklistFits=await tv.locator('.pandemic-checklist').evaluate(panel=>{
      const box=panel.getBoundingClientRect(),spot=panel.parentElement.querySelector('[data-checklist-anchor]').getBoundingClientRect();
      return Math.abs(box.x-spot.x)<1&&Math.abs(box.y-spot.y)<1&&panel.scrollHeight<=panel.clientHeight;
    });
    expect(checklistFits).toBe(true);
    await tv.locator('[data-pile="infection"]').click();
    await expect(tv.getByRole('dialog')).toHaveCount(0);
    await tv.locator('[data-pile="infection-discard"]').click();
    await expect(tv.locator('[data-pile="infection-discard"]')).toHaveAttribute('aria-pressed','true');
    await expect(tv.locator('.pandemic-table-zoom .pandemic-infection-card')).toBeVisible();
    await expect(tv.locator('.pandemic-page button')).toHaveCount(0);
    await tv.locator('[data-pile="infection"]').click();
    await expect(tv.locator('.pandemic-table-zoom')).toHaveCount(0);
    await tv.getByRole('button',{name:'How to play'}).click();
    await expect(tv.getByRole('dialog',{name:'Pandemic'})).toBeVisible();
    await tv.keyboard.press('Escape');
    await host.getByRole('button',{name:'View Operations Expert character card'}).click();
    await expect(host.locator('.pandemic-role-preview .pandemic-character-card')).toBeVisible();
    await expect(host.locator('.pandemic-role-preview [data-p-action=close-card]')).toHaveCount(0);
    await expect(host.locator('.pandemic-role-preview')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
    await expect(host.getByRole('dialog',{name:'Operations Expert'})).toHaveCount(0);
    await host.keyboard.press('Escape');
    await expect(tv.locator('.pandemic-pile-pair .pile-count')).toHaveCount(2);
    const countOffsets=await tv.locator('.pandemic-deck-count').evaluateAll(decks=>decks.map(deck=>{
      const pile=deck.getBoundingClientRect(),count=deck.querySelector('.pile-count').getBoundingClientRect();
      return pile.y+pile.height/2-count.y-count.height/2;
    }));
    expect(countOffsets[0]).toBeGreaterThan(20);
    expect(countOffsets[1]).toBeCloseTo(countOffsets[0],0);
    const blueSupply=tv.getByRole('img',{name:'blue: Uncured, 19 cubes remaining'});
    await expect(blueSupply.locator('.pandemic-supply-cube.in-supply')).toHaveCount(19);
    await expect(blueSupply.locator('small')).toHaveText('19');
    await expect(tv.getByRole('img',{name:'3 of 8 outbreaks'}).locator('.outbreak-marker')).toHaveAttribute('cx','67');
    const infectionRate=tv.getByRole('img',{name:'Infection rate 3, step 5 of 7'});
    await expect(infectionRate.locator('.rate-steps > span').filter({has:tv.locator('.infection-marker')})).toHaveText('3');
    await expect(tv.locator('[data-pile=player-discard] strong')).toHaveText('Airlift');
    const infectionDiscard=tv.locator('[data-pile=infection-discard]');
    await expect(infectionDiscard.locator('.pandemic-infection-card')).toHaveCSS('border-top-color','rgb(88, 166, 255)');
    await expect(infectionDiscard.locator('header use')).toHaveAttribute('href','/games/pandemic/diseases.svg#blue');
    await expect(infectionDiscard.locator('.pandemic-discard-count')).toHaveText('2');
    const discard=tv.locator('[data-pile=player-discard] .pandemic-card');
    await expect(discard.locator('.pandemic-event-rules')).toBeVisible();
    expect(await discard.evaluate(card=>card.offsetHeight/card.offsetWidth)).toBeCloseTo(1.4,1);
    await host.getByRole('button',{name:'Deck',exact:true}).click();
    const decks=host.getByRole('dialog',{name:'Card gallery'});
    await expect(decks.locator('.pandemic-gallery-examples button')).toHaveCount(3);
    await expect(decks.locator('.pandemic-gallery-cities button')).toHaveCount(48);
    await expect(decks.locator('.pandemic-gallery-infections button')).toHaveCount(48);
    await expect(decks.locator('.pandemic-gallery-roles .pandemic-character-card')).toHaveCount(7);
    expect(await decks.locator('.pandemic-gallery-roles .pandemic-character-card').evaluateAll(cards=>cards.filter(card=>{
      const rules=card.querySelector('ul');
      return rules.getBoundingClientRect().bottom>card.getBoundingClientRect().bottom+1;
    }).map(card=>card.querySelector('header').textContent))).toEqual([]);
    await expect(decks.locator('.pandemic-gallery-events .pandemic-card')).toHaveCount(5);
    const preview=decks.locator('.pandemic-gallery-preview');
    await expect(preview).toHaveText('Select a card');
    const discardCard=decks.locator('.p-discard-list button').first();
    await discardCard.click();
    await expect(discardCard).toHaveAttribute('aria-pressed','true');
    await expect(decks.locator('.pandemic-gallery-preview .pandemic-card')).toBeVisible();
    const previewWidth=(await preview.boundingBox()).width;
    const lastInfection=decks.locator('.pandemic-gallery-infections button').last();
    await lastInfection.click();
    await expect(preview.locator('.pandemic-infection-card')).toBeVisible();
    expect((await preview.boundingBox()).width).toBe(previewWidth);
    expect(await decks.locator('.pandemic-deck-gallery').evaluate(gallery=>gallery.scrollTop)).toBeGreaterThan(0);
    const epidemicFits=await decks.locator('.pandemic-epidemic-card').evaluate(card=>card.scrollHeight<=card.clientHeight+1);
    expect(epidemicFits).toBe(true);
    for(const [kind,symbol] of [['player','+'],['infection','\u2623']]){
      const content=await tv.locator(`[data-pile="${kind}"] .pandemic-card-back`).evaluate(card=>getComputedStyle(card,'::after').content);
      expect(content).toContain(symbol);
    }
    await expect(decks.locator('.pandemic-gallery-events .pandemic-event-rules')).toHaveCount(5);
    await expect(decks.locator('.pandemic-gallery-events')).toContainText('Skip the next Infect Cities step.');
    await expect(decks.locator('.pandemic-epidemic-card')).toContainText('Shuffle the cards in the Infection Discard Pile');
    await expect(decks.locator('.pandemic-gallery-examples .pandemic-infection-card svg circle')).toHaveCount(1);
    expect(await decks.locator('.pandemic-gallery-examples .pandemic-infection-map').getAttribute('viewBox')).not.toBe('0 0 1280 650');
    await expect.poll(()=>decks.locator('.pandemic-event-art').evaluateAll(images=>images.every(image=>image.complete&&image.naturalWidth>0))).toBe(true);
    await expect(decks.locator('.pandemic-gallery-examples .pandemic-atlas-card')).toHaveCount(1);
    const atlasLayout=await decks.locator('.pandemic-gallery-examples .pandemic-atlas-card').evaluate(card=>{
      const rect=selector=>card.querySelector(selector).getBoundingClientRect().toJSON();
      return {card:card.getBoundingClientRect().toJSON(),name:rect('.pandemic-atlas-heading'),symbol:rect('.pandemic-atlas-symbol'),flag:rect('.pandemic-atlas-flag'),map:rect('.pandemic-atlas-map'),stats:rect('.pandemic-atlas-stats')};
    });
    expect(atlasLayout.name.right).toBeLessThanOrEqual(atlasLayout.symbol.left);
    expect(atlasLayout.symbol.right).toBeLessThanOrEqual(atlasLayout.flag.left);
    expect(atlasLayout.symbol.bottom).toBeLessThanOrEqual(atlasLayout.map.top);
    expect(Math.abs(atlasLayout.map.left-atlasLayout.card.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(atlasLayout.map.right-atlasLayout.card.right)).toBeLessThanOrEqual(1);
    expect(Math.abs(atlasLayout.map.bottom-atlasLayout.stats.top)).toBeLessThanOrEqual(1);
    const galleryLayout=await decks.locator('.pandemic-deck-gallery').evaluate(gallery=>{
      const selectors='.pandemic-gallery-examples button, .pandemic-gallery-roles button, .pandemic-gallery-events button';
      return [...gallery.querySelectorAll(selectors)].map(card=>card.offsetWidth);
    });
    expect(galleryLayout).toHaveLength(15);
    for(const width of galleryLayout)expect(Math.abs(width-galleryLayout[0])).toBeLessThanOrEqual(1);
    await expect(decks.locator('.pandemic-deck-summary')).toHaveCount(0);
    await expect(decks.locator('.pandemic-gallery-events')).toHaveCSS('grid-template-columns', /\S+px \S+px/);
    await host.keyboard.press('Escape');

    await expect(host.locator('.pandemic-hand-roster .pandemic-card-back')).not.toHaveCount(0);
    await expect(phone.locator('.pandemic-hand-roster .pandemic-card-back')).not.toHaveCount(0);
    await expect(host.getByRole('button',{name:'Game actions',exact:true})).toHaveText('Actions4 left');
    await expect(host.locator('.pandemic-action-ready')).toBeVisible();
    await expect(tv.locator('.pandemic-opponent-count').first()).toHaveText('3');
    const right=tv.locator('.pandemic-opponent').nth(1);
    expect(await right.evaluate(el=>el.querySelector('.pandemic-opponent-hand').getBoundingClientRect().top>=el.querySelector('.pandemic-player-info').getBoundingClientRect().bottom)).toBe(true);
    await expect(tv.getByRole('button',{name:'Find city'})).toHaveCount(0);
    await expect(phone.locator('.pandemic-map')).toHaveCount(0);
    const actions=await phone.locator('.pandemic-actions').boundingBox();
    const ownHand=await phone.locator('.pandemic-hand').boundingBox();
    expect(actions.x).toBeGreaterThan(ownHand.x+ownHand.width);
    const ownRole=await phone.locator('.pandemic-own-role').boundingBox();
    expect(actions.x).toBeGreaterThan(ownRole.x+ownRole.width);
    expect(ownRole.height).toBeGreaterThan(180);
    expect(ownRole.height/ownRole.width).toBeCloseTo(1.4,2);
    await expect(phone.locator('.pandemic-pile-pair')).toHaveCount(0);
    await phone.getByRole('button',{name:'Deck',exact:true}).click();
    const phoneDecks=phone.getByRole('dialog',{name:'Card gallery'});
    await expect(phoneDecks.locator('.pandemic-gallery-events')).toHaveCSS('grid-template-columns', /\S+px \S+px/);
    const phoneCards=await phoneDecks.locator('.pandemic-gallery-examples button').evaluateAll(cards=>cards.map(card=>card.offsetWidth));
    expect(Math.max(...phoneCards)-Math.min(...phoneCards)).toBeLessThanOrEqual(1);
    await phone.keyboard.press('Escape');
    await expect(phone.locator('.pandemic-hand')).toBeVisible();
    await expect(phone.locator('.pandemic-map')).toHaveCount(0);
    const handLayout=await phone.locator('.pandemic-hand-area').evaluate(area=>({role:area.querySelector('.pandemic-own-role').getBoundingClientRect().toJSON(),hand:area.querySelector('.pandemic-hand').getBoundingClientRect().toJSON()}));
    expect(handLayout.hand.right).toBeLessThanOrEqual(handLayout.role.left);
    await phone.setViewportSize({width:390,height:844});
    await expect(phone.locator('.game-orientation')).toBeHidden();
    await expect(phone.locator('.pandemic-hand')).toBeVisible();
    expect(await phone.locator('.game-stage').evaluate(stage=>stage.offsetWidth>stage.offsetHeight)).toBe(true);
    const cardsFit=await phone.locator('.pandemic-page').evaluate(page=>{
      const board=page.getBoundingClientRect();
      return [...page.querySelectorAll('.pandemic-hand .pandemic-card,.pandemic-own-role,.pandemic-own-role article')].every(card=>{
        const box=card.getBoundingClientRect();
        return box.left>=board.left&&box.right<=board.right&&box.top>=board.top&&box.bottom<=board.bottom;
      });
    });
    expect(cardsFit).toBe(true);
    await phone.setViewportSize({width:844,height:390});

    await expect(phone.locator('.pandemic-hand')).toBeVisible();
    const railBefore=await phone.locator('.pandemic-actions').boundingBox();
    await phone.getByRole('button',{name:'Hide top bar'}).click();
    await expect(phone.getByRole('button',{name:'Show top bar'})).toBeVisible();
    await expect(phone.locator('.collapsed-voice')).toHaveCount(0);
    await expect(phone.locator('.site-header')).toHaveCSS('height','0px');
    expect(await phone.locator('.pandemic-actions').boundingBox()).toEqual(railBefore);
    await phone.getByRole('button',{name:'Show top bar'}).click();
    await expect(phone.getByRole('button',{name:'Hide top bar'})).toBeVisible();
    expect(await phone.locator('.pandemic-actions').boundingBox()).toEqual(railBefore);
    await host.getByRole('button',{name:'Game actions'}).click();await host.getByRole('button',{name:'End actions',exact:true}).click();
    await expect.poll(()=>host.evaluate(()=>window.pandemicTestSounds)).toContain('play');
    expect(x.errors).toEqual([]);
  }finally{await x.close();}
});
