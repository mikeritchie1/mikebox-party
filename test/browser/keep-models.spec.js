import {test,expect} from '@playwright/test';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPartyServer} from '../../server.js';
import {newGame} from '../../games/keep.js';
import {cx,cy,elevation} from '../../public/keep/rules.js';

test('Siegefall uses Mikebox room discovery and launches from a ready lobby with a lane preview',async({page})=>{
  const directory=mkdtempSync(join(tmpdir(),'siegefall-room-browser-'));
  const server=createPartyServer({worldDirectory:directory});
  await new Promise(resolve=>server.http.listen(0,'127.0.0.1',resolve));
  try{
    await page.goto('http://127.0.0.1:'+server.http.address().port+'/');
    await page.getByRole('button',{name:'Siegefall',exact:true}).click();
    await expect(page.getByRole('button',{name:'Host game'})).toBeVisible();
    await page.getByRole('button',{name:'Create world'}).click();
    await page.getByLabel('World name').fill('Browser Keep');
    await page.locator('#siege-create-form').getByRole('button',{name:'Create world'}).click();
    await expect(page.locator('#siege-create-form')).toBeHidden();
    await page.getByRole('button',{name:'Host game'}).click();
    const start=page.getByRole('button',{name:'Start game'});
    await expect(start).toBeDisabled();
    await expect(page.locator('body')).toHaveCSS('background-color','rgb(36, 30, 41)');
    await expect(start).toHaveCSS('border-top-width','1px');
    await page.getByLabel('World',{exact:true}).selectOption({label:'Browser Keep · New world'});
    await expect(page.locator('.siege-preview')).toBeVisible();
    await expect.poll(()=>page.locator('.siege-preview').evaluate(canvas=>canvas.width)).toBe(211);
    await page.getByRole('button',{name:'+ Add bot'}).click();
    await expect(page.locator('.siege-bot-rank')).toHaveText(/Rank [1-7]/);
    const north=page.getByRole('button',{name:/North lane, branch B/});
    await north.click();
    await expect(north).toHaveAttribute('aria-pressed','true');
    await expect(north.locator('.avatar')).toHaveCount(1);
    await page.getByRole('button',{name:'Ready',exact:true}).click();
    await expect(start).toBeEnabled();
    const battlefieldScript='**/siegefall/play.js';
    await page.route(battlefieldScript,async route=>{
      try{
        await expect(page.getByRole('status')).toHaveText('Loading battlefield…');
        await expect(page.locator('#home')).toBeHidden();
      }finally{
        await route.continue();
      }
    });
    await start.click();
    await expect(page).toHaveURL(/\/siegefall\/\?world=/);
    await expect(page.locator('#team')).toContainText('North B');
    await expect(page.locator('#name')).toHaveText('Browser Keep');
    await expect(page.locator('#game footer')).toBeVisible();
    await expect(page.locator('#tools')).toBeEmpty();
    await page.locator('#builder').click();
    const sniper=page.getByRole('button',{name:/Sniper tower.*Research Center at level 2/});
    await expect(sniper).toHaveText('SniperLocked');
    await sniper.hover();
    await expect(page.locator('#tip')).toContainText('Requires a completed Research Center at level 2');
    const ballista=page.locator('#tools').getByRole('button',{name:/Ballista/});
    await ballista.hover();
    await expect(page.locator('#tip')).toHaveText('Fast single shots');
    await expect(ballista).not.toHaveClass(/active/);
    await page.locator('#builder').hover();
    await expect(page.locator('#tip')).toContainText('Right-click to move');
    await expect(page.locator('#world-loading')).toBeHidden();
    await expect(page.locator('#hud-header').getByRole('button',{name:'Reports'})).toHaveCount(0);
    await page.getByRole('button',{name:'Options',exact:true}).click();
    await page.getByRole('button',{name:'Reports'}).click();
    const download=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download JSON'}).click();
    expect((await download).suggestedFilename()).toMatch(/^siegefall-.*\.json$/);
    await page.locator('#report form button').click();
    await page.locator('#wave').click();
    await expect(page.getByRole('button',{name:/Wave 1 · 36 foes/})).toBeVisible();
  }finally{
    await page.goto('about:blank');
    await server.close();
    rmSync(directory,{recursive:true,force:true});
  }
});

test('workers can move, gather and deselect, while the builder has a Blink cooldown',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/socket.io/socket.io.js',route=>route.fulfill({contentType:'text/javascript',body:`
    window.orders=[];
    window.io=(name)=>{
      const handlers={};
      if(name==='/wildkeep')window.pushWorld=world=>handlers.world(world);
      return {connected:true,on:(event,handler)=>handlers[event]=handler,
        emit:(event,data,done)=>{ if(event==='order')window.orders.push(data); done?.({}); }};
    };
  `}));
  await page.goto('/keep/');
  const game=newGame();
  Object.assign(game,{phase:'prepare',blinkUnlocked:true});
  game.builders.push({id:0,x:cx-8,y:cy,name:'Builder'});
  await page.evaluate(async game=>{
    window.pushWorld({game,id:'test',name:'Economy',self:0,online:[0]});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  },game);
  const canvas=await page.locator('#map').boundingBox();
  const point={x:canvas.x+canvas.width/2+120,y:canvas.y+canvas.height/2};
  const worldPoint=()=>page.evaluate(async({x,y})=>{
    const {cell}=await import('/keep/map.js');
    return cell({clientX:x,clientY:y},false);
  },point);
  const before=await worldPoint();
  await page.mouse.move(point.x,point.y);
  await page.mouse.down({button:'right'});
  await page.mouse.move(point.x+90,point.y+40,{steps:5});
  await page.mouse.up({button:'right'});
  expect(await worldPoint()).toEqual(before);
  expect(await page.evaluate(()=>window.orders)).toEqual([{op:'move',world:'test',...before}]);
  await page.mouse.move(point.x,point.y);
  await page.mouse.down();
  await page.mouse.move(point.x+90,point.y+40,{steps:5});
  await page.mouse.up();
  const after=await worldPoint();
  expect(after).not.toEqual(before);
  await page.locator('#builder').click();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const blinkTarget=await worldPoint();
  await page.getByRole('button',{name:'Blink',exact:true}).click();
  await page.mouse.click(point.x,point.y);
  expect(await page.evaluate(()=>window.orders.at(-1))).toEqual({op:'blink',world:'test',...blinkTarget});
  game.builders[0].blinkReadyAt=50;
  const blinkSound=page.waitForResponse(response=>response.url().endsWith('/audio/blink.mp3')&&response.ok());
  await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Economy',self:0,online:[0],
    events:[{type:'blink',x:game.builders[0].x,y:game.builders[0].y,player:0,arrival:true}]}),game);
  await blinkSound;
  const blink=page.getByRole('button',{name:'Blink',exact:true});
  await expect(blink).toBeDisabled();
  await expect(page.getByRole('progressbar',{name:'Blink cooldown'})).toBeVisible();
  game.tick=50;
  await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Economy',self:0,online:[0]}),game);
  await expect(blink).toBeEnabled();
  game.workers.push({id:17,owner:0,role:'worker',name:'Worker',x:cx-9,y:cy-2});
  await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Economy',self:0,online:[0]}),game);
  const locator=await page.evaluate(async game=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const {pickTarget}=await import('/keep/map.js');
    const box=document.querySelector('#map').getBoundingClientRect();
    for(let y=box.top+12;y<box.bottom;y+=12)for(let x=box.left+12;x<box.right;x+=12){
      if(pickTarget({clientX:x,clientY:y},game)?.worker===17)return {x,y};
    }
  },game);
  expect(locator).toBeTruthy();
  await page.mouse.click(locator.x,locator.y);
  await expect(page.locator('#stats')).toContainText('Worker');
  await page.mouse.click(point.x,point.y,{button:'right'});
  expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'move',unit:17});
  const tree=await page.evaluate(async game=>{
    const {pickResource}=await import('/keep/map.js');
    const {resourceAt}=await import('/keep/rules.js');
    const box=document.querySelector('#map').getBoundingClientRect();
    for(let y=box.top+20;y<box.bottom;y+=18)for(let x=box.left+180;x<box.right;x+=18){
      const candidate=pickResource({clientX:x,clientY:y});
      if(candidate&&resourceAt(game,candidate.x,candidate.y)==='wood')return {x,y};
    }
  },game);
  expect(tree).toBeTruthy();
  await page.mouse.click(tree.x,tree.y,{button:'right'});
  expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'gather',unit:17});
  await expect(page.locator('#stats')).toContainText('Worker');
  for(const kind of ['wood','gold']){
    game.workers[0].cargo={kind,amount:3};
    await page.evaluate(async game=>{
      window.pushWorld({game,id:'test',name:'Economy',self:0,online:[0]});
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    },game);
    await expect(page.locator('#stats')).toContainText('3 '+kind);
    expect(errors).toEqual([]);
  }
  await page.mouse.click(point.x+185,point.y);
  await expect(page.locator('#stats')).toBeHidden();
  await page.mouse.click(point.x,point.y,{button:'right'});
  expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'move',world:'test',unit:undefined});
  await page.mouse.click(tree.x,tree.y);
  await expect(page.locator('#stats')).toHaveText('TreeWood remaining20');

  const academy={x:cx+8,y:cy+4,type:'academy',level:1,ready:true};
  game.buildings.push(academy);
  await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Economy',self:0,online:[0]}),game);
  const academyPoint=await page.evaluate(async game=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const {pickTarget}=await import('/keep/map.js');
    const box=document.querySelector('#map').getBoundingClientRect();
    for(let y=box.top+12;y<box.bottom;y+=12)for(let x=box.left+12;x<box.right;x+=12){
      if(pickTarget({clientX:x,clientY:y},game)?.structure?.type==='academy')return {x,y};
    }
  },game);
  expect(academyPoint).toBeTruthy();
  await page.mouse.click(academyPoint.x,academyPoint.y);
  const academyUpgrade=page.locator('#tools').getByRole('button',{name:/Academy level 2/});
  await expect(academyUpgrade.locator('img')).toHaveAttribute('src','portraits/upgrade-academy-2.webp');
  await expect.poll(()=>academyUpgrade.locator('img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
  await page.mouse.click(tree.x,tree.y,{button:'right'});
  expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({
    op:'academyRally',x:academy.x,y:academy.y,target:{x:expect.any(Number),y:expect.any(Number)}
  });
  await expect(page.locator('#stats')).toContainText('Academy');

  game.gold=100;
  game.buildings.push({x:cx+4,y:cy,type:'bolt',level:1,ready:false,workDone:10});
  await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Economy',self:0,online:[0]}),game);
  await page.locator('#builder').click();
  const ballista=page.getByRole('button',{name:/Ballista/});
  await expect(ballista).toHaveClass(/unaffordable/);
  await expect(ballista).toHaveAttribute('aria-disabled','true');
  const plot=await page.evaluate(async game=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const {pickTarget}=await import('/keep/map.js');
    const stage=document.querySelector('#map').getBoundingClientRect();
    for(let y=stage.top+5;y<stage.bottom;y+=8)for(let x=stage.left+5;x<stage.right;x+=8){
      if(pickTarget({clientX:x,clientY:y},game)?.structure?.workDone===10)return {x,y};
    }
  },game);
  expect(plot).toBeTruthy();
  await page.mouse.click(plot.x,plot.y,{button:'right'});
  expect(await page.evaluate(()=>window.orders.at(-1))).toEqual({op:'resumeBuild',world:'test',x:cx+4,y:cy});
  const site={type:'poison',level:1,x:Math.round(after.x),y:Math.round(after.y),ready:false,startedAt:50};
  game.buildings.push(site);
  const constructing=page.waitForResponse(response=>response.url().endsWith('/audio/constructing.mp3')&&response.ok());
  await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Economy',self:0,online:[0]}),game);
  await constructing;
  const built=page.waitForResponse(response=>response.url().endsWith('/audio/build.mp3')&&response.ok());
  site.ready=true;
  delete site.startedAt;
  await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Economy',self:0,online:[0],
    events:[{type:'buildComplete',name:'Poison tower'},{type:'upgradeComplete',name:'Blink'}],
    sounds:[{name:'build',x:game.buildings[0].x+.5,y:game.buildings[0].y+.5}]}),game);
  await built;
  await expect(page.locator('#battle-log')).toContainText('Poison tower completed');
  await expect(page.locator('#battle-log')).toContainText('Upgrade completed · Blink');
  expect(errors).toEqual([]);
});

test('placement shades cells inside one perimeter and selection and orders use outlines',async({page})=>{
  await page.setViewportSize({width:1180,height:780});
  await page.route('**/socket.io/socket.io.js',route=>route.fulfill({contentType:'text/javascript',body:`
    window.orders=[];
    window.io=name=>({
      connected:true,
      on:(event,handler)=>{if(name==='/wildkeep'&&event==='world')window.pushWorld=handler;},
      emit:(event,data,done)=>{if(event==='order')window.orders.push(data);done?.({});}
    });
  `}));
  await page.goto('/keep/');
  const game=newGame(),tower={x:cx+5,y:cy+3,type:'bolt',level:1,ready:true};
  game.phase='prepare';
  game.builders.push({id:0,x:cx-6,y:cy,name:'Builder'});
  game.buildings.push(tower,{...tower,x:cx-6,ready:false},{...tower,x:cx-9,owner:1});
  game.enemies.push({id:90,x:cx+3,y:cy+3,kind:'sheep',hp:50,max:50});
  await page.evaluate(game=>{
    window.frameTime=performance.now();
    performance.now=()=>window.frameTime;
    const hud=document.querySelector('#overlay').getContext('2d');
    const trace=(method,record)=>{
      const draw=hud[method].bind(hud);
      hud[method]=(...args)=>{record(...args);draw(...args);};
    };
    const gridPaths=new WeakMap();
    const rect=Path2D.prototype.rect;
    Path2D.prototype.rect=function(x,y,w,h){
      if(!gridPaths.has(this))gridPaths.set(this,[]);
      gridPaths.get(this).push([x+w/2,y+h/2]);
      return rect.call(this,x,y,w,h);
    };
    let edges,tiles;
    trace('clearRect',()=>{
      window.outlines=[];
      window.plotFills=[];
      window.perimeters=[];
      window.moveArrows=[];
      window.grid={};
    });
    trace('beginPath',()=>{edges=[];tiles=0;});
    trace('moveTo',(x,y)=>edges.push([x,y]));
    trace('lineTo',(x,y)=>edges.push([x,y]));
    trace('rect',()=>tiles++);
    trace('stroke',()=>{
      if(edges.length&&['#b5ff62','#ff5c54'].includes(hud.strokeStyle)){
        window.perimeters.push({color:hud.strokeStyle,edges});
      }
    });
    trace('strokeRect',(x,y,width)=>{
      if(['#b5ff62','#ff5c54'].includes(hud.strokeStyle)){
        window.outlines.push({width,color:hud.strokeStyle,alpha:hud.globalAlpha});
      }
    });
    trace('fill',path=>{
      if(gridPaths.has(path))window.grid[hud.fillStyle]=gridPaths.get(path);
      if(tiles&&/^rgba\((169, 255, 85|255, 64, 61),/.test(hud.fillStyle))window.plotFills.push(tiles);
      if(hud.fillStyle==='#a6ff6b'){
        const {e:x,f:y}=hud.getTransform();
        window.moveArrows.push({x,y});
      }
    });
    window.pushWorld({game,id:'test',name:'Placement and orders',self:0,online:[0]});
  },game);
  await page.locator('#builder').click();
  const canvas=await page.locator('#map').boundingBox();
  const scale=Math.max(canvas.width/21,canvas.height/11,30)*.57;
  const angle=Math.PI*.303;
  const screen=(x,y)=>{
    const lift=elevation(cx+x,cy+y);
    return {x:canvas.x+canvas.width/2+x*scale,
      y:canvas.y+canvas.height/2+(y*Math.sin(angle)-lift*Math.cos(angle))*scale};
  };
  const frame=ms=>page.evaluate(async ms=>{
    window.frameTime+=ms;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return {outlines:window.outlines,fills:window.plotFills,perimeters:window.perimeters,arrows:window.moveArrows};
  },ms);
  const click=({x,y})=>page.mouse.click(x,y,{button:'right'});
  const tools=page.locator('#tools');
  const towerPoint=screen(5,3);
  await frame(0);
  await page.mouse.click(towerPoint.x,towerPoint.y);
  const selection=await frame(0);
  expect(selection.fills).toEqual([]);
  expect(selection.outlines).toEqual([{width:2*scale,color:'#b5ff62',alpha:1}]);
  const ground=screen(9,0);
  await page.mouse.click(ground.x,ground.y);
  await page.locator('#builder').click();
  await tools.getByRole('button',{name:/Ballista/}).click();
  const previewPoint=screen(7,3);
  await page.mouse.move(previewPoint.x,previewPoint.y);
  await frame(0);
  const grid=await page.evaluate(()=>window.grid);
  for(const [color,point] of [['rgba(115, 255, 112,',screen(3,3)],['rgba(115, 255, 112,',screen(4,3)],
    ['rgba(255, 66, 68,',screen(5,3)],['rgba(255, 66, 68,',screen(-9,3)]]){
    const cells=Object.entries(grid).find(([fill])=>fill.startsWith(color))?.[1]??[];
    expect(cells.some(([x,y])=>Math.hypot(x-(point.x-canvas.x),y-(point.y-canvas.y))<1)).toBe(true);
  }
  for(const [x,fills,colors] of [
    [3,[3,1],['#ff5c54','#b5ff62','#b5ff62','#b5ff62']],
    [7,[4],['#b5ff62','#b5ff62','#b5ff62','#b5ff62']],
    [5,[4],['#ff5c54','#ff5c54','#ff5c54','#ff5c54']],
    [4,[2,2],['#b5ff62','#ff5c54','#b5ff62','#ff5c54']]
  ]){
    const preview=screen(x,3);
    await page.mouse.move(preview.x,preview.y);
    const {outlines,perimeters,fills:shaded}=await frame(0);
    expect(outlines).toEqual([]);
    expect(shaded).toEqual(fills);
    expect(perimeters.map(({color})=>color)).toEqual(colors);
    const points=perimeters.flatMap(({edges})=>edges);
    expect(points).toHaveLength(16);
    const xs=points.map(([x])=>x),ys=points.map(([,y])=>y);
    for(let i=0;i<points.length;i+=2){
      const [[x1,y1],[x2,y2]]=points.slice(i,i+2);
      expect(x1===x2&&[Math.min(...xs),Math.max(...xs)].includes(x1)||
        y1===y2&&[Math.min(...ys),Math.max(...ys)].includes(y1)).toBe(true);
    }
  }

  const openPlot=screen(7,3);
  await page.keyboard.down('Shift');
  await page.mouse.click(openPlot.x,openPlot.y);
  await page.keyboard.up('Shift');
  expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'build',x:cx+7,y:cy+3});
  await expect(tools.getByRole('button',{name:/Ballista/})).toHaveClass(/active/);
  const orderCount=await page.evaluate(()=>window.orders.length);
  await click(openPlot);
  await expect(tools.getByRole('button',{name:/Ballista/})).not.toHaveClass(/active/);
  expect(await page.evaluate(()=>window.orders.length)).toBe(orderCount);

  await click(screen(5,3));
  expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'move',x:tower.x-.85,y:tower.y-.5});
  for(let pulse=0;pulse<3;pulse++){
    const visible=await frame(pulse===0?0:36);
    expect(visible.fills).toEqual([]);
    expect(visible.outlines).toHaveLength(1);
    expect(visible.outlines[0]).toMatchObject({color:'#b5ff62',alpha:1});
    expect(visible.outlines[0].width).toBeCloseTo(2*scale);
    expect((await frame(135)).outlines[0].alpha).toBeCloseTo(.5);
    expect((await frame(189)).outlines[0].alpha).toBe(0);
  }
  expect((await frame(36)).outlines).toEqual([]);

  await click(screen(-6,3));
  expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'resumeBuild',x:cx-6,y:cy+3});
  expect((await frame(0)).outlines[0].width).toBeCloseTo(2*scale);
  for(const [x,y] of [[-6,-13],[-12,-12]]){
    const dx=x*scale,dy=y*Math.sin(angle)*scale;
    await page.evaluate(async({dx,dy})=>{
      const {pan,resetView}=await import('/keep/map.js');
      resetView();
      pan(-dx,-dy);
    },{dx,dy});
    await frame(0);
    const point=screen(x,y);
    const resourcePoint={x:point.x-dx,y:point.y-dy};
    await click(resourcePoint);
    expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'gather',x:cx+x,y:cy+y});
    const outline=await frame(0);
    expect(outline.fills).toEqual([]);
    expect(outline.outlines[0].width).toBeCloseTo(scale);
    if(x===-12){
      await page.mouse.click(resourcePoint.x,resourcePoint.y);
      await expect(page.locator('#stats')).toHaveText('Gold depositGold remaining250');
    }
  }
  await page.locator('#builder').click();
  await page.evaluate(async()=>{(await import('/keep/map.js')).resetView();});
  await frame(0);
  await click(screen(8,0));
  const move=await page.evaluate(()=>window.orders.at(-1));
  expect(move.op).toBe('move');
  expect(move.x).toBeCloseTo(cx+8);
  expect(move.y).toBeCloseTo(cy);
  const initial=(await frame(0)).arrows;
  const peak=(await frame(340)).arrows;
  const landing=(await frame(300)).arrows;
  for(const arrows of [initial,peak,landing])expect(arrows).toHaveLength(4);
  const averageY=arrows=>arrows.reduce((sum,arrow)=>sum+arrow.y,0)/arrows.length;
  expect(averageY(peak)).toBeLessThan(averageY(initial));
  expect(averageY(landing)).toBeGreaterThan(averageY(peak));
  const spread=arrows=>arrows[1].x-arrows[0].x;
  expect(spread(initial)).toBeCloseTo(1.64*scale);
  expect(spread(landing)).toBeLessThan(spread(peak));
  expect((await frame(41)).arrows).toEqual([]);
  await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Placement and orders',self:0,online:[0],
    events:[{type:'waveComplete',wave:1,gold:100}]}),game);
  await expect(page.locator('#battle-log')).toContainText('Wave 1 complete · +100 gold');
});

test('desktop and rotated phone HUDs keep their dimensions when the game state changes',async({browser,baseURL})=>{
  for(const [viewport,phone] of [[{width:1180,height:780},false],[{width:390,height:780},true]]){
    const context=await browser.newContext({baseURL,viewport,hasTouch:phone,isMobile:phone});
    try{
      const page=await context.newPage();
      await page.route('**/socket.io/socket.io.js',route=>route.fulfill({contentType:'text/javascript',body:`
        window.io=name=>({
          connected:true,
          on:(event,handler)=>{if(name==='/wildkeep'&&event==='world')window.pushWorld=handler;},
          emit:(event,data,done)=>done?.({})
        });
      `}));
      await page.goto('/keep/');
      const game=newGame();
      game.phase='prepare';
      game.builders.push({id:0,x:cx-6,y:cy,name:'Builder'});
      const push=()=>page.evaluate(game=>window.pushWorld({game,id:'test',name:'Siegefall HUD',self:0,online:[0]}),game);
      const layout=()=>page.evaluate(()=>{
        const header=document.querySelector('#hud-header');
        const rect=id=>document.querySelector(id).getBoundingClientRect().toJSON();
        return {
          boxes:['#hud-header','#field','footer','#build-tools','#build-caption'].map(rect),
          headerHeight:header.offsetHeight,
          minimapWidth:document.querySelector('#mini').offsetWidth,
          builderWidth:document.querySelector('#builder').offsetWidth,
          cursor:getComputedStyle(document.querySelector('#map')).cursor,
          wrap:getComputedStyle(header).flexWrap,
          buttonRows:[...header.children].filter(item=>item.getBoundingClientRect().width).map(item=>item.offsetTop+item.offsetHeight/2),
          overflow:header.scrollWidth-header.clientWidth
        };
      });
      await push();
      const initial=await layout();
      expect(initial.wrap).toBe('nowrap');
      expect(initial.headerHeight).toBe(phone?34:52);
      expect(initial.minimapWidth).toBe(phone?80:187);
      expect(initial.builderWidth).toBe(phone?44:56);
      expect(initial.cursor).toContain('pointing-glove.png');
      if(phone)expect(initial.overflow).toBe(0);
      expect(Math.max(...initial.buttonRows)-Math.min(...initial.buttonRows)).toBeLessThanOrEqual(1);
      await expect(page.locator('#game footer')).toBeVisible();
      await expect(page.locator('#tools')).toBeEmpty();
      await expect(page.locator('#builder')).toHaveText('Select');
      await page.locator('#builder').click();
      await expect(page.locator('#builder')).toHaveAttribute('aria-pressed','true');
      await expect(page.locator('#builder')).toHaveText('Deselect');
      expect(await page.locator('#builder-label').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
      await expect(page.locator('#stats')).toBeHidden();
      await expect(page.locator('#tools').getByRole('button',{name:'Close'})).toHaveCount(0);
      const building=await layout();
      expect(building.boxes.slice(0,3)).toEqual(initial.boxes.slice(0,3));
      game.phase='battle';
      game.wave=2;
      game.lineup={tags:['Hen']};
      game.waves=[{id:1,wave:1,total:18,remaining:0},{id:2,wave:2,total:30,remaining:0}];
      game.nextWaveTick=100;
      await push();
      expect((await layout()).boxes).toEqual(building.boxes);
      await page.locator('#wave').click();
      const waves=page.getByRole('dialog',{name:'Waves',exact:true});
      await expect(waves).toBeVisible();
      await expect(page.locator('#wave-status')).toContainText('Wave 1 · Sheep / Wave 2 · Hen');
      await expect(waves.getByRole('button',{name:/Wave 2 .*Active/})).toBeDisabled();
      game.waves.shift();
      await push();
      await expect(waves).toBeVisible();
      await expect(page.locator('#wave-status')).toHaveText('Wave 2 · Hen');
      await waves.getByRole('button',{name:'Close'}).click();
      if(phone){
        const safeLayout=await page.evaluate(()=>{
          const game=document.querySelector('#game'),header=document.querySelector('#hud-header');
          game.style.setProperty('--safe-left','59px');
          game.style.setProperty('--safe-right','34px');
          const footer=game.querySelector('footer');
          const padding=el=>[getComputedStyle(el).paddingLeft,getComputedStyle(el).paddingRight];
          return {header:padding(header),footer:padding(footer),overflow:header.scrollWidth-header.clientWidth,
            order:[...header.children].slice(0,6).map(el=>el.id)};
        });
        expect(safeLayout).toEqual({header:['59px','34px'],footer:['59px','34px'],overflow:0,
          order:['exit','name','team','lives','coins','wood']});
      }
      if(!phone){
        const field=await page.locator('#field').boundingBox();
        const builder=await page.locator('#builder').boundingBox();
        expect(field.x+field.width-builder.x-builder.width).toBe(10);
        expect(field.y+field.height-builder.y-builder.height).toBe(10);
        game.towerLimit=1;
        game.buildings=[{type:'bolt',x:cx+5,y:cy-3,ready:true,level:1}];
        await push();
        await page.locator('#tools').getByRole('button',{name:/Ballista/}).click();
        await page.mouse.click(field.x+field.width*.65,field.y+field.height*.55);
        await expect(page.getByRole('status')).toHaveText('Tower capacity reached. Increase capacity at the Town Hall.');
      }
      await page.getByRole('button',{name:'Options',exact:true}).click();
      await expect(page.getByRole('dialog',{name:'World options'})).toBeVisible();
      await expect(page.getByRole('button',{name:'God mode'})).toBeVisible();
    }finally{
      await context.close();
    }
  }
});

test('phone builder placement supports Hold and Deselect, and the minimap expands to pan',async({browser,baseURL})=>{
  const context=await browser.newContext({baseURL,viewport:{width:360,height:640},hasTouch:true,isMobile:true});
  try{
    const page=await context.newPage();
    await page.route('**/socket.io/socket.io.js',route=>route.fulfill({contentType:'text/javascript',body:`
      window.orders=[];
      window.io=name=>({
        connected:true,
        on:(event,handler)=>{if(name==='/wildkeep'&&event==='world')window.pushWorld=handler;},
        emit:(event,data,done)=>{if(event==='order')window.orders.push(data);done?.({});}
      });
    `}));
    await page.goto('/keep/');
    const game=newGame();
    Object.assign(game,{phase:'prepare',gold:12345,wood:4321});
    game.builders.push({id:0,x:cx-6,y:cy,name:'Builder'});
    await page.evaluate(game=>window.pushWorld({
      game,id:'test',name:'A Long Siegefall World Name',self:0,online:[0]
    }),game);
    const header=page.locator('#hud-header');
    expect(await header.evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
    await expect(page.locator('#options')).toBeInViewport();
    const footer=page.locator('#game footer'),palette=page.locator('#tools');
    const build=page.getByRole('button',{name:'Build',exact:true});
    const hold=page.getByRole('button',{name:'Hold',exact:true});
    const cancel=page.getByRole('button',{name:'Cancel',exact:true});
    const select=page.getByRole('button',{name:'Select builder',exact:true});
    const deselect=page.getByRole('button',{name:'Deselect builder',exact:true});
    await expect(footer).toBeVisible();
    const footerBeforeSelection=await footer.boundingBox();
    await expect(palette).toBeEmpty();
    const builderBeforeSelection=await select.boundingBox();
    await select.tap();
    await expect(deselect).toBeVisible();
    expect(await deselect.boundingBox()).toEqual(builderBeforeSelection);
    await expect(page.locator('#stats')).toBeHidden();
    await page.getByRole('button',{name:'Buildings',exact:true}).tap();
    await expect(palette.getByRole('button',{name:/Town Hall/})).toBeVisible();
    await page.getByRole('button',{name:'Towers',exact:true}).tap();
    const layout=await palette.evaluate(el=>{
      const footer=el.closest('footer').getBoundingClientRect(),count=document.querySelector('#tower-count').getBoundingClientRect();
      return {overflow:el.scrollWidth>el.clientWidth,rightGap:footer.bottom-el.getBoundingClientRect().bottom,
        countGap:footer.bottom-count.bottom,countBelow:count.right<el.getBoundingClientRect().right};
    });
    expect(layout.overflow).toBe(true);
    expect(layout.rightGap).toBeLessThanOrEqual(8);
    expect(layout.countGap).toBeLessThanOrEqual(8);
    expect(layout.countBelow).toBe(true);
    const strip=await palette.boundingBox();
    const touch=await context.newCDPSession(page);
    const x=strip.x+strip.width/2,y=strip.y+strip.height*.65;
    for(const [type,pointY] of [['touchStart',y],['touchMove',y-30],['touchMove',y-90],['touchEnd',null]]){
      await touch.send('Input.dispatchTouchEvent',{type,touchPoints:pointY==null?[]:[{x,y:pointY}]});
    }
    await expect.poll(()=>palette.evaluate(el=>el.scrollLeft)).toBeGreaterThan(50);
    await palette.evaluate(el=>{el.scrollLeft=0;});
    await touch.detach();
    const ballista=palette.getByRole('button',{name:/Ballista/});
    await ballista.dispatchEvent('mouseenter');
    await expect(page.locator('#tip')).toHaveText('Tap to move or gather');
    await ballista.tap();
    await expect(page.locator('#tip')).toContainText('Fast single shots');
    await expect(hold).toHaveAttribute('aria-pressed','false');
    await expect(build).toBeDisabled();
    const buildBox=await build.boundingBox();
    expect(buildBox.x).toBeGreaterThan(footerBeforeSelection.x+footerBeforeSelection.width);
    // Logical left-to-right is screen top-to-bottom in rotated portrait mode.
    expect(buildBox.y+buildBox.height).toBeLessThan(builderBeforeSelection.y);
    await hold.tap();
    const tapPreview=async(x,y)=>{
      const point=await page.evaluate(async tile=>{
        const {cell}=await import('/keep/map.js');
        const box=document.querySelector('#map').getBoundingClientRect();
        for(let y=box.top+10;y<box.bottom-10;y+=4)for(let x=box.left+10;x<box.right-10;x+=4){
          const {x:wx,y:wy}=cell({clientX:x,clientY:y},false);
          if(Math.abs(wx-tile.x)<.18&&Math.abs(wy-tile.y)<.18)return {x,y};
        }
      },{x,y});
      expect(point).toBeTruthy();
      await page.touchscreen.tap(point.x,point.y);
    };
    const tapTile=async(x,y)=>{
      await tapPreview(x,y);
      await expect(build).toBeEnabled();
      await build.tap();
    };
    await tapTile(cx+4,cy+3);
    await expect(hold).toHaveAttribute('aria-pressed','true');
    await expect(build).toBeDisabled();
    await tapTile(cx+6,cy+3);
    await hold.tap();
    await tapTile(cx+8,cy+3);
    await expect(hold).toBeHidden();
    expect(await page.evaluate(()=>window.orders.filter(order=>order.op==='build').map(order=>[order.x,order.y])))
      .toEqual([[cx+4,cy+3],[cx+6,cy+3],[cx+8,cy+3]]);
    await ballista.tap();
    await hold.tap();
    await cancel.tap();
    await ballista.tap();
    await expect(hold).toHaveAttribute('aria-pressed','false');
    await cancel.tap();
    game.towerLimit=1;
    game.buildings=[{type:'bolt',x:cx-7,y:cy+4,ready:true,level:1}];
    await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Siegefall',self:0,online:[0]}),game);
    await ballista.tap();
    await tapPreview(cx+4,cy+3);
    const capacityMessage='Tower capacity reached. Increase capacity at the Town Hall.';
    await expect(page.getByRole('status')).toHaveText(capacityMessage);
    await expect(build).toBeDisabled();
    await page.locator('output').evaluate(el=>{el.hidden=true;});
    const blockedBuild=await build.boundingBox();
    await page.touchscreen.tap(blockedBuild.x+blockedBuild.width/2,blockedBuild.y+blockedBuild.height/2);
    await expect(page.getByRole('status')).toHaveText(capacityMessage);
    expect(await page.evaluate(()=>window.orders.filter(order=>order.op==='build').length)).toBe(3);
    await deselect.tap();
    await expect(select).toHaveText('Select');
    await expect(footer).toBeVisible();
    await expect(palette).toBeEmpty();
    expect(await footer.boundingBox()).toEqual(footerBeforeSelection);
    const unfinished={type:'bolt',x:cx+4,y:cy+3,ready:false,level:1,paid:120};
    game.buildings=[unfinished];
    await page.evaluate(game=>window.pushWorld({game,id:'test',name:'Siegefall',self:0,online:[0]}),game);
    await tapPreview(unfinished.x,unfinished.y);
    const cancelConstruction=palette.getByRole('button',{name:'Cancel construction'});
    await expect(cancelConstruction).toBeVisible();
    await cancelConstruction.tap();
    expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'cancelBuild',x:unfinished.x,y:unfinished.y});
    await select.tap();
    await tapPreview(unfinished.x,unfinished.y);
    expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'resumeBuild',x:unfinished.x,y:unfinished.y});
    await expect(deselect).toBeVisible();
    await deselect.tap();
    const mini=page.locator('#mini');
    const original=await mini.evaluate(el=>el.offsetWidth);
    const camera=()=>page.evaluate(async()=>{
      const {cell}=await import('/keep/map.js');
      const rect=document.querySelector('#map').getBoundingClientRect();
      return cell({clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2});
    });
    const before=await camera();
    await mini.tap();
    await expect.poll(()=>mini.evaluate(el=>el.offsetWidth)).toBeGreaterThan(original*2);
    const padding=await mini.evaluate(el=>{
      const controls=el.parentElement,field=controls.parentElement;
      return [controls.offsetTop,controls.offsetLeft,field.clientHeight-controls.offsetTop-controls.offsetHeight];
    });
    expect(padding).toEqual([10,10,10]);
    expect(await camera()).toEqual(before);
    const box=await mini.boundingBox();
    await page.touchscreen.tap(box.x+box.width*.27,box.y+box.height*.27);
    await expect.poll(camera).not.toEqual(before);
    await page.locator('#options').tap();
    const options=page.getByRole('dialog',{name:'World options'});
    await expect(options).toBeVisible();
    expect(await mini.evaluate(el=>el.offsetWidth)).toBe(original);
    await options.getByRole('button',{name:'Close'}).tap();
    await page.setViewportSize({width:568,height:320});
    expect(await header.evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
    await expect(page.locator('#options')).toBeInViewport({ratio:1});
  }finally{
    await context.close();
  }
});

test('Siegefall selection shows ability cooldowns and currently received auras',async({page})=>{
  const directory=mkdtempSync(join(tmpdir(),'siegefall-abilities-'));
  const id='dcba'.repeat(4),member='b'.repeat(64);
  const game=newGame();
  const tower={type:'roots',x:cx+5,y:cy+3,ready:true,level:2};
  const auras=[
    {aura:'damage',x:cx+8,y:cy+3},
    {aura:'speed',x:cx+8,y:cy+6},
    {aura:'precision',x:cx+5,y:cy+7}
  ];
  Object.assign(game,{phase:'prepare',gold:2000});
  game.builders.push({id:0,x:cx-6,y:cy-2,name:'Builder'});
  game.buildings=[tower,...auras.map(aura=>({...aura,type:'aura',ready:true,level:2}))];
  game.enemies.push({id:100,kind:'sheep',x:cx+5,y:cy+1,hp:100,max:100,speed:0});
  writeFileSync(join(directory,id+'.json'),JSON.stringify({id,name:'Ability test',members:[member],game}));
  const server=createPartyServer({worldDirectory:directory});
  await new Promise(resolve=>server.http.listen(0,'127.0.0.1',resolve));
  try{
    await page.setViewportSize({width:1180,height:780});
    await page.addInitScript(member=>localStorage.setItem('wildkeep-key',member),member);
    await page.goto('http://127.0.0.1:'+server.http.address().port+'/keep/?world='+id);
    await expect(page.locator('#coins')).toContainText('2000');
    const palette=page.locator('#tools');
    await page.locator('#builder').click();
    const canvas=await page.locator('#map').boundingBox();
    const scale=Math.max(canvas.width/21,canvas.height/11,30)*.57;
    const angle=Math.PI*.303;
    const select=({x,y})=>page.mouse.click(canvas.x+canvas.width/2+(x-cx+.5)*scale,
      canvas.y+canvas.height/2+((y-cy+.5)*Math.sin(angle)-(elevation(x,y)+.2)*Math.cos(angle))*scale);
    for(const [index,name] of ['Damage aura','Speed aura','Precision aura'].entries()){
      await select(auras[index]);
      await expect(palette.getByRole('button',{name,exact:true})).toBeVisible();
      const icon='upgrade-aura-'+auras[index].aura;
      await expect(page.locator('#stats img')).toHaveAttribute('src','portraits/'+icon+'.webp');
      await expect(palette.locator('.upgrade-card img')).toHaveAttribute('src','portraits/'+icon+'-2.webp');
      await expect(palette.getByRole('group',{name:'Auras received'})).toHaveCount(0);
    }
    await select(tower);
    const ability=palette.getByRole('button',{name:'Entanglement',exact:true});
    await expect(ability).toBeVisible();
    await expect(page.locator('#stats img')).toHaveAttribute('src','portraits/upgrade-roots-2.webp');
    await expect(page.locator('#stats dd.stat-boosted')).toHaveCount(1);
    await expect(palette.locator('.upgrade-card img')).toHaveAttribute('src','portraits/upgrade-roots-3.webp');
    await expect.poll(()=>ability.locator('img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
    const received=palette.getByRole('group',{name:'Auras received'});
    await expect(received.getByRole('button')).toHaveText(['Damage aura','Speed aura','Precision aura']);
    await expect(received.getByRole('button',{name:'Speed aura'})).toHaveAttribute('title','+25% attack speed');
    const cooldown=palette.getByRole('progressbar',{name:'Entanglement cooldown'});
    await expect(cooldown).toBeHidden();
    await page.locator('#start').click();
    await expect(cooldown).toBeVisible();
    await expect.poll(()=>cooldown.evaluate(bar=>bar.value)).toBeGreaterThan(0);
    await select(auras[0]);
    await palette.getByRole('button',{name:/Sell for/}).click();
    await select(tower);
    await expect(received.getByRole('button')).toHaveText(['Speed aura','Precision aura']);
  }finally{
    await page.goto('about:blank');
    await server.close();
    rmSync(directory,{recursive:true,force:true});
  }
});

test('Siegefall shows corrosion only on selection, marks ownership, and opens gold trades',async({page})=>{
  await page.setViewportSize({width:1180,height:780});
  await page.route('**/socket.io/socket.io.js',route=>route.fulfill({contentType:'text/javascript',body:`
    window.orders=[];
    window.io=name=>({
      connected:true,
      on:(event,handler)=>{if(name==='/wildkeep'&&event==='world')window.pushWorld=handler;},
      emit:(event,data,done)=>{if(event==='order')window.orders.push(data);done?.({});}
    });
  `}));
  await page.goto('/keep/');
  const game=newGame();
  Object.assign(game,{phase:'prepare',wood:14});
  game.builders.push({id:0,x:cx-5,y:cy,name:'Morgan'},{
    id:1,x:cx+5,y:cy,name:'Robin',spawnSlot:1
  },{
    id:10,x:cx+5,y:cy+2,name:'Architect',spawnSlot:2,bot:true
  });
  const trade={type:'trade',owner:0,ready:true,level:1,x:cx+7,y:cy+5};
  const corrosion={type:'corrosion',owner:0,ready:true,level:1,x:cx+4,y:cy-5};
  const aura={type:'aura',owner:1,ready:true,level:2,aura:'precision',x:cx-6,y:cy+4};
  game.buildings=[trade,corrosion,aura];
  game.enemies=[{id:10,kind:'sheep',x:cx+8,y:cy-2,hp:25,max:50,armor:50,corroded:.2}];
  await page.evaluate(async game=>{
    const {Object3D}=await import('/keep/three/three.module.js');
    const add=Object3D.prototype.add;
    window.effects=[];
    Object3D.prototype.add=function(...items){
      for(const item of items){
        if(item.material?.color&&item.geometry)window.effects.push([item.geometry.type,item.material.color.getHex()]);
      }
      return add.apply(this,items);
    };
    const hud=document.querySelector('#overlay').getContext('2d');
    const mini=document.querySelector('#mini').getContext('2d');
    for(const [ctx,method,slot] of [[hud,'stroke','strokes'],[hud,'fillRect','bars'],[mini,'fillRect','points'],[mini,'drawImage','icons']]){
      const original=ctx[method];
      window[slot]=[];
      ctx[method]=function(...args){
        window[slot].push(method==='drawImage'?args[0].src:[this.strokeStyle,this.fillStyle,...args]);
        return original.apply(this,args);
      };
    }
    window.pushWorld({game,id:'test',name:'Trade and corrosion',self:0,online:[0,1]});
  },game);
  await expect(page.locator('#wood')).toHaveText('● 14');
  await expect.poll(()=>page.evaluate(()=>window.icons.some(src=>src?.endsWith('/builder.webp')))).toBe(true);
  const frame=await page.evaluate(()=>({points:window.points,bars:window.bars,effects:window.effects}));
  expect(frame.points.some(([,color,x,y])=>color==='#ffffff'&&x===trade.x-.5&&y===trade.y-.5)).toBe(true);
  expect(frame.points.some(([,color,x,y])=>color==='#c74436'&&x===aura.x-.5&&y===aura.y-.5)).toBe(true);
  expect(frame.points.some(([,color,x,y])=>color==='#c74436'&&x===cx+4&&y===cy-1)).toBe(true);
  expect(frame.bars.some(bar=>bar[1]==='#fd5340'&&bar.at(-1)===4)).toBe(true);
  expect(frame.effects).toContainEqual(['SphereGeometry',0x79f263]);
  expect(frame.effects).not.toContainEqual(['RingGeometry',0x49e7bf]);
  await page.evaluate(({game,cx,cy})=>window.pushWorld({
    game,id:'test',name:'Trade and corrosion',self:0,online:[0,1],
    sounds:[{name:'cannon-hit',x:cx+6,y:cy,blastRadius:2.4}]
  }),{game,cx,cy});
  await expect.poll(()=>page.evaluate(()=>window.effects.some(([shape,color])=>shape==='IcosahedronGeometry'&&color===0xff7321))).toBe(true);
  expect(await page.evaluate(()=>window.effects)).not.toContainEqual(['RingGeometry',0xffa347]);

  await page.evaluate(()=>{window.strokes=[];});
  await page.locator('#builder').click();
  await expect.poll(()=>page.evaluate(()=>window.strokes.some(([color])=>color==='#b5ff62'))).toBe(true);
  await page.getByRole('button',{name:'Buildings',exact:true}).click();
  await expect(page.locator('#tools .plan')).toHaveText([
    /^Town Hall/,/^Research Center/,/^Forge/,/^Academy/,/^Lumber mill/,/^Bank/,/^Trade Center/
  ]);
  await expect(page.locator('#tools').getByRole('button',{name:/Trade Center/})).toBeDisabled();
  const canvas=await page.locator('#map').boundingBox();
  const scale=Math.max(canvas.width/21,canvas.height/11,30)*.57;
  const angle=Math.PI*.303;
  const select=async site=>{
    await page.evaluate(()=>{window.strokes=[];});
    await page.mouse.click(canvas.x+canvas.width/2+(site.x+.5-cx)*scale,
      canvas.y+canvas.height/2+((site.y+.5-cy)*Math.sin(angle)-.18*Math.cos(angle))*scale);
  };
  await select({x:game.enemies[0].x-.5,y:game.enemies[0].y-.5});
  await expect(page.locator('#stats')).toContainText('Sheep');
  await expect(page.locator('#stats')).not.toContainText('Attack damage');
  await expect(page.locator('#stats dd.stat-reduced')).toHaveText('40%');
  await expect.poll(()=>page.evaluate(()=>window.strokes.some(([color])=>color==='#ff5c54'))).toBe(true);
  await select(corrosion);
  await expect(page.locator('#stats')).toContainText('Corrosion');
  await expect.poll(()=>page.evaluate(()=>window.strokes.some(([color])=>color==='#b5ff62'))).toBe(true);
  await select(aura);
  await expect(page.locator('#stats')).toContainText('Precision');
  await expect.poll(()=>page.evaluate(()=>window.strokes.some(([color])=>color==='#ffffff'))).toBe(true);
  await select(trade);
  await expect(page.getByRole('button',{name:'Send gold to Architect'})).toBeEnabled();
  await page.getByRole('button',{name:'Send gold to Robin'}).click();
  await expect(page.getByRole('dialog',{name:'Send gold to Robin'})).toBeVisible();
  const amount=page.getByRole('spinbutton',{name:'Gold amount'});
  const send=page.getByRole('button',{name:'Send gold',exact:true});
  await expect(amount).toHaveAttribute('max','500');
  await amount.fill('501');
  await expect(send).toBeDisabled();
  await amount.fill('75');
  await send.click();
  await expect(page.getByRole('status')).toHaveText('Sent 75 gold to Robin.');
  expect(await page.evaluate(()=>window.orders.at(-1))).toMatchObject({op:'sendGold',x:trade.x,y:trade.y,recipient:1,amount:75});
});

test('mobile battles pace frames, adapt 3D resolution and reuse visible hits',async({browser,baseURL})=>{
  const page=await browser.newPage({baseURL,viewport:{width:844,height:390},hasTouch:true,deviceScaleFactor:3});
  try{
    await page.route('**/socket.io/socket.io.js',route=>route.fulfill({contentType:'text/javascript',body:`
      window.io=name=>({
        connected:true,
        on:(event,handler)=>{if(name==='/wildkeep'&&event==='world')window.pushWorld=handler;},
        emit:()=>{}
      });
      const schedule=window.requestAnimationFrame;
      window.requestAnimationFrame=callback=>{
        if(callback.name==='frame')window.renderFrame=callback;
        else return schedule(callback);
      };
    `}));
    await page.goto('/keep/');
    const game=newGame();
    Object.assign(game,{phase:'battle',wave:1,lineup:{tags:[]}});
    game.builders.push({id:0,x:cx-7,y:cy,name:'Builder'});
    game.enemies=Array.from({length:12},(_,id)=>({id,kind:'sheep',x:cx-6+id,y:cy-2,hp:25,max:50}));
    const result=await page.evaluate(async({game,cx,cy})=>{
      const {mobileFrame}=await import('/keep/mobile.js');
      const {playImpact,clearBattleEffects,pickTarget}=await import('/keep/map.js');
      const {Scene}=await import('/keep/three/three.module.js');
      const map=document.querySelector('#map'),hud=document.querySelector('#overlay');
      const world={game,id:'test',name:'Battle',self:0,online:[0]};
      window.pushWorld(world);
      window.renderFrame(0);
      const sizes=()=>[map.width,hud.width];
      const full=sizes();
      const rect=map.getBoundingClientRect();
      const target=pickTarget({clientX:rect.left+rect.width/2-5*rect.width/21,
        clientY:rect.top+rect.height/2-1.8*rect.width/21,pointerType:'touch'},game);
      const hits=[];
      const add=Scene.prototype.add;
      Scene.prototype.add=function(root){
        hits.push(root);
        return add.call(this,root);
      };
      const hit={x:cx,y:cy,name:'cannon-hit',blastRadius:2};
      playImpact({...hit,x:cx+60});
      playImpact(hit);
      playImpact(hit);
      clearBattleEffects();
      playImpact(hit);
      Scene.prototype.add=add;

      // Feed the clock directly between real draws so GPU speed cannot bias the test.
      for(let i=1;i<20;i++)mobileFrame(i*50);
      window.renderFrame(1000);
      const medium=sizes();
      for(let i=1;i<20;i++)mobileFrame(1000+i*50);
      window.renderFrame(2000);
      const low=sizes();
      let frames=0;
      for(let i=1;i<=1320;i++)if(mobileFrame(2000+i*1000/120))frames++;
      window.renderFrame(13034);
      return {full,medium,low,recovered:sizes(),frames,target,hits:hits.length,reused:hits[0]===hits[1]};
    },{game,cx,cy});
    expect(result).toMatchObject({full:[1350,844],medium:[1055,844],low:[844,844],recovered:[1350,844],
      frames:330,target:{enemy:1},hits:2,reused:true});
  }finally{
    await page.close();
  }
});

test('Siegefall tower tiers have distinct models and all rigs have finite transforms',async({page})=>{
  await page.route('**/keep/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto('/keep/');
  const invalid=await page.evaluate(async()=>{
    const {castle,building,character,walk,drawBow,foundation,scaffolding,constructionClouds,smoke}=await import('./models.js');
    const {plans,waveRules,waveCount}=await import('./rules.js');
    const models={castle:castle(),foundation:foundation(),site:scaffolding(),builder:character('builder',0x278bea)};
    smoke(models.site,.6);
    models.upgradeClouds=constructionClouds();
    smoke(models.upgradeClouds,.6);
    if(!models.upgradeClouds.userData.dust.visible)throw new Error('Upgrade clouds must render without scaffolding');
    for(const type of Object.keys(plans))models[type]=building(type);
    const signature=model=>{
      const geometry=[];
      model.traverse(part=>{
        if(part.isMesh)geometry.push([part.geometry.attributes.position.count,part.material.color?.getHex(),
          part.count,part.position.toArray(),part.scale.toArray()]);
      });
      return JSON.stringify(geometry);
    };
    for(const type of ['bolt','cannon','frost','glaive','sniper','poison','flame','beam','roots','corrosion']){
      models[type+'2']=building(type,2);
      models[type+'3']=building(type,3);
      if(new Set([models[type],models[type+'2'],models[type+'3']].map(signature)).size!==3){
        throw new Error('Tower tiers must differ visually '+type);
      }
    }
    for(const [type,max] of [['research',4],['forge',3],['works',3],['academy',3],['trade',1]]){
      const tiers=Array.from({length:max},(_,i)=>building(type,i+1));
      if(new Set(tiers.map(signature)).size!==max)throw new Error('Building tiers must differ visually '+type);
      tiers.forEach((model,index)=>{models[type+(index+1)]=model;});
    }
    models.damageAura=building('aura',2,'damage');
    models.speedAura=building('aura',2,'speed');
    models.precisionAura=building('aura',2,'precision');
    if(new Set([models.aura,models.damageAura,models.speedAura,models.precisionAura].map(signature)).size!==4){
      throw new Error('Inactive, damage, speed, and precision auras must have distinct models');
    }
    for(const type of ['damage','speed','precision']){
      const tiers=[2,3,4].map(level=>building('aura',level,type));
      if(new Set(tiers.map(signature)).size!==3)throw new Error('Aura tiers must differ visually '+type);
    }
    const {head,gun}=models.bolt.userData;
    const [string]=head.userData.strings;
    drawBow(head,.5,plans.bolt.reload);
    const released=string.position.x;
    drawBow(head,plans.bolt.reload,plans.bolt.reload);
    if(string.position.x>=released||gun.parent!==head||string.parent!==head){
      throw new Error('Ballista must draw back independently of the rotating carriage');
    }
    if(waveCount!==100)throw new Error('Campaign must have 100 waves');
    const newModels=new Set();
    for(let wave=1;wave<=waveCount;wave++){
      const {kind,flying,boss}=waveRules(wave);
      if(models[kind])throw new Error('Duplicate wave model '+kind);
      const unit=character(kind,undefined,flying,boss);
      walk(unit,.5,true);
      if(flying&&(!unit.userData.glide&&unit.userData.wings?.length!==2||unit.userData.legs.length))throw new Error(kind);
      if(!flying&&!unit.userData.legs.length&&!unit.userData.glide)throw new Error(kind);
      if(wave>30){
        const look=signature(unit);
        if(newModels.has(look))throw new Error('Reused campaign model '+kind);
        newModels.add(look);
      }
      models[kind]=unit;
    }
    const errors=[];
    for(const [name,model] of Object.entries(models)){
      model.updateMatrixWorld();
      model.traverse(part=>{
        if(!part.matrixWorld.elements.every(Number.isFinite)||
          (part.isInstancedMesh&&!part.instanceMatrix.array.every(Number.isFinite)))errors.push(name);
      });
    }
    return errors;
  });
  expect(invalid).toEqual([]);
});

test('Siegefall swaps Sell for Cancel during upgrades and restores the description after hover',async({page})=>{
  const directory=mkdtempSync(join(tmpdir(),'siegefall-upgrades-'));
  const id='abcd'.repeat(4),member='a'.repeat(64);
  const game=newGame();
  Object.assign(game,{phase:'prepare',gold:3000});
  game.builders.push({id:0,x:cx-6,y:cy-2,name:'Builder'});
  const sites=[['works',12,-7],['bank',14,6],['research',-10,7],['bolt',5,3],['cannon',5,-4]];
  game.buildings=sites.map(([type,x,y])=>({type,x:cx+x,y:cy+y,ready:true,level:1}));
  game.buildings.at(-1).owner=1;
  game.enemies.push({id:100,kind:'sheep',x:cx-6,y:cy+4,hp:20,max:20});
  writeFileSync(join(directory,id+'.json'),JSON.stringify({id,name:'Upgrade test',members:[member],game}));
  const server=createPartyServer({worldDirectory:directory});
  await new Promise(resolve=>server.http.listen(0,'127.0.0.1',resolve));
  try{
    await page.setViewportSize({width:1180,height:780});
    await page.addInitScript(member=>localStorage.setItem('wildkeep-key',member),member);
    await page.goto('http://127.0.0.1:'+server.http.address().port+'/keep/?world='+id);
    const palette=page.locator('#tools');
    const coins=page.locator('#coins');
    await expect(coins).toContainText('3000');
    await page.locator('#builder').click();
    await page.locator('#tab-buildings').click();
    for(const name of ['Town Hall','Bank','Research Center']){
      await expect(palette.getByRole('button',{name:new RegExp(name)})).toBeVisible();
    }
    await expect(palette.getByRole('button',{name:/Research Center/})).toBeDisabled();
    await expect(palette.getByRole('button',{name:/Research Center/})).toContainText('Built');
    const angle=Math.PI*.303;
    const pick=async(x,y,lift=0,dx=0)=>{
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const canvas=await page.locator('#map').boundingBox();
      const scale=Math.max(canvas.width/21,canvas.height/11,30)*.57;
      await page.mouse.click(canvas.x+canvas.width/2+x*scale+dx,
        canvas.y+canvas.height/2+(y*Math.sin(angle)-lift*Math.cos(angle))*scale);
    };
    const selectSite=async([,x,y])=>pick(x+.5,y+.5,elevation(cx+x,cy+y)+.2);
    const footer=page.locator('#game footer');
    const footerBefore=await footer.boundingBox();
    await selectSite(sites[0]);
    await expect(page.locator('#stats')).toContainText('Town Hall');
    const buildSpeed=palette.getByRole('button',{name:/Build speed 1/});
    await expect(buildSpeed).toHaveAttribute('aria-disabled','false');
    await expect.poll(()=>buildSpeed.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
    expect(await footer.boundingBox()).toEqual(footerBefore);
    await selectSite(sites[4]);
    await expect(page.locator('#stats')).toContainText('Cannon tower');
    const selectionColors=await page.evaluate(async()=>{
      const hud=document.querySelector('#overlay').getContext('2d');
      const stroke=hud.stroke,strokeRect=hud.strokeRect,colors=[];
      hud.stroke=function(...args){colors.push(this.strokeStyle);return stroke.apply(this,args);};
      hud.strokeRect=function(...args){colors.push(this.strokeStyle);return strokeRect.apply(this,args);};
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      hud.stroke=stroke;
      hud.strokeRect=strokeRect;
      return colors;
    });
    expect(selectionColors.filter(color=>color==='#ffffff').length).toBeGreaterThanOrEqual(2);
    for(const name of [/Level 2/,/Sell for/,/Splash damage/]){
      const control=palette.getByRole('button',{name});
      await expect(control).toBeVisible();
      await expect(control).toBeDisabled();
    }
    await expect(palette.getByRole('button',{name:'Close'})).toHaveCount(0);
    await expect(coins).toContainText('3000');
    await pick(-6,4,1.46*.72,10);
    await expect(page.locator('#stats')).toContainText('Sheep');
    await selectSite(sites[3]);
    const cancel=palette.getByRole('button',{name:'Cancel upgrade'});
    const progress=palette.getByRole('progressbar');
    const sell=palette.getByRole('button',{name:/Sell for 60 gold \(50%/});
    await expect(cancel).toHaveCount(0);
    await sell.hover();
    await expect(page.locator('#tip')).toContainText('Sell for 60 gold');
    await page.locator('#map').hover({position:{x:100,y:100}});
    await expect(page.locator('#tip')).toContainText('Fast single shots');
    await palette.getByRole('button',{name:/Level 2/}).click();
    await expect(progress).toBeVisible();
    await expect.poll(async()=>Number(await progress.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    await expect(cancel).toBeVisible();
    await expect(sell).toHaveCount(0);
    await pick(0,6);
    await expect(progress).toHaveCount(0);
    await expect(coins).toContainText('2750');
    await selectSite(sites[3]);
    await cancel.click();
    await expect(coins).toContainText('3000');
    await expect(progress).toHaveCount(0);
    await selectSite(sites[1]);
    await page.locator('#speed').click();
    await page.locator('#speed').click();
    const waveReward=palette.getByRole('button',{name:/Wave reward · Lv 1/});
    await expect(page.locator('#stats')).toContainText('100 gold');
    await waveReward.click();
    await expect(progress).toBeVisible();
    await expect(page.locator('#stats')).toContainText('200 gold',{timeout:10000});
    await palette.getByRole('button',{name:/Sale refund · Lv 1/}).click();
    await expect(progress).toBeVisible();
    await expect(page.locator('#stats')).toContainText('60%',{timeout:10000});
    await expect(cancel).toHaveCount(0);
    await expect(palette.getByRole('button',{name:/Sell for 120 gold \(60%/})).toBeVisible();
    await selectSite(sites[2]);
    await expect(page.locator('#stats')).toContainText('Research Center');
    const auraRange=palette.getByRole('button',{name:/Aura range · Lv 1/});
    await expect(auraRange).toHaveCount(0);
    await expect(page.locator('#stats')).not.toContainText('Aura range');
    const centerUpgrade=palette.getByRole('button',{name:/Research Center level 2/});
    await expect(centerUpgrade).toContainText('1200 gold');
    await expect.poll(()=>centerUpgrade.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
    await centerUpgrade.click();
    await expect(page.locator('#stats')).toContainText('2 / 4',{timeout:10000});
    const levelThree=palette.getByRole('button',{name:/Research Center level 3/});
    await expect(levelThree).toContainText('2500 gold');
    await expect(levelThree).toHaveAttribute('title',/Upgrade time 20s/);
    await auraRange.click();
    await expect(progress).toBeVisible();
    await expect(page.locator('#stats')).toContainText('8.75 tiles',{timeout:10000});
    await page.locator('#wave').click();
    await page.locator('#wave-options').getByText('91–100 · The Infernal Dominion').click();
    const finale=page.locator('#wave-options').getByRole('button',{name:/Wave 100.*Satan/});
    await expect(finale).toBeVisible();
    await expect.poll(()=>finale.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
    const finalCue=page.waitForResponse(response=>response.url().endsWith('/audio/select-satan.mp3'));
    await finale.click();
    await expect(page.locator('#wave')).toContainText('Wave 100');
    expect((await finalCue).ok()).toBe(true);
  }finally{
    await page.goto('about:blank');
    await server.close();
    rmSync(directory,{recursive:true,force:true});
  }
});
