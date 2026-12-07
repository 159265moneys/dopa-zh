import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
await fs.mkdir('artifacts',{recursive:true});
for(const [name,type] of [['chrome',chromium]]) {
  const browser=await type.launch({channel:'chrome',headless:true});const context=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://localhost:4174/?qa');await page.locator('#records-open').click();
  assert.ok(await page.locator('.history-empty').isVisible());await page.locator('#records-home').click();
  await page.screenshot({path:`artifacts/${name}-new-home.png`});
  await page.locator('#start').click();await page.waitForFunction(()=>window.__qa.game.phase==='answering');
  for(let i=0;i<6;i++) {
    await page.evaluate(i=>window.__qa.force({combo:i,remaining:95-i}),i);
    const answer=await page.evaluate(()=>window.__qa.game.question.meaning);
    await page.locator('.choice').filter({hasText:answer}).click();
  }
  await page.evaluate(()=>window.__qa.force({remaining:.02}));await page.waitForSelector('#results:not([hidden])');
  const score=await page.locator('#final-score').textContent();assert.notEqual(score,'0');
  assert.equal(await page.locator('#result-hits').textContent(),'6/6');
  await page.screenshot({path:`artifacts/${name}-new-results.png`});
  await page.locator('#home-open').click();await page.locator('#last-result').click();assert.equal(await page.locator('#final-score').textContent(),score);
  await page.locator('#result-records').click();assert.equal(await page.locator('.history-item').count(),1);assert.equal(await page.locator('#records-plays').textContent(),'1');
  await page.screenshot({path:`artifacts/${name}-new-records.png`});
  await page.locator('.history-item').click();await page.locator('#review-open').click();assert.equal(await page.locator('.review-empty').textContent(),'ALL CLEAR!');
  await page.getByRole('button',{name:'復習を閉じる'}).click();await page.reload();
  await page.locator('#last-result').click();assert.equal(await page.locator('#final-score').textContent(),score);
  await page.locator('#replay').click();await page.waitForFunction(()=>window.__qa.game.phase==='answering');
  await page.locator('#pause').click();await page.locator('#restart').click();await page.waitForFunction(()=>window.__qa.game.phase==='answering');
  assert.equal(await page.evaluate(()=>window.__qa.game.score),0);await page.locator('#pause').click();await page.locator('#pause-home').click();
  assert.ok(await page.locator('#home').isVisible());await page.locator('#records-open').click();assert.equal(await page.locator('.history-item').count(),3);
  await page.locator('#records-play').click();await page.waitForFunction(()=>window.__qa.game.phase==='answering');
  for(let round=1;round<=5;round++) {
    await page.evaluate(round=>window.__qa.force({round,combo:6}),round);
    const style=await page.locator('.choice').first().evaluate(el=>({bg:getComputedStyle(el).backgroundImage,color:getComputedStyle(el).color,animation:getComputedStyle(el).animationName,shadow:getComputedStyle(el).boxShadow}));
    assert.ok(style.bg.includes('linear-gradient'));assert.ok(style.animation.includes('choice-'));assert.notEqual(style.shadow,'none');
    await page.screenshot({path:`artifacts/${name}-buttons-${round}.png`});
  }
  for(const variant of ['full','frame','diagonal','shutter']) {
    await page.evaluate(variant=>window.__qa.cutin('gold',variant),variant);
    const remaining=await page.evaluate(()=>window.__qa.game.remaining);await page.waitForTimeout(220);
    assert.equal(await page.evaluate(()=>window.__qa.game.remaining),remaining);
    assert.equal(await page.locator('#cutin').getAttribute('data-variant'),variant);
    await page.screenshot({path:`artifacts/${name}-cutin-${variant}.png`});
  }
  await page.evaluate(()=>window.__qa.force());await page.waitForSelector('#fighter.sprite-actor');
  const positions=new Set();for(let i=0;i<6;i++){positions.add(await page.locator('#fighter').evaluate(el=>el.style.backgroundPosition));await page.waitForTimeout(130);}
  assert.ok(positions.size>1,'sprite sheet advances between frames');
  assert.deepEqual(errors,[]);console.log(`${name}: persisted results, navigation, 5 button themes, 4 cut-ins, animated sprites PASS`);
  await browser.close();
}
