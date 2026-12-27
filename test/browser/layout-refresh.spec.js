import {test,expect} from '@playwright/test';
import {io} from 'socket.io-client';
import {createPartyServer} from '../../server.js';

const ask=(socket,event,data={})=>new Promise((resolve,reject)=>socket.timeout(3000).emit(event,data,(error,result)=>error?reject(error):result.ok?resolve(result):reject(new Error(result.error))));

for (const game of ['durak','shithead','love-letter']) {
  test(`${game} keeps right-side controls fixed while the header moves`, async ({browser}) => {
    const party=createPartyServer({botDelay:60000});
    await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
    const base=`http://127.0.0.1:${party.http.address().port}`;
    const host=io(base,{transports:['websocket'],forceNew:true});
    const desktop=await browser.newContext({viewport:{width:1280,height:720}});
    const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    try {
      const pages=[await desktop.newPage(),await phone.newPage()];
      await new Promise((resolve,reject)=>{
        if(host.connected)resolve();
        else {host.once('connect',resolve);host.once('connect_error',reject);}
      });
      const {code}=await ask(host,'create-room',{name:'Host',game});
      await ask(host,'add-bot');
      await ask(host,'set-ready',{ready:true});
      await ask(host,'start-game');
      if(game==='durak')party.rooms.get(code).game.openingDealEndsAt=0;
      for (const page of pages) {
        await page.goto(`${base}/?watch=${code}`);
        await page.getByRole('button',{name:'Reactions',exact:true}).click();
        await expect(page.getByRole('button',{name:'smile',exact:true})).toBeVisible();
        await expect.poll(()=>page.locator('.emoji-drawer').evaluate(drawer=>drawer.offsetWidth)).toBe(500);
        const displacement=await page.evaluate(async()=>{
          const positions=()=>[...document.querySelectorAll(':is(.game-actions,.pandemic-actions) button:not(.emoji-picker button)')]
            .map(button=>button.getBoundingClientRect());
          const initial=positions();
          const toggle=document.querySelector('.header-toggle');
          let max=0;
          for(let i=0;i<2;i++){
            toggle.click();
            const end=performance.now()+350;
            while(performance.now()<end){
              await new Promise(requestAnimationFrame);
              const current=positions();
              if(current.length!==initial.length)return Infinity;
              for(const [index,rect] of current.entries()){
                max=Math.max(max,Math.abs(rect.top-initial[index].top),Math.abs(rect.left-initial[index].left));
              }
            }
          }
          return max;
        });
        expect(displacement,`${game} at ${page.viewportSize().width}px`).toBeLessThan(.5);
        await expect(page.getByRole('button',{name:'Close reactions',exact:true})).toBeVisible();
      }
      if(game==='durak'){
        const phonePage=pages[1];
        expect(await phonePage.locator('.emoji-picker button').count()).toBeGreaterThan(50);
        const scroll=()=>phonePage.locator('.emoji-picker').evaluate(picker=>picker.scrollLeft);
        await phonePage.getByRole('button',{name:'Scroll reactions right'}).click();
        await expect.poll(scroll).toBeGreaterThan(0);
        await phonePage.getByRole('button',{name:'Scroll reactions left'}).click();
        await expect.poll(scroll).toBe(0);
        const page=pages[0];
        expect(await page.evaluate(async()=>{
          const clip=await loadSound('reaction');
          window.reactionCueCount=0;
          const play=playSound;
          playSound=name=>{if(name==='reaction')window.reactionCueCount++;return play(name);};
          return clip?.duration;
        })).toBeGreaterThan(0);
        await page.getByRole('button',{name:'smile',exact:true}).click();
        await expect.poll(()=>page.evaluate(()=>window.reactionCueCount)).toBe(1);
        await page.evaluate(async()=>{
          await audioContext.suspend();
          // Simulate the Safari state exposed after an OS-level interruption.
          Object.defineProperty(audioContext,'state',{configurable:true,get:()=> 'interrupted'});
          const resume=audioContext.resume.bind(audioContext);
          audioContext.resume=()=>{
            delete audioContext.state;
            return resume();
          };
          window.dispatchEvent(new Event('pageshow'));
        });
        await expect.poll(()=>page.evaluate(()=>audioContext.state)).toBe('running');
      }
    } finally {
      host.disconnect();
      await Promise.all([desktop.close(),phone.close()]);
      await party.close();
    }
  });
}

test('eight dashboard tiles fit two rows, generated covers remain consistent, and avatar choices scroll only vertically',async({browser})=>{
  const party=createPartyServer();await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${party.http.address().port}`,sockets=[];
  const context=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),page=await context.newPage();
  try{
    for(let i=0;i<8;i++){
      const socket=io(base,{transports:['websocket'],forceNew:true});sockets.push(socket);
      await new Promise((r,j)=>{socket.once('connect',r);socket.once('connect_error',j)});
      await ask(socket,'create-room',{name:`Host ${i+1}`});
      if(!i)for(let n=0;n<7;n++)await ask(socket,'add-bot');
    }
    await page.emulateMedia({reducedMotion:'reduce'});await page.goto(base);await expect(page.locator('#connection')).toContainText('LIVE');
    await page.getByRole('button',{name:'Customization',exact:true}).click();await page.getByRole('button',{name:'Durak skins',exact:true}).click();await page.getByRole('button',{name:'Classic blue',exact:true}).click();
    await expect(page.locator('.durak-tile .game-cover')).toHaveAttribute('src','/images/games/durak.webp');
    await expect.poll(()=>page.locator('.game-cover').evaluateAll(images=>images.every(image=>image.complete&&image.naturalWidth>0))).toBe(true);
    await expect(page.getByRole('button',{name:'Shithead',exact:true})).toBeEnabled();
    expect(await page.locator('.durak-tile h2').evaluate(e=>getComputedStyle(e).textAlign)).toBe('center');
    await page.getByRole('button',{name:'Close customization',exact:true}).click();
    await page.screenshot({path:'test-results/dashboard-library-landscape.png'});
    await page.getByRole('button',{name:'Durak',exact:true}).click();await expect(page.locator('.room-browser>button')).toHaveCount(8);
    for(const size of [{width:1280,height:720},{width:844,height:390},{width:568,height:320}]){
      await page.setViewportSize(size);
      const layout=await page.locator('.room-browser>button').evaluateAll(tiles=>tiles.map(e=>({x:e.offsetLeft,y:e.offsetTop,w:e.offsetWidth,h:e.offsetHeight,bottom:e.getBoundingClientRect().bottom})));
      expect(new Set(layout.map(r=>r.x)).size).toBe(4);expect(new Set(layout.map(r=>r.y)).size).toBe(2);
      expect(layout.every(r=>(size.width<=900||r.w===r.h)&&r.bottom<=size.height+1)).toBe(true);
      const full=page.locator('.room-tile').filter({hasText:'8/8 players'});
      expect(await full.evaluate(e=>{const r=e.getBoundingClientRect();return [...e.querySelectorAll('.room-player-avatar,.room-player-name,.room-tile-footer')].filter(p=>p.getClientRects().length).every(p=>{const a=p.getBoundingClientRect();return a.top>=r.top&&a.bottom<=r.bottom+1})})).toBe(true);
    }
    await page.setViewportSize({width:844,height:390});await page.screenshot({path:'test-results/dashboard-eight-landscape.png'});
    await page.getByRole('button',{name:'Next rooms',exact:true}).click();await expect(page.locator('.room-browser>button')).toHaveCount(2);
    await page.getByRole('button',{name:'Previous rooms',exact:true}).click();await expect(page.locator('.room-browser>button')).toHaveCount(8);
    await page.getByRole('button',{name:'Choose avatar',exact:true}).click();
    await expect(page.locator('.menu-scroll-down')).toHaveCSS('opacity','1');await expect(page.locator('.menu-scroll-up')).toHaveCSS('opacity','0');
    const options=page.locator('.dashboard-avatar-options');
    const menu=await options.evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth,overflow:getComputedStyle(e).overflowX,buttons:[...e.children].map(b=>b.offsetWidth)}));expect(menu.scroll<=menu.width&&menu.overflow==='hidden',JSON.stringify(menu)).toBe(true);
    await options.evaluate(e=>{e.scrollTop=e.scrollHeight;e.scrollLeft=50;});
    await expect(page.locator('.menu-scroll-up')).toHaveCSS('opacity','1');await expect(page.locator('.menu-scroll-down')).toHaveCSS('opacity','0');
    expect(await options.evaluate(e=>e.scrollLeft)).toBe(0);
    await page.getByRole('button',{name:'unicorn',exact:true}).click();await expect(page.locator('.profile-avatar')).toHaveText(String.fromCodePoint(0x1f984));
    await page.screenshot({path:'test-results/avatar-scroll-arrows.png'});
  }finally{for(const socket of sockets)socket.disconnect();await context.close();await party.close();}
});

test('all opponents fit with larger centered avatars, straight piles, circular controls and persistent reactions',async({browser})=>{
  const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${party.http.address().port}`;
  const pc=await browser.newContext(),mobile=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
  const phone=await mobile.newPage(),tv=await pc.newPage();
  try{
    await phone.goto(base);await expect(phone.locator('#connection')).toContainText('LIVE');await phone.getByRole('button',{name:'Durak',exact:true}).click();await phone.getByRole('button',{name:'Host game',exact:true}).click();
    for(let n=0;n<7;n++){await phone.locator('[data-action=bot]').first().click();await expect(phone.locator('.seat')).toHaveCount(n+2);}
    const colors=await phone.locator('.seat .avatar').evaluateAll(es=>es.map(e=>getComputedStyle(e).backgroundColor));expect(new Set(colors).size).toBe(8);
    const code=await phone.locator('.room-code').innerText();await tv.goto(`${base}/?watch=${code}`);
    await phone.getByRole('button',{name:'Ready',exact:true}).click();await phone.getByRole('button',{name:'Play game',exact:true}).click();await expect(phone.locator('.opponent')).toHaveCount(7);await expect(tv.locator('.opponent')).toHaveCount(8);
    const room=party.rooms.get(code),g=room.game;
    g.discard.push(g.deck.shift());g.players[1].hand.push(...g.deck.splice(0,g.deck.length-2),...g.players[2].hand.splice(0,5),...g.players[3].hand.splice(0,2));
    await phone.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar,avatarImage:savedAvatarImage}));
    for(const [page,sizes] of [[tv,[{width:1280,height:720},{width:900,height:720}]],[phone,[{width:844,height:390},{width:568,height:320},{width:390,height:844}]]]){
      for(const size of sizes){
        await page.setViewportSize(size);
        await expect.poll(()=>page.locator('.opponents').evaluateAll(rows=>rows.every(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1&&getComputedStyle(e).overflowX==='hidden'))).toBe(true);
        await expect.poll(()=>page.locator('.opponent').evaluateAll(es=>es.map(e=>{const name=e.querySelector('strong'),a=e.querySelector('.avatar'),cards=e.querySelector('.opponent-cards');const followsAvatar=e.closest('.opponents-bottom')?name.offsetTop+name.offsetHeight<=a.offsetTop:name.offsetTop>=a.offsetTop+a.offsetHeight;return {namePlaced:followsAvatar&&Math.abs(name.offsetLeft+name.offsetWidth/2-a.offsetLeft-a.offsetWidth/2)<=1,centered:Math.abs(a.offsetLeft+a.offsetWidth/2-cards.offsetLeft-cards.offsetWidth/2)<=1,fit:cards.scrollWidth<=cards.clientWidth+1}}))).toEqual(Array(page===tv?8:7).fill({namePlaced:true,centered:true,fit:true}));
        const circle=await page.locator('.spectator-toggle').evaluate(e=>({w:e.offsetWidth,h:e.offsetHeight,min:getComputedStyle(e).minHeight,max:getComputedStyle(e).maxHeight,padding:getComputedStyle(e).padding,variable:getComputedStyle(e).getPropertyValue('--header-circle-size')}));expect(circle.w===circle.h,JSON.stringify(circle)).toBe(true);
        expect(await page.locator('.opponent .avatar').first().evaluate(e=>e.offsetWidth)).toBeGreaterThanOrEqual(page===tv?56:34);
      }
    }
    await phone.setViewportSize({width:844,height:390});
    const piles=await phone.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect(),deck=rect('.draw-pile>.card-back'),discard=rect('.discard-pile>.card-back'),trump=rect('.trump-label'),deckLabel=rect('.deck-pile>.pile-caption'),discardLabel=rect('.discard-area>.pile-caption');
      return {straight:[...document.querySelectorAll('.piles-group .card-back')].every(e=>getComputedStyle(e).transform==='none'),centered:Math.abs(deck.x+deck.width/2-trump.x-trump.width/2)<1,between:Math.abs((discard.bottom+deck.top)/2-trump.y-trump.height/2)<1,labels:discardLabel.bottom<discard.top&&deckLabel.top>deck.bottom};
    });expect(piles).toEqual({straight:true,centered:true,between:true,labels:true});
    await tv.getByRole('button',{name:'How to play',exact:true}).click();await expect(tv.locator('.help-profile')).toHaveCount(0);await tv.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
    const timer=tv.locator('.turn-timer>span').first();
    await timer.evaluate(e=>{const a=e.getAnimations().find(a=>a.animationName==='timer-urgency');a.currentTime=parseFloat(getComputedStyle(e).getPropertyValue('--time-duration'))*.95;});
    await expect(timer).toHaveCSS('background-color','rgb(237, 98, 91)');
    await phone.getByRole('button',{name:'Reactions',exact:true}).click();await phone.getByRole('button',{name:'smile',exact:true}).click();await expect(phone.getByRole('button',{name:'Close reactions',exact:true})).toBeVisible();
    await phone.waitForTimeout(950);await phone.getByRole('button',{name:'clap',exact:true}).click();await expect(tv.locator('.floating-reaction[aria-label$="clap"]')).toBeVisible();
    await expect(phone.locator('.emoji-control')).toHaveClass(/expanded/);await phone.getByRole('button',{name:'Close reactions',exact:true}).click();await expect(phone.locator('.emoji-picker')).toBeHidden();
    await phone.screenshot({path:'test-results/seven-opponents-phone.png'});await tv.screenshot({path:'test-results/eight-players-tv.png'});
  }finally{await mobile.close();await pc.close();await party.close();}
});
