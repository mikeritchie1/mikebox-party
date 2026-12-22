import {test,expect} from '@playwright/test';
import {io} from 'socket.io-client';
import {createPartyServer} from '../../server.js';
test('drawing room tiles use the same paper background as the game on the neutral dashboard',async({page})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${party.http.address().port}`,socket=io(base,{transports:['websocket']});
 try{
  await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);});await new Promise((resolve,reject)=>socket.emit('create-room',{game:'drawing',name:'Paper room'},result=>result.ok?resolve(result):reject(new Error(result.error))));
  await page.goto(base);await page.getByRole('button',{name:'Drawing Game',exact:true}).click();const tile=page.locator('.room-tile.drawing-room');await expect(tile).toBeVisible();await expect(page.locator('body')).not.toHaveClass(/drawing-theme/);await expect(tile).toHaveCSS('background-color','rgb(241, 235, 222)');expect(await tile.evaluate(e=>getComputedStyle(e).backgroundImage)).toContain('feTurbulence');await expect(tile.locator('.room-host strong')).toHaveCSS('color','rgb(48, 45, 59)');await page.screenshot({path:'test-results/drawing-paper-room.png'});
 }finally{socket.disconnect();await page.goto('about:blank');await party.close();}
});
