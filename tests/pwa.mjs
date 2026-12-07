import {chromium} from 'playwright';
import assert from 'node:assert/strict';
for(const [name,type] of [['chrome',chromium]]) {
  const browser=await type.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  await page.goto('http://localhost:4181/');
  await page.evaluate(async()=>{await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const files=await page.evaluate(async()=>{const keys=await caches.keys();return (await (await caches.open(keys.find(k=>k.startsWith('zh-rush-')))).keys()).length;});
  assert.ok(files>=60);
  await context.setOffline(true);await page.reload();await page.locator('#start').click();
  await page.waitForSelector('#play:not([hidden])');
  await page.waitForFunction(()=>!document.querySelector('#cutin').hidden===false && document.querySelectorAll('.choice').length===4);
  assert.ok(await page.locator('#word').textContent());
  assert.equal(await page.evaluate(()=>[...document.images].filter(i=>!i.complete||i.naturalWidth===0).length),0);
  console.log(`${name}: offline start and four-choice gameplay PASS (${files} cached files)`);
  await browser.close();
}
