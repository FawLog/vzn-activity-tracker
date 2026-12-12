"use strict";
// External collector only: never run a browser on the production VPS.
const {firefox} = require("playwright");
const {validateVisible} = require("../../scripts/whiteout/validate-visible.cjs");

async function collect(page,state) {
  const url = "https://whiteoutstats.com/state/"+state;
  const response = await page.goto(url,{waitUntil:"domcontentloaded",timeout:20000});
  if (!response?.ok() || (page.url()!==url && page.url()!==url+"/")) throw new Error("Public calendar navigation failed: HTTP "+(response?.status()??"unknown"));
  await page.getByRole("heading",{name:"State "+state,exact:true}).waitFor({timeout:10000});
  await page.getByRole("button",{name:"Events",exact:true}).click({timeout:10000});
  const tab = page.getByRole("tab",{name:"Live Events",exact:true,selected:true});
  await tab.waitFor({timeout:10000});
  const date = page.getByText(/^State calendar · /).filter({visible:true});
  await date.waitFor({timeout:10000});
  const rows = page.locator(".kd-event-row:visible");
  await rows.first().waitFor({timeout:10000});
  const collectVisible = async () => ({
    date:(await date.innerText()).trim(),
    events:await rows.evaluateAll(els=>els.filter(e=>e.parentElement?.previousElementSibling?.textContent?.trim()==="Events").map(e=>({
      name:e.querySelector(".kd-event-name")?.textContent?.trim(),
      when:e.querySelector(".kd-event-when")?.textContent?.trim(),
    }))),
  });
  const a=await collectVisible();
  const b=await collectVisible();
  if (await page.getByRole("progressbar").filter({visible:true}).count()) throw new Error("Public calendar still loading");
  return [a,b];
}

(async()=>{
  const stateArgument=process.argv[2]??"4284";
  if (!/^[1-9]\d{0,4}$/.test(stateArgument)) throw new Error("Invalid state");
  const day=new Date().toISOString().slice(0,10), state=Number(stateArgument);
  const browser=await firefox.launch({headless:true});
  try{
    const page=await browser.newPage({locale:"en-US",timezoneId:"UTC"});
    const first=await collect(page,state);
    const second=await collect(page,state);
    console.log(JSON.stringify(validateVisible(state,day,...first,...second)));
  }finally{await browser.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
