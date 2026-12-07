import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
await fs.mkdir('artifacts',{recursive:true});
const base=process.env.TEST_URL||'http://localhost:4174';
const report=[];
for(const [name,type] of [['chromium',chromium],['webkit',webkit]]) {
  const browser=await type.launch({headless:true});
  const context=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const page=await context.newPage(),errors=[];page.on('pageerror',err=>errors.push(err.message));
  page.on('response',res=>{if(res.status()>=400)errors.push(`${res.status()} ${res.url()}`);});
  await page.goto(`${base}/?qa`);await page.locator('#start').waitFor();
  await page.screenshot({path:`artifacts/${name}-home.png`});
  await page.locator('#start').click();
  await page.waitForFunction(()=>window.__qa?.game.phase==='answering');
  await page.evaluate(()=>window.__qa.force());
  await page.screenshot({path:`artifacts/${name}-normal.png`});
  const scoreBefore=await page.evaluate(()=>window.__qa.game.score);
  const answer=await page.evaluate(()=>window.__qa.game.question.meaning);
  await page.locator('.choice').filter({hasText:answer}).click();
  assert.ok(await page.evaluate(s=>window.__qa.game.score>s,scoreBefore));
  const stopped=await page.evaluate(()=>window.__qa.game.remaining);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>window.__qa.game.remaining),stopped,'feedback clock freeze');
  await page.waitForFunction(()=>window.__qa.game.phase==='answering');
  await page.locator('#pause').click();const paused=await page.evaluate(()=>window.__qa.game.remaining);
  await page.waitForTimeout(250);assert.equal(await page.evaluate(()=>window.__qa.game.remaining),paused);
  await page.locator('#resume').click();await page.waitForTimeout(80);
  assert.ok(await page.evaluate(p=>window.__qa.game.remaining<p,paused));
  for(let round=1;round<=5;round++) {
    await page.evaluate(r=>window.__qa.force({round:r,combo:3+r*3}),round);
    await page.screenshot({path:`artifacts/${name}-round-${round}.png`});
    assert.equal(await page.locator('#cabinet').getAttribute('data-round'),String(round));
    assert.ok((await page.locator('#question-time').textContent()).startsWith('2.')||(await page.locator('#question-time').textContent()).startsWith('3.'));
  }
  await page.evaluate(()=>window.__qa.cutin('rainbow'));
  await page.screenshot({path:`artifacts/${name}-cutin.png`});
  const cutinTime=await page.evaluate(()=>window.__qa.game.remaining);await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>window.__qa.game.remaining),cutinTime);
  await page.evaluate(()=>window.__qa.force({round:3,combo:10}));
  const wrong=await page.evaluate(()=>window.__qa.game.question.choices.find(c=>c!==window.__qa.game.question.meaning));
  await page.locator('.choice').filter({hasText:wrong}).click();
  assert.equal(await page.evaluate(()=>window.__qa.game.combo),0);assert.ok((await page.locator('#cabinet').getAttribute('class')).includes('cold'));
  await page.screenshot({path:`artifacts/${name}-miss.png`});
  await page.evaluate(()=>window.__qa.force({remaining:.05}));await page.waitForSelector('#results:not([hidden])');
  await page.screenshot({path:`artifacts/${name}-result.png`});
  await page.locator('#review-open').click();assert.equal(await page.locator('.review-item').count(),1);
  await page.getByRole('button',{name:'復習を閉じる'}).click();
  await page.locator('#replay').click();await page.waitForFunction(()=>window.__qa.game.phase==='answering');
  assert.equal(await page.evaluate(()=>window.__qa.game.score),0);
  await page.locator('#pause').click();
  await page.waitForFunction(()=>document.querySelector('#cabinet').getAnimations().every(a=>a.playState!=='running'));
  for(const [width,height] of [[430,932],[402,874],[440,956],[393,700],[852,393],[1280,800]]){
    await page.setViewportSize({width,height});
    await page.waitForFunction(({width,height})=>{const r=document.querySelector('#cabinet').getBoundingClientRect();return r.x>=-1&&r.y>=-1&&r.right<=width+1&&r.bottom<=height+1;},{width,height});
    const bounds=await page.locator('#cabinet').boundingBox();assert.ok(bounds.x>=-1&&bounds.y>=-1&&bounds.x+bounds.width<=width+1&&bounds.y+bounds.height<=height+1,`cabinet fits ${width}x${height}`);
    const choices=await page.locator('.choice').all();for(const choice of choices){const r=await choice.boundingBox();assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=width+1&&r.y+r.height<=height+1,'choice fits');}
  }
  assert.deepEqual(errors,[],`${name} console and network errors`);
  report.push({browser:name,status:'pass',screenshots:10,viewports:7});
  await browser.close();
}
await fs.writeFile('artifacts/browser-report.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
