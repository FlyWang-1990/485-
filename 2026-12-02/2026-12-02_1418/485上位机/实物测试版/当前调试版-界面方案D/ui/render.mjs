import { chromium } from 'file:///C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'node:url';
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
for (const [name,w,h] of [['desktop',1440,1000],['compact',1024,900]]) { const page=await browser.newPage({viewport:{width:w,height:h}}); await page.goto(pathToFileURL('D:/ChatGPT/485上位机/界面方案D/index.html').href); await page.screenshot({path:`D:/ChatGPT/485上位机/界面方案D/综合检测首页-${name}.png`,fullPage:true}); await page.close(); }
await browser.close();
