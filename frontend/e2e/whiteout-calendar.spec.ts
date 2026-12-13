import {expect, test} from "@playwright/test";
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {basename,dirname,resolve} from "node:path";

function importFixture(group:string, data:unknown){
  const path=process.env.DATABASE_PATH;
  if(process.env.APP_ENV!=="test"||process.env.E2E_BASE_URL||!path||basename(path)!=="vzn-e2e.sqlite3"||
    !process.env.RUNNER_TEMP||dirname(resolve(path))!==resolve(process.env.RUNNER_TEMP)){
    throw new Error("The Foundry browser test requires an isolated local test database");
  }
  execFileSync("python",["-c",
    "import json,sys; from datetime import date; from app.services.whiteout_state_calendar import apply_state_snapshot,set_state_overlay; data=json.load(sys.stdin); apply_state_snapshot(sys.argv[1],sys.argv[2],state_id=4284,source_day=date.fromisoformat(data['calendar_date']),data=data); set_state_overlay(sys.argv[1],sys.argv[2],state_id=4284,enabled=True)",
    path,group],{input:JSON.stringify(data),env:{...process.env,PYTHONPATH:resolve("../backend")}});
}

test("imported Foundry opens one editable legion workspace and retains times on refresh",async({page},testInfo)=>{
  const password=process.env.E2E_ADMIN_PASSWORD;
  if(!password)throw new Error("Missing browser test credentials");
  const auth=await page.request.get("/api/v1/auth/csrf");
  const signed=await page.request.post("/api/v1/auth/login",{
    headers:{"X-CSRF-Token":(await auth.json()).csrf_token},
    data:{password},
  });
  expect(signed.ok()).toBeTruthy();
  const headers={"X-CSRF-Token":(await signed.json()).csrf_token};
  const name="Foundry import "+randomUUID().slice(0,8);
  const existing=await (await page.request.get("/api/v1/groups")).json();
  const created=await page.request.post(existing.items.length?"/api/v1/groups":"/api/v1/onboarding/groups",{headers,data:{
    name,primary_alliance_name:name,primary_alliance_tag:"PFT",primary_alliance_state_id:"4284",
  }});
  expect(created.status()).toBe(201);
  const group=(await created.json()).id as string;
  try {
    const since=new Date(),dateAt=(offset:number)=>new Date(since.getTime()+offset*86400000);
    const day=(offset:number)=>dateAt(offset).toISOString().slice(0,10);
    const stamp=(offset:number)=>[dateAt(offset).getUTCDate(),
      new Intl.DateTimeFormat("en",{month:"short",timeZone:"UTC"}).format(dateAt(offset)),
      dateAt(offset).getUTCFullYear(),"00:00"].join(" ");
    const fixture=(end:number)=>({state_id:4284,calendar_date:day(0),event_count:5,
      events:[{name:"Foundry Battle",when:stamp(0)+" – "+stamp(end)},
        {name:"Alliance Championship",when:stamp(0)+" – "+stamp(7)},
        {name:"New State Test Event",when:stamp(0)+" – "+stamp(1)},
        {name:"Winter Siege",when:stamp(0)+" – "+stamp(7)},
        {name:"Fortress Battles",when:stamp(0)+" – "+stamp(2)}]});
    const alliances=await (await page.request.get("/api/v1/groups/"+group+"/alliances")).json();
    const calendar="/api/v1/groups/"+group+"/calendar";
    const local={scope:"alliance",alliance_id:alliances.items[0].id,state_id:"4284"};
    const ice=await page.request.post(calendar,{headers,data:{...local,event_type:"game:icefire-warhymn-league",starts_at:day(1),precision:"date"}});
    expect(ice.status()).toBe(201);
    const bear=await page.request.post(calendar,{headers,data:{...local,event_type:"bear_trap",
      starts_at:day(1)+"T12:00Z",ends_at:day(1)+"T12:30Z",precision:"minute",
      occurrence_count:3,interval_minutes:2880}});
    expect(bear.status()).toBe(201);
    const [firstTrap,nextTrap]=(await bear.json()).items;
    importFixture(group,fixture(4));
    await page.addInitScript(id=>{localStorage.setItem("vzn-active-group",id);localStorage.setItem("vzn.locale","en");},group);
    await page.goto("/calendar?view=Agenda&day="+day(0));
    await expect(page.locator("button.calendar-entry").filter({hasText:"New State Test Event"})).toHaveCount(1);
    for(const [name,icon] of [["Winter Siege","shield"],["Fortress","castle"]]){
      const special=page.locator("button.calendar-entry").filter({hasText:name});
      await expect(special.locator(".lucide-"+icon)).toBeVisible();
      await special.click();
      await expect(page.getByRole("region",{name:"Event description"}).getByRole("link",{name:"Official Century Games guide"})).toBeVisible();
      await page.getByRole("button",{name:"Back to calendar"}).click();
    }
    const championship=page.locator("button.calendar-entry").filter({hasText:"Alliance Championship"});
    await expect(championship).toHaveCount(1);
    await championship.click();
    await page.getByRole("button",{name:"Open participant roster"}).click();
    await expect(page.getByRole("button",{name:"Open event data"})).toBeVisible();
    await page.getByRole("button",{name:"Back to calendar"}).click();
    const card=page.locator("button.calendar-entry").filter({hasText:"Foundry Battle"});
    await expect(card).toHaveCount(1);
    await card.click();
    const detail=page.getByRole("region",{name:"Foundry · WhiteoutStats"});
    await expect(detail).toBeVisible();
    await expect(detail.getByRole("region",{name:"Event description"})).toBeVisible();
    await expect(detail.getByText("Not a confirmed state schedule.",{exact:false})).toHaveCount(0);
    await detail.getByLabel("Battle date",{exact:true}).fill(day(1));
    await detail.getByLabel("Legion 1 · UTC",{exact:true}).fill("19:00");
    await detail.getByLabel("Legion 2 · UTC (optional)",{exact:true}).fill("14:00");
    await detail.getByRole("button",{name:"Save legion times"}).click();
    await expect(detail.getByLabel("Legion 1 start (UTC)")).toHaveValue("19:00");
    await expect(detail.getByLabel("Legion 2 start (UTC)")).toHaveValue("14:00");
    importFixture(group,fixture(5));
    await page.reload();
    await expect(detail.getByText("The state window changed. Saved legion times and records were not moved.",{exact:true})).toBeVisible();
    await expect(detail.getByLabel("Legion 1 start (UTC)")).toHaveValue("19:00");
    await expect(detail.getByLabel("Legion 2 start (UTC)")).toHaveValue("14:00");
    await detail.getByRole("button",{name:"Back to calendar"}).click();
    await expect(page.getByText("Icefire Warhymn League",{exact:true})).toHaveCount(0);
    await page.getByRole("button",{name:"Add Bear Trap",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Bear Trap schedule"})).toBeVisible();
    await expect(page.getByLabel("Event type",{exact:true})).toHaveCount(0);
    await page.getByRole("button",{name:"Close editor"}).click();
    const trap=(id:string)=>page.locator('button[data-occurrence="'+id+'"]').first();
    await trap(firstTrap.id).click();
    await page.getByRole("button",{name:"Remove from schedule",exact:true}).click();
    await page.getByRole("button",{name:"Review removal",exact:true}).click();
    await page.getByRole("button",{name:"Remove from schedule",exact:true}).click();
    await expect(trap(firstTrap.id)).toHaveCount(0);
    await expect(trap(nextTrap.id)).toBeVisible();
    await trap(nextTrap.id).click();
    await page.getByRole("button",{name:"Remove from schedule",exact:true}).click();
    await page.getByRole("button",{name:"Review removal",exact:true}).click();
    await page.getByLabel("This and following events",{exact:true}).check();
    await page.getByRole("button",{name:"Remove from schedule",exact:true}).click();
    await expect(trap(nextTrap.id)).toHaveCount(0);
    await page.screenshot({path:testInfo.outputPath("imported-foundry.png")});
  } finally {
    const archived=await page.request.patch("/api/v1/groups/"+group,{headers,data:{status:"archived",confirm_archive:true}});
    expect(archived.ok()).toBeTruthy();
  }
});
