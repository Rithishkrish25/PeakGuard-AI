import { chromium } from '../frontend/node_modules/@playwright/test/index.mjs';
import fs from 'node:fs';
const base='http://127.0.0.1:3000';
const out=new URL('../screenshots/',import.meta.url).pathname;
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
async function shot(page,name,wait=2500){await page.waitForTimeout(wait);await page.screenshot({path:out+name,animations:'disabled',timeout:60000});console.log(name);}
const ctx=await browser.newContext({viewport:{width:1440,height:900}});
const page=await ctx.newPage();
page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text().slice(0,200))});
for(const [route,name,wait] of [['/','desktop-01-command-centre.png',4000],['/forecast','desktop-02-forecast.png',3500],['/peak-risk','desktop-03-peak-risk.png',2500],['/planner','desktop-04-planner.png',4500],['/model','desktop-06-model.png',3000],['/alerts','desktop-08-alerts.png',3000]]){
  await page.goto(base+route,{waitUntil:'domcontentloaded'}); await shot(page,name,wait);
}
// twin 3D
await page.goto(base+'/twin',{waitUntil:'domcontentloaded'}); await shot(page,'desktop-05-twin-3d.png',9000);
// click a machine group in side list if present
const btn=page.getByRole('button',{name:/compressor/i}).first();
if(await btn.count()){await btn.click().catch(()=>{}); await shot(page,'desktop-05b-twin-selected.png',1500);}
// data upload: bad then good
await page.goto(base+'/data',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2000);
fs.writeFileSync('/tmp/bad.csv','foo,bar\n1,2\n');
const input=page.locator('input[type=file]').first();
await input.setInputFiles('/tmp/bad.csv'); await shot(page,'desktop-07a-data-bad-upload.png',2500);
const sample=await (await fetch('http://127.0.0.1:8000/api/data/sample.csv')).text();
fs.writeFileSync('/tmp/good.csv',sample);
await input.setInputFiles('/tmp/good.csv'); await shot(page,'desktop-07b-data-good-upload.png',2500);
await ctx.close();
const m=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const mp=await m.newPage();
for(const [route,name,wait] of [['/','mobile-01-command-centre.png',4000],['/forecast','mobile-02-forecast.png',3500],['/twin','mobile-05-twin-2d.png',4000],['/planner','mobile-04-planner.png',4500]]){
  await mp.goto(base+route,{waitUntil:'domcontentloaded'}); await shot(mp,name,wait);
  const overflow=await mp.evaluate(()=>document.documentElement.scrollWidth>390);
  console.log(name,'overflow',overflow);
}
await browser.close();
