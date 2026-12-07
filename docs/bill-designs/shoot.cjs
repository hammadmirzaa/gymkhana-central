const {chromium}=require('../../frontend/node_modules/@playwright/test');
(async()=>{const b=await chromium.launch({channel:'msedge'});const p=await b.newPage({viewport:{width:900,height:1200}});
await p.goto('file://'+process.cwd().replace(/\\/g,'/')+'/designs.html');await p.waitForTimeout(800);
for(const k of['A','B','C'])await p.locator('#'+k).screenshot({path:'new-design-'+k+'.png'});await b.close();})();
