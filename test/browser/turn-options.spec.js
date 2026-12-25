import {test,expect} from '@playwright/test';

for(const game of ['Durak','Shithead','Love Letter']){
 test(`${game} lobby turn limits start correctly and put unlimited first`,async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:game,exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();
  const duration=page.getByLabel('Turn duration',{exact:true}),previous=page.getByRole('button',{name:'Previous turn duration'}),next=page.getByRole('button',{name:'Next turn duration'});
  await expect(duration).toHaveText(game==='Shithead'?'Default':'30 seconds');
  for(const choice of game==='Shithead'?['No time limit']:['15 seconds','No time limit']){await previous.click();await expect(duration).toHaveText(choice);}
  await expect(duration).toHaveText('No time limit');await expect(previous).toBeDisabled();
  const choices=game==='Shithead'?['Default','15 seconds','30 seconds','45 seconds','1 minute']:['15 seconds','30 seconds','45 seconds','1 minute'];
  for(const choice of choices){await next.click();await expect(duration).toHaveText(choice);}
  await expect(next).toBeDisabled();
  const gap=await duration.evaluate(el=>{const left=el.previousElementSibling.getBoundingClientRect(),text=el.getBoundingClientRect(),right=el.nextElementSibling.getBoundingClientRect();return Math.max(text.left-left.right,right.left-text.right)});
  expect(gap).toBeLessThan(12);
 });
}
