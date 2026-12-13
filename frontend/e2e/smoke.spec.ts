import { expect, test, type Dialog, type Locator } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { basename, resolve, dirname } from "node:path";
import { existsSync,readFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Preserve the state before each first attempt and restore it only before a
// retry. The normal sequential cross-viewport fixtures still work. No HTTP
// status is accepted in place of a successful mutation, and no retry is skipped.
function retryCheckpoint(operation:"save"|"restore"|"discard", testInfo:{testId:string;project:{retries:number}}){
  if(!process.env.CI||process.env.E2E_BASE_URL||testInfo.project.retries===0)return;
  const key=createHash("sha256").update(testInfo.testId).digest("hex");
  execFileSync("python",[resolve("e2e/fixture_checkpoint.py"),operation,key],{stdio:"pipe"});
}
test.beforeEach(async ({},testInfo)=>{
  retryCheckpoint(testInfo.retry===0?"save":"restore",testInfo);
});
test.afterEach(async ({},testInfo)=>{
  if(testInfo.status===testInfo.expectedStatus||testInfo.retry>=testInfo.project.retries){
    retryCheckpoint("discard",testInfo);
  }
});

// Seed confirmed membership only in the isolated local browser test database.
// Never infer membership in the application or mutate an external test target.
function confirmLocalFixture(fid:string){
  const path=process.env.DATABASE_PATH;
  if(process.env.APP_ENV!=="test"||process.env.E2E_BASE_URL||!path||basename(path)!=="vzn-e2e.sqlite3"||!process.env.RUNNER_TEMP||dirname(resolve(path))!==resolve(process.env.RUNNER_TEMP)||!existsSync(path)) throw new Error("Confirmed roster fixture requires the isolated CI test database");
  const code = [
    "import os,sqlite3,sys",
    "with sqlite3.connect(os.environ[\"DATABASE_PATH\"]) as db:",
    "    rows=db.execute(\"SELECT p.group_id,a.id FROM player_group_profiles p JOIN alliance_groups g ON g.id=p.group_id JOIN alliances a ON a.group_id=p.group_id WHERE p.player_fid=? AND g.name='WZN' AND a.alliance_type='primary'\",(sys.argv[1],)).fetchall()",
    "    assert len(rows)==1,rows",
    "    gid,aid=rows[0]",
    "    db.execute(\"UPDATE player_group_profiles SET status='active',primary_alliance_id=? WHERE group_id=? AND player_fid=?\",(aid,gid,sys.argv[1]))",
    "    db.execute(\"INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) SELECT ?,?,?,CURRENT_TIMESTAMP,'manual' WHERE NOT EXISTS (SELECT 1 FROM player_primary_alliance_history WHERE group_id=? AND player_fid=? AND alliance_id=?)\",(sys.argv[1],gid,aid,gid,sys.argv[1],aid))",
  ].join("\n");
  execFileSync("python",["-c",code,fid]);
}

async function checkEventRecordLayout(region:Locator){
  await expect(region).toBeVisible();
  await expect(region.locator("tbody tr").first()).toBeVisible();
  await expect.poll(()=>region.locator("tbody tr").evaluateAll(rows=>{
    if(!rows.length)return ["No rendered event rows"];
    return rows.flatMap((row,i)=>{
      const title=row.querySelector(".event-history-name-text"),button=row.querySelector(".event-name");
      if(!title||!button)return [`Row ${i}: missing title/button`];
      const r=row.getBoundingClientRect(),t=title.getBoundingClientRect(),b=button.getBoundingClientRect();
      const lineHeight=Number.parseFloat(getComputedStyle(title).lineHeight);
      const issues:string[]=[];
      if(!(t.width>=100&&t.height<=lineHeight*3+1))issues.push(`title width ${t.width}, height ${t.height}, line height ${lineHeight}`);
      if(!(t.left>=r.left&&t.right<=r.right+1&&b.bottom<=r.bottom+1))issues.push("title outside row");
      if(i&&rows[i-1].getBoundingClientRect().bottom>r.top+1)issues.push("overlapping previous row");
      for(const el of row.querySelectorAll("td")){
        if(getComputedStyle(el).display==="none")continue;
        const box=el.getBoundingClientRect();
        if(!(box.left>=r.left-1&&box.right<=r.right+1&&box.bottom<=r.bottom+1))issues.push(`cell outside row: ${el.className} (${box.width}px)`);
      }
      return issues.map(issue=>`${title.textContent}: ${issue}`);
    });
  })).toEqual([]);
}

async function checkCompactEventRecords(region:Locator){
  await expect(region.locator("thead")).toBeHidden();
  await expect.poll(()=>region.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await checkEventRecordLayout(region);
}

test("protected group workspace redirects anonymous visitors", async ({ page }, testInfo) => {
  let releaseSession=()=>{};
  const sessionGate=new Promise<void>(resolve=>{releaseSession=resolve;});
  await page.route("**/api/v1/auth/csrf",async route=>{await sessionGate;await route.continue();});
  try {
    await page.goto("/",{waitUntil:"domcontentloaded"});
    await expect(page.locator(".boot-screen")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(page.locator(".boot-screen .loading-state")).toHaveCSS("font-size","13px");
    await expect(page.locator(".boot-screen .loading-state__line")).toHaveCSS("background-color","rgb(57, 57, 57)");
    await expect(page.locator("html")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(page.locator("body")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content","#141414");
    await page.screenshot({path:testInfo.outputPath("boot-charcoal.png")});
  } finally {releaseSession();}
  await expect(page.getByRole("heading", { name: "Welcome to VZN", exact:true })).toBeVisible();
  await page.unroute("**/api/v1/auth/csrf");
  const protectedResponse = await page.request.get("/api/v1/groups");
  expect(protectedResponse.status()).toBe(401);
  await expect(page.locator(".login-page.login-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  await expect(page.locator(".login-panel")).toHaveCSS("background-color","rgb(29, 29, 29)");
  await expect(page.locator(".login-panel")).toHaveCSS("border-radius","16px");
  await expect(page.locator(".password-field")).toHaveCSS("border-radius","12px");
  await expect(page.getByRole("button",{name:"Sign in",exact:true})).toHaveCSS("background-color","rgb(36, 95, 168)");
  const passwordInput=page.getByLabel("Password",{exact:true});
  await expect(passwordInput).toHaveAttribute("type","password");
  await passwordInput.fill("display-only-test");
  await page.getByRole("button",{name:"Show password",exact:true}).click();
  await expect(passwordInput).toHaveAttribute("type","text");
  await page.getByRole("button",{name:"Hide password",exact:true}).click();
  await expect(passwordInput).toHaveAttribute("type","password");
  await passwordInput.clear();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("login.png"), fullPage: true });
  await page.goto("/__design_audit_missing__");
  const missing=page.getByRole("region",{name:"Page not found",exact:true});
  await expect(missing).toHaveCSS("background-color","rgb(29, 29, 29)");
  await expect(missing).toHaveCSS("border-radius","16px");
  await expect(page.locator(".app-shell")).toHaveCSS("background-color","rgb(20, 20, 20)");
  await expect(missing.getByRole("button",{name:"Return to overview",exact:true})).toHaveCSS("background-color","rgb(36, 95, 168)");
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("not-found-charcoal.png")});
});

test("administrator onboards and manages a linked academy", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!password) throw new Error("E2E_ADMIN_PASSWORD is required for the authenticated flow");

  await page.goto("/login?mode=admin");
  await page.getByLabel("Username (personal account)",{exact:true}).fill("admin");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Operational overview" })).toBeVisible();
  await expect(page.getByText("System operational",{exact:true})).toHaveCount(0);
  await expect(page.locator(".statusbar")).toContainText("Alliance workspace");
  // The initial overview can briefly render the empty group state while the
  // group provider loads. Branch on authenticated server state, not a transient button.
  const initialGroupsResponse = await page.request.get("/api/v1/groups");
  expect(initialGroupsResponse.status()).toBe(200);
  const initialGroups = (await initialGroupsResponse.json()).items;
  const setupButton = page.getByRole("button", { name: "Start setup" });
  if (initialGroups.length === 0) {
    await setupButton.click();
    await expect(page.getByRole("heading", { name: "Set up the first alliance group" })).toBeVisible();
    await expect(page.locator(".app-shell.groups-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(page.locator(".setup-layout .editor-panel")).toHaveCSS("border-radius","16px");
    await page.screenshot({path:testInfo.outputPath("onboarding-redesign.png")});
    await page.getByLabel("Group name").fill("WZN");
    await page.getByLabel("Primary alliance name").fill("WZN");
    await page.getByLabel("Tag").fill("WZN");
    await page.getByLabel("State ID").fill("1001");
    await page.getByRole("button", { name: "Confirm group setup" }).click();
    await expect(page.getByRole("heading", { name: "Workspace configured" })).toBeVisible();
    await expect(page.getByText(/Initial roster import:|Synchronization is not configured/)).toBeVisible();
    await page.getByRole("button", { name: "Continue to alliance settings" }).click();
    await expect(page.getByRole("heading", { name: "Alliance groups" })).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Operational overview" })).toBeVisible();
  }
  await expect(page.getByRole("region",{name:"Primary alliance record summary"})).toBeVisible();
  // Upcoming events use the same group-scoped calendar endpoint as Calendar.
  await page.route("**/api/v1/groups/*/calendar?*",async route=>{
    const response=await route.fetch();
    const groupId=new URL(route.request().url()).pathname.split("/")[4];
    const day=new Date(Date.now()+86400000).toISOString().slice(0,10);
    const base={id:"upcoming-review",group_id:groupId,series_id:null,sequence:0,event_type:"winter_siege",scope:"state",alliance_id:null,state_id:"1001",starts_at:day,ends_at:null,precision:"date",phase:"Upcoming verification",confidence:"estimated",schedule_status:"scheduled",source:"manual",revision:1};
    await route.fulfill({response,json:{items:[base,{...base,id:"cancelled-review",phase:"Cancelled verification",schedule_status:"cancelled"}]}});
  });
  await page.reload();
  const upcoming=page.getByRole("region",{name:"Upcoming events"});
  await expect(upcoming.getByRole("heading",{name:"Upcoming events"})).toBeVisible();
  await expect(upcoming.getByLabel("Schedule scope")).toHaveCount(0);
  await expect(upcoming.getByRole("button",{name:/Upcoming verification/})).toBeVisible();
  await expect(upcoming.getByText(/time not set/)).toBeVisible();
  await expect(upcoming.getByRole("button",{name:/Cancelled verification/})).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.unroute("**/api/v1/groups/*/calendar?*");
  // Exercise the actual overview layout and both emblem states at every configured viewport.
  await page.route("**/api/v1/groups/*/overview*", async route=>{
    const response=await route.fetch();
    const body=await response.json();
    body.recent_published_events=[{id:"overview-test-bear",event_type:"bear_trap",occurred_on:"2026-12-02",status:"published",participant_count:40,participant_label:"Attended",participant_complete:true},{id:"overview-test-foundry",event_type:"foundry",occurred_on:"2026-11-29",status:"published",participant_count:48,registered_count:59,participant_complete:true}];
    body.recent_events=[{id:"overview-test-canyon",event_type:"canyon",occurred_on:"2026-11-28",status:"draft",participant_count:45,registered_count:60,participant_complete:false}];
    body.events=3;
    body.published_events=2;
    body.players=98;
    body.alliance={external_name:"WZN",external_tag:"WZN",state_id:"1001",power:16761986250,member_count:100,power_rank:1,leader_name:"Scout",flag_url:"https://gof-formal-avatar.akamaized.net/test-flag.png",source_observed_at:"2026-11-26T04:00:00Z",previous_source_observed_at:"2026-11-25T22:00:00Z",received_at:"2026-11-26T04:01:00Z",power_change:60406175};
    await route.fulfill({response,json:body});
  });
  await page.route("https://gof-formal-avatar.akamaized.net/test-flag.png",route=>route.fulfill({contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=","base64")}));
  await page.reload();
  const identity=page.getByRole("region",{name:"Primary alliance record summary"});
  await expect(identity.locator(".overview-roster")).toContainText("98");
  await expect(identity.getByText("Total power",{exact:true})).toBeHidden();
  await expect.poll(()=>page.locator(".alliance-emblem img").evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
  await identity.getByText("About the alliance",{exact:true}).click();
  await expect(identity.getByText("Total power",{exact:true})).toBeVisible();
  await expect(identity.getByText(/since previous sync · 6h/)).toBeVisible();
  await identity.getByText("About the alliance",{exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  const theme=page.locator(".app-shell.overview-theme");
  await expect(theme).toHaveCSS("background-color","rgb(20, 20, 20)");
  await expect(identity).toHaveCSS("border-radius","16px");
  await expect(page.getByRole("region",{name:"Upcoming events"})).toHaveCSS("background-color","rgb(29, 29, 29)");
  await expect(page.getByLabel("Schedule scope")).toHaveCount(0);
  await expect(page.getByLabel("Current alliance",{exact:true})).toHaveCount(0);
  const inbox=page.getByRole("region",{name:"Awaiting publication"});
  await expect(inbox).toContainText("Drafts to review: 1");
  await expect(inbox.getByRole("button",{name:"Review drafts",exact:true})).toBeVisible();
  await expect(page.getByText("Published events",{exact:true})).toHaveCount(0);
  const recent=page.getByRole("region",{name:"Recent event records",exact:true}).locator(".event-records-table");
  await expect(recent.locator("tbody tr")).toHaveCount(2);
  await expect(recent.getByRole("button",{name:"Foundry Battle",exact:true})).toBeVisible();
  await expect(recent.locator(".event-record-count").nth(1)).toHaveText("48 / 59");
  await expect(recent.locator(".status--published")).toHaveCount(2);
  await expect(recent.locator(".status--draft")).toHaveCount(0);
  // A narrow Overview column must use the shared list even on a desktop.
  if(await recent.evaluate(el=>el.clientWidth<=680))await checkCompactEventRecords(recent);
  else await checkEventRecordLayout(recent);
  await recent.screenshot({path:testInfo.outputPath("overview-recent-en.png")});
  if(testInfo.project.name==="mobile-390"){
    const viewport=page.viewportSize()!;
    for(const width of [320,430]){
      await page.setViewportSize({width,height:viewport.height});
      await checkCompactEventRecords(recent);
    }
    await page.setViewportSize(viewport);
    await page.evaluate(()=>localStorage.setItem("vzn.locale","ru"));
    await page.reload();
    const ruRecent=page.getByRole("region",{name:"Последние записи событий",exact:true}).locator(".event-records-table");
    await expect(ruRecent.locator("tbody tr")).toHaveCount(2);
    await expect(ruRecent.getByRole("button",{name:"Битва за литейную",exact:true})).toBeVisible();
    await expect(ruRecent.getByRole("button",{name:"Охота на зверя",exact:true})).toBeVisible();
    await expect(ruRecent.locator(".status--published").first()).toHaveText(/^опубликовано$/i);
    for(const width of [320,390,430]){
      await page.setViewportSize({width,height:viewport.height});
      await checkCompactEventRecords(ruRecent);
    }
    await page.setViewportSize(viewport);
    await ruRecent.screenshot({path:testInfo.outputPath("overview-recent-mobile-ru.png")});
    await page.evaluate(()=>localStorage.setItem("vzn.locale","en"));
    await page.reload();
    await expect(recent.locator("tbody tr")).toHaveCount(2);
  }
  await page.screenshot({path:testInfo.outputPath("overview-redesign-viewport.png")});
  await page.screenshot({path:testInfo.outputPath("overview-intelligence.png"),fullPage:true});
  await inbox.getByRole("button",{name:"Review drafts",exact:true}).click();
  await expect(page).toHaveURL(/\/events\?status=draft$/);
  await expect(page.getByLabel("Record status",{exact:true})).toHaveValue("draft");
  await page.goto("/");
  await page.unroute("https://gof-formal-avatar.akamaized.net/test-flag.png");
  await page.route("https://gof-formal-avatar.akamaized.net/test-flag.png",route=>route.fulfill({status:404,body:"not found"}));
  await page.reload();
  await expect(page.getByRole("img",{name:"WZN alliance emblem unavailable"})).toBeVisible();
  await expect(page.locator(".alliance-emblem img")).toHaveCount(0);
  await page.unroute("https://gof-formal-avatar.akamaized.net/test-flag.png");
  await page.unroute("**/api/v1/groups/*/overview*");
  // Overview shows per-event totals without a duplicate player table.
  await page.route("**/api/v1/groups/*/analytics?*",async route=>{
    const response=await route.fetch();
    const body=await response.json();
    const blank={observed_events:0,observed_sessions:0};
    const counts={positive:1,negative:0,known:1,unknown:0,excused:0,rate:100};
    const m={observed_events:1,observed_sessions:1,attendance:counts};
    body.published_events=10;
    body.coverage={events_with_sessions:10,events_without_sessions:0};
    const rate=(positive:number,negative:number)=>({positive,negative,known:positive+negative,unknown:0,excused:0,rate:Math.round(positive/(positive+negative)*10000)/100});
    const battle={eligible:101,unresolved_home:0,session_count:2,conflicting_legions:0,registration:rate(59,42),attendance:rate(50,9)};
    const bear=(id:string,date:string,positive:number,eligible:number)=>({id,event_type:"bear_trap",occurred_on:date,recorded_players:eligible,unknown_home_players:0,metrics:m,session_count:3,participation:{eligible,unresolved_home:0,session_count:3,conflicting_legions:0,complete_cycles:1,attendance:rate(positive,eligible-positive)},activity_cells:{"overview-review":"positive"}});
    const oldBattles=["foundry","canyon"].map(kind=>{
      const registered=kind==="foundry"?30:40, eligible=kind==="foundry"?99:100;
      return {id:"overview-"+kind+"-old",event_type:kind,occurred_on:"2026-11-22",recorded_players:eligible,unknown_home_players:0,metrics:blank,session_count:2,activity_cells:{},participation:{...battle,eligible,registration:rate(registered,eligible-registered),attendance:rate(20,registered-20)}};
    });
    body.events=[...oldBattles,{id:"overview-champ-old",event_type:"alliance_championship",occurred_on:"2026-11-22",recorded_players:99,unknown_home_players:0,metrics:{...blank,registration:rate(88,11)},session_count:1,activity_cells:{}},bear("overview-bear-old","2026-11-23",42,101),bear("overview-bear-middle","2026-11-24",48,102),{id:"overview-champ",event_type:"alliance_championship",occurred_on:"2026-11-25",recorded_players:104,unknown_home_players:0,metrics:{...blank,registration:rate(89,15)},session_count:1,activity_cells:{}},...["foundry","canyon","alliance_mobilization"].map(kind=>({id:"overview-"+kind,event_type:kind,occurred_on:"2026-11-26",recorded_players:0,unknown_home_players:0,metrics:blank,session_count:2,participation:kind==="canyon"?{...battle,attendance:{...rate(50,9),excused:1}}:battle,activity_cells:{}})),bear("overview-bear","2026-11-27",54,102)];
    body.chat_overall={members:1,active_participants:1,all_eligible_events:0};
    for(const event of body.events){
      if(event.event_type==="bear_trap")event.chat_participation={...event.participation,complete:true};
      if(event.event_type==="alliance_championship")event.chat_participation=event.id==="overview-champ-old"?{eligible:99,unresolved_home:0,registration:rate(88,11)}:{eligible:104,unresolved_home:0,registration:{...rate(89,13),excused:2}};
      if(event.event_type==="foundry"||event.event_type==="canyon")event.chat_participation={...battle,applicants:null,assigned:59,assignment_complete:true,legions:[{key:"legion_1",assigned:30,assignment_complete:true,attendance:rate(26,4),outcome:"victory",rank:event.event_type==="canyon"?2:null},{key:"legion_2",assigned:29,assignment_complete:true,attendance:rate(24,5),outcome:"defeat",rank:event.event_type==="canyon"?3:null}]};
    }
    await route.fulfill({response,json:body});
  });
  await page.reload();
  const recentResults=page.getByRole("region",{name:"Latest event results"});
  await expect(recentResults.getByRole("heading",{name:"Latest event results",exact:true})).toBeVisible();
  await expect(page.locator(".analytics-heatmap")).toHaveCount(0);
  await expect(page.locator(".overall-distribution")).toHaveCount(0);
  const eventType=recentResults.getByRole("combobox",{name:"Event type",exact:true});
  await expect(eventType).toBeHidden();
  const champCard=page.getByLabel("Championship registration",{exact:true});
  await expect(champCard.getByText("89/102 registered (known)",{exact:true})).toBeVisible();
  await expect(champCard).not.toContainText("177/203");
  await expect(champCard.getByText("0 unknown",{exact:true})).toHaveCount(0);
  await champCard.getByText("Previous championships (1)",{exact:true}).click();
  await expect(champCard.getByText("88/99 registered",{exact:true})).toBeVisible();
  await champCard.getByText("Previous championships (1)",{exact:true}).click();
  const bearCard=page.getByLabel("Bear Hunt participation");
  await expect(page.locator(".participation-summary").getByText("Published events",{exact:true})).toHaveCount(0);
  const [champBounds,bearBounds]=await Promise.all([champCard.boundingBox(),bearCard.boundingBox()]);
  expect(champBounds).not.toBeNull();
  expect(bearBounds).not.toBeNull();
  expect(champBounds!.width).toBeCloseTo(bearBounds!.width,1);
  expect(champBounds!.x).toBeCloseTo(bearBounds!.x,1);
  await expect(bearCard).toContainText("52.94%");
  await expect(bearCard).toContainText("54/102 attended");
  await expect(bearCard).toContainText("3 traps");
  await expect(bearCard).not.toContainText("144/305");
  await bearCard.getByText("Previous cycles (2)",{exact:true}).click();
  await expect(bearCard.getByText("48/102 attended",{exact:true})).toBeVisible();
  await expect(bearCard.getByText("42/101 attended",{exact:true})).toBeVisible();
  await bearCard.getByText("Previous cycles (2)",{exact:true}).click();
  for(const name of ["Foundry participation","Canyon participation"]){
    const card=page.getByLabel(name,{exact:true});
    await expect(card).toContainText("58.42%");
    await expect(card).toContainText("59/101 registered");
    await expect(card).toContainText("84.75%");
    await expect(card).toContainText("50/59 attended");
    const geometry=await card.evaluate(el=>{
      const pair=el.querySelector(".participation-pair")!, rates=Array.from(pair.children);
      const left=rates[0].getBoundingClientRect(),right=rates[1].getBoundingClientRect(),grid=pair.getBoundingClientRect();
      const bounds=(selector:string)=>rates.map(r=>r.querySelector(selector)!.getBoundingClientRect());
      const labels=bounds(".participation-rate-label"),values=bounds("strong"),counts=bounds(".participation-rate-count");
      return {equal:Math.abs(left.width-right.width)<1,full:Math.abs(grid.width-left.width-right.width)<1&&grid.width>=el.clientWidth-48,
        aligned:[labels,values,counts].every(([a,b])=>Math.abs(a.top-b.top)<1),noOverflow:rates.every(r=>r.scrollWidth<=r.clientWidth+1)};
    });
    expect(geometry).toEqual({equal:true,full:true,aligned:true,noOverflow:true});
    await expect(card.getByRole("button",{name:"2026-11-26",exact:true})).toBeVisible();
    await expect(card).not.toContainText(name.startsWith("Foundry")?"89/200":"99/201");
    const previousBattles=card.getByText("Previous battles (1)",{exact:true});
    await previousBattles.click();
    await expect(card.getByRole("button",{name:"2026-11-22",exact:true})).toBeVisible();
    await expect(card.getByText(name.startsWith("Foundry")?"30/99 registered":"40/100 registered",{exact:true})).toBeVisible();
    await previousBattles.click();
  }
  await expect(page.getByLabel("Canyon participation")).toContainText("1 excused");
  const share=page.getByRole("button",{name:"Export activity report",exact:true});
  await share.click();
  const reportDialog=page.getByRole("dialog",{name:"Activity report",exact:true});
  await expect(reportDialog).toBeVisible();
  const editor=reportDialog.getByRole("textbox",{name:"Edit report"});
  await expect(editor).toHaveValue(/VZN Activity Report/);
  const from=reportDialog.getByLabel("From (UTC)"),to=reportDialog.getByLabel("To (UTC)");
  const end=await to.inputValue(),start=await from.inputValue();
  expect((Date.parse(end)-Date.parse(start))/86400000).toBe(6);
  await from.fill("2026-11-23");
  await to.fill("2026-11-30");
  await expect(editor).toHaveValue(/23\.11\.2026 - 30\.11\.2026/);
  await expect(editor).toHaveValue(/Registered: 59\/101 \(58.42%\)\nAttended: 50\/59/);
  await expect(editor).not.toHaveValue(/Assigned:/);
  await expect(editor).toHaveValue(/Championship\nRegistered: 89\/102 \(87.25%\) \[2 excused\]\n\n/);
  await expect(editor).not.toHaveValue(/Eligible:|unresolved home|No-shows:|Conflicting assignments:|Unmatched attendance:/);
  const dateGeometry=await reportDialog.locator('.activity-report-dates').evaluate(el=>{
    const grid=el.getBoundingClientRect(),[a,b]=Array.from(el.querySelectorAll('.activity-report-date-field')).map(input=>input.getBoundingClientRect());
    return {contained:[a,b].every(r=>r.left>=grid.left-1&&r.right<=grid.right+1),separate:a.right<=b.left+1&&Math.abs(a.top-b.top)<1};
  });
  expect(dateGeometry).toEqual({contained:true,separate:true});
  await reportDialog.getByRole("button",{name:"Detailed",exact:true}).click();
  await expect(editor).toHaveValue(/Legion 1 - Victory/);
  await expect(editor).toHaveValue(/Legion 1 - 2nd place/);
  await expect(editor).toHaveValue(/Legion 2 - 3rd place/);
  await editor.fill("A".repeat(512));
  await expect(reportDialog.getByRole("textbox",{name:"Message 1 text",exact:true})).toHaveValue("A".repeat(512));
  await editor.fill("A".repeat(513));
  await expect(reportDialog.getByRole("textbox",{name:/^Message \d+ text$/})).toHaveCount(2);
  const texts=await reportDialog.getByRole("textbox",{name:/^Message \d+ text$/}).evaluateAll(els=>els.map(el=>(el as HTMLTextAreaElement).value));
  expect(texts.every(t=>t.length<=512)).toBe(true);
  await page.evaluate(()=>{Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async(value:string)=>{document.body.dataset.copiedReport=value}}})});
  await reportDialog.getByRole("button",{name:"Copy message 1",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>document.body.dataset.copiedReport)).toBe(texts[0]);
  expect(await reportDialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await reportDialog.getByRole("button",{name:"Reset text",exact:true}).click();
  await page.screenshot({path:testInfo.outputPath("activity-report-dialog.png")});
  await page.keyboard.press("Escape");
  await expect(reportDialog).toHaveCount(0);
  await expect(share).toBeFocused();
  await recentResults.getByText("Trends by event type",{exact:true}).click();
  await expect(eventType).toHaveValue("bear_trap");
  await expect(eventType).toHaveCSS("border-radius","12px");
  await expect(recentResults.getByRole("heading",{name:"Bear Hunt trend",exact:true})).toBeVisible();
  await expect(recentResults.getByRole("img",{name:"Known outcome percentage by event"})).toBeVisible();
  await eventType.selectOption("alliance_championship");
  await expect(recentResults.getByRole("heading",{name:/Championship trend/})).toBeVisible();
  await recentResults.getByText("Trends by event type",{exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("overview-overall.png"),fullPage:true});
  await page.unroute("**/api/v1/groups/*/analytics?*");
  await page.reload();
  await page.screenshot({ path: testInfo.outputPath("group-overview.png"), fullPage: true });

  await page.goto("/players");
  await expect(page.locator(".app-shell.overview-theme")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Players" })).toBeVisible();
  await expect(page.locator(".app-shell.players-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  const rosterPlayer = page.getByRole("button", { name: "Roster Scout" });
  if (await rosterPlayer.count() === 0) {
    await page.goto("/admin?mode=players");
    await page.getByLabel(/^ID\b/).fill("e2e-roster-fid");
    await page.getByLabel("Nickname").fill("Roster Scout");
    await page.getByRole("button", { name: "Add player" }).click();
    await expect(page.getByText(/Player record created in the selected group.|This player already belongs to the selected group/)).toBeVisible();
    confirmLocalFixture("e2e-roster-fid");
    await page.goto("/players");
  }
  await expect(rosterPlayer).toBeVisible();
  await expect(page.getByRole("row").filter({has:rosterPlayer}).getByText("WZN", { exact: true })).toBeVisible();
  const affiliation = page.getByLabel("Roster membership",{exact:true});
  const roster=page.getByRole("region",{name:"Player roster",exact:true});
  await expect(roster).toHaveCSS("border-radius","16px");
  await expect(affiliation).toHaveCSS("border-radius","12px");
  await expect(page.locator(".roster-toolbar .filter-search")).toHaveCSS("background-color","rgb(37, 37, 37)");
  await expect(page.locator(".roster-toolbar .filter-search")).toHaveCSS("border-radius","12px");
  await expect(roster.getByText(/of .* matching player profiles/)).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("players-redesign-viewport.png")});
  await affiliation.selectOption("former");
  await expect(page.getByText("No players in this view")).toBeVisible();
  await expect(rosterPlayer).toHaveCount(0);
  await affiliation.selectOption("tracked");
  await expect(rosterPlayer).toBeVisible();
  await affiliation.selectOption("current");
  await expect(rosterPlayer).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Power", exact: true })).toHaveAttribute("aria-sort", "descending");
  await expect(page.getByRole("columnheader", { name: "ID", exact: true })).toBeVisible();
  await expect(rosterPlayer.locator(".roster-avatar svg")).toBeVisible();
  for (const [label, column] of [["Power", "power"], ["Rank", "alliance_rank"], ["Furnace", "furnace_level"], ["Kills", "kills"], ["Nickname", "nickname"]]) {
    await test.step(`Sort roster by ${label}`, async () => {
      const header = page.getByRole("columnheader", { name: label, exact: true });
      const button = header.getByRole("button");
      for (const direction of label === "Nickname" ? ["asc"] : label === "Power" ? ["asc", "desc"] : ["desc", "asc"]) {
        await button.scrollIntoViewIfNeeded({ timeout: 8_000 });
        if (testInfo.project.name === "mobile-390") {
          await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
        }
        await Promise.all([
          page.waitForResponse((response) => {
            const url = new URL(response.url());
            return url.pathname.endsWith("/players") && url.searchParams.get("sort") === column && url.searchParams.get("direction") === direction && response.ok();
          }, { timeout: 8_000 }),
          button.click({ timeout: 8_000 }),
        ]);
        await expect(header).toHaveAttribute("aria-sort", direction === "asc" ? "ascending" : "descending");
        await expect(page.locator("section.data-panel--page")).toHaveAttribute("aria-busy", "false");
      }
    });
  }
  await page.reload();
  await expect(page.getByRole("columnheader", { name: "Nickname", exact: true })).toHaveAttribute("aria-sort", "ascending");
  await expect(rosterPlayer).toBeVisible();
  await page.route("https://avatar.example.test/scout.png", route => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=", "base64"),
  }));
  await page.route("**/api/v1/groups/*/players?*", async route => {
    const response = await route.fetch();
    const body = await response.json();
    for (const player of body.items ?? []) if (player.fid === "e2e-roster-fid") {
      player.avatar_url = "https://avatar.example.test/scout.png";
      player.furnace_level = 55;
      player.alliance_rank = "5";
    }
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  const row = page.getByRole("row").filter({ has: rosterPlayer });
  await expect(row.getByText("FC5", { exact: true })).toBeVisible();
  const nickname = row.locator(".roster-player-name");
  await expect(nickname).toHaveAttribute("title","Roster Scout");
  await expect(nickname).toHaveCSS("white-space","nowrap");
  await expect.poll(() => nickname.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await expect.poll(() => row.locator(".furnace-level img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(row.locator(".roster-rank--r5")).toHaveText("R5");
  await expect.poll(() => row.locator(".roster-avatar img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  let gearHidden = false;
  const gearItems = [
    {name:"Royal Coat",slot:"coat",rarity:"legendary",tier:2,star:3,strength_level:5},
    {name:"Scout Cap",slot:"cap",rarity:"common",tier:0,star:1,strength_level:2},
    {name:"Quartz Ring",slot:"ring",rarity:"rare",tier:1,star:2,strength_level:3},
    {name:"Silver Watch",slot:"watch",rarity:"epic",tier:1,star:0,strength_level:4},
    {name:"Warm Trousers",slot:"pants",rarity:"mythic",tier:2,star:1,strength_level:6},
    {name:"Old snapshot gear",tier:null,star:null,strength_level:null},
  ];
  const dossierBoards = [
    {key:"migrant_score",value:1431848,rank:2},
    {key:"labyrinth",value:1398,rank:5},
    {key:"troop_power",value:192800000,rank:7,state_board_checked_at:"2026-12-03T18:00:00Z"},
    {key:"land_of_heroes",value:"40-3",rank:2},
  ];
  const arenaHeroes = [
    {id:"13",name:"Jeronimo",level:80,stars:5,position:1,power:1040000,exclusive_gear_level:10,
      skills:[{id:"501",level:5}],
      gear:[
        {name:"Warden Goggles",slot:"helmet",troop:"Infantry",enhancement_level:0,refine_level:4,quality:"Epic Gear"},
        {name:"Guardian Gauntlets",slot:"gloves",troop:"Infantry",enhancement_level:101,quality:5,red:true},
        {name:"Unknown boots",slot:"boots",troop:"Infantry"},
      ],
      exclusive_gear:{name:"Dawnbreak",level:10,attributes:[{label:"Attack",value:2.5}]}},
    {id:"20",name:"Logan",level:80,stars:5,position:2,skills:[],gear:[]},
  ];
  let manualRefreshes = 0;
  let refreshChecked = false;
  await page.route("**/api/v1/groups/*/players/e2e-roster-fid/game-refresh", async route => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers()["x-csrf-token"]).toBeTruthy();
    manualRefreshes++;
    await route.fulfill({status:202,json:{status:"queued",allowed_at:new Date(Date.now()+900_000).toISOString()}});
  });
  await page.route("**/api/v1/groups/*/players/e2e-roster-fid?game_details=true", async route => {
    const response = await route.fetch();
    const body = await response.json();
    const observed = (daysAgo:number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    Object.assign(body, { avatar_url: "https://avatar.example.test/scout.png", power: 331794134, kills: 33469020, furnace_level: 55, alliance_rank: "4", state_id: "4284", primary_alliance_name: "ValiantZenith", observed_alliance_name: "Academy", stat_history: [1,2,4].map(days=>({ power: 331794134 - days, kills: 33469020 - days, furnace_level: 55, alliance_rank: "4", source_observed_at: observed(days), alliance_id: "test" })), game_details: {source_observed_at: observed(3), state_id:"4284", ranks:{power_rank:42}, boards:dossierBoards, arena_heroes:arenaHeroes, troops:{infantry:{tier:11,fire_crystal_level:5},lancer:{tier:10,fire_crystal_level:5},marksman:{tier:11,fire_crystal_level:null}}, troops_checked_at:observed(3), chief_gear:{hidden:gearHidden,items:gearHidden?[]:gearItems}}, membership_history: [{ alliance_name: "ValiantZenith", alliance_tag: "VZN", observed_at: "2026-11-25T12:00:00Z" }] });
    body.game_refresh = {status:manualRefreshes ? "updated" : null, allowed_at:manualRefreshes ? new Date(Date.now()+900_000).toISOString() : null};
    if (manualRefreshes) {
      body.game_details.source_observed_at = observed(0);
      body.game_details.troops.infantry.tier = 12;
      delete body.game_details.troops.marksman;
      refreshChecked = true;
    }
    await route.fulfill({ response, json: body });
  });
  await rosterPlayer.click();
  await expect(page.getByRole("heading", { name: "Roster Scout" })).toBeVisible();
  await expect.poll(() => page.locator(".profile-avatar img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(page.locator(".profile-stats > div")).toHaveCount(7);
  const profileStats=page.locator(".profile-stats");
  await expect(profileStats.locator("small")).toHaveText(["Power","Kills","Furnace","Alliance rank","State","Home alliance","Last known alliance"]);
  await expect(profileStats.locator(":scope > div").filter({has:page.getByText("Home alliance",{exact:true})}).locator("strong")).toHaveText("ValiantZenith");
  await expect(profileStats.locator(":scope > div").filter({has:page.getByText("Last known alliance",{exact:true})}).locator("strong")).toHaveText("Academy");
  await expect(page.locator(".profile-identity p")).toHaveText("ValiantZenith");
  await expect(page.locator(".app-shell.players-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  await expect(page.locator(".profile-header")).toHaveCSS("border-radius","16px");
  await expect(page.locator(".player-game-panel")).toHaveCSS("background-color","rgb(29, 29, 29)");
  await expect(page.locator(".player-game-panel .player-metric-primary").first()).toHaveCSS("background-color","rgb(37, 37, 37)");
  const profileTabs = page.getByRole("tablist", { name: "Player profile sections" });
  await expect(profileTabs.getByRole("tab", {name:"Game",exact:true})).toHaveAttribute("aria-selected","true");
  await expect(page.locator(".profile-stats")).toContainText("ValiantZenith");
  await expect(page.getByRole("heading",{name:"State rankings"})).toBeVisible();
  await expect(page.getByText("#42",{exact:true})).toBeVisible();
  await expect(page.getByText("1,431,848",{exact:true})).toBeVisible();
  await expect(page.getByText("1,398",{exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Arena defense heroes",exact:true})).toBeVisible();
  const heroes = page.locator(".dossier-hero");
  await expect(heroes).toHaveCount(2);
  const jeronimo = heroes.filter({hasText:"Jeronimo"});
  await expect(jeronimo.locator("summary image")).toHaveAttribute("href",/arena-art.*\.webp/);
  await expect(jeronimo.getByText("Widget 10",{exact:true})).toBeVisible();
  await expect(jeronimo.getByText("Dawnbreak",{exact:true})).toBeHidden();
  await jeronimo.locator("summary").click();
  await expect(jeronimo.getByText("Dawnbreak",{exact:true})).toBeVisible();
  await expect(jeronimo.getByText("Skill #501",{exact:true})).toBeVisible();
  const epicGoggles = jeronimo.locator(".dossier-hero-gear li").filter({hasText:"Warden Goggles"});
  await expect(epicGoggles.locator(".dossier-gear-frame")).toHaveAttribute("data-rarity","epic");
  await expect(epicGoggles.locator("svg")).toHaveAttribute("viewBox","168 0 56 56");
  await expect(epicGoggles.locator("image")).toHaveAttribute("href",/hero-gear.*\.webp/);
  const redGauntlets = jeronimo.locator(".dossier-hero-gear li").filter({hasText:"Guardian Gauntlets"});
  await expect(redGauntlets.locator(".dossier-gear-frame")).toHaveAttribute("data-rarity","legendary");
  await expect(redGauntlets.locator("svg")).toHaveAttribute("viewBox","504 56 56 56");
  const unknownBoots = jeronimo.locator(".dossier-hero-gear li").filter({hasText:"Unknown boots"});
  await expect(unknownBoots.locator("image")).toHaveCount(0);
  await expect(jeronimo.locator(".dossier-widget .dossier-gear-frame")).toHaveAttribute("data-rarity","mythic");
  await jeronimo.screenshot({path:testInfo.outputPath("hero-equipment.png")});
  const moreRanks = page.locator(".dossier-boards");
  await expect(moreRanks.getByText("40-3",{exact:true})).toBeHidden();
  await moreRanks.locator("summary").click();
  await expect(moreRanks.getByText("40-3",{exact:true})).toBeVisible();
  await expect(moreRanks.getByText("192,800,000",{exact:true})).toBeVisible();
  await expect(page.getByText("This snapshot is more than 48 hours old.",{exact:true})).toBeVisible();
  await page.getByText("Chief gear",{exact:true}).click();
  const gearTiles = page.locator(".player-gear-items > li");
  await expect(gearTiles).toHaveCount(6);
  await expect(gearTiles.locator("strong")).toHaveText(["Scout Cap","Royal Coat","Quartz Ring","Silver Watch","Warm Trousers","Old snapshot gear"]);
  const coat = gearTiles.filter({hasText:"Royal Coat"});
  await coat.scrollIntoViewIfNeeded();
  await expect(coat.locator("img")).toHaveAttribute("src",/Coat-Legendary/);
  await expect.poll(()=>coat.locator("img").evaluate((img:HTMLImageElement)=>img.complete && img.naturalWidth>0)).toBe(true);
  await expect(gearTiles.filter({hasText:"Old snapshot gear"}).locator(".player-gear-placeholder")).toBeVisible();
  const portraits = page.locator(".player-troop-strip .troop-portrait");
  await expect(portraits).toHaveCount(3);
  const troopFrames = page.locator(".player-troop-frame");
  await expect(troopFrames).toHaveCount(3);
  await expect(troopFrames.first()).toHaveCSS("aspect-ratio","1 / 1");
  await expect(troopFrames.first()).toHaveCSS("border-radius","12px");
  await expect(portraits.first()).toHaveAttribute("preserveAspectRatio","none");
  await expect.poll(async () => portraits.first().evaluate(portrait => {
    const {width,height} = portrait.getBoundingClientRect();
    return Math.abs(width / height - 64 / 79);
  })).toBeLessThan(0.01);
  await expect(troopFrames.first().getByRole("img",{name:"FC5",exact:true})).toHaveCSS("position","absolute");
  await expect(troopFrames.first().locator(".player-troop-tier")).toHaveText("T11");
  await expect(troopFrames.nth(2).locator(".player-troop-fc")).toHaveCount(0);
  for (const [index, box] of ["640 0 64 79","576 79 64 79","640 158 64 79"].entries()) {
    await expect(portraits.nth(index)).toHaveAttribute("viewBox",box);
  }
  const art = await portraits.first().locator("image").getAttribute("href");
  expect(art).toMatch(/troop-portraits.*\.webp/);
  expect((await page.request.get(art!)).ok()).toBe(true);
  const refreshGame = page.getByRole("button",{name:"Refresh game data"});
  await expect(refreshGame).toBeEnabled();
  await refreshGame.click();
  await expect(refreshGame).toBeDisabled();
  await expect(page.getByText("Waiting for Whiteout Stats…",{exact:true})).toBeVisible();
  await expect(page.getByText("Game data updated.",{exact:true})).toBeVisible({timeout:15_000});
  expect(manualRefreshes).toBe(1);
  expect(refreshChecked).toBe(true);
  await expect(portraits.first()).toHaveAttribute("viewBox","704 0 64 79");
  await expect(page.getByText("This snapshot is more than 48 hours old.",{exact:true})).toHaveCount(0);
  await expect(portraits).toHaveCount(2);
  await expect(page.locator(".player-troop-fc")).toHaveCount(2);
  await expect(page.locator(".player-troop-fc").last()).toHaveAttribute("src",/fc-5/);
  const troopCards = page.locator(".player-troop-card");
  await expect(troopCards.locator("dt")).toHaveText(["Infantry","Lancers","Marksmen"]);
  const marksman = troopCards.nth(2);
  await expect(marksman.locator("dd")).toHaveText("No troop data");
  await expect(marksman.locator("dd svg, dd img")).toHaveCount(0);
  await expect(page.locator(".player-troop-note time")).toHaveCSS("display","block");
  await expect.poll(() => troopCards.locator("dt").evaluateAll(nodes =>
    Math.max(...nodes.map(node => node.getBoundingClientRect().top)) -
    Math.min(...nodes.map(node => node.getBoundingClientRect().top))
  )).toBeLessThan(1);
  await page.getByRole("combobox",{name:"Metric",exact:true}).selectOption("kills");
  await page.getByRole("combobox",{name:"Trend period",exact:true}).selectOption("7");
  await expect(page.getByRole("img",{name:"Kills trend",exact:true})).toBeVisible();
  await expect(page.locator(".player-game-chart-line")).toHaveAttribute("d",/^M[^M]+M[^M]+L/);
  await page.getByText("Show saved snapshots",{exact:true}).click();
  await expect(page.getByRole("heading",{name:"Game history",exact:true})).toBeVisible();
  await profileTabs.getByRole("tab",{name:"Game",exact:true}).focus();
  await page.keyboard.press("ArrowRight");
  await expect(profileTabs.getByRole("tab",{name:"Participation",exact:true})).toBeFocused();
  await expect(page.locator(".activity-history select")).toHaveCSS("border-radius","12px");
  await profileTabs.getByRole("tab",{name:"History",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Membership observations",exact:true})).toBeVisible();
  await page.goBack();
  await expect(profileTabs.getByRole("tab",{name:"Participation",exact:true})).toHaveAttribute("aria-selected","true");
  await profileTabs.getByRole("tab",{name:"Game",exact:true}).click();
  await page.getByText("Chief gear",{exact:true}).click();
  await expect(gearTiles).toHaveCount(6);
  await expect.poll(() => page.evaluate(() => {
    if (document.documentElement.scrollWidth <= window.innerWidth + 1) return [];
    return Array.from(document.querySelectorAll("body *")).filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.right > window.innerWidth + 1;
    }).slice(0, 15).map(el => ({ tag: el.tagName, className: el.getAttribute("class"), right: Math.round(el.getBoundingClientRect().right) }));
  }), { message: "Profile and workspace must fit the viewport" }).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("player-profile.png"), fullPage: true });
  await page.screenshot({path:testInfo.outputPath("player-profile-redesign-viewport.png")});
  await page.evaluate(()=>localStorage.setItem("vzn.locale","ru"));
  await page.reload();
  await expect(page.getByRole("tablist",{name:"Разделы профиля игрока"}).getByRole("tab")).toHaveText(["Игра","Участие","История"]);
  await expect(page.getByRole("heading",{name:"Войска защиты на арене экспедиции"})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await expect(page.getByRole("heading",{name:"Герои защиты арены",exact:true})).toBeVisible();
  await page.locator(".dossier-boards summary").click();
  await expect(page.getByText("Земля героев",{exact:true})).toBeVisible();
  await page.getByText("Снаряжение вождя",{exact:true}).click();
  await expect(coat.getByText("Легендарное",{exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("player-profile-ru.png"),fullPage:true});
  gearHidden = true;
  await page.evaluate(()=>localStorage.setItem("vzn.locale","en"));
  await page.reload();
  await page.getByText("Chief gear",{exact:true}).click();
  await expect(page.getByText("Chief gear is hidden in the game.",{exact:true})).toBeVisible();
  await expect(gearTiles).toHaveCount(0);
  await page.unroute("**/api/v1/groups/*/players/e2e-roster-fid?game_details=true");
  await page.reload();
  await expect(page.locator(".profile-avatar svg")).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Players", exact: true }).click();
  await expect(rosterPlayer).toBeVisible();
  await page.unroute("**/api/v1/groups/*/players?*");
  await page.unroute("https://avatar.example.test/scout.png");
  await page.screenshot({ path: testInfo.outputPath("player-affiliation-filter.png"), fullPage: true });

  await page.goto("/groups");
  await expect(page.getByRole("heading", { name: "Alliance groups" })).toBeVisible();
  await expect(page.locator(".app-shell.groups-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  await expect(page.getByRole("region",{name:"Alliance group list",exact:true})).toHaveCSS("border-radius","16px");
  await expect(page.locator(".group-row--selected")).toHaveAttribute("aria-pressed","true");
  const groupSettings=page.getByRole("region",{name:"Group settings",exact:true});
  await expect(groupSettings).toHaveCSS("border-radius","16px");
  await expect(groupSettings.getByLabel("Group name",{exact:true})).toHaveCSS("border-radius","12px");
  await expect(groupSettings.getByRole("button",{name:"Save settings",exact:true})).toHaveCSS("background-color","rgb(36, 95, 168)");
  const linked=page.getByRole("region",{name:"Linked alliances",exact:true});
  await expect(linked.getByRole("row").filter({hasText:"Primary"})).toHaveCount(1);
  await expect(page.getByText("Combine future statistics across linked alliances")).toHaveCount(0);
  const academy = linked.getByRole("row").filter({hasText:/WZN Academy(?: Updated)?/});
  if (await academy.count() === 0) {
    await page.getByRole("button", { name: "Add Bear Trap host" }).click();
    await expect(page.getByPlaceholder("Alliance name")).toHaveCSS("border-radius","12px");
    await page.getByPlaceholder("Alliance name").fill("WZN Academy");
    await page.getByPlaceholder("Tag").fill("WZNA");
    await page.getByPlaceholder("State ID").fill("1001");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.locator(".group-main > .notice").filter({ hasText: /Initial roster import:|Synchronization is not configured/ })).toBeVisible();
  }
  await expect(academy.first()).toBeVisible();
  if (testInfo.project.name === "desktop-1440") {
    await page.getByRole("button", { name: "Edit WZN Academy" }).click();
    await expect(page.getByLabel("Alliance name",{exact:true})).toHaveCSS("background-color","rgb(37, 37, 37)");
    await page.getByLabel("Alliance name").fill("WZN Academy Updated");
    await page.getByLabel("Alliance tag").fill("WZNA");
    await page.getByLabel("Alliance state ID").fill("1002");
    await page.getByRole("button", { name: "Save alliance" }).click();
    await expect(page.getByText("Alliance settings saved.")).toBeVisible();
    await expect(page.getByText("Alliance settings saved.",{exact:true})).toHaveCSS("color","rgb(81, 214, 138)");
    await expect(academy.filter({hasText:"WZN Academy Updated"})).toBeVisible();
  }
  await expect(academy.getByText("Bear Trap host",{exact:true})).toBeVisible();
  const configuredGroups=(await (await page.request.get("/api/v1/groups")).json()).items;
  await expect(page.getByLabel("Current group",{exact:true})).toHaveCount(configuredGroups.length>1?1:0);
  await expect(page.getByLabel("Current alliance",{exact:true})).toHaveCount(0);
  await page.evaluate(()=>localStorage.setItem("vzn-active-alliance","obsolete-academy-selection"));
  await page.goto("/players");
  await expect(page.getByRole("button",{name:"Roster Scout",exact:true})).toBeVisible();
  await expect(page.getByLabel("Current alliance",{exact:true})).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem("vzn-active-alliance"))).toBeNull();
  await page.goto("/groups");
  await expect(page.getByLabel("Current alliance",{exact:true})).toHaveCount(0);
  await expect(page.locator(".group-sync-card")).toHaveCount(2);
  await expect(page.locator(".group-sync-card").first()).toHaveCSS("border-radius","16px");
  await expect(page.locator(".group-sync-card").first()).toHaveCSS("background-color","rgb(37, 37, 37)");
  await expect(page.getByRole("region",{name:"Linked alliances",exact:true}).locator(".status--active").first()).toHaveCSS("color","rgb(81, 214, 138)");
  await expect(page.locator(".group-sync-card").first().getByRole("button",{name:"Sync now"})).toBeVisible();
  expect(await page.locator(".group-sync-card").first().evaluate(el=>{
    const style=getComputedStyle(el);
    return parseFloat(style.paddingLeft)>=12&&parseFloat(style.paddingRight)>=12;
  })).toBe(true);
  expect(await page.locator(".group-sync-card").evaluateAll(cards=>cards[1].getBoundingClientRect().top-cards[0].getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(10);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("group-management.png"), fullPage: true });
  await page.screenshot({path:testInfo.outputPath("groups-redesign-viewport.png")});
  await page.getByRole("button",{name:"New group",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Create alliance group",exact:true})).toBeVisible();
  await expect(page.locator(".app-shell.groups-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  await expect(page.locator(".editor-panel--narrow")).toHaveCSS("border-radius","16px");
  await expect(page.locator(".record-form input[name=name]")).toHaveCSS("border-radius","12px");
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("create-group-redesign.png")});
  await page.getByRole("main").getByRole("button",{name:"Alliance groups",exact:true}).click();
  await expect(page).toHaveURL(/\/groups$/);

  // Calendar uses real API responses, not fixture data embedded in the page.
  await page.goto("/calendar");
  await expect(page.getByRole("heading",{name:"Event Calendar",exact:true})).toBeVisible();
  const defaultCalendarView=testInfo.project.name==="mobile-390"?"Agenda":"Week";
  await expect(page.getByRole("button",{name:defaultCalendarView,exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole("region",{name:defaultCalendarView+" schedule",exact:true})).toBeVisible();
  const currentGroupId=(await (await page.request.get("/api/v1/groups")).json()).items.find((g:{name:string})=>g.name==="WZN").id;
  const currentAllianceId=(await (await page.request.get(`/api/v1/groups/${currentGroupId}/alliances`)).json()).items.find((a:{alliance_type:string})=>a.alliance_type==="primary").id;
  await page.route("**/api/v1/groups/*/calendar?*",async route=>{
    const response=await route.fetch();
    expect(response.ok()).toBe(true);
    const params=new URL(route.request().url()).searchParams;
    const start=params.get("start")!,end=params.get("end")!;
    const isAgenda=(Date.parse(end)-Date.parse(start))/86400000===30;
    const day=(offset:number)=>new Date(Date.parse(start+"T00:00Z")+offset*86400000).toISOString().slice(0,10);
    // Keep timed fixtures upcoming regardless of the CI runner's current UTC hour.
    const fixtureDay=day(1);
    const common={group_id:currentGroupId,series_id:null,sequence:0,state_id:"1001",ends_at:null,source:"manual",revision:1};
    await route.fulfill({response,json:{items:[
      {...common,id:"calendar-bear",event_type:"bear_trap",scope:"alliance",alliance_id:currentAllianceId,starts_at:fixtureDay+"T15:00Z",precision:"minute",phase:"Trap 1",confidence:"confirmed",schedule_status:"scheduled"},
      {...common,id:"calendar-state",event_type:"svs_preparation",scope:"state",alliance_id:null,starts_at:fixtureDay,precision:"date",phase:"Day 1",confidence:"estimated",schedule_status:"scheduled"},
      {...common,id:"calendar-cancelled",event_type:"foundry",scope:"alliance",alliance_id:currentAllianceId,starts_at:fixtureDay+"T20:00Z",precision:"minute",phase:"Legion 1",confidence:"confirmed",schedule_status:"cancelled"},
      ...(isAgenda?[
        {...common,id:"agenda-today-trap",event_type:"bear_trap",scope:"alliance",alliance_id:currentAllianceId,starts_at:day(0)+"T00:30Z",ends_at:day(0)+"T01:00Z",precision:"minute",phase:"Trap 2",confidence:"confirmed",schedule_status:"scheduled"},
        {...common,id:"agenda-ended",event_type:"canyon",scope:"alliance",alliance_id:currentAllianceId,starts_at:day(-2)+"T00:00Z",ends_at:day(-2)+"T00:30Z",precision:"minute",phase:"Past test",confidence:"confirmed",schedule_status:"scheduled"},
        {...common,id:"agenda-ongoing",event_type:"alliance_championship",scope:"alliance",alliance_id:currentAllianceId,starts_at:day(-2),ends_at:day(3),precision:"date",phase:"",confidence:"confirmed",schedule_status:"scheduled"},
        {...common,id:"agenda-later",event_type:"game:lucky-wheel",scope:"state",alliance_id:null,starts_at:day(20),ends_at:day(23),precision:"date",phase:"",confidence:"confirmed",schedule_status:"scheduled"}
      ]:[])
    ]}});
  });
  await page.reload();
  const calendar=page.locator(".calendar-page");
  await expect(page.locator(".app-shell.calendar-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  await expect(calendar.locator(".calendar-compact-nav")).toHaveCSS("border-radius","16px");
  await expect(calendar.getByRole("button",{name:"Add event",exact:true})).toHaveCSS("background-color","rgb(36, 95, 168)");
  await expect(page.getByRole("combobox",{name:"Current alliance",exact:true})).toHaveCount(0);
  await expect(calendar.getByRole("button",{name:"Game event catalog",exact:true})).toBeVisible();
  await expect(calendar.getByLabel("Scope")).toHaveCount(0);
  await calendar.getByRole("button",{name:"More calendar options"}).click();
  await calendar.getByRole("button",{name:"State progression & forecast",exact:true}).click();
  const forecastPanel=calendar.getByRole("region",{name:"State progression and forecast"});
  await expect(forecastPanel).toBeVisible();
  await expect(forecastPanel.getByText("Reference: Whiteout Survival Data 0.11.0.",{exact:false})).toBeVisible();
  await forecastPanel.getByRole("button",{name:"Close forecast",exact:true}).click();
  await expect(forecastPanel).toHaveCount(0);
  await calendar.getByRole("button",{name:"Game event catalog",exact:true}).click();
  const catalog=calendar.getByRole("region",{name:"Game event catalog"});
  await expect(catalog).toContainText("65 of 65 events");
  await catalog.getByLabel("Find game event").fill("canyon");
  await catalog.getByRole("button",{name:/Canyon Clash/}).click();
  await expect(catalog).toContainText("Voting");
  await expect(catalog).toContainText("Not a confirmed state schedule");
  await expect(catalog.locator(".game-catalog-list")).toHaveCSS("border-radius","12px");
  await expect(catalog.getByRole("button",{name:/Canyon Clash/})).toHaveCSS("background-color","rgb(32, 53, 78)");
  const rewardSummary=catalog.locator("summary").filter({hasText:/^Tasks and rewards$/});
  await expect(rewardSummary).toHaveCSS("min-height","44px");
  await rewardSummary.click();
  await expect(catalog.locator(".game-event-rewards").first()).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("game-catalog-polish.png")});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await catalog.getByRole("button",{name:"Close catalog"}).click();
  await expect(calendar.getByRole("button",{name:/Bear Trap.*15:00 UTC/})).toBeVisible();
  await expect(calendar.getByRole("button",{name:/SvS Preparation/})).toBeVisible();
  if(defaultCalendarView==="Agenda")await expect(calendar.getByRole("region",{name:"Agenda schedule"})).not.toContainText("Time not set");
  await expect(calendar.getByRole("button",{name:/Foundry Battle/})).toHaveCount(0);
  await expect.poll(()=>calendar.getByRole("button",{name:/Bear Trap.*Trap 1/}).locator("img").evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
  await calendar.getByRole("button",{name:"Filters",exact:true}).click();
  await expect(calendar.getByLabel("Scope")).toHaveCSS("border-radius","12px");
  await expect(calendar.getByLabel("Actual record")).toHaveCSS("background-color","rgb(37, 37, 37)");
  await calendar.getByLabel("Scope").selectOption("state");
  await expect(calendar.getByRole("button",{name:/Bear Trap/})).toHaveCount(0);
  await expect(calendar.getByRole("button",{name:/SvS Preparation/})).toBeVisible();
  await calendar.getByLabel("Scope").selectOption("all");
  await calendar.getByLabel("Show cancelled").check();
  await calendar.getByRole("button",{name:"Filters",exact:true}).click();
  await expect(calendar.getByRole("button",{name:/Foundry Battle.*Cancelled/})).toBeVisible();
  await expect(calendar.getByRole("button",{name:/Foundry Battle.*Cancelled/}).locator(".calendar-entry-status")).toHaveCSS("color","rgb(166, 166, 173)");
  const searchCalendar=calendar.getByLabel("Search calendar events");
  await searchCalendar.fill("Охота на зверя");
  await expect(calendar.getByRole("button",{name:/Bear Trap.*Trap 1/})).toBeVisible();
  await expect(calendar.getByRole("button",{name:/SvS Preparation/})).toHaveCount(0);
  await searchCalendar.fill("Bear Trap");
  await calendar.getByRole("button",{name:/Bear Trap.*Trap 1/}).click();
  await expect(calendar.getByRole("region",{name:"Schedule details"})).toContainText("Manual schedule");
  await expect(calendar.locator(".calendar-schedule")).toHaveCount(0);
  await expect(calendar.getByRole("region",{name:"Event description"})).toBeVisible();
  await expect(page).toHaveURL(/occurrence=calendar-bear/);
  await page.goBack();
  await expect(searchCalendar).toHaveValue("Bear Trap");
  await expect(calendar.getByRole("button",{name:/Bear Trap.*Trap 1/})).toBeFocused();
  await page.goForward();
  await expect(calendar.getByRole("region",{name:"Event description"})).toBeVisible();
  await calendar.getByRole("button",{name:"Back to calendar"}).click();
  await searchCalendar.clear();
  await calendar.getByRole("button",{name:"Filters",exact:true}).click();
  const eventTypeFilter=calendar.getByRole("combobox",{name:"Event type",exact:true});
  await expect(eventTypeFilter).toBeVisible();
  await eventTypeFilter.selectOption("svs_preparation");
  await expect(calendar.getByRole("button",{name:/Bear Trap/})).toHaveCount(0);
  await eventTypeFilter.selectOption("all");
  await expect(eventTypeFilter).toHaveValue("all");
  await calendar.getByRole("button",{name:"Filters",exact:true}).click();
  for(const mode of ["Agenda","Week","Month"]){
    await calendar.getByRole("button",{name:mode,exact:true}).click();
    const schedule=calendar.getByRole("region",{name:mode+" schedule",exact:true});
    await expect(schedule).toBeVisible();
    await expect(schedule).toHaveCSS("background-color","rgb(29, 29, 29)");
    await expect(schedule).toHaveCSS("border-radius","16px");
    if(mode==="Month"&&testInfo.project.name==="mobile-390"){
      // Fixture day has three entries (including the enabled cancelled entry).
      // Scope the accessible day name to the month; a nested locator must not
      // repeat the enclosing schedule selector inside each candidate button.
      const grid=schedule.locator(".calendar-mobile-grid");
      await expect(grid.getByRole("button")).toHaveCount(42);
      await expect.poll(()=>grid.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      await expect.poll(()=>schedule.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      const eventDay=grid.getByRole("button",{name:/ · 3 events$/});
      await expect(eventDay).toHaveCount(1);
      await eventDay.click();
      await expect(eventDay).toHaveAttribute("aria-pressed","true");
      await expect(schedule.locator(".calendar-mobile-events .calendar-entry")).toHaveCount(3);
    }
    const confirmedEntry=schedule.getByRole("button",{name:/Bear Trap.*Trap 1/}).first();
    await expect(confirmedEntry).toHaveCSS("border-radius","12px");
    await expect(confirmedEntry.locator(".calendar-entry-status")).toHaveText("Confirmed");
    await expect(confirmedEntry.locator(".calendar-entry-status")).toHaveCSS("color","rgb(81, 214, 138)");
    await expect(schedule.getByRole("button",{name:/SvS Preparation/}).first().locator(".calendar-entry-status")).toHaveCSS("color","rgb(242, 189, 102)");
    if(mode!=="Agenda"&&testInfo.project.name!=="mobile-390"){
      await expect.poll(()=>schedule.locator(".calendar-days").evaluate(el=>el.clientWidth)).toBeGreaterThanOrEqual(1190);
      await expect.poll(()=>confirmedEntry.locator(".calendar-entry-copy").evaluate(el=>el.clientWidth)).toBeGreaterThanOrEqual(90);
      await expect(confirmedEntry.locator(".calendar-entry-status")).toHaveCSS("white-space","nowrap");
      await expect.poll(()=>confirmedEntry.locator(".calendar-entry-status").evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      if(testInfo.project.name==="mobile-390"||testInfo.project.name==="desktop-1280"){
        await expect.poll(()=>schedule.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
        await expect(calendar.locator(".calendar-scroll-hint")).toBeVisible();
      }
    }
    await expect(calendar.getByRole("button",{name:/Bear Trap.*Trap 1/})).toBeVisible();
    if(mode==="Agenda"){
      const agenda=calendar.getByRole("region",{name:"Agenda schedule",exact:true});
      const today=agenda.getByRole("region",{name:"Today",exact:true});
      await expect(today.getByRole("button",{name:/Alliance Championship/})).toHaveCount(1);
      await expect(today.getByRole("button",{name:/Bear Trap.*Trap 2.*00:30 UTC/})).toBeVisible();
      await expect(agenda.getByRole("region",{name:"Ongoing",exact:true})).toHaveCount(0);
      await expect(today.getByRole("button").first()).toContainText("Alliance Championship");
      await today.getByRole("button",{name:/Bear Trap.*Trap 2/}).click();
      await expect(calendar.getByRole("region",{name:"Schedule details"})).toContainText("00:30 UTC");
      await calendar.getByRole("button",{name:"Back to calendar",exact:true}).click();
      await expect(agenda.getByRole("button",{name:/Alliance Championship/})).toHaveCount(1);
      await expect(agenda.getByRole("button",{name:/Lucky Wheel/})).toHaveCount(0);
      await agenda.locator(".calendar-week-toggle").last().click();
      await expect(agenda.getByRole("button",{name:/Lucky Wheel/})).toHaveCount(1);
      await expect(agenda.getByRole("button",{name:/Past test/})).toHaveCount(0);
      await expect(agenda.getByRole("region",{name:"Tomorrow",exact:true})).toBeVisible();
      await expect(agenda).not.toContainText("Time not set");
      await expect(agenda).not.toContainText("State #");
      await expect(agenda).not.toContainText("No scheduled events");
      await expect(agenda).not.toContainText("Cycle ");
      await expect(agenda).not.toContainText("Record:");
      await expect(calendar.getByRole("button",{name:"Previous period"})).toBeDisabled();
    }
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath("calendar-"+mode.toLowerCase()+".png"),fullPage:true});
    await page.screenshot({path:testInfo.outputPath("calendar-redesign-"+mode.toLowerCase()+"-viewport.png")});
  }
  await calendar.getByRole("button",{name:"Next period"}).click();
  if(testInfo.project.name==="mobile-390"){
    const eventDay=calendar.locator(".calendar-mobile-grid").getByRole("button",{name:/ · 3 events$/});
    await eventDay.click();
    await expect(eventDay).toHaveAttribute("aria-pressed","true");
  }
  await expect(calendar.getByRole("button",{name:/Bear Trap.*Trap 1/})).toBeVisible();
  await calendar.getByRole("button",{name:"Today",exact:true}).click();
  if(testInfo.project.name==="mobile-390"){
    const eventDay=calendar.locator(".calendar-mobile-grid").getByRole("button",{name:/ · 3 events$/});
    await eventDay.click();
    await expect(eventDay).toHaveAttribute("aria-pressed","true");
    await calendar.getByRole("button",{name:"Week",exact:true}).click();
  }
  await expect(calendar.getByRole("button",{name:/Bear Trap.*Trap 1/})).toBeVisible();
  // A calendar workspace is exclusive, and cancelling a transition preserves its fields.
  await calendar.getByRole("button",{name:"Add event",exact:true}).click();
  const transitionEditor=calendar.getByRole("region",{name:"Schedule editor"});
  await expect(transitionEditor.getByRole("heading",{name:"Bear Trap schedule",exact:true})).toBeVisible();
  for(const label of ["Bear Trap","Foundry Battle","Canyon Clash","State of Power (SvS)"])await expect(transitionEditor.getByLabel("Event type").getByRole("option",{name:label,exact:true})).toHaveCount(1);
  await expect(transitionEditor.getByLabel("Event type").getByRole("option",{name:/advanced single trap|all phases|SvS Preparation|SvS Battle/})).toHaveCount(0);
  await transitionEditor.getByLabel("Trap 1 time (UTC)",{exact:true}).fill("15:00");
  await transitionEditor.getByRole("button",{name:"Add another trap",exact:true}).click();
  await transitionEditor.getByLabel("Trap 2 time (UTC)",{exact:true}).fill("20:00");
  await expect(transitionEditor.getByLabel("Repeat every (hours)",{exact:true})).toHaveValue("48");
  await expect(transitionEditor.getByRole("checkbox",{name:"Automatically maintain schedule"})).toBeChecked();
  await expect(transitionEditor.getByText("31 cycles · 2 traps per cycle.",{exact:false})).toBeVisible();
  await expect(transitionEditor.getByRole("button",{name:"Save schedule",exact:true})).toBeDisabled();
  await transitionEditor.getByRole("checkbox",{name:"I reviewed the trap times and repeat interval"}).check();
  await expect(transitionEditor.getByRole("button",{name:"Save schedule",exact:true})).toBeEnabled();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  page.once("dialog", dialog=>dialog.accept());
  await transitionEditor.getByRole("button",{name:"Advanced: single trap",exact:true}).click();
  await transitionEditor.getByRole("button",{name:"Advanced settings",exact:true}).click();
  await transitionEditor.getByLabel("Phase (optional)").fill("Unsaved transition check");
  page.once("dialog", dialog=>dialog.dismiss());
  await calendar.getByRole("button",{name:/Bear Trap.*Trap 1/}).click();
  await expect(transitionEditor.getByLabel("Phase (optional)")).toHaveValue("Unsaved transition check");
  await expect(calendar.getByRole("region",{name:"Schedule details"})).toHaveCount(0);
  page.once("dialog", dialog=>dialog.accept());
  await calendar.getByRole("button",{name:/Bear Trap.*Trap 1/}).click();
  await expect(transitionEditor).toHaveCount(0);
  await expect(calendar.getByRole("region",{name:"Schedule details"})).toBeVisible();
  await calendar.getByRole("button",{name:"Back to calendar"}).click();
  await calendar.getByRole("button",{name:"Add event",exact:true}).click();
  await transitionEditor.getByRole("button",{name:"Advanced: single trap",exact:true}).click();
  await transitionEditor.getByRole("button",{name:"Advanced settings",exact:true}).click();
  await transitionEditor.getByLabel("Phase (optional)").fill("Unsaved period check");
  page.once("dialog", dialog=>dialog.accept());
  await calendar.getByRole("button",{name:"Next period"}).click();
  await expect(transitionEditor).toHaveCount(0);
  await calendar.getByRole("button",{name:"Today",exact:true}).click();
  await expect(calendar.getByRole("button",{name:/Bear Trap.*Trap 1/})).toBeVisible();
  await page.unroute("**/api/v1/groups/*/calendar?*");
  await calendar.getByRole("button",{name:"Add event",exact:true}).click();
  const scheduleEditor=calendar.getByRole("region",{name:"Schedule editor"});
  await expect(scheduleEditor).toBeVisible();
  await scheduleEditor.getByRole("button",{name:"Advanced: single trap",exact:true}).click();
  await scheduleEditor.getByRole("button",{name:"Advanced settings",exact:true}).click();
  await scheduleEditor.getByRole("checkbox",{name:"Group recurring Bear traps"}).check();
  await scheduleEditor.getByLabel("Precision").selectOption("minute");
  await scheduleEditor.getByLabel("Starts (UTC)",{exact:true}).fill("2090-06-02T00:30");
  await scheduleEditor.getByLabel("Shared first Bear cycle (UTC)",{exact:true}).fill("2090-06-01T23:30");
  await scheduleEditor.getByLabel("Trap identity",{exact:true}).selectOption("trap_2");
  await expect(scheduleEditor.getByText(/Cycle 2090-06-01 · trap 2/)).toBeVisible();
  await expect(scheduleEditor.getByRole("button",{name:"Save schedule"})).toBeDisabled();
  await scheduleEditor.getByRole("checkbox",{name:"Group recurring Bear traps"}).uncheck();
  await scheduleEditor.getByLabel("Precision").selectOption("date");
  await scheduleEditor.getByLabel("Starts (UTC)",{exact:true}).fill("2090-06-02");
  await scheduleEditor.getByRole("button",{name:"Hide advanced settings",exact:true}).click();
  page.once("dialog", dialog=>dialog.accept());
  await scheduleEditor.getByLabel("Event type").selectOption("cycle:foundry");
  const cycleEditor=calendar.getByRole("region",{name:"Cycle editor"});
  await expect(cycleEditor.getByLabel("Event type")).toHaveValue("cycle:foundry");
  await expect(cycleEditor.getByLabel("Automatically maintain full cycles")).toBeChecked();
  await cycleEditor.getByLabel("Automatically maintain full cycles").uncheck();
  await expect(cycleEditor.getByLabel("Cycles to schedule (including first)")).toHaveValue("3");
  await cycleEditor.getByLabel("Automatically maintain full cycles").check();
  await cycleEditor.getByLabel("Schedule Legion 2").check();
  await cycleEditor.getByRole("button",{name:"Preview cycle",exact:true}).click();
  await expect(cycleEditor.getByRole("group",{name:"Legion 2",exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  const votingGroup=cycleEditor.getByRole("group",{name:"Voting",exact:true});
  const originalVoting=await votingGroup.getByLabel("Starts (UTC)",{exact:true}).inputValue();
  const previousDate=new Date(Date.parse(originalVoting+"T00:00Z")-86400000).toISOString().slice(0,10);
  await votingGroup.getByLabel("Starts (UTC)",{exact:true}).fill(previousDate);
  await expect(votingGroup.getByLabel("Last day (UTC, optional)")).toHaveValue(new Date(Date.parse(previousDate+"T00:00Z")+86400000).toISOString().slice(0,10));
  await expect(cycleEditor.getByText("Game repeat rule: every 14 days.",{exact:false})).toBeVisible();
  page.once("dialog", dialog=>dialog.accept());
  await cycleEditor.getByRole("button",{name:"Advanced: schedule battle only",exact:true}).click();
  await expect(scheduleEditor.getByText("4 occurrences · Every 14 days",{exact:true})).toBeVisible();
  await expect(scheduleEditor.getByRole("checkbox",{name:"Keep schedule up to date automatically"})).toBeChecked();
  await expect(scheduleEditor.getByText("Automatically extends the estimated schedule 60 days ahead.",{exact:true})).toBeVisible();
  await scheduleEditor.getByRole("button",{name:"Advanced settings",exact:true}).click();
  await expect(scheduleEditor.getByLabel("Repeat every (days)")).toHaveValue("14");
  await expect(scheduleEditor.getByRole("button",{name:"Save schedule"})).toBeDisabled();
  await scheduleEditor.getByRole("checkbox",{name:"I reviewed these dates and confirmed the local repeat pattern"}).check();
  await expect(scheduleEditor.getByRole("button",{name:"Save schedule"})).toBeEnabled();
  await scheduleEditor.getByLabel("Occurrences (including first)").fill("3");
  await expect(scheduleEditor.getByRole("button",{name:"Save schedule"})).toBeDisabled();
  await expect(scheduleEditor.getByLabel("Repeat every (days)")).toBeVisible();
  await scheduleEditor.getByLabel("Precision").selectOption("minute");
  await expect(scheduleEditor.getByLabel("Starts (UTC)",{exact:true})).toHaveAttribute("type","datetime-local");
  await expect(scheduleEditor.getByLabel("Starts (UTC)",{exact:true})).toHaveValue("");
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  page.once("dialog", dialog=>dialog.dismiss());
  await scheduleEditor.getByRole("button",{name:"Close editor"}).click();
  await expect(scheduleEditor).toBeVisible();
  await expect(scheduleEditor.getByLabel("Occurrences (including first)")).toHaveValue("3");
  page.once("dialog", dialog=>dialog.accept());
  await scheduleEditor.getByRole("button",{name:"Close editor"}).click();
  await expect(scheduleEditor).toHaveCount(0);

  // Real write/read/edit flow, isolated to one viewport and a distant date.
  if(testInfo.project.name==="desktop-1440"){
    await calendar.getByRole("button",{name:"Add event",exact:true}).click();
    await scheduleEditor.getByLabel("Event type").selectOption("game:lucky-wheel");
    await scheduleEditor.getByLabel("Starts (UTC)",{exact:true}).fill("2091-02-03");
    await scheduleEditor.getByRole("button",{name:"One-time event",exact:true}).click();
    await scheduleEditor.getByRole("button",{name:"Advanced settings",exact:true}).click();
    const verificationPhase="Verification "+Date.now();
    // Saving a template is independent of writing the actual schedule.
    await scheduleEditor.getByLabel("Template name",{exact:true}).fill(verificationPhase);
    const templateSaved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/calendar/templates"));
    await scheduleEditor.getByRole("button",{name:"Save as template",exact:true}).click();
    expect((await templateSaved).status()).toBe(201);
    await expect(scheduleEditor.getByRole("status")).toContainText("Template saved.");
    const templateSelect=scheduleEditor.getByLabel("Saved alliance template");
    await expect(templateSelect.locator("option").filter({hasText:verificationPhase})).toHaveCount(1);
    page.once("dialog", dialog=>dialog.accept());
    await templateSelect.selectOption({label:verificationPhase});
    await expect(scheduleEditor.getByRole("status")).toContainText("Template loaded.");
    await expect(scheduleEditor.getByLabel("Starts (UTC)",{exact:true})).toHaveValue("2091-02-03");
    await expect(scheduleEditor.getByLabel("Confidence",{exact:true})).toHaveValue("estimated");
    await scheduleEditor.getByLabel("Confidence",{exact:true}).selectOption("confirmed");
    const templateDeleted=page.waitForResponse(r=>r.request().method()==="DELETE"&&r.url().includes("/calendar/templates/"));
    await scheduleEditor.getByRole("button",{name:"Delete template "+verificationPhase,exact:true}).click();
    const templateDialog=page.getByRole("dialog",{name:"Delete template?",exact:true});
    await expect(templateDialog.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
    await templateDialog.getByRole("button",{name:"Delete template",exact:true}).click();
    expect((await templateDeleted).status()).toBe(200);
    await scheduleEditor.getByLabel("Phase (optional)").fill(verificationPhase);
    const created=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/calendar"));
    await scheduleEditor.getByRole("button",{name:"Save schedule"}).click();
    expect((await created).status()).toBe(201);
    await expect(scheduleEditor).toHaveCount(0);
    const entry=calendar.getByRole("button",{name:new RegExp("Lucky Wheel.*"+verificationPhase+".*Confirmed")});
    await expect(entry).toHaveCount(3);
    for(const dayEntry of await entry.all())await expect(dayEntry).toBeVisible();
    await entry.first().click();
    await calendar.getByRole("button",{name:"Edit schedule",exact:true}).click();
    await scheduleEditor.getByLabel("Schedule status").selectOption("cancelled");
    const updated=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/scoped-edit")&&!r.request().postDataJSON().preview);
    await scheduleEditor.getByRole("button",{name:"Save schedule"}).click();
    expect((await updated).status()).toBe(200);
    await expect(scheduleEditor).toHaveCount(0);
    await calendar.getByRole("button",{name:"Filters",exact:true}).click();
    await calendar.getByLabel("Show cancelled").check();
    const cancelledEntries=calendar.getByRole("button",{name:new RegExp("Lucky Wheel.*"+verificationPhase+".*Cancelled")});
    await expect(cancelledEntries).toHaveCount(3);
    for(const dayEntry of await cancelledEntries.all())await expect(dayEntry).toBeVisible();
    await calendar.getByRole("button",{name:"Add event",exact:true}).click();
    await scheduleEditor.getByLabel("Event type").selectOption("cycle:foundry");
    await calendar.getByRole("button",{name:"Advanced: schedule battle only",exact:true}).click();
    await scheduleEditor.getByLabel("Precision").selectOption("minute");
    await scheduleEditor.getByLabel("Starts (UTC)",{exact:true}).fill("2091-02-10T15:00");
    await scheduleEditor.getByRole("button",{name:"Advanced settings",exact:true}).click();
    await scheduleEditor.getByLabel("Phase (optional)").fill(verificationPhase);
    await scheduleEditor.getByLabel("Ends (UTC, optional)").fill("2091-02-10 16:00");
    await scheduleEditor.getByRole("checkbox",{name:"I reviewed these dates and confirmed the local repeat pattern"}).check();
    const seriesCreated=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/calendar"));
    await scheduleEditor.getByRole("button",{name:"Save schedule"}).click();
    expect((await seriesCreated).status()).toBe(201);
    await expect(scheduleEditor).toHaveCount(0);
    const seriesEntry=calendar.getByRole("button",{name:new RegExp("Foundry Battle.*"+verificationPhase+".*Confirmed")});
    await seriesEntry.click();
    await expect(calendar.getByRole("button",{name:"Change future series",exact:true})).toHaveCount(0);
    await calendar.getByRole("button",{name:"Edit schedule",exact:true}).click();
    await scheduleEditor.getByLabel("Starts (UTC)",{exact:true}).fill("2091-02-10T16:00");
    await scheduleEditor.getByRole("button",{name:"Save schedule",exact:true}).click();
    await expect(scheduleEditor.getByRole("radio",{name:"This event only",exact:true})).toBeChecked();
    const singleSaved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/scoped-edit")&&!r.request().postDataJSON().preview);
    await scheduleEditor.getByRole("button",{name:"Save changes",exact:true}).click();
    expect((await singleSaved).status()).toBe(200);
    await expect(scheduleEditor).toHaveCount(0);
    await seriesEntry.click();
    await calendar.getByRole("button",{name:"Edit schedule",exact:true}).click();
    await scheduleEditor.getByLabel("Starts (UTC)",{exact:true}).fill("2091-02-10T17:00");
    await scheduleEditor.getByRole("button",{name:"Save schedule",exact:true}).click();
    await scheduleEditor.getByRole("radio",{name:"This and following events",exact:true}).check();
    await expect(scheduleEditor.getByText(/2091-02-24T15:00Z → 2091-02-24T17:00Z/)).toBeVisible();
    const seriesSaved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/scoped-edit")&&!r.request().postDataJSON().preview);
    await scheduleEditor.getByRole("button",{name:"Save changes",exact:true}).click();
    const seriesResult=await seriesSaved;
    expect(seriesResult.status()).toBe(200);
    const seriesRows=(await seriesResult.json()).items;
    expect(seriesRows[1].starts_at).toBe("2091-02-24T17:00Z");
    expect(seriesRows[1].ends_at).toBe("2091-02-24T18:00Z");
    await expect(scheduleEditor).toHaveCount(0);
    await calendar.getByRole("button",{name:"Add event",exact:true}).click();
    await scheduleEditor.getByLabel("First cycle date (UTC)",{exact:true}).fill("2091-03-01");
    await scheduleEditor.getByLabel("Trap 1 time (UTC)",{exact:true}).fill("15:00");
    await scheduleEditor.getByRole("button",{name:"Add another trap",exact:true}).click();
    await scheduleEditor.getByLabel("Trap 2 time (UTC)",{exact:true}).fill("20:00");
    await scheduleEditor.getByRole("checkbox",{name:"I reviewed the trap times and repeat interval"}).check();
    const batchSaved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/calendar/bear-schedule"));
    await scheduleEditor.getByRole("button",{name:"Save schedule",exact:true}).click();
    const batchResult=await batchSaved;
    expect(batchResult.status(),await batchResult.text()).toBe(201);
    const batchRows=(await batchResult.json()).items;
    expect(batchRows).toHaveLength(62);
    expect(batchRows.filter((r:{entry_cycle_date:string})=>r.entry_cycle_date==="2091-03-01")).toHaveLength(2);
    await expect(scheduleEditor).toHaveCount(0);
    await expect(calendar.getByRole("button",{name:/Bear Trap.*Trap 1.*15:00 UTC.*Confirmed/})).toBeVisible();
    await expect(calendar.getByRole("button",{name:/Bear Trap.*Trap 2.*20:00 UTC.*Confirmed/})).toBeVisible();
    await page.route("**/api/v1/ocr/status", route=>route.fulfill({json:{configured:true,provider:"google_vision",max_image_bytes:921600}}));
    await calendar.getByRole("button",{name:/Bear Trap.*Trap 1.*15:00 UTC.*Confirmed/}).click();
    const bearCard=calendar.getByRole("region",{name:"Alliance event",exact:true});
    const bearData=bearCard.getByRole("region",{name:"Shared event data"});
    await expect(bearData.getByRole("button",{name:"Open Trap 1",exact:true})).toBeVisible();
    const trapOpened=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/workspace"));
    await bearData.getByRole("button",{name:"Open Trap 1",exact:true}).click();
    const trapResult=await trapOpened;
    expect(trapResult.status()).toBe(200);
    const bearEvent=(await trapResult.json()).event_id;
    await expect(bearData.getByRole("button",{name:"Upload screenshots",exact:true})).toBeVisible();
    const cycleReview=bearData.getByRole("region",{name:"Bear cycle review",exact:true});
    await expect(cycleReview.getByRole("group",{name:"Expected trap sessions"})).toContainText("Trap 1");
    await expect(cycleReview.getByRole("group",{name:"Expected trap sessions"})).toContainText("Trap 2");
    await expect(cycleReview.getByText("1 recorded sessions · 2 expected · Calendar grouping")).toBeVisible();
    await cycleReview.getByText("Advanced settings",{exact:true}).click();
    await expect(cycleReview.getByRole("radio",{name:"Publish recorded attendance",exact:true})).toBeChecked();
    await expect(cycleReview.getByRole("button",{name:"Publish recorded attendance",exact:true})).toBeDisabled();
    await cycleReview.getByRole("radio",{name:"Finalize complete cycle",exact:true}).check();
    await expect(cycleReview.getByRole("button",{name:"Publish event",exact:true})).toBeDisabled();
    await expect(cycleReview.getByText(/Record missing traps: Trap 2/)).toBeVisible();
    await expect(bearData.getByRole("button",{name:"Review completeness",exact:true})).toHaveCount(0);
    await expect(bearData.getByText(/Legacy manual attendance confirmation/)).toHaveCount(0);
    await page.screenshot({path:testInfo.outputPath("bear-cycle-review.png")});
    const trapAdded=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/workspace"));
    await bearData.getByRole("button",{name:"Add Trap 2",exact:true}).click();
    const trapResult2=await trapAdded;
    expect(trapResult2.status()).toBe(200);
    expect((await trapResult2.json()).event_id).toBe(bearEvent);
    // Adding the second trap refreshes the same editor without losing the review.
    await expect(cycleReview.getByText("2 recorded sessions · 2 expected · Calendar grouping")).toBeVisible();
    await expect(cycleReview.getByRole("radio",{name:"Finalize complete cycle",exact:true})).toBeChecked();
    const backToCalendar=bearCard.getByRole("button",{name:"Back to calendar",exact:true});
    await expect(backToCalendar).toBeEnabled();
    // A changed publication review is guarded even though the session is saved.
    await Promise.all([
      page.waitForEvent("dialog").then(async dialog=>{
        const type=dialog.type(), message=dialog.message();
        await dialog.dismiss();
        expect(type).toBe("confirm");
        expect(message).toContain("Local draft and review recovery");
      }),
      backToCalendar.click(),
    ]);
    await expect(bearCard).toBeVisible();
    await expect(cycleReview.getByRole("radio",{name:"Finalize complete cycle",exact:true})).toBeChecked();
    await Promise.all([
      page.waitForEvent("dialog").then(async dialog=>{
        const type=dialog.type(), message=dialog.message();
        await dialog.accept();
        expect(type).toBe("confirm");
        expect(message).toContain("Local draft and review recovery");
      }),
      backToCalendar.click(),
    ]);
    await expect(bearCard).toHaveCount(0);
    await calendar.getByRole("button",{name:/Bear Trap.*Trap 2.*20:00 UTC.*Confirmed/}).click();
    await expect(bearData.getByRole("button",{name:/Trap 1 ·/})).toBeVisible();
    await expect(bearData.getByRole("button",{name:/Trap 2 ·/})).toBeVisible();
    await expect(cycleReview.getByText("2 recorded sessions · 2 expected · Calendar grouping")).toBeVisible();
    await expect(cycleReview.getByText("Local publication review found",{exact:true})).toBeVisible();
    await cycleReview.getByRole("button",{name:"Restore local review",exact:true}).click();
    await expect(cycleReview.getByRole("radio",{name:"Finalize complete cycle",exact:true})).toBeChecked();
    // The following scenario edits the schedule, not the publication review.
    await cycleReview.getByRole("button",{name:"Reset local review",exact:true}).click();
    await cycleReview.getByText("Advanced settings",{exact:true}).click();
    await expect(cycleReview.getByRole("radio",{name:"Publish recorded attendance",exact:true})).toBeChecked();
    await expect(cycleReview.getByRole("button",{name:"Reset local review",exact:true})).toHaveCount(0);
    await bearCard.getByText("Schedule settings",{exact:true}).click();
    await bearCard.getByRole("button",{name:"Edit schedule",exact:true}).click();
    await expect(scheduleEditor.getByLabel("Starts (UTC)",{exact:true})).toHaveValue("2091-03-01T20:00");
    await scheduleEditor.getByLabel("Starts (UTC)",{exact:true}).fill("2091-03-01T20:30");
    await scheduleEditor.getByRole("button",{name:"Save schedule",exact:true}).click();
    await expect(scheduleEditor.getByRole("radio",{name:"This event only",exact:true})).toBeChecked();
    await expect(scheduleEditor.getByRole("radio",{name:"Following events only",exact:true})).toBeVisible();
    const corrected=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/scoped-edit")&&!r.request().postDataJSON().preview);
    await scheduleEditor.getByRole("button",{name:"Save changes",exact:true}).click();
    const correctionResult=await corrected;
    expect(correctionResult.status()).toBe(200);
    expect((await correctionResult.json()).items).toHaveLength(1);
    await expect(scheduleEditor).toHaveCount(0);
    await calendar.getByRole("button",{name:/Bear Trap.*Trap 2.*20:30 UTC.*Confirmed/}).click();
    await bearCard.getByText("Schedule settings",{exact:true}).click();
    await bearCard.getByRole("button",{name:"Edit schedule",exact:true}).click();
    await expect(scheduleEditor.getByLabel("Starts (UTC)",{exact:true})).toHaveValue("2091-03-01T20:30");
    await scheduleEditor.getByLabel("Starts (UTC)",{exact:true}).fill("2091-03-01T21:00");
    await scheduleEditor.getByRole("button",{name:"Save schedule",exact:true}).click();
    await scheduleEditor.getByRole("radio",{name:"Following events only",exact:true}).check();
    await expect(scheduleEditor.getByText(/2091-03-03T20:00Z → 2091-03-03T21:00Z/)).toBeVisible();
    const seriesSave=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/scoped-edit")&&!r.request().postDataJSON().preview);
    await scheduleEditor.getByRole("button",{name:"Save changes",exact:true}).click();
    const updatedSeries=await seriesSave;
    expect(updatedSeries.status()).toBe(200);
    expect((await updatedSeries.json()).items.every((r:{starts_at:string})=>r.starts_at.endsWith("T21:00Z"))).toBe(true);
    await expect(scheduleEditor).toHaveCount(0);
    await page.unroute("**/api/v1/ocr/status");
    await calendar.getByRole("button",{name:"Add event",exact:true}).click();
    await scheduleEditor.getByLabel("Event type").selectOption("cycle:foundry");
    await cycleEditor.getByLabel("Event starts (Monday, 00:00 UTC)").fill("2091-06-04");
    await cycleEditor.getByRole("button",{name:"Preview cycle",exact:true}).click();
    await cycleEditor.getByLabel("I reviewed all phases and their local dates").check();
    const cycleSaved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/calendar/cycles"));
    await cycleEditor.getByRole("button",{name:"Save cycle",exact:true}).click();
    const cycleResult=await cycleSaved;
    expect(cycleResult.status()).toBe(201);
    expect((await cycleResult.json()).items).toHaveLength(20);
    await expect(cycleEditor).toHaveCount(0);
    const firstVotingDay=calendar.getByRole("region",{name:"Jun 04, 2091",exact:true});
    const voting=firstVotingDay.getByRole("button",{name:/Foundry Battle.*Voting.*Estimated/});
    await expect(voting).toHaveCount(1);
    await voting.click();
    await calendar.getByText("Schedule settings",{exact:true}).click();
    const review=calendar.getByRole("region",{name:"Cycle reconciliation"});
    await review.getByRole("button",{name:"Review cycle dates",exact:true}).click();
    await expect(review.getByText("1 movable cycles · 0 protected cycles.",{exact:true})).toBeVisible();
    await review.getByLabel("Move by days (UTC)").fill("1");
    await review.getByLabel("I reviewed the dates and selected operation").check();
    const shifted=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/reconcile"));
    await review.getByRole("button",{name:"Move forecast cycles",exact:true}).click();
    expect((await shifted).status()).toBe(200);
    await expect(review).toHaveCount(0);
    const shiftedVoting=calendar.getByRole("region",{name:"Jun 05, 2091",exact:true}).getByRole("button",{name:/Foundry Battle.*Voting.*Estimated/});
    await shiftedVoting.click();
    await calendar.getByText("Schedule settings",{exact:true}).click();
    await review.getByRole("button",{name:"Review cycle dates",exact:true}).click();
    await review.getByLabel("Change repeat interval").check();
    await review.getByLabel("Repeat every (days)").fill("21");
    await review.getByRole("button",{name:"Preview new interval",exact:true}).click();
    await expect(review.getByText("4 movable following cycles · 0 protected cycles.",{exact:true})).toBeVisible();
    await review.getByLabel("I reviewed the new interval and forecast dates").check();
    const cadenceSaved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/reconcile"));
    await review.getByRole("button",{name:"Save repeat interval",exact:true}).click();
    expect((await cadenceSaved).status()).toBe(200);
    await expect(review).toHaveCount(0);
    // Add a state SvS cycle, then follow it from Flame and Fang without duplicate dates.
    await calendar.getByRole("button",{name:"Add event",exact:true}).click();
    await scheduleEditor.getByLabel("Event type").selectOption("cycle:svs");
    await cycleEditor.getByLabel("Preparation starts (Monday, 00:00 UTC)").fill("2091-08-06");
    await cycleEditor.getByLabel("Automatically maintain full cycles").uncheck();
    await cycleEditor.getByLabel("Cycles to schedule (including first)").fill("1");
    await cycleEditor.getByRole("button",{name:"Preview cycle",exact:true}).click();
    await cycleEditor.getByLabel("I reviewed all phases and their local dates").check();
    await expect(cycleEditor.getByRole("group",{name:"Matchmaking",exact:true}).getByLabel("Starts (UTC)",{exact:true})).toHaveValue("2091-08-04T00:00");
    await expect(cycleEditor.getByRole("group",{name:"Field Triage",exact:true}).getByLabel("Ends (UTC, optional)")).toHaveValue("2091-08-13 24:00");
    const svsSaved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/calendar/cycles"));
    await cycleEditor.getByRole("button",{name:"Save cycle",exact:true}).click();
    const svsResult=await svsSaved;
    expect(svsResult.status()).toBe(201);
    expect((await svsResult.json()).items.map((r:{phase:string})=>r.phase)).toEqual(["Matchmaking","Preparation","Battle","Field Triage"]);
    await expect(cycleEditor).toHaveCount(0);
    await calendar.getByRole("button",{name:"Add event",exact:true}).click();
    await scheduleEditor.getByLabel("Event type").selectOption("game:flame-and-fang");
    await expect(scheduleEditor.getByText("Follow SvS preparation automatically",{exact:true})).toBeVisible();
    await expect(scheduleEditor.getByText("2091-08-06 — 2091-08-08 24:00 UTC · Estimated",{exact:true})).toBeVisible();
    const followSaved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/calendar/follow"));
    await scheduleEditor.getByRole("button",{name:"Save schedule",exact:true}).click();
    expect((await followSaved).status()).toBe(200);
    await expect(scheduleEditor).toHaveCount(0);
    const flames=calendar.getByRole("button",{name:/Flame and Fang.*Follows SvS preparation.*Estimated/});
    await expect(flames).toHaveCount(3);
    await flames.first().click();
    const parent=calendar.getByRole("region",{name:"Parent schedule"});
    await expect(parent).toContainText("Follows SvS preparation");
    await expect(calendar.getByRole("button",{name:"Edit schedule",exact:true})).toHaveCount(0);
    const followStopped=page.waitForResponse(r=>r.request().method()==="DELETE"&&r.url().includes("/calendar/follow/"));
    await parent.getByRole("button",{name:"Stop following",exact:true}).click();
    await page.getByRole("dialog",{name:"Stop following?",exact:true}).getByRole("button",{name:"Stop following",exact:true}).click();
    expect((await followStopped).status()).toBe(200);
    await expect(flames).toHaveCount(0);
  }


  if(testInfo.project.name==="mobile-390"){
    await calendar.getByRole("button",{name:"Add event",exact:true}).click();
    await scheduleEditor.getByLabel("Event type").selectOption("cycle:canyon");
    await cycleEditor.getByLabel("Event starts (Monday, 00:00 UTC)").fill("2091-07-02");
    await cycleEditor.getByLabel("Schedule Legion 2").check();
    await cycleEditor.getByRole("button",{name:"Preview cycle",exact:true}).click();
    await cycleEditor.getByLabel("I reviewed all phases and their local dates").check();
    const savedCycle=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/calendar/cycles"));
    await cycleEditor.getByRole("button",{name:"Save cycle",exact:true}).click();
    const result=await savedCycle;
    expect(result.status(),await result.text()).toBe(201);
    expect((await result.json()).items).toHaveLength(15);
    await expect(cycleEditor).toHaveCount(0);
    await calendar.getByRole("region",{name:"Jul 02, 2091",exact:true}).getByRole("button",{name:/Canyon Clash.*Voting.*Estimated/}).click();
    await calendar.getByText("Schedule settings",{exact:true}).click();
    const review=calendar.getByRole("region",{name:"Cycle reconciliation"});
    await review.getByRole("button",{name:"Review cycle dates",exact:true}).click();
    await review.getByLabel("This and following cycles").check();
    await expect(review.getByText("3 movable cycles · 0 protected cycles.",{exact:true})).toBeVisible();
    await review.getByLabel("Move by days (UTC)").fill("1");
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath("calendar-cycle-review-mobile.png"),fullPage:true});
    await review.getByLabel("I reviewed the dates and selected operation").check();
    const moved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/reconcile"));
    await review.getByRole("button",{name:"Move forecast cycles",exact:true}).click();
    expect((await moved).status()).toBe(200);
    await expect(review).toHaveCount(0);
    // Any phase opens the same cycle-level editor; no separate registration or battle card hunt.
    await page.route("**/api/v1/ocr/status", route=>route.fulfill({json:{configured:true,provider:"google_vision",max_image_bytes:921600}}));
    await calendar.getByRole("region",{name:"Jul 03, 2091",exact:true}).getByRole("button",{name:/Canyon Clash.*Voting.*Estimated/}).click();
    const card=calendar.getByRole("region",{name:"Battle event",exact:true});
    const workspace=card.getByRole("region",{name:"Battle event data"});
    await expect(workspace.getByLabel("Legion 1 start (UTC)")).toBeVisible();
    await workspace.getByLabel("Legion 1 start (UTC)").fill("14:00");
    const opened=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/workspace"));
    await workspace.getByRole("button",{name:"Open Legion 1",exact:true}).click();
    const openedResult=await opened;
    expect(openedResult.status()).toBe(200);
    const eventId=(await openedResult.json()).event_id;
    await expect(workspace.getByRole("button",{name:"Upload registration screenshots",exact:true})).toBeVisible();
    const calendarUpload=workspace.getByRole("region",{name:"Registration import"}).locator(".ocr-upload");
    await expect(calendarUpload).toHaveCSS("border-radius","12px");
    await expect(calendarUpload).toHaveCSS("background-color","rgb(37, 37, 37)");
    await page.screenshot({path:testInfo.outputPath("calendar-editor-polish.png")});
    // Calendar and history use the same autosaving session editor.
    await workspace.getByLabel("Combatants in mail",{exact:true}).fill("0");
    await expect(workspace.getByRole("status",{name:"Draft save status"})).toContainText("Saved");
    await workspace.getByLabel("Legion 2 start (UTC)").fill("19:00");
    const added=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/workspace"));
    await workspace.getByRole("button",{name:"Add Legion 2",exact:true}).click();
    const addedResult=await added;
    expect(addedResult.status()).toBe(200);
    expect((await addedResult.json()).event_id).toBe(eventId);
    await expect(workspace.getByRole("button",{name:"Legion 2 · Registration",exact:true})).toBeVisible();
    await workspace.getByRole("button",{name:"Legion 2 · Battle results",exact:true}).click();
    await expect(workspace.getByRole("button",{name:"Upload battle result screenshots",exact:true})).toBeVisible();
    await card.getByRole("button",{name:"Back to calendar"}).click();
    await calendar.getByRole("region",{name:"Jul 05, 2091",exact:true}).getByRole("button",{name:/Canyon Clash.*Registration.*Estimated/}).click();
    await expect(workspace.getByRole("button",{name:"Legion 1 · Registration",exact:true})).toBeVisible();
    await expect(workspace.getByRole("button",{name:"Legion 2 · Registration",exact:true})).toBeVisible();
    await workspace.getByRole("button",{name:"Legion 1 · Registration",exact:true}).click();
    await expect(workspace.getByLabel("Combatants in mail",{exact:true})).toHaveValue("0");
    await card.getByRole("button",{name:"Back to calendar"}).click();
    await page.unroute("**/api/v1/ocr/status");
  }

  // Verify Overall default, low-score sorting, missing evidence and responsive table.
  async function expectMobileRowsContained(selector:string,content:string){
    if(testInfo.project.name!=="mobile-390")return;
    await expect.poll(()=>page.locator(selector).evaluateAll((rows,contentSelector)=>rows.length>1&&rows.every((row,index)=>{
      const summary=row.querySelector(contentSelector);if(!summary)return false;
      const r=row.getBoundingClientRect(),c=summary.getBoundingClientRect();
      const children=Array.from(summary.children).map(el=>el.getBoundingClientRect());
      return c.height>0&&c.top>=r.top-1&&c.bottom<=r.bottom+1&&children.every(b=>b.bottom<=r.bottom+1&&b.right<=r.right+1)&&(!index||rows[index-1].getBoundingClientRect().bottom<=r.top+1);
    }),content)).toBe(true);
  }

  await page.route("**/api/v1/groups/*/analytics?*",async route=>{
    const response=await route.fetch();
    const body=await response.json();
    const blank={observed_events:0,observed_sessions:0};
    const counts=(positive:number,negative:number)=>({positive,negative,unknown:0,excused:0,known:positive+negative,rate:positive+negative?100*positive/(positive+negative):null});
    body.players=["Review Low","Review High","Review Unknown"].map((nickname,i)=>({fid:"screen-"+i,nickname,overall_coverage:{expected:i===2?0:1,resolved:i===2?0:1,unknown:0,unobserved:0,outside:i===2?0:1,unresolved_home:i===2?2:0,unverified_evidence:0,excused:0,partial_battles:0,last_activity:i===1?"2026-11-24":null},avatar_url:i===0?"https://gof-formal-avatar.akamaized.net/quick-view-test.png":null,group_status:"active",primary_alliance_id:body.alliance_id,metrics:{bear_trap:i===2?blank:{observed_events:1,observed_sessions:1,attendance:counts(i,1-i)},alliance_championship:blank,alliance_mobilization:blank,foundry:blank,canyon:blank}}));
    body.published_events=1;body.coverage={events_with_sessions:1,events_without_sessions:0};
    body.events=[{id:"screen-event",event_type:"bear_trap",occurred_on:"2026-11-24",recorded_players:2,unknown_home_players:0,session_count:1,metrics:blank,activity_cells:{"screen-0":"negative","screen-1":"positive"},personal_activity:{"screen-0":{home:"primary",outcome:"negative",recorded:true,registration:null,partial_battle:false},"screen-1":{home:"primary",outcome:"positive",recorded:true,registration:null,partial_battle:false},"screen-2":{home:"unresolved",outcome:"unknown",recorded:true,registration:null,partial_battle:false}}}];
    if(new URL(page.url()).pathname==="/heatmap"){
      const sample=body.events[0];
      body.events=[...Array.from({length:12},(_,i)=>({...sample,id:"screen-event-"+i})),{
        ...sample,id:"screen-championship",event_type:"alliance_championship",activity_cells:{},
        personal_activity:{
          "screen-0":{home:"unresolved",outcome:"unknown",recorded:true,registration:"negative",partial_battle:false},
          "screen-1":{home:"unresolved",outcome:"unknown",recorded:true,registration:"positive",partial_battle:false},
          "screen-2":{home:"unresolved",outcome:"unknown",recorded:false,registration:null,partial_battle:false},
        },
      }];
      body.published_events=body.events.length;
    }
    await route.fulfill({response,json:body});
  });
  await page.route("https://gof-formal-avatar.akamaized.net/quick-view-test.png",route=>route.fulfill({contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=","base64")}));
  await page.route("**/api/v1/groups/*/players/screen-0",route=>route.fulfill({json:{fid:"screen-0",nickname:"Review Low",power:123456,avatar_url:"https://gof-formal-avatar.akamaized.net/quick-view-test.png"}}));
  await page.route("**/api/v1/groups/*/players/screen-0/activity?*",route=>{
    const params=new URL(route.request().url()).searchParams;
    const start=params.get("start")!,end=params.get("end")!;
    const days=(Date.parse(end)-Date.parse(start))/86400000;
    const blank={observed_events:0,observed_sessions:0};
    const events=Array.from({length:days>=7?3:1},(_,i)=>{
      const date=new Date(Date.parse(start)+i*86400000).toISOString().slice(0,10);
      return {id:days>=7?"trend-"+i:"screen-event",occurred_on:date,event_type:"bear_trap",recorded_players:1,unknown_home_players:0,session_count:1,metrics:blank,activity_cells:{"screen-0":"negative"},personal_activity:{"screen-0":{home:"primary",outcome:"negative",recorded:true,registration:null,partial_battle:false}}};
    });
    const player={fid:"screen-0",nickname:"Review Low",group_status:"active",primary_alliance_id:"test",metrics:{bear_trap:blank,alliance_championship:blank,alliance_mobilization:blank,foundry:blank,canyon:blank},history:events.map(e=>({event_id:e.id,event_type:e.event_type,occurred_on:e.occurred_on,alliance_id:"test",alliance_name:"Test",home_alliance_id:"test",cycle_attendance:"negative",sessions:[]}))};
    return route.fulfill({json:{start,end,players:[player],events}});
  });
  await page.goto("/rankings");
  await expect(page.locator(".app-shell.rankings-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  await expect(page.getByRole("button",{name:"Attendance",exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole("button",{name:"Attendance",exact:true})).toHaveCSS("background-color","rgb(36, 95, 168)");
  const rankingCategories=page.getByRole("group",{name:"Ranking category",exact:true});
  async function expectRankingSelection(category:string){
    const active=rankingCategories.getByRole("button",{pressed:true});
    await expect(active).toHaveCount(1);
    await expect(active).toHaveText(category);
    await expect(active).toHaveCSS("transition-duration","0s");
    await page.mouse.move(0,0);
    await expect(active).toHaveCSS("background-color","rgb(36, 95, 168)");
    for(const inactive of await rankingCategories.getByRole("button",{pressed:false}).all()){
      await expect(inactive).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
    }
    if(testInfo.project.name==="mobile-390"){
      const inactive=rankingCategories.getByRole("button",{pressed:false}).first();
      await inactive.hover();
      await expect(inactive).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
      await page.mouse.move(0,0);
    }
  }
  await page.getByRole("button",{name:"Overall",exact:true}).click();
  await expectRankingSelection("Overall");
  const rankingFilters=page.getByRole("group",{name:"Ranking filters",exact:true});
  await expect(rankingFilters).toHaveCSS("border-radius","16px");
  await expect(rankingFilters.getByLabel("Find player",{exact:true})).toHaveCSS("border-radius","12px");
  await expect(rankingFilters.getByRole("combobox",{name:"Scope",exact:true})).toHaveCount(0);
  const overallPanel=page.getByRole("region",{name:"Overall ranking",exact:true});
  await expect(overallPanel).toContainText("Qualifying players: 0 of 3");
  await page.getByRole("checkbox",{name:/Show players without a rank/}).check();
  await expect(overallPanel).toHaveCSS("border-radius","16px");
  if(testInfo.project.name!=="mobile-390")await expect(overallPanel.getByRole("columnheader",{name:"Player / ID",exact:true})).toHaveCSS("position","sticky");
  else {await expect(overallPanel.locator(".ranking-mobile-summary").first()).toBeVisible();await expectMobileRowsContained(".rankings-panel--overall tbody tr",".ranking-mobile-summary");}
  const overallTable=page.locator(".rankings-panel tbody");
  await expect(overallTable.locator("tr").first()).toContainText("Review High");
  await expect(overallTable.locator("tr").nth(1)).toContainText("Review Low");
  await expect(overallTable.locator("tr[data-ranked=false]")).toHaveCount(3);
  await expect(overallTable.locator("tr").last()).toContainText("Review Unknown");
  await expect(overallTable.locator("tr").last()).toContainText("No score");
  await expect(overallTable.locator("tr").first().locator(".ranking-score-value")).toHaveText("100.0");
  await expect(overallTable.locator("tr").nth(1).locator(".ranking-score-value")).toHaveText("0.0");
  await expect(overallTable.locator("tr").last().locator(".ranking-score-cell .ranking-evidence-unknown")).toHaveCSS("color","rgb(166, 166, 173)");
  await expect(overallPanel.getByText(/Provisional|Covered scores/)).toHaveCount(0);
  await expect(page.getByRole("combobox",{name:"Score evidence",exact:true})).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("rankings-overall-redesign-viewport.png")});
  const sortOverallByScore=async(desc:boolean)=>{if(testInfo.project.name==="mobile-390")await page.getByRole("combobox",{name:"Sort by",exact:true}).selectOption("score:"+desc);
    else await page.getByRole("button",{name:/Activity score/}).click();};
  await sortOverallByScore(false);
  await expect(overallTable.locator("tr").first()).toContainText("Review Low");
  await sortOverallByScore(true);
  await expect(overallTable.locator("tr").first()).toContainText("Review High");
  await page.getByLabel("Find player").fill("Review Low");
  await expect(overallTable.locator("tr")).toHaveCount(1);
  const low=overallTable.getByRole("button",{name:"Review Low",exact:true});
  await expect.poll(()=>low.locator("img").evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
  await low.click();
  const quickView=page.getByRole("dialog",{name:"Player quick view"});
  await expect(quickView).toBeVisible();
  await expect(quickView).toHaveCSS("background-color","rgb(29, 29, 29)");
  await expect(quickView).toHaveCSS("border-radius","16px");
  await expect(quickView.getByRole("button",{name:"Full profile",exact:true})).toHaveCSS("background-color","rgb(36, 95, 168)");
  await expect(quickView.locator(".quick-view-identity")).toHaveCSS("border-radius","16px");
  await expect.poll(()=>quickView.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await expect(quickView.getByRole("heading",{name:"Review Low"})).toBeVisible();
  const breakdown=quickView.getByLabel("Score evidence breakdown");
  await expect(breakdown).toBeHidden();
  await quickView.getByText("Score details",{exact:true}).click();
  // Assert the exact rendered label/value pairs in DOM order without a nested
  // locator rooted at the enclosing dialog (filter.has is relative to each row).
  const evidenceRows=breakdown.locator(":scope > div");
  await expect(evidenceRows).toHaveCount(4);
  await expect(evidenceRows.locator("strong")).toHaveText([
    "Attendance / registration · 1 known",
    "Reliability · 0/0 registered legions known","Personal eligibility","Historical home",
  ]);
  await expect(evidenceRows.locator("span")).toHaveText([
    "Effective weight 100.0%","Effective weight 0.0%",
    "1 confirmed eligible · 0 excused / no duty · 0 unknown results · 0 unobserved",
    "1 outside · 0 unresolved (0 with saved evidence)",
  ]);
  await expect(quickView.getByText("Missing score dimensions",{exact:true})).toHaveCount(0);
  await expect(quickView.getByRole("heading",{name:"Game profile"})).toBeVisible();
  await expect(quickView.getByRole("heading",{name:"Event activity"})).toBeVisible();
  await expect(quickView.getByRole("img",{name:"Weekly participation chart"})).toBeVisible();
  await quickView.getByText("Weekly evidence details",{exact:true}).click();
  await expect(quickView.locator(".trend-week-list")).toContainText("0.0%");
  await expect(quickView.locator(".trend-week-list")).toContainText("Insufficient evidence");
  await expect(page).toHaveURL(/\/rankings$/);
  await page.screenshot({path:testInfo.outputPath("player-quick-view.png"),fullPage:true});
  await page.keyboard.press("Escape");
  await expect(quickView).toHaveCount(0);
  await expect(low).toBeFocused();
  await expect(page.getByLabel("Find player")).toHaveValue("Review Low");
  await low.click();
  await quickView.getByRole("button",{name:"Close player quick view"}).click();
  await expect(quickView).toHaveCount(0);
  await page.getByLabel("Find player").clear();
  await expect(overallTable.locator("tr").first()).toContainText("Review High");
  await expect(overallTable.getByRole("button",{name:"Review Unknown"}).locator("svg")).toBeVisible();
  await low.click();
  const quickRange = (await quickView.locator(".activity-history > .activity-explainer").innerText()).match(/(\d{4}-\d{2}-\d{2}) — (\d{4}-\d{2}-\d{2})/)!;
  await page.route("**/api/v1/groups/*/players/screen-0?game_details=true",route=>route.fulfill({json:{fid:"screen-0",nickname:"Review Low"}}));
  await quickView.getByRole("button",{name:"Full profile",exact:true}).click();
  await expect(page).toHaveURL("/players/screen-0?tab=participation&start="+quickRange[1]+"&end="+quickRange[2]);
  await expect(page.getByRole("tabpanel",{name:"Participation",exact:true})).toBeVisible();
  await expect(page.locator(".activity-history")).toContainText(quickRange[0]);
  await page.goBack();
  await expect(page).toHaveURL(/\/rankings$/);
  await page.unroute("**/api/v1/groups/*/players/screen-0?game_details=true");
  await page.route("**/api/v1/groups/*/calendar?*",route=>{
    const start=new URL(route.request().url()).searchParams.get("start")!;
    const review={publication:"published",scope:"session",session_count:1,roster:"reviewed",registration:"not_applicable",attendance:"reviewed",results:"reviewed",final_attendance_review:true};
    const items=[0,1,2,3].map(i=>({id:"coverage-slot-"+i,scope:"alliance",event_type:"bear_trap",schedule_status:"scheduled",confidence:"confirmed",starts_at:start,ends_at:null,precision:"date",phase:"",...(i===3?{}:{review:{...review,...(i===1?{results:"partial"}:i===2?{publication:"draft"}:{})}})}));
    return route.fulfill({json:{items}});
  });
  await page.goto("/activity");
  await expect(page.getByRole("heading",{name:"Player activity",exact:true})).toBeVisible();
  const recordingCoverage=page.getByRole("region",{name:"Calendar recording coverage",exact:true});
  await expect(recordingCoverage).toHaveCount(0);
  await page.getByText("Recording diagnostics",{exact:true}).click();
  const coverageCategories=recordingCoverage.getByRole("group",{name:"Calendar coverage categories",exact:true});
  await expect(coverageCategories.getByRole("button",{name:"Elapsed confirmed slots 4",exact:true})).toBeVisible();
  await expect(coverageCategories.getByRole("button",{name:"Linked published results 2",exact:true})).toBeVisible();
  const incomplete=coverageCategories.getByRole("button",{name:"Linked published results 2",exact:true});
  await expect(incomplete).toHaveAttribute("aria-expanded","false");
  await incomplete.click();
  await expect(incomplete).toHaveAttribute("aria-expanded","true");
  const incompleteList=recordingCoverage.locator(".calendar-coverage-list");
  await expect(incompleteList.getByRole("button")).toHaveCount(2);
  await expect(incompleteList.getByRole("button",{name:/Bear Hunt.*Linked published results/})).toHaveCount(2);
  await incomplete.click();
  await expect(incomplete).toHaveAttribute("aria-expanded","false");
  await expect(incompleteList).toHaveCount(0);
  await expect(page.locator(".app-shell.activity-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  const activityFilters=page.getByRole("group",{name:"Activity filters",exact:true});
  await expect(activityFilters).toHaveCSS("border-radius","16px");
  await expect(activityFilters.getByLabel("Find player",{exact:true})).toHaveCSS("border-radius","12px");
  await expect(activityFilters.getByRole("combobox",{name:"Period (UTC)",exact:true})).toHaveCSS("min-height","44px");
  const activityReport=page.getByRole("region",{name:"Player activity report",exact:true});
  await expect(activityReport).toHaveCSS("border-radius","16px");
  const activityRows=activityReport.getByRole("row");
  // The has locator is evaluated relative to each row, not the outer report region.
  const activityKnown=activityRows.filter({has:page.getByRole("button",{name:"Review High",exact:true})});
  const activityMissing=activityRows.filter({has:page.getByRole("button",{name:"Review Unknown",exact:true})});
  await expect(activityKnown).toHaveCount(1);
  await expect(activityMissing).toHaveCount(1);
  await expect(activityKnown.getByText("1 attended events",{exact:true})).toBeVisible();
  await expect(activityMissing.getByText("1 unresolved",{exact:true})).toBeVisible();
  await expect(activityMissing.getByText("No confirmed actual attendance",{exact:true})).toBeVisible();
  await page.getByText("Export attendance for chat",{exact:true}).click();
  await expect(page.getByRole("textbox",{name:"No participation",exact:true})).toHaveValue(/Review Low: 0\/1$/);
  await expect(page.getByRole("textbox",{name:"Participants, least attended first",exact:true})).toHaveValue(/Review High: 1\/1$/);
  await page.evaluate(()=>{Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async(value:string)=>{document.body.dataset.copiedAttendance=value}}})});
  await page.getByRole("button",{name:"Copy non-participants",exact:true}).click();
  await expect(page.locator("body")).toHaveAttribute("data-copied-attendance",/Review Low: 0\/1$/);
  await page.getByRole("button",{name:"Copy participants",exact:true}).click();
  await expect(page.locator("body")).toHaveAttribute("data-copied-attendance",/Review High: 1\/1$/);
  await page.getByText("Export attendance for chat",{exact:true}).click();
  const activitySort=activityFilters.getByRole("combobox",{name:"Sort by",exact:true});
  const sortedNames=activityReport.locator("tbody .roster-player > span:not(.roster-avatar)");
  await activitySort.selectOption("attendedAsc");
  await expect(sortedNames).toHaveText(["Review Low","Review High","Review Unknown"]);
  await activitySort.selectOption("attendedDesc");
  await expect(sortedNames).toHaveText(["Review High","Review Low","Review Unknown"]);
  await activityFilters.getByLabel("Find player",{exact:true}).fill("Review Low");
  await expect(sortedNames).toHaveText(["Review Low"]);
  await activityFilters.getByLabel("Find player",{exact:true}).clear();
  await activitySort.selectOption("name");
  if(testInfo.project.name==="mobile-390")await expectMobileRowsContained(".activity-compact-report tbody tr",".activity-compact-outcomes");
  else await expect(activityReport.getByRole("columnheader",{name:"Player",exact:true})).toBeVisible();
  const reviewPresets=page.getByRole("group",{name:"Review filter",exact:true});
  await reviewPresets.getByRole("button",{name:"Confirmed absences",exact:true}).click();
  await expect(activityReport.getByRole("button",{name:"Review Low",exact:true})).toBeVisible();
  await expect(activityReport.getByRole("button",{name:"Review High",exact:true})).toHaveCount(0);
  await reviewPresets.getByRole("button",{name:"Registered no-shows",exact:true}).click();
  await expect(page.getByText("No matching player records",{exact:true})).toBeVisible();
  await reviewPresets.getByRole("button",{name:"Needs review",exact:true}).click();
  await expect(activityReport.getByRole("button",{name:"Review Unknown",exact:true})).toBeVisible();
  await expect(activityReport.getByRole("button",{name:"Review Low",exact:true})).toHaveCount(0);
  await reviewPresets.getByRole("button",{name:"All players",exact:true}).click();
  await expect(page.getByRole("button",{name:"Participation matrix",exact:true})).toHaveCount(0);
  await page.getByText("Advanced review filters",{exact:true}).click();
  await page.getByRole("button",{name:"Participation matrix",exact:true}).click();
  const matrix=page.getByRole("region",{name:"Participation matrix",exact:true});
  await expect(matrix.locator(".state-negative")).toHaveCount(1);
  await expect(matrix.locator(".state-positive")).toHaveCount(1);
  await expect(matrix.locator(".state-unresolved")).toHaveCount(1);
  const missCell=matrix.getByRole("button",{name:/Review Low.*Confirmed negative/});
  await missCell.click();
  const cellDetail=page.getByRole("dialog",{name:"Event participation evidence"});
  await expect(cellDetail).toContainText("Review Low");
  await expect(cellDetail).toContainText("Confirmed negative");
  await expect(cellDetail.getByRole("button",{name:"Open event record"})).toBeVisible();
  await cellDetail.getByRole("button",{name:"Close",exact:true}).click();
  await expect(missCell).toBeFocused();
  await page.getByRole("combobox",{name:"Matrix event type"}).selectOption("canyon");
  await expect(page.getByText("No matching events",{exact:true})).toBeVisible();
  await page.getByRole("combobox",{name:"Matrix event type"}).selectOption("all");
  await expect(matrix.locator(".state-negative")).toHaveCount(1);
  await page.getByRole("button",{name:"Activity summary",exact:true}).click();
  await page.getByLabel("Minimum confirmed absences (excluding non-selection)").fill("1");
  await expect(activityReport.getByRole("button",{name:"Review Low",exact:true})).toBeVisible();
  await expect(activityReport.getByRole("button",{name:"Review High",exact:true})).toHaveCount(0);
  await page.getByLabel("Sufficient personal evidence only").check();
  await expect(page.getByText("No matching player records",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Clear review criteria"}).click();
  await page.getByText("Advanced review filters",{exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("activity-redesign-viewport.png")});
  await page.screenshot({path:testInfo.outputPath("activity-redesign.png"),fullPage:true});
  await page.getByLabel("Find player").fill("Review Low");
  const activityLow=page.getByRole("button",{name:"Review Low",exact:true});
  await expect.poll(()=>activityLow.locator("img").evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
  await activityLow.click();
  await expect(quickView).toBeVisible();
  await expect(quickView.getByRole("heading",{name:"Overall activity",exact:true})).toHaveCount(0);
  await expect(quickView.getByRole("heading",{name:"Event history",exact:true})).toBeVisible();
  await expect(quickView.getByRole("button",{name:"Bear Hunt",exact:true})).toHaveCount(3);
  await expect(page).toHaveURL(/\/activity$/);
  await page.keyboard.press("Escape");
  await expect(quickView).toHaveCount(0);
  await expect(activityLow).toBeFocused();
  await expect(page.getByLabel("Find player")).toHaveValue("Review Low");
  if(testInfo.project.name==="mobile-390")await page.getByRole("button",{name:"Open navigation",exact:true}).click();
  await page.getByRole("navigation",{name:"Primary navigation"}).getByRole("button",{name:"Activity heatmap",exact:true}).click();
  await expect(page).toHaveURL(/\/heatmap$/);
  await expect(page.getByRole("heading",{name:"Activity heatmap",exact:true})).toBeVisible();
  const heatmap=page.getByRole("region",{name:"Participation matrix",exact:true});
  await expect(heatmap.getByRole("columnheader")).toHaveCount(14);
  await expect(heatmap.getByRole("rowheader")).toHaveCount(3);
  await expect(heatmap.getByRole("columnheader",{name:"Player / ID",exact:true})).toHaveCSS("position","sticky");
  if(testInfo.project.name==="mobile-390"){
    expect(await heatmap.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
    await heatmap.evaluate(el=>{el.scrollLeft=el.scrollWidth});
    expect(await heatmap.evaluate(el=>{
      const first=el.querySelector("tbody th")!.getBoundingClientRect();
      return el.scrollLeft>0&&Math.abs(first.left-el.getBoundingClientRect().left)<=2;
    })).toBe(true);
  }
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  const heatmapSearch=page.getByLabel("Find player",{exact:true});
  await heatmapSearch.fill("Review Unknown");
  await expect(heatmap.getByRole("rowheader")).toHaveCount(1);
  await expect(heatmap.getByRole("button",{name:/Review Unknown.*Bear Hunt.*Historical home unresolved/})).toHaveCount(12);
  await heatmapSearch.clear();
  const heatmapType=page.getByRole("combobox",{name:"Matrix event type",exact:true});
  await heatmapType.selectOption("alliance_championship");
  await expect(heatmap.getByRole("button",{name:/Review High.*Championship.* · Registered$/})).toHaveText("✓");
  await expect(heatmap.getByRole("button",{name:/Review Low.*Championship.* · Not registered$/})).toHaveText("×");
  await expect(heatmap.getByRole("button",{name:/Review Unknown.*Championship.*Historical home unresolved/})).toHaveText("?");
  await heatmapType.selectOption("canyon");
  await expect(page.getByText("No matching events",{exact:true})).toBeVisible();
  await page.goto("/rankings");
  await expect(page.locator(".app-shell.activity-theme")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Attendance",exact:true})).toHaveAttribute("aria-pressed","true");

  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("overall-ranking.png"),fullPage:true});
  await page.getByRole("button",{name:"Attendance",exact:true}).click();
  await expect(page.getByLabel("Event / metric")).toBeVisible();
  for(const category of ["Attendance","Contribution"]){
    await page.getByRole("button",{name:category,exact:true}).click();
    await expectRankingSelection(category);
    if(category==="Contribution")await page.getByLabel("Event / metric").selectOption("bear_damage");
    if(category==="Contribution")await expect(page.getByText("No ranked players yet",{exact:true})).toBeVisible();
    else {
      const qualified=page.getByRole("region",{name:"Metric ranking",exact:true});
      await expect(qualified.locator("tr[data-ranked=true]")).toHaveCount(2);
      await expect(qualified.getByRole("button",{name:"Review Unknown",exact:true})).toHaveCount(0);
    }
    await page.getByRole("checkbox",{name:/Show players without a rank/}).check();
    if(testInfo.project.name==="mobile-390"){
      const metricControl=rankingFilters.getByRole("combobox",{name:/^Event \/ metric/});
      const scopeControl=rankingFilters.getByRole("combobox",{name:"Scope",exact:true});
      await expect(metricControl).toHaveCount(1);
      await expect(scopeControl).toHaveCount(0);
      const metricWidth=await metricControl.evaluate(el=>el.getBoundingClientRect().width,{},{timeout:5000});
      expect(metricWidth).toBeGreaterThanOrEqual(270);
    }
    const table=page.locator(".rankings-panel tbody");
    await expect.poll(()=>table.getByRole("button",{name:"Review Low",exact:true}).locator(".roster-avatar img").evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
    await expect(table.getByRole("button",{name:"Review Unknown",exact:true}).locator(".roster-avatar svg")).toBeVisible();
    const metricPanel=page.getByRole("region",{name:"Metric ranking",exact:true});
    await expect(metricPanel).toHaveCSS("border-radius","16px");
    if(testInfo.project.name==="mobile-390"){
      await expect(metricPanel.locator(".metric-mobile-summary").first()).toBeVisible();
      await expectMobileRowsContained(".rankings-panel--metric tbody tr",".metric-mobile-summary");
      await expect.poll(()=>metricPanel.locator(".rankings-table-scroll").evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      await metricPanel.getByRole("combobox",{name:"Metric sort order",exact:true}).selectOption("value:true");
    }else await expect(metricPanel.getByRole("columnheader",{name:"Player / ID",exact:true})).toHaveCSS("position","sticky");
    await expect(metricPanel).toContainText(category==="Attendance"?"Qualifying players: 2 of 3":"Qualifying players: 0 of 3");
    await expect(metricPanel.locator("tr[data-ranked=false]")).toHaveCount(category==="Attendance"?1:3);
    if(category==="Attendance"){
      await expect(table.getByRole("row").filter({has:page.getByRole("button",{name:"Review High",exact:true})})).toContainText("1 / 1");
      await expect(table.getByRole("row").filter({has:page.getByRole("button",{name:"Review Low",exact:true})})).toContainText("0 / 1");
    }
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath("rankings-"+category.toLowerCase()+"-redesign-viewport.png")});
  }
  await page.getByRole("button",{name:"Reliability",exact:true}).click();
  await expect(page.getByRole("button",{name:"Reliability",exact:true})).toHaveAttribute("aria-pressed","true");
  await expectRankingSelection("Reliability");
  await expect(page.getByText("No published events for this metric",{exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("rankings-reliability-empty-redesign-viewport.png")});
  // Exercise the new surfaces in Russian without altering the default test locale.
  await page.evaluate(()=>localStorage.setItem("vzn.locale","ru"));
  await page.goto("/activity");
  await expect(page.getByRole("button",{name:"Неявки после регистрации",exact:true})).toBeVisible();
  await expectMobileRowsContained(".activity-compact-report tbody tr",".activity-compact-outcomes");
  await page.getByText("Расширенные фильтры проверки",{exact:true}).click();
  await expect(page.getByLabel("Минимум подтверждённых отсутствий (без непопадания в состав)")).toBeVisible();
  await page.getByRole("button",{name:"Матрица участия",exact:true}).click();
  const ruMatrix=page.getByRole("region",{name:"Матрица участия",exact:true});
  await ruMatrix.getByRole("button",{name:/Review Low.*Подтверждённое отсутствие/}).click();
  const ruCell=page.getByRole("dialog",{name:"Данные участия в событии",exact:true});
  await expect(ruCell.getByRole("button",{name:"Открыть запись события",exact:true})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("activity-evidence-ru.png")});
  await ruCell.getByRole("button",{name:"Закрыть",exact:true}).click();
  await page.goto("/rankings");
  await expect(page.getByRole("button",{name:"Общая активность",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Посещаемость",exact:true}).click();
  await page.getByRole("checkbox",{name:/Показать игроков без места/}).check();
  if(testInfo.project.name==="mobile-390"){await expect(page.getByRole("combobox",{name:"Сортировка показателя",exact:true})).toBeVisible();await expectMobileRowsContained(".rankings-panel--metric tbody tr",".metric-mobile-summary");}
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("metric-rankings-ru.png")});
  await page.evaluate(()=>localStorage.setItem("vzn.locale","en"));
  await page.unroute("**/api/v1/groups/*/calendar?*");
  await page.unroute("**/api/v1/groups/*/players/screen-0");
  await page.unroute("**/api/v1/groups/*/players/screen-0/activity?*");
  await page.unroute("https://gof-formal-avatar.akamaized.net/quick-view-test.png");
  await page.unroute("**/api/v1/groups/*/analytics?*");

  await page.goto("/admin?mode=events");
  await expect(page.locator(".app-shell.admin-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  const adminTabs=page.getByRole("tablist",{name:"Administration sections",exact:true});
  await expect(adminTabs.getByRole("tab")).toHaveText(["Players","Historical imports","Member access","Officer accounts"]);
  await expect(adminTabs.getByRole("tab",{name:"Historical imports",exact:true})).toHaveAttribute("aria-selected","true");
  await expect(adminTabs.getByRole("tab",{name:"Historical imports",exact:true})).toHaveCSS("background-color","rgb(36, 95, 168)");
  await expect(adminTabs.getByRole("tab",{name:"Historical imports",exact:true})).toHaveCSS("border-radius","12px");
  await adminTabs.getByRole("tab",{name:"Players",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Create player",exact:true})).toBeVisible();
  await expect(page.locator(".record-form input[name=fid]")).toHaveCSS("border-radius","12px");
  await page.screenshot({path:testInfo.outputPath("admin-players-redesign.png")});
  await adminTabs.getByRole("tab",{name:"Historical imports",exact:true}).click();
  await expect(page.getByRole("region",{name:"Administration form",exact:true})).toHaveCSS("border-radius","16px");
  await expect(page.getByRole("region",{name:"Audit history",exact:true})).toHaveCSS("background-color","rgb(29, 29, 29)");
  await expect(page.getByLabel(/^Event type/)).toHaveCSS("border-radius","12px");
  await expect(page.getByLabel(/^Event date/)).toHaveCSS("background-color","rgb(37, 37, 37)");
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("admin-import-redesign.png")});
  await page.getByLabel(/^Event type/).selectOption("foundry");
  await page.getByLabel(/^Event date/).fill("2026-11-24");
  await page.getByRole("button", { name: "Import historical event",exact:true }).click();
  await expect(page.getByText("Event record created for the primary alliance.")).toBeVisible();
  await page.goto("/events");
  await expect(page.getByRole("heading",{name:"Event history",exact:true})).toBeVisible();
  await expect(page.locator(".app-shell.events-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  const historyFilters=page.getByRole("group",{name:"Event history filters",exact:true});
  await expect(historyFilters).toHaveCSS("border-radius","16px");
  await expect(historyFilters.getByLabel("Record status",{exact:true})).toHaveCSS("border-radius","12px");
  await expect(historyFilters.getByLabel("Find record",{exact:true})).toHaveCSS("background-color","rgb(37, 37, 37)");
  await expect(page.getByRole("region",{name:"Loaded record summary",exact:true}).locator(".event-history-stat")).toHaveCount(3);
  await page.getByLabel("Record status").selectOption("draft");
  await page.getByLabel("Event type",{exact:true}).selectOption("foundry");
  await page.getByLabel("Find record").fill("2026-11-24");
  await expect(page.getByRole("button",{name:"Foundry Battle",exact:true}).first()).toBeVisible();
  await page.getByLabel("Find record").fill("nonexistent-history-record");
  await expect(page.locator("main .empty-state").getByText("No matching records",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Foundry Battle",exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"Clear filters",exact:true}).click();
  await expect(page.getByRole("button",{name:"Foundry Battle",exact:true}).first()).toBeVisible();
  const eventRecords=page.getByRole("region",{name:"Event records",exact:true});
  await expect(eventRecords).toHaveCSS("border-radius","16px");
  if(testInfo.project.name!=="mobile-390")await expect(eventRecords.getByRole("columnheader",{name:"Event",exact:true})).toHaveCSS("position","sticky");
  else {
    await checkCompactEventRecords(eventRecords.locator(".event-records-table"));
    await page.evaluate(()=>localStorage.setItem("vzn.locale","ru"));
    await page.reload();
    const ruRecords=page.getByRole("region",{name:"Записи событий",exact:true});
    await expect(ruRecords.getByRole("button",{name:"Битва за литейную",exact:true}).first()).toBeVisible();
    await expect(ruRecords.locator(".status--draft").first()).toHaveText(/^черновик$/i);
    await checkCompactEventRecords(ruRecords.locator(".event-records-table"));
    await ruRecords.screenshot({path:testInfo.outputPath("event-history-mobile-ru.png")});
    await page.evaluate(()=>localStorage.setItem("vzn.locale","en"));
    await page.reload();
    await expect(eventRecords).toBeVisible();
  }
  await expect(eventRecords.locator(".status--draft").first()).toHaveCSS("color","rgb(242, 189, 102)");
  await page.screenshot({path:testInfo.outputPath("event-history-redesign-viewport.png")});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.getByRole("button",{name:"Open calendar",exact:true}).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await page.locator("main").getByRole("button",{name:"Event history",exact:true}).click();
  await expect(page).toHaveURL(/\/events$/);
  const foundryEvent = page.getByRole("button", {name:"Foundry Battle",exact:true}).first();
  await expect.poll(() => foundryEvent.locator(".event-icon img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  // Use two distinct players: a real player cannot be assigned to both legions.
  const legionGroup=(await (await page.request.get("/api/v1/groups")).json()).items.find((g:{name:string})=>g.name==="WZN");
  expect(legionGroup).toBeTruthy();
  const reserveRoot="/api/v1/groups/"+legionGroup.id+"/players";
  const reserveFid="e2e-legion-reserve";
  if((await page.request.get(reserveRoot+"/"+reserveFid)).status()===404){
    const reserveHeaders={"X-CSRF-Token":(await (await page.request.get("/api/v1/auth/csrf")).json()).csrf_token};
    const created=await page.request.post(reserveRoot,{headers:reserveHeaders,data:{fid:reserveFid,nickname:"Legion Reserve"}});
    expect(created.status(),await created.text()).toBe(201);
    confirmLocalFixture(reserveFid);
  }
  await foundryEvent.click();
  await expect.poll(() => page.locator(".event-header__type .event-icon img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(page.getByRole("heading",{name:"Manual results"})).toBeVisible();
  await expect(page.locator(".app-shell.events-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
  await expect(page.locator(".event-header")).toHaveCSS("border-radius","16px");
  await expect(page.locator(".manual-editor")).toHaveCSS("background-color","rgb(29, 29, 29)");
  await expect(page.getByRole("button",{name:"Delete event",exact:true})).toHaveCSS("color","rgb(244, 140, 146)");
  await expect(page.getByLabel("Legion number",{exact:true})).toHaveCSS("border-radius","12px");
  await expect(page.getByLabel("Legion number")).toHaveValue("legion_1");
  await page.getByRole("button",{name:"Add Legion 1",exact:true}).click();
  await expect(page.getByRole("group",{name:"Existing sessions"}).getByRole("button",{name:"Legion 1 · Registration",exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByLabel("Legion number")).toHaveCount(0);
  await page.getByRole("button",{name:"Add legion",exact:true}).click();
  await expect(page.getByLabel("Legion number")).toHaveValue("legion_2");
  await page.getByRole("button",{name:"Cancel new session"}).click();
  await expect(page.getByLabel("Legion number")).toHaveCount(0);
  await page.route("**/api/v1/ocr/status", route=>route.fulfill({json:{configured:true,provider:"google_vision",max_image_bytes:921600}}));
  let ocrCalls=0;
  await page.route("**/ocr/preview", async route=>{
    expect(route.request().headers()["content-type"]).toBe("image/png");
    expect(route.request().headers()["x-csrf-token"]).toBeTruthy();
    ocrCalls++;
    // One screenshot fails on the first attempt; retry does not recognize
    // the already completed image. Fixtures use real parser geometry.
    if(ocrCalls===2){await route.fulfill({status:503,json:{detail:"Fixture OCR unavailable"}});return}
    const name=ocrCalls===1?"Roster Scout":"Roster Scou";
    const words:[string,number,number,number][]=[["Combatants: 1/30",250,200,250],[name,155,270,130],["1,899",570,290,80],["R4",155,310,30],["Substitutes: 0/10",250,390,250]];
    await route.fulfill({json:{provider:"google_vision",text:name,tokens:words.map(([text,x,y,w])=>({text,vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+20},{x,y:y+20}]})),warnings:[]}});
  });
  await page.reload();
  const registrationImport=page.getByRole("region",{name:"Registration import"});
  await expect(registrationImport.getByRole("button",{name:"Upload registration screenshots"})).toBeVisible();
  await expect(registrationImport.locator(".ocr-upload")).toHaveCSS("border-radius","12px");
  await expect(registrationImport.locator(".ocr-upload")).toHaveCSS("background-color","rgb(37, 37, 37)");
  await expect(registrationImport.getByText("No screenshots selected",{exact:true})).toBeVisible();
  const chooserPromise=page.waitForEvent("filechooser");
  await registrationImport.getByRole("button",{name:"Upload registration screenshots"}).click();
  const chooser=await chooserPromise;
  const raster=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement("canvas");canvas.width=32;canvas.height=24;
    const context=canvas.getContext("2d");if(!context)throw new Error("Canvas unavailable");
    context.fillStyle="#123456";context.fillRect(0,0,32,24);
    return canvas.toDataURL("image/png").split(",")[1];
  }),"base64");
  const secondRaster=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement("canvas");canvas.width=32;canvas.height=24;
    const context=canvas.getContext("2d");if(!context)throw new Error("Canvas unavailable");
    context.fillStyle="#654321";context.fillRect(0,0,32,24);
    return canvas.toDataURL("image/png").split(",")[1];
  }),"base64");
  await chooser.setFiles([{name:"first.png",mimeType:"image/png",buffer:raster},{name:"second.png",mimeType:"image/png",buffer:secondRaster}]);
  await expect(registrationImport.getByText("2 screenshots selected",{exact:true})).toBeVisible();
  await expect(registrationImport.locator(".ocr-preview-status--pending")).toHaveCount(2);
  await expect(registrationImport.locator(".ocr-preview-status--pending").first()).toHaveCSS("color","rgb(166, 166, 173)");
  await expect(registrationImport.locator(".ocr-preview-item").first()).toHaveCSS("border-radius","12px");
  const original=registrationImport.locator(".ocr-preview-item").first();
  await original.getByText("Original screenshot",{exact:true}).click();
  const originalCanvas=original.getByRole("img",{name:"Original screenshot preview",exact:true});
  await expect(originalCanvas).toBeVisible();
  expect(await originalCanvas.evaluate((canvas:HTMLCanvasElement)=>Array.from(canvas.getContext("2d")!.getImageData(0,0,1,1).data))).toEqual([18,52,86,255]);
  expect(ocrCalls).toBe(0);
  await original.getByText("Original screenshot",{exact:true}).click();
  await expect(originalCanvas).toHaveCount(0);
  const ocrUrl=page.url();
  page.once("dialog", dialog=>dialog.dismiss());
  await page.getByRole("button",{name:"Event history",exact:true}).last().click();
  await expect(page).toHaveURL(ocrUrl);
  await expect(registrationImport.getByText("2 screenshots selected",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Legion 1 · Battle results",exact:true}).click();
  const resultsImport=page.getByRole("region",{name:"Battle results import"});
  await expect(resultsImport.getByRole("button",{name:"Upload battle result screenshots"})).toBeVisible();
  await expect(registrationImport).toBeHidden();
  await page.getByRole("button",{name:"Legion 1 · Registration",exact:true}).click();
  await expect(registrationImport.getByText("2 screenshots selected",{exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(ocrCalls).toBe(0);
  const reviewImport=registrationImport.getByRole("button",{name:"Review & import",exact:true});
  await registrationImport.getByRole("button",{name:"Recognize screenshots"}).click();
  await expect(registrationImport.locator(".ocr-preview-status--error")).toHaveCount(1);
  await expect(registrationImport.getByRole("group",{name:"Review recognition"})).toBeVisible();
  await expect(reviewImport).toBeDisabled();
  await expect(registrationImport.getByText("Recognize or remove the 1 unfinished screenshots before importing.")).toBeVisible();
  await registrationImport.getByText("Show 1 exact matches",{exact:true}).click();
  await expect(registrationImport.getByLabel("Match Roster Scout",{exact:true})).toHaveValue("e2e-roster-fid");
  await registrationImport.getByLabel("Role for Roster Scout",{exact:true}).selectOption("substitute");
  await registrationImport.getByRole("button",{name:"Recognize screenshots"}).click();
  const rebuild=page.getByRole("dialog",{name:"Rebuild OCR review?",exact:true});
  await expect(rebuild).toBeVisible();
  await rebuild.getByRole("button",{name:"Cancel",exact:true}).click();
  await expect(registrationImport.getByLabel("Role for Roster Scout",{exact:true})).toHaveValue("substitute");
  expect(ocrCalls).toBe(2);
  await registrationImport.getByRole("button",{name:"Recognize screenshots"}).click();
  await rebuild.getByRole("button",{name:"Rebuild review",exact:true}).click();
  await expect(registrationImport.getByText("2 of 2 screenshots recognized")).toBeVisible();
  await expect(registrationImport.locator(".ocr-preview-status--done")).toHaveCount(2);
  await expect(registrationImport.locator(".ocr-preview-status--done").first()).toHaveCSS("color","rgb(81, 214, 138)");
  expect(ocrCalls).toBe(3);
  await expect(registrationImport.getByRole("button",{name:"Review recognized players",exact:true})).toHaveCount(0);
  await expect(registrationImport.getByRole("button",{name:"Confirm suggested matches",exact:true})).toHaveCount(0);
  await expect(registrationImport.getByLabel("Match Roster Scou",{exact:true})).toHaveValue("e2e-roster-fid");
  await expect(registrationImport.getByLabel("Match Roster Scout",{exact:true})).toHaveCount(0);
  await expect(registrationImport.getByText("1 duplicate records will be merged automatically.")).toBeVisible();
  await expect(registrationImport.getByText(/you confirm the displayed results and 1 suggested player matches/)).toBeVisible();
  // Recognition alone must not modify the prefilled primary roster.
  await expect(page.getByLabel("Roster Scout Personal points")).toHaveValue("");
  await expect(page.getByLabel("Roster Scout Attendance")).toHaveValue("unknown");
  await expect(page.getByLabel("Roster Scout Registered",{exact:true})).not.toBeChecked();
  await expect(reviewImport).toBeEnabled();
  await expect.poll(()=>registrationImport.locator(".ocr-review-table").first().evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  const card=registrationImport.locator(".ocr-review-card").first();
  const search=card.getByRole("searchbox");
  await search.fill("e2e-roster-fid");
  await expect(card.getByLabel("Match Roster Scou",{exact:true})).toHaveValue("e2e-roster-fid");
  await search.clear();
  await expect.poll(()=>card.evaluate(el=>{
    const bounds=el.getBoundingClientRect();
    const controls=[...el.querySelectorAll("input,select,button,summary")].filter(v=>v.getClientRects().length).map(v=>v.getBoundingClientRect());
    return controls.every(r=>r.bottom<=bounds.bottom+1&&r.top>=bounds.top-1&&r.right<=bounds.right+1&&r.left>=bounds.left-1)
      &&controls.every((r,i)=>controls.slice(i+1).every(s=>r.bottom<=s.top+1||s.bottom<=r.top+1||r.right<=s.left+1||s.right<=r.left+1));
  })).toBe(true);
  await registrationImport.getByText("OCR diagnostics",{exact:true}).click();
  const [diagnostics]=await Promise.all([page.waitForEvent("download"),registrationImport.getByRole("button",{name:"Export OCR diagnostics"}).click()]);
  expect(diagnostics.suggestedFilename()).toBe("vzn-ocr-diagnostics.json");
  const diagnosticPath=await diagnostics.path();
  const exported=JSON.parse(readFileSync(diagnosticPath,"utf8"));
  expect(exported.format).toBe("vzn-ocr-diagnostics");
  expect(exported.pages.map((p:{name:string})=>p.name)).toEqual(["first.png","second.png"]);
  expect(exported.pages[0].preview.tokens.length).toBeGreaterThan(0);
  await registrationImport.getByText("OCR diagnostics",{exact:true}).click();
  await page.screenshot({path:testInfo.outputPath("ocr-review-by-exception.png")});
  const [ocrSave]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==="PUT"&&/\/events\/[^/]+\/sessions\/[^/]+$/.test(r.url())),
    reviewImport.click(),
  ]);
  expect(ocrSave.status(),await ocrSave.text()).toBe(200);
  const ocrDraft=await ocrSave.json();
  expect(ocrDraft.status).toBe("draft");
  expect(ocrDraft.sessions[0].registration_complete).toBe(false);
  await expect(registrationImport.getByText("Imported and saved 1 players. Event remains a draft.")).toBeVisible();
  await expect(registrationImport.getByText("No screenshots selected",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Roster Scout Registered",{exact:true})).toBeChecked();
  // A byte-identical image in the same authenticated session reuses
  // recognized tokens, but still opens a fresh review and never auto-imports.
  await registrationImport.locator("input[type=file]").setInputFiles({name:"same-bytes.png",mimeType:"image/png",buffer:raster});
  await registrationImport.getByRole("button",{name:"Recognize screenshots"}).click();
  await expect(registrationImport.getByText("done · cached",{exact:true})).toBeVisible();
  expect(ocrCalls).toBe(3);
  await expect(registrationImport.getByRole("group",{name:"Review recognition"})).toBeVisible();
  await registrationImport.getByRole("button",{name:"Clear screenshots"}).click();
  // Restore the original unregistered fixture for the manual-results test below.
  await page.getByLabel("Roster Scout Registered",{exact:true}).uncheck();
  await page.unroute("**/ocr/preview");
  // Exercise the real Foundry review controls and explicit missing-score retry.
  // This is preview-only: no new data is applied to the saved session.
  let scoreCalls=0;
  await page.route("**/ocr/preview",async route=>{
    scoreCalls++;
    const words:[string,number,number,number][]=scoreCalls===1?[
      ["Mail",110,140,80],["2026-11-29 23:00:01",522,250,275],
      ["Congratulations! Your alliance [Legion 1] prevailed in the",58,462,700],
      ["[Foundry Battle] against your enemy",58,502,600],
      ["VICTORY!",328,693,180],["#1001",170,749,100],["#1002",568,749,100],
      ["[ABC]AlphaAlliance",64,786,280],["[XYZ]BetaAlliance",528,786,180],
      ["310,246",185,832,110],["210,652",582,832,110],["Rewards",352,913,140]
    ]:scoreCalls===2?[
      ["Personal Arsenal Points",250,120,340],
      ["1",80,300,24],["Alpha",306,275,90],["500",306,345,60],
      ["2",80,466,24],["Roster Scout",306,441,120],
      ["3",80,632,24],["Beta",306,607,90],["0",306,677,18],
      ["Delete",410,760,85]
    ]:[["0",30,20,20]];
    await route.fulfill({json:{provider:"google_vision",text:words.map(w=>w[0]).join("\n"),tokens:words.map(([text,x,y,w])=>({text,vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+20},{x,y:y+20}]})),warnings:[]}});
  });
  await page.getByRole("button",{name:"Legion 1 · Battle results",exact:true}).click();
  const rankingRaster=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement("canvas");canvas.width=832;canvas.height=1000;
    const context=canvas.getContext("2d");if(!context)throw new Error("Canvas unavailable");
    context.fillStyle="#efe2d4";context.fillRect(0,0,832,1000);
    context.fillStyle="#403020";context.font="20px sans-serif";context.fillText("0",306,531);
    return canvas.toDataURL("image/png").split(",")[1];
  }),"base64");
  // Distinct upload bytes avoid reusing the cached registration preview.
  const summaryRaster=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement("canvas");canvas.width=832;canvas.height=1000;
    const context=canvas.getContext("2d");if(!context)throw new Error("Canvas unavailable");
    context.fillStyle="#aabbcc";context.fillRect(0,0,832,1000);
    return canvas.toDataURL("image/png").split(",")[1];
  }),"base64");
  await resultsImport.locator("input[type=file]").setInputFiles([{name:"summary.png",mimeType:"image/png",buffer:summaryRaster},{name:"ranking.png",mimeType:"image/png",buffer:rankingRaster}]);
  await resultsImport.getByRole("button",{name:"Recognize screenshots"}).click();
  const battlePreview=resultsImport.getByRole("region",{name:"Recognized battle result"});
  await expect(battlePreview).toBeVisible();
  await expect(battlePreview.getByText("310,246",{exact:true})).toBeVisible();
  const scoreCard=resultsImport.getByRole("article",{name:"OCR row Roster Scout",exact:true});
  await expect(scoreCard.getByRole("button",{name:"Retry score OCR",exact:true})).toBeVisible();
  await expect(scoreCard.getByLabel("Points for Roster Scout",{exact:true})).toHaveValue("");
  await expect.poll(()=>scoreCard.evaluate(el=>{
    const bounds=el.getBoundingClientRect();
    const controls=[...el.querySelectorAll("input,select,button,summary")].filter(v=>v.getClientRects().length).map(v=>v.getBoundingClientRect());
    return controls.every(r=>r.bottom<=bounds.bottom+1&&r.top>=bounds.top-1&&r.right<=bounds.right+1&&r.left>=bounds.left-1)
      &&controls.every((r,i)=>controls.slice(i+1).every(s=>r.bottom<=s.top+1||s.bottom<=r.top+1||r.right<=s.left+1||s.right<=r.left+1));
  })).toBe(true);
  await scoreCard.getByRole("button",{name:"Retry score OCR",exact:true}).click();
  await expect(scoreCard.getByText("Suggested score: 0. Compare with the original.")).toBeVisible();
  expect(scoreCalls).toBe(3);
  await expect(scoreCard.getByLabel("Points for Roster Scout",{exact:true})).toHaveValue("");
  await scoreCard.getByRole("button",{name:"Use suggested score",exact:true}).click();
  await expect(scoreCard.locator(".ocr-card-score")).toContainText("0");
  await expect(page.getByLabel("Roster Scout Personal points")).toHaveValue("");
  await page.screenshot({path:testInfo.outputPath("foundry-score-retry-native-cards.png")});
  await resultsImport.getByRole("button",{name:"Clear screenshots"}).click();
  await page.getByRole("button",{name:"Legion 1 · Registration",exact:true}).click();
  await page.unroute("**/ocr/preview");
  await page.unroute("**/api/v1/ocr/status");
  await page.getByLabel("List type").selectOption("metrics");
  await expect(page.getByLabel("Paste player list")).toHaveCSS("border-radius","12px");
  await expect(page.getByLabel("Paste player list")).toHaveCSS("background-color","rgb(37, 37, 37)");
  await page.getByLabel("Paste player list").fill("e2e-roster-fid\t4500000000");
  await page.getByRole("button",{name:"Import list"}).click();
  await expect(page.getByLabel("Roster Scout Personal points")).toHaveValue("4500000000");
  await expect(page.getByLabel("Roster Scout Attendance")).toHaveValue("confirmed_present");
  await page.getByLabel("Paste player list").fill("unknown-fid\t1");
  await page.getByRole("button",{name:"Import list"}).click();
  const importError=page.getByRole("alert").filter({hasText:"Line 1: unknown-fid not found"});
  await expect(importError).toHaveText("Line 1: unknown-fid not found");
  await expect(importError).toHaveCSS("background-color","rgb(66, 40, 43)");
  await expect(importError).toHaveCSS("border-radius","12px");
  await expect(page.getByLabel("Roster Scout Personal points")).toHaveValue("4500000000");
  const guardedUrl=page.url();
  page.once("dialog", async dialog=>{expect(dialog.type()).toBe("confirm");await dialog.dismiss();});
  await page.getByRole("button",{name:"Event history",exact:true}).last().click();
  await expect(page).toHaveURL(guardedUrl);
  await expect(page.getByLabel("Roster Scout Personal points")).toHaveValue("4500000000");
  // A refresh while paste prevents autosave must recover both local values
  // and unfinished text. No request is sent until the user restores/saves.
  const acceptReload=(dialog:Dialog)=>{void (dialog.type()==="beforeunload"?dialog.accept():dialog.dismiss())};
  page.on("dialog",acceptReload);
  try{await page.reload()}finally{page.off("dialog",acceptReload)}
  const localRecovery=page.getByRole("region",{name:"Local draft recovery"});
  await expect(localRecovery).toBeVisible();
  await expect(localRecovery.getByRole("button",{name:"Restore local draft",exact:true})).toBeEnabled();
  await localRecovery.getByRole("button",{name:"Restore local draft",exact:true}).click();
  await expect(page.getByLabel("Roster Scout Personal points")).toHaveValue("4500000000");
  await expect(page.getByLabel("Paste player list")).toHaveValue("unknown-fid\t1");
  const [saveResponse] = await Promise.all([
    page.waitForResponse(response => response.request().method() === "PUT" && /\/events\/[^/]+\/sessions\/[^/]+$/.test(response.url())),
    page.getByRole("button",{name:"Save draft"}).click(),
  ]);
  expect(saveResponse.status(), await saveResponse.text()).toBe(200);
  await expect(page.getByText("Draft saved.",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Paste player list")).toHaveValue("unknown-fid\t1");
  await page.getByRole("button",{name:"Clear pasted list",exact:true}).click();
  await page.route("**/api/v1/ocr/status",route=>route.fulfill({json:{configured:true,provider:"google_vision",max_image_bytes:5000000}}));
  await page.reload();
  await expect(page.getByLabel("Roster Scout Personal points")).toHaveValue("4500000000");
  const legionEvidence=page.getByRole("group",{name:"Legion evidence"});
  await expect(legionEvidence).toContainText("Legion 2");
  await expect(legionEvidence).toContainText("Not recorded");
  await expect(legionEvidence).toContainText("1 results without registration");
  const battlePublication=page.getByRole("region",{name:"Battle publication",exact:true});
  await expect(page.getByRole("group",{name:"Battle evidence blocks"}).getByRole("button")).toHaveCount(4);
  await battlePublication.getByText("Advanced settings",{exact:true}).click();
  await expect(battlePublication.getByRole("radio",{name:"Publish recorded results",exact:true})).toBeChecked();
  const publishRecorded=battlePublication.getByRole("button",{name:"Publish recorded results",exact:true});
  await expect(publishRecorded).toBeDisabled();
  const registrationConflicts=battlePublication.getByRole("alert",{name:"Battle registration conflicts"});
  await expect(registrationConflicts).toContainText("Roster Scout (FID e2e-roster-fid) · Legion 1");
  await expect(registrationImport.getByRole("button",{name:"Upload registration screenshots"})).toBeEnabled();
  await registrationImport.locator("input[type=file]").setInputFiles({name:"pending-registration.png",mimeType:"image/png",buffer:raster});
  await expect(publishRecorded).toBeDisabled();
  await page.getByRole("button",{name:"Legion 1 · Battle results",exact:true}).click();
  await expect(registrationImport).toBeHidden();
  await expect(publishRecorded).toBeDisabled();
  await expect(page.getByText("Publication blocked: import or clear pending screenshots in every evidence block.",{exact:true})).toBeVisible();
  const readiness=battlePublication.getByLabel("Publication readiness",{exact:true});
  await expect(readiness).toContainText("Import or clear pending screenshots before publishing.");
  await readiness.getByRole("button",{name:"Review screenshots",exact:true}).click();
  await expect(registrationImport).toBeVisible();
  await registrationImport.getByRole("button",{name:"Clear screenshots",exact:true}).click();
  await expect(publishRecorded).toBeDisabled();
  await page.unroute("**/api/v1/ocr/status");
  await battlePublication.getByRole("radio",{name:"Publish complete battle",exact:true}).check();
  // Review choices survive a reload, but require an explicit recovery action.
  page.on("dialog",acceptReload);
  try{await page.reload()}finally{page.off("dialog",acceptReload)}
  await expect(battlePublication.getByText("Local publication review found",{exact:true})).toBeVisible();
  await expect(battlePublication.getByRole("button",{name:"Publish recorded results",exact:true})).toBeDisabled();
  await battlePublication.getByRole("button",{name:"Restore local review",exact:true}).click();
  await expect(battlePublication.getByRole("radio",{name:"Publish complete battle",exact:true})).toBeChecked();
  await expect(battlePublication.getByRole("button",{name:"Publish event",exact:true})).toBeDisabled();
  await expect(page.getByRole("button",{name:"Review completeness",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Save & verify registration",exact:true})).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("alliance-event.png"), fullPage: true });
  await page.screenshot({path:testInfo.outputPath("event-detail-redesign-viewport.png")});
  // Repair Legion 1 through its dedicated block, then record an explicitly
  // empty ranking for Legion 2. Neither block needs a separate verify action.
  await battlePublication.getByText(/Roster & exceptions \(/).click();
  await battlePublication.getByLabel("Find roster player",{exact:true}).fill("e2e-roster-fid");
  const reviewedPlayer=battlePublication.getByLabel("e2e-roster-fid in event roster",{exact:true});
  await reviewedPlayer.uncheck();
  await registrationConflicts.getByRole("button",{name:"Review registration",exact:true}).click();
  await expect(page.getByLabel("Find player",{exact:true})).toHaveValue("e2e-roster-fid");
  await page.getByLabel("Roster Scout Registered",{exact:true}).check();
  await page.getByLabel("Roster Scout Role",{exact:true}).selectOption("main");
  await page.getByLabel("Combatants in mail",{exact:true}).fill("1");
  await page.getByLabel("Substitutes in mail",{exact:true}).fill("0");
  await page.getByRole("button",{name:"Save draft",exact:true}).click();
  await expect(page.getByText("Draft saved.",{exact:true})).toBeVisible();
  await expect(battlePublication.getByRole("radio",{name:"Publish complete battle",exact:true})).toBeChecked();
  await expect(reviewedPlayer).not.toBeChecked();
  await expect(registrationConflicts).toHaveCount(0);
  await reviewedPlayer.check();
  const personalPoints=page.getByLabel("Roster Scout Personal points",{exact:true});
  const foundryAttendance=page.getByLabel("Roster Scout Attendance",{exact:true});
  await personalPoints.fill("0");
  await expect(foundryAttendance).toHaveValue("confirmed_absent");
  await expect(foundryAttendance.locator('option[value="confirmed_present"]')).toBeDisabled();
  await personalPoints.clear();
  await expect(foundryAttendance).toHaveValue("unknown");
  await foundryAttendance.selectOption("confirmed_absent");
  await expect(foundryAttendance).toHaveValue("confirmed_absent");
  await personalPoints.fill("4500000000");
  await expect(foundryAttendance).toHaveValue("confirmed_present");
  await expect(foundryAttendance.locator('option[value="confirmed_absent"]')).toBeDisabled();
  await page.getByRole("button",{name:"Add legion",exact:true}).click();
  await page.getByRole("button",{name:"Add Legion 2",exact:true}).click();
  await page.getByRole("button",{name:"Legion 2 · Registration",exact:true}).click();
  await expect(page.getByLabel("Find player",{exact:true})).toHaveValue("");
  await expect(page.getByLabel("Legion Reserve Role",{exact:true})).toBeVisible();
  await page.getByLabel("Legion Reserve Role",{exact:true}).selectOption("main");
  await page.getByLabel("Combatants in mail",{exact:true}).fill("1");
  await page.getByLabel("Substitutes in mail",{exact:true}).fill("0");
  // Switching to another legion flushes pending valid changes; no separate Save.
  await page.getByRole("button",{name:"Legion 1 · Registration",exact:true}).click();
  await expect(page.getByRole("button",{name:"Legion 1 · Registration",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"Legion 2 · Registration",exact:true}).click();
  await expect(page.getByLabel("Combatants in mail",{exact:true})).toHaveValue("1");
  await expect(page.getByLabel("Substitutes in mail",{exact:true})).toHaveValue("0");
  await battlePublication.getByLabel("Find roster player",{exact:true}).fill(reserveFid);
  await battlePublication.getByLabel(reserveFid+" in event roster",{exact:true}).check();
  await expect(battlePublication.getByRole("radio",{name:"Publish complete battle",exact:true})).toBeChecked();
  const confirmBattle=battlePublication.getByRole("button",{name:"Publish event",exact:true});
  await expect(confirmBattle).toBeDisabled();
  const emptyAttestation=battlePublication.getByLabel("Legion 2: I verified the complete game ranking contains no personal scores.",{exact:true});
  await emptyAttestation.check();
  await expect(confirmBattle).toBeEnabled();
  // Even an explicit Save creates a new revision. Do not reuse the earlier attestation.
  await page.getByRole("button",{name:"Save draft",exact:true}).click();
  await expect(page.getByText("Draft saved.",{exact:true})).toBeVisible();
  await expect(emptyAttestation).not.toBeChecked();
  await expect(confirmBattle).toBeDisabled();
  await emptyAttestation.check();
  await expect(confirmBattle).toBeEnabled();
  await expect(battlePublication.getByText("Legion no-shows (1)",{exact:true})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("legion-complete-publication.png")});
  await confirmBattle.click();
  const [publishedBattle]=await Promise.all([page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/publish-legions")),page.getByRole("dialog",{name:"Publish event?",exact:true}).getByRole("button",{name:"Confirm & publish",exact:true}).click()]);
  expect(publishedBattle.status(),await publishedBattle.text()).toBe(200);
  expect((await publishedBattle.json()).status).toBe("published");
  await expect(battlePublication).toHaveCount(0);
  const deleteEvent=page.getByRole("button",{name:"Delete event",exact:true});
  const deleteUrl=page.url();
  await deleteEvent.click();
  const deleteDialog=page.getByRole("dialog",{name:"Delete event?",exact:true});
  await expect(deleteDialog).toHaveCSS("background-color","rgb(29, 29, 29)");
  await expect(deleteDialog).toHaveCSS("border-radius","16px");
  await expect(deleteDialog.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
  const approveDelete=deleteDialog.getByRole("button",{name:"Delete event",exact:true});
  // Opening the modal may place the pointer over its destructive button.
  // Check normal and hovered colors independently on mouse and touch projects.
  const hoverCapable=await page.evaluate(()=>matchMedia("(hover:hover) and (pointer:fine)").matches);
  expect(hoverCapable).toBe(testInfo.project.name!=="mobile-390");
  await page.mouse.move(0,0);
  await expect(approveDelete).toHaveCSS("background-color","rgb(150, 62, 70)");
  await approveDelete.hover();
  await expect(approveDelete).toHaveCSS("background-color",hoverCapable?"rgb(170, 72, 82)":"rgb(150, 62, 70)");
  await page.mouse.move(0,0);
  await expect(approveDelete).toHaveCSS("background-color","rgb(150, 62, 70)");
  await expect(deleteDialog.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
  await page.screenshot({path:testInfo.outputPath("delete-event-dialog.png")});
  await page.keyboard.press("Escape");
  await expect(deleteDialog).toHaveCount(0);
  await expect(page).toHaveURL(deleteUrl);
  await expect(deleteEvent).toBeFocused();
  await deleteEvent.click();
  await deleteDialog.getByRole("button",{name:"Cancel",exact:true}).click();
  await expect(page).toHaveURL(deleteUrl);
  await expect(deleteDialog).toHaveCount(0);
  if(await page.getByRole("button",{name:"Edit date",exact:true}).count()&&await page.getByRole("button",{name:"Edit date",exact:true}).isEnabled()){
    await page.getByRole("button",{name:"Edit date",exact:true}).click();
    const dateDialog=page.getByRole("dialog",{name:"Edit event date",exact:true});
    await dateDialog.getByLabel("Event date (UTC)",{exact:true}).fill("2099-01-02");
    await dateDialog.getByRole("button",{name:"Continue",exact:true}).click();
    const dateConfirm=page.getByRole("dialog",{name:"Change event date?",exact:true});
    await expect(dateConfirm).toContainText("2099-01-02");
    await dateConfirm.getByRole("button",{name:"Cancel",exact:true}).click();
    await expect(page).toHaveURL(deleteUrl);
  }
  await deleteEvent.click();
  await deleteDialog.getByRole("button",{name:"Delete event",exact:true}).click();
  await expect(page).toHaveURL(/\/events$/);
});


test("member access renders read-only views and denies direct mutations", async ({page,browser},testInfo)=>{
  const adminPassword=process.env.E2E_ADMIN_PASSWORD;
  if(!adminPassword)throw new Error("Missing E2E admin password");
  const memberPassword="test-only-member-access-"+testInfo.project.name;
  await page.goto("/login?mode=admin");
  await page.getByLabel("Username (personal account)",{exact:true}).fill("admin");
  await page.getByLabel("Password",{exact:true}).fill(adminPassword);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Operational overview"})).toBeVisible();
  const auth=await page.request.get("/api/v1/auth/csrf");
  const csrf=(await auth.json()).csrf_token;
  const headers={"X-CSRF-Token":csrf};
  let groups=(await (await page.request.get("/api/v1/groups")).json()).items;
  if(!groups.length){
    const made=await page.request.post("/api/v1/onboarding/groups",{headers,data:{name:"WZN",primary_alliance_name:"WZN",primary_alliance_tag:"WZN",primary_alliance_state_id:"1001",combined_statistics:false,assign_legacy_events:false,confirm_legacy_assignment:false}});
    expect(made.status()).toBe(201);
    groups=[await made.json()];
  }
  const group=groups.find((g:{status:string})=>g.status==="active");
  expect(group).toBeTruthy();
  const root="/api/v1/groups/"+group.id;
  const alliances=(await (await page.request.get(root+"/alliances")).json()).items;
  const aid=alliances.find((a:{alliance_type:string})=>a.alliance_type==="primary").id;
  const dates:Record<string,string>={"desktop-1440":"2097-01-11","desktop-1280":"2097-01-12","mobile-390":"2097-01-13"};
  const day=dates[testInfo.project.name]??"2097-01-14";
  // Reuse the shared roster fixture across viewport projects; do not leave extra players.
  const fid="e2e-roster-fid";
  const nickname="Roster Scout";
  if((await page.request.get(root+"/players/"+fid)).status()===404){
    const created=await page.request.post(root+"/players",{headers,data:{fid,nickname}});
    expect([201,409]).toContain(created.status());
    confirmLocalFixture(fid);
  }
  const make=async(type:string)=>{
    const response=await page.request.post(root+"/alliances/"+aid+"/events",{headers,data:{event_type:type,occurred_on:day}});
    expect(response.status(),await response.text()).toBe(201);
    return (await response.json()).id as string;
  };
  const extras=[["e2e-champ-excused","Championship Excused"],["e2e-champ-unmarked","Championship Unmarked"]];
  for(const [id,name] of extras){
    if((await page.request.get(root+"/players/"+id)).status()===404){
      const response=await page.request.post(root+"/players",{headers,data:{fid:id,nickname:name}});
      expect(response.status(),await response.text()).toBe(201);
      confirmLocalFixture(id);
    }
  }
  const draftId=await make("foundry");
  const publishedId=await make("alliance_championship");
  const context=await browser.newContext({baseURL:testInfo.project.use.baseURL,viewport:page.viewportSize()??undefined});
  const viewer=await context.newPage();
  try{
    // Publish unsaved Championship edits directly from the simplified editor.
    // The existing member flow still verifies the actual published result.
    await page.route("**/api/v1/ocr/status",route=>route.fulfill({json:{configured:true,provider:"google_vision",max_image_bytes:921600}}));
    let championshipOcrCalls=0;
    await page.route("**/ocr/preview",async route=>{
      championshipOcrCalls++;
      const words:[string,number,number,number][]=[["Registered: 1/60",240,80,155],[nickname,132,142,130],["3.395",490,164,70],["R",132,185,12],["3",147,185,12],["5,875",490,275,65],["R4",132,296,30]];
      await route.fulfill({json:{provider:"google_vision",text:nickname,tokens:words.map(([text,x,y,w])=>({text,vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+20},{x,y:y+20}]})),warnings:[]}});
    });
    await page.goto("/events/"+publishedId);
    const publish=page.getByRole("button",{name:"Publish event",exact:true});
    await expect(publish).toBeDisabled();
    await expect(page.getByRole("radio",{name:"Publish recorded results",exact:true})).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Review completeness",exact:true})).toHaveCount(0);
    const fixtureRaster=Buffer.from(await page.evaluate(()=>{
      const canvas=document.createElement("canvas");canvas.width=640;canvas.height=420;
      const ctx=canvas.getContext("2d")!;ctx.fillStyle="#a9c2ee";ctx.fillRect(0,0,640,420);
      ctx.fillStyle="#d4494e";ctx.fillRect(20,224,105,107);
      return canvas.toDataURL("image/png").split(",")[1];
    }),"base64");
    await page.getByLabel("Choose screenshots",{exact:true}).setInputFiles({name:"championship-fixture.png",mimeType:"image/png",buffer:fixtureRaster});
    await page.getByRole("button",{name:"Recognize screenshots",exact:true}).click();
    const unreadableCard=page.getByRole("article",{name:"OCR row Unreadable nickname",exact:true});
    await expect(unreadableCard.getByRole("group",{name:"Compare player identities",exact:true})).toBeVisible();
    await expect(unreadableCard.getByLabel("Match Unreadable nickname",{exact:true})).toHaveValue("");
    await page.getByText("Show 1 exact matches",{exact:true}).click();
    await expect(page.getByLabel("Match "+nickname,{exact:true})).toHaveValue(fid);
    const importReview=page.getByRole("button",{name:"Review & import",exact:true});
    await expect(importReview).toBeDisabled();
    await unreadableCard.getByRole("button",{name:"Find avatar suggestion",exact:true}).click();
    await expect(unreadableCard.getByRole("img",{name:"Screenshot avatar crop",exact:true})).toBeVisible();
    await expect(unreadableCard.getByLabel("Match Unreadable nickname",{exact:true})).toHaveValue("");
    await unreadableCard.getByLabel("Match Unreadable nickname",{exact:true}).selectOption(fid);
    await importReview.click();
    await expect(page.getByLabel(nickname+" Registered",{exact:true})).toBeChecked();
    expect((await (await page.request.get(root+"/events/"+publishedId)).json()).status).toBe("draft");
    expect(championshipOcrCalls).toBe(1);
    await page.unroute("**/ocr/preview");
    await page.unroute("**/api/v1/ocr/status");
    await page.getByLabel(nickname+" Registered",{exact:true}).check();
    await page.getByLabel("Championship Excused excused",{exact:true}).check();
    await expect(page.getByRole("region",{name:"Publication",exact:true}).getByRole("status")).toHaveText(/^1 registered · [1-9]\d* not registered · 1 excused$/);
    const countField=page.getByLabel("Registered in game",{exact:true});
    await expect(countField).toBeHidden();
    await page.getByText("Registration count check (optional)",{exact:true}).click();
    await countField.fill("2");
    const discrepancy="Game shows 2 registered, but 1 are marked in the event roster.";
    await expect(page.getByText(discrepancy,{exact:true})).toBeVisible();
    await page.getByText("Registration count check (optional)",{exact:true}).click();
    await expect(publish).toBeEnabled();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath("championship-single-publication.png")});
    const dialog=page.getByRole("dialog",{name:"Publish event?",exact:true});
    await publish.click();
    await expect(dialog).toContainText(discrepancy);
    await expect(dialog).toContainText(/1 registered, [1-9]\d* not registered, and 1 excused/);
    await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
    expect((await (await page.request.get(root+"/events/"+publishedId)).json()).status).toBe("draft");
    await publish.click();
    const [submission]=await Promise.all([
      page.waitForRequest(r=>r.method()==="POST"&&r.url().endsWith("/publish-single")),
      dialog.getByRole("button",{name:"Confirm & publish",exact:true}).click()
    ]);
    expect(submission.postDataJSON()).toMatchObject({mode:"complete",expected_registered:1});
    await expect.poll(async()=> (await (await page.request.get(root+"/events/"+publishedId)).json()).status).toBe("published");
    await expect(publish).toHaveCount(0);
    const stored=await (await page.request.get(root+"/events/"+publishedId+"/editor")).json();
    const registration=(id:string)=>stored.sessions[0].rows.find((r:{fid:string})=>r.fid===id).registration;
    expect(registration(fid)).toBe("registered");
    expect(registration(extras[0][0])).toBe("excused");
    expect(registration(extras[1][0])).toBe("not_registered");
    await page.getByRole("button",{name:"Correct published results",exact:true}).click();
    await expect(page.getByText("Correction draft",{exact:true})).toBeVisible();
    await expect(page.getByText("The published results stay visible until you publish this correction.",{exact:true})).toBeVisible();
    expect((await (await page.request.get(root+"/events/"+publishedId)).json()).status).toBe("published");
    await page.getByRole("button",{name:"Discard correction",exact:true}).click();
    await page.getByRole("dialog",{name:"Discard correction?",exact:true}).getByRole("button",{name:"Discard correction",exact:true}).click();
    await expect(page).toHaveURL("/events/"+publishedId);
    await expect(page.getByRole("button",{name:"Correct published results",exact:true})).toBeVisible();
    // Membership controls are admin-only and never preselect a departure.
    await page.goto("/players/"+fid);
    await page.getByRole("tab",{name:"History",exact:true}).click();
    const membershipPanel=page.getByRole("region",{name:"Membership management",exact:true});
    await page.getByText("Manage membership",{exact:true}).click();
    await expect(membershipPanel.getByRole("heading",{name:"Membership management",exact:true})).toBeVisible();
    await expect(membershipPanel.getByLabel("Confirmed home",{exact:true})).toHaveValue("");
    await membershipPanel.getByLabel("Membership reason",{exact:true}).fill("Browser verification");
    await membershipPanel.getByLabel("I verified this membership decision and its historical effect.").check();
    const confirmMembership=membershipPanel.getByRole("button",{name:"Confirm membership decision",exact:true});
    await expect(confirmMembership).toBeDisabled();
    await membershipPanel.getByLabel("Confirmed home",{exact:true}).selectOption("__outside__");
    await expect(confirmMembership).toBeDisabled();
    await membershipPanel.getByLabel("I verified this membership decision and its historical effect.").check();
    await expect(confirmMembership).toBeEnabled();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath("membership-review.png"),fullPage:true});
    // Do not change the shared browser fixture's actual membership.
    await page.goto("/admin?mode=access");
    await expect(page.getByRole("heading",{name:"Member access",exact:true})).toBeVisible();
    await expect(page.locator(".app-shell.admin-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(page.getByLabel("Alliance group",{exact:true})).toHaveCSS("border-radius","12px");
    await expect(page.getByLabel("Member password",{exact:true})).toHaveAttribute("type","password");
    await expect(page.getByLabel("Member password",{exact:true})).toHaveAttribute("minlength","8");
    await expect(page.getByText(/^At least 8 characters\./)).toBeVisible();
    await expect(page.locator(".member-access-summary")).toHaveCSS("border-radius","12px");
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath("admin-access-redesign.png")});
    await page.getByLabel("Alliance group",{exact:true}).selectOption(group.id);
    await page.getByLabel("Member password",{exact:true}).fill(memberPassword);
    await page.getByRole("button",{name:/^(Enable member access|Replace member password)$/}).click();
    await expect(page.getByText("Member access enabled. Previous member sessions have been revoked.",{exact:true})).toBeVisible();
    await expect(page.locator(".member-access-enabled")).toHaveCSS("color","rgb(81, 214, 138)");
    await expect(page.getByRole("button",{name:"Disable member access",exact:true})).toHaveCSS("color","rgb(244, 140, 146)");
    await viewer.goto("/");
    await expect(viewer.getByRole("heading",{name:"Welcome to VZN",exact:true})).toBeVisible();
    await expect(viewer.getByLabel("Group name",{exact:true})).toHaveCount(0);
    await expect(viewer.getByLabel("Username (personal account)",{exact:true})).toHaveCount(0);
    await viewer.getByLabel("Password",{exact:true}).fill(memberPassword);
    await viewer.getByRole("button",{name:"Sign in",exact:true}).click();
    await expect(viewer.getByRole("heading",{name:"Operational overview"})).toBeVisible();
    await expect(viewer.getByText("Read-only",{exact:true})).toBeVisible();
    await expect(viewer.getByLabel("Managed workspace",{exact:true})).toBeVisible();
    await expect(viewer.getByLabel("Current group",{exact:true})).toHaveCount(0);
    await expect(viewer.getByLabel("Current alliance",{exact:true})).toHaveCount(0);
    await expect(viewer.locator(".overview-theme")).toHaveCount(1);
    await expect(viewer.getByRole("region",{name:"Primary alliance record summary"})).toBeVisible();
    await expect(viewer.getByRole("region",{name:"Awaiting publication"})).toHaveCount(0);
    await expect(viewer.getByText("Last observation",{exact:false})).toHaveCount(0);
    await expect(viewer.locator(".analytics-heatmap,.overall-distribution")).toHaveCount(0);
    await expect.poll(()=>viewer.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await viewer.screenshot({path:testInfo.outputPath("member-overview-redesign.png")});
    await expect(viewer.getByRole("navigation",{name:"Primary navigation"}).getByRole("button",{name:"Admin",exact:true})).toHaveCount(0);
    await viewer.goto("/heatmap");
    await expect(viewer.getByRole("heading",{name:"Activity heatmap",exact:true})).toBeVisible();
    await expect(viewer.getByRole("combobox",{name:"Roster",exact:true})).toHaveCount(0);
    await viewer.goto("/admin");
    await expect(viewer).toHaveURL(/\/$/);
    await viewer.goto("/groups");
    await expect(viewer).toHaveURL(/\/$/);
    await viewer.goto("/groups/new");
    await expect(viewer).toHaveURL(/\/$/);
    await viewer.goto("/players");
    await expect(viewer.getByRole("heading",{name:"Players",exact:true})).toBeVisible();
    await expect(viewer.locator(".app-shell.players-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(viewer.getByRole("button",{name:"Add player",exact:true})).toHaveCount(0);
    await expect.poll(()=>viewer.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await viewer.screenshot({path:testInfo.outputPath("member-players-redesign.png")});
    await viewer.goto("/players/"+fid);
    await expect(viewer.getByRole("heading",{name:nickname,exact:true})).toBeVisible();
    await expect(viewer.locator(".profile-header")).toHaveCSS("border-radius","16px");
    await viewer.getByRole("tab",{name:"History",exact:true}).click();
    await expect(viewer.getByRole("tabpanel",{name:"History",exact:true})).toBeVisible();
    await expect(viewer.getByText("Manage membership",{exact:true})).toHaveCount(0);
    expect((await viewer.request.get(root+"/players/"+fid+"/membership")).status()).toBe(403);
    await viewer.goto("/calendar");
    await expect(viewer.getByRole("heading",{name:"Event Calendar",exact:true})).toBeVisible();
    await expect(viewer.locator(".app-shell.calendar-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(viewer.locator(".calendar-compact-nav")).toHaveCSS("border-radius","16px");
    await expect.poll(()=>viewer.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await viewer.screenshot({path:testInfo.outputPath("member-calendar-redesign.png")});
    await expect(viewer.getByRole("button",{name:"Add event",exact:true})).toHaveCount(0);
    await viewer.goto("/activity");
    await expect(viewer.getByRole("heading",{name:"Player activity",exact:true})).toBeVisible();
    await expect(viewer.locator(".app-shell.activity-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(viewer.getByRole("group",{name:"Activity filters",exact:true})).toHaveCSS("border-radius","16px");
    await expect.poll(()=>viewer.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await expect(viewer.getByRole("group",{name:"Review filter",exact:true})).toHaveCount(0);
    await expect(viewer.getByText("Advanced review filters",{exact:true})).toHaveCount(0);
    await expect(viewer.getByText("Recording diagnostics",{exact:true})).toHaveCount(0);
    await expect(viewer.getByLabel("Find player",{exact:true})).toBeVisible();
    const memberSort=viewer.getByRole("combobox",{name:"Sort by",exact:true});
    await expect(memberSort.locator("option")).toHaveText(["Name","Least attended","Most attended"]);
    await memberSort.selectOption("attendedDesc");
    await expect(memberSort).toHaveValue("attendedDesc");
    await viewer.screenshot({path:testInfo.outputPath("member-activity-redesign.png")});
    await viewer.goto("/rankings");
    await expect(viewer.getByRole("heading",{name:"Rankings",exact:true})).toBeVisible();
    await expect(viewer.locator(".app-shell.rankings-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(viewer.getByRole("group",{name:"Ranking filters",exact:true})).toHaveCSS("border-radius","16px");
    await expect.poll(()=>viewer.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await viewer.screenshot({path:testInfo.outputPath("member-rankings-redesign.png")});
    await viewer.goto("/events");
    await expect(viewer.locator(".app-shell.rankings-theme")).toHaveCount(0);
    await expect(viewer.locator(".app-shell.calendar-theme")).toHaveCount(0);
    await expect(viewer.locator(".app-shell.activity-theme")).toHaveCount(0);
    await expect(viewer.getByRole("heading",{name:"Event history",exact:true})).toBeVisible();
    await expect(viewer.locator(".app-shell.events-theme")).toHaveCSS("background-color","rgb(20, 20, 20)");
    await expect(viewer.getByRole("region",{name:"Loaded record summary",exact:true}).locator(".event-history-stat")).toHaveCount(2);
    await expect(viewer.getByRole("button",{name:"Import historical event",exact:true})).toHaveCount(0);
    await expect.poll(()=>viewer.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await viewer.screenshot({path:testInfo.outputPath("member-event-history-redesign.png")});
    await expect(viewer.getByLabel("Record status").getByRole("option",{name:"Draft",exact:true})).toHaveCount(0);
    await viewer.goto("/events/"+publishedId);
    await expect(viewer.getByRole("heading",{name:"Published results",exact:true})).toBeVisible();
    const publishedRow=viewer.locator(".published-results").getByRole("row").filter({hasText:fid});
    await expect(publishedRow).toHaveCount(1);
    await expect(publishedRow.getByRole("cell",{name:/^Roster Scout\s*e2e-roster-fid$/})).toBeVisible();
    await expect(publishedRow.getByRole("cell",{name:"Registered",exact:true})).toBeVisible();
    await expect(viewer.locator(".published-results")).toHaveCSS("border-radius","16px");
    await expect(publishedRow.locator(".event-outcome--registered")).toHaveCSS("color","rgb(81, 214, 138)");
    await expect(viewer.getByRole("button",{name:"Correct published results",exact:true})).toHaveCount(0);
    await expect(viewer.getByRole("button",{name:"Delete event",exact:true})).toHaveCount(0);
    await expect.poll(()=>viewer.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await viewer.screenshot({path:testInfo.outputPath("member-results.png"),fullPage:true});
    const memberCsrf=(await (await viewer.request.get("/api/v1/auth/csrf")).json()).csrf_token;
    expect((await viewer.request.get(root+"/events/"+draftId)).status()).toBe(404);
    expect((await viewer.request.post(root+"/players",{headers:{"X-CSRF-Token":memberCsrf},data:{fid:"unauthorized",nickname:"Unauthorized"}})).status()).toBe(403);
    expect((await page.request.delete("/api/v1/admin/member-access",{headers})).status()).toBe(200);
    expect((await viewer.request.get(root+"/players")).status()).toBe(401);
  }finally{
    await context.close();
    await page.request.delete("/api/v1/admin/member-access",{headers});
    for(const id of [draftId,publishedId])await page.request.post(root+"/events/"+id+"/manage",{headers,data:{action:"delete",confirmed:true}});
  }
});


test("draft autosave is revision checked, recoverable and never publishes",async ({page},testInfo)=>{
  const password=process.env.E2E_ADMIN_PASSWORD;
  if(!password)throw new Error("Missing E2E admin password");
  await page.goto("/login?mode=admin");
  await page.getByLabel("Username (personal account)",{exact:true}).fill("admin");
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Operational overview"})).toBeVisible();
  const headers={"X-CSRF-Token":(await (await page.request.get("/api/v1/auth/csrf")).json()).csrf_token};
  const groups=(await (await page.request.get("/api/v1/groups")).json()).items;
  const group=groups.find((g:{status:string})=>g.status==="active");
  const root="/api/v1/groups/"+group.id;
  const aid=(await (await page.request.get(root+"/alliances")).json()).items.find((a:{alliance_type:string})=>a.alliance_type==="primary").id;
  const dates:Record<string,string>={"desktop-1440":"2098-01-11","desktop-1280":"2098-01-12","mobile-390":"2098-01-13"};
  const fid="e2e-roster-fid";
  const created=await page.request.post(root+"/alliances/"+aid+"/events",{headers,data:{event_type:"alliance_mobilization",occurred_on:dates[testInfo.project.name]??"2098-01-14"}});
  expect(created.status(),await created.text()).toBe(201);
  const eventId=(await created.json()).id;
  const eroot=root+"/events/"+eventId;
  const initial=await (await page.request.get(eroot+"/editor")).json();
  const sid=initial.sessions[0].id;
  const surl=eroot+"/sessions/"+sid;
  const routePattern="**"+surl;
  try{
    await page.goto("/events/"+eventId);
    const points=page.getByLabel("Roster Scout Points",{exact:true});
    const status=page.getByRole("status",{name:"Draft save status"});
    await expect(points).toHaveValue("");
    let requests=0;
    let release=()=>{};
    const gate=new Promise<void>(resolve=>{release=resolve});
    await page.route(routePattern,async route=>{
      requests++;
      const payload=route.request().postDataJSON();
      expect(payload.rows.map((r:{fid:string})=>r.fid)).toEqual([fid]);
      expect(payload.rows[0].metrics.points).toBe(0);
      expect(payload.results_complete).toBe(false);
      if(requests===1){await gate;await route.fulfill({status:503,json:{error:{message:"Fixture network failure"}}});return}
      await route.continue();
    });
    try{
      await points.fill("-1");
      await expect(status).toContainText("correct invalid values");
      await points.fill("0");
      await expect(status).toContainText("Saving");
      await expect(points).toBeDisabled();
      await expect(page.getByRole("button",{name:"Publish event",exact:true})).toBeDisabled();
      await expect.poll(()=>requests).toBe(1);
    }finally{release()}
    await expect(status).toContainText("Save failed");
    await expect(points).toHaveValue("0");
    await page.getByRole("button",{name:"Retry save",exact:true}).click();
    await expect(status).toContainText("Saved");
    expect(requests).toBe(2);
    await page.unroute(routePattern);
    const saved=await (await page.request.get(eroot+"/editor")).json();
    expect(saved.status).toBe("draft");
    expect(saved.sessions[0].rows.map((r:{fid:string})=>r.fid)).toEqual([fid]);
    expect(saved.sessions[0].rows[0].metrics.points).toBe(0);
    expect(saved.sessions[0].revision).toBe(initial.sessions[0].revision+1);
    await page.screenshot({path:testInfo.outputPath("autosave-saved.png")});
    // A real concurrent write using the same API, not a mocked conflict.
    const remote=await page.request.put(surl,{headers,data:{revision:saved.sessions[0].revision,rows:[{...saved.sessions[0].rows[0],metrics:{points:150}}]}});
    expect(remote.status(),await remote.text()).toBe(200);
    await points.fill("75");
    await expect(status).toContainText("Conflict");
    await expect(points).toHaveValue("75");
    await expect(page.getByRole("button",{name:"Publish event",exact:true})).toBeDisabled();
    await expect(page.getByRole("button",{name:"Save draft",exact:true})).toBeDisabled();
    // Switching the language while a real revision conflict is open must preserve local edits,
    // the conflict itself, disabled publication, and the original persisted revision.
    const mobile=testInfo.project.name.startsWith("mobile");
    const language=page.locator(".language-switcher select");
    if(mobile)await page.getByRole("button",{name:"Open navigation",exact:true}).click();
    await language.selectOption("ru");
    await expect(page.locator("html")).toHaveAttribute("lang","ru");
    if(mobile)await page.getByRole("button",{name:"Закрыть меню",exact:true}).first().click();
    await expect(page.getByLabel("Roster Scout Очки",{exact:true})).toHaveValue("75");
    await expect(page.getByRole("status",{name:"Статус сохранения черновика"})).toContainText("Конфликт — требуется перезагрузка");
    await expect(page.getByRole("button",{name:"Опубликовать событие",exact:true})).toBeDisabled();
    await expect(page.getByRole("button",{name:"Сохранить черновик",exact:true})).toBeDisabled();
    await expect(page.getByRole("columnheader",{name:"Выполнено",exact:true})).toBeVisible();
    await expect(page.getByLabel("Roster Scout Выполнено",{exact:true})).toBeVisible();
    await expect(page.getByRole("columnheader",{name:"Completed",exact:true})).toHaveCount(0);
    if(mobile){
      await expect(page.locator(".sidebar--open")).toHaveCount(0);
      await expect(page.locator(".sidebar-scrim")).toHaveCount(0);
    }
    await page.getByRole("status",{name:"Статус сохранения черновика"}).scrollIntoViewIfNeeded();
    await page.screenshot({path:testInfo.outputPath("ru-autosave-conflict.png"),animations:"disabled"});
    const afterSwitch=await (await page.request.get(eroot+"/editor")).json();
    expect(afterSwitch.status).toBe("draft");
    expect(afterSwitch.sessions[0].revision).toBe(saved.sessions[0].revision+1);
    expect(afterSwitch.sessions[0].rows[0].metrics.points).toBe(150);
    if(mobile)await page.getByRole("button",{name:"Открыть меню",exact:true}).click();
    await language.selectOption("en");
    await expect(page.locator("html")).toHaveAttribute("lang","en");
    if(mobile)await page.getByRole("button",{name:"Close navigation",exact:true}).first().click();
    await expect(points).toHaveValue("75");
    await expect(status).toContainText("Conflict");

    await page.screenshot({path:testInfo.outputPath("autosave-conflict.png")});
    const actual=await (await page.request.get(eroot+"/editor")).json();
    expect(actual.sessions[0].rows[0].metrics.points).toBe(150);
    const reloadServerDraft=page.getByRole("button",{name:"Reload server draft",exact:true});
    await page.getByRole("status",{name:"Publication readiness"}).getByRole("button",{name:"Go to draft conflict",exact:true}).click();
    await expect(reloadServerDraft).toBeFocused();
    await reloadServerDraft.click();
    const dialog=page.getByRole("dialog",{name:"Reload server draft?",exact:true});
    await dialog.getByRole("button",{name:"Reload draft",exact:true}).click();
    await expect(points).toHaveValue("150");
    await expect(status).toContainText("Draft up to date");
    await points.fill("200");
    await expect(status).toContainText("Saved");
    const final=await (await page.request.get(eroot+"/editor")).json();
    expect(final.status).toBe("draft");
    expect(final.sessions[0].rows[0].metrics.points).toBe(200);
    await page.reload();
    await expect(points).toHaveValue("200");
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  }finally{
    await page.unroute(routePattern);
    await page.request.post(eroot+"/manage",{headers,data:{action:"delete",confirmed:true}});
  }
});


test("named officer and analyst sign in with scoped permissions",async({page,browser},testInfo)=>{
  const password=process.env.E2E_ADMIN_PASSWORD;
  if(!password)throw new Error("E2E admin password required");
  await page.goto("/login?mode=admin");
  await page.getByLabel("Username (personal account)",{exact:true}).fill("admin");
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Operational overview"})).toBeVisible();
  const groups=(await (await page.request.get("/api/v1/groups")).json()).items;
  const group=groups.find((g:{status:string})=>g.status==="active");
  expect(group).toBeTruthy();
  const accountPassword="test-only personal account credential "+testInfo.project.name;
  const username="officer-"+testInfo.project.name;
  await page.goto("/admin?mode=accounts");
  await expect(page.getByRole("heading",{name:"Officer accounts",exact:true})).toBeVisible();
  await expect(page.getByLabel("Personal username")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  // Wait for the actual group and account data before filling controlled fields.
  await expect(page.getByLabel("Account group").locator("option").filter({hasText:group.name})).toHaveCount(1);
  await expect(page.getByLabel("Personal accounts").or(page.getByText("No personal accounts yet.",{exact:true}))).toBeVisible();
  const accountForm=page.locator("form").filter({has:page.getByRole("button",{name:"Create account",exact:true})});
  const usernameInput=accountForm.getByLabel("Personal username");
  const passwordInput=accountForm.getByLabel("Temporary password");
  const groupInput=accountForm.getByLabel("Account group");
  await usernameInput.fill(username);
  await groupInput.selectOption(group.id);
  await passwordInput.fill(accountPassword);
  await expect(usernameInput).toHaveValue(username);
  await expect(groupInput).toHaveValue(group.id);
  await expect(passwordInput).toHaveValue(accountPassword);
  // Report native validation failure instead of silently waiting for a request that never fires.
  expect(await accountForm.evaluate((form:HTMLFormElement)=>Array.from(form.elements).filter((el):el is HTMLInputElement|HTMLSelectElement=>el instanceof HTMLInputElement||el instanceof HTMLSelectElement).filter(el=>!el.validity.valid).map(el=>({type:el.type,message:el.validationMessage})))).toEqual([]);
  const [result]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/admin/accounts")),
    accountForm.getByRole("button",{name:"Create account",exact:true}).click()
  ]);
  expect(result.status(),await result.text()).toBe(201);
  const account=await result.json();
  const context=await browser.newContext({baseURL:testInfo.project.use.baseURL,viewport:page.viewportSize()??undefined});
  const officer=await context.newPage();
  try{
    await officer.goto("/login?mode=admin");
    await officer.getByLabel("Username (personal account)").fill(username);
    await officer.getByLabel("Password",{exact:true}).fill(accountPassword);
    await officer.getByRole("button",{name:"Sign in",exact:true}).click();
    await expect(officer.getByRole("heading",{name:"Operational overview"})).toBeVisible();
    await officer.goto("/admin");
    await expect(officer.getByRole("heading",{name:"Administration",exact:true})).toBeVisible();
    await expect(officer.getByRole("heading",{name:"Create player",exact:true})).toBeVisible();
    await expect(officer.getByRole("tablist",{name:"Administration sections"}).getByRole("tab")).toHaveText(["Players","Historical imports"]);
    await expect(officer.getByRole("tab",{name:"Officer accounts"})).toHaveCount(0);
    await expect(officer.getByRole("tab",{name:"Member access"})).toHaveCount(0);
    await expect(officer.getByLabel("Audit history")).toHaveCount(0);
    expect((await officer.request.get("/api/v1/admin/accounts")).status()).toBe(403);
    await officer.goto("/account");
    await expect(officer.getByRole("heading",{name:"My account"})).toBeVisible();
    await expect(officer.getByLabel("Current password",{exact:true})).toBeVisible();
    await expect.poll(()=>officer.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    const csrf=(await (await page.request.get("/api/v1/auth/csrf")).json()).csrf_token;
    expect((await page.request.post("/api/v1/admin/accounts/"+account.id+"/disable",{headers:{"X-CSRF-Token":csrf}})).status()).toBe(200);
    expect((await officer.request.get("/api/v1/groups")).status()).toBe(401);
    await officer.reload();
    await expect(officer.getByRole("heading",{name:"Welcome to VZN",exact:true})).toBeVisible();
  }finally{await context.close()}
  // Analyst uses a personal login but the same published-only boundary as member.
  const csrf=(await (await page.request.get("/api/v1/auth/csrf")).json()).csrf_token;
  const analystName="analyst-"+testInfo.project.name;
  const made=await page.request.post("/api/v1/admin/accounts",{headers:{"X-CSRF-Token":csrf},data:{username:analystName,group_id:group.id,role:"analyst",password:accountPassword}});
  expect(made.status(),await made.text()).toBe(201);
  const analystAccount=await made.json();
  const readContext=await browser.newContext({baseURL:testInfo.project.use.baseURL,viewport:page.viewportSize()??undefined});
  const analyst=await readContext.newPage();
  try{
    await analyst.goto("/login?mode=admin");
    await analyst.getByLabel("Username (personal account)").fill(analystName);
    await analyst.getByLabel("Password",{exact:true}).fill(accountPassword);
    await analyst.getByRole("button",{name:"Sign in",exact:true}).click();
    await expect(analyst.getByText("Read-only",{exact:true})).toBeVisible();
    await analyst.goto("/admin");
    await expect(analyst).toHaveURL(/\/$/);
    await analyst.goto("/account");
    await expect(analyst.getByRole("heading",{name:"My account"})).toBeVisible();
    expect((await analyst.request.get("/api/v1/admin/accounts")).status()).toBe(403);
  }finally{
    await readContext.close();
    expect((await page.request.post("/api/v1/admin/accounts/"+analystAccount.id+"/disable",{headers:{"X-CSRF-Token":csrf}})).status()).toBe(200);
  }
});

// Language preference is a UI-only setting. Exercise the real login form and
// sidebar without touching persisted records or resetting the English tests.
test("portal language switches without discarding input and persists across login and reload",async({page},testInfo)=>{
 const password=process.env.E2E_ADMIN_PASSWORD;
 if(!password)throw new Error("E2E admin password required");
 const languageChunks:string[]=[];
 page.on("request",request=>{if(/\/assets\/ru-pack-[^/]+\.js(?:\?|$)/.test(request.url()))languageChunks.push(request.url())});
 await page.goto("/login?mode=admin");
 const language=page.locator(".language-switcher select");
 await language.selectOption("en");
 const username=page.getByLabel("Username (personal account)");
 await username.fill("keep-my-input");
 expect(languageChunks).toEqual([]);
 await page.getByLabel("Password",{exact:true}).fill(password);
 await language.selectOption("ru");
 await expect(page.getByRole("heading",{name:"Вход для администратора",exact:true})).toBeVisible();
 await expect(page.locator("html")).toHaveAttribute("lang","ru");
 expect(languageChunks.length).toBeGreaterThan(0);
 await expect(page.getByLabel("Имя пользователя (личный аккаунт)")).toHaveValue("keep-my-input");
 await expect(page.getByLabel("Пароль",{exact:true})).toHaveValue(password);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 await expect(page.getByLabel("Имя пользователя (личный аккаунт)")).toHaveAttribute("autocomplete","username");
 await page.getByLabel("Имя пользователя (личный аккаунт)").fill("admin");
 await page.getByRole("button",{name:"Войти",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Оперативный обзор",exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 await page.screenshot({path:testInfo.outputPath("ru-overview-viewport.png")});
 if(testInfo.project.name.startsWith("mobile"))await page.getByRole("button",{name:"Открыть меню",exact:true}).click();
 await expect(page.getByRole("navigation",{name:"Основное меню"})).toContainText("Календарь");
 await page.getByRole("navigation",{name:"Основное меню"}).getByRole("button",{name:"Календарь",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Календарь событий",exact:true})).toBeVisible();
 await page.reload();
 await expect(page.locator("html")).toHaveAttribute("lang","ru");
 await expect(page.getByRole("heading",{name:"Календарь событий",exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 await page.getByRole("button",{name:"Неделя",exact:true}).click();
 await expect(page.locator(".calendar-weekdays span")).toHaveText(["Пн","Вт","Ср","Чт","Пт","Сб","Вс"]);
 await page.screenshot({path:testInfo.outputPath("ru-calendar-viewport.png"),animations:"disabled"});
 await page.getByRole("button",{name:"Каталог игровых событий",exact:true}).click();
 const catalog=page.getByRole("region",{name:"Каталог игровых событий"});
 await catalog.getByLabel("Найти игровое событие").fill("Усмирение зверей");
 const matched=catalog.getByRole("button",{name:/Усмирение зверей/});
 await expect(matched).toHaveCount(1);
 await matched.click();
 await expect(catalog).toContainText("Название из справочника сообщества");
 await expect(catalog).toContainText("Defeat Nearby Beasts");
 await page.screenshot({path:testInfo.outputPath("ru-catalog-viewport.png")});
 await catalog.getByLabel("Найти игровое событие").fill("Defeat Nearby Beasts");
 await expect(matched).toHaveCount(1);
 await catalog.getByLabel("Найти игровое событие").fill("City Development");
 const provisional=catalog.getByRole("button",{name:/Развитие города/});
 await expect(provisional).toHaveCount(1);
 await provisional.click();
 await expect(provisional.locator("strong")).toHaveAttribute("lang","ru");
 await expect(catalog).toContainText("Предварительное название согласовано для портала");
 await expect(catalog).toContainText("City Development");
 await catalog.getByLabel("Найти игровое событие").fill("Героический рейд");
 const heroRally=catalog.getByRole("button",{name:/Героический рейд/});
 await expect(heroRally).toHaveCount(1);
 await heroRally.click();
 await expect(catalog).not.toContainText("Предварительное название согласовано для портала");
 await catalog.getByLabel("Найти игровое событие").fill("Hero Rally");
 await expect(heroRally).toHaveCount(1);
 await catalog.getByRole("button",{name:"Закрыть каталог",exact:true}).click();
 // The schedule editor must preserve canonical choices and unsaved form data
 // through the same language switch, not just static catalog filters.
 await page.getByRole("button",{name:"Добавить событие",exact:true}).click();
 const schedule=page.locator(".calendar-page .calendar-editor");
 await expect(schedule).toHaveCount(1);
 await expect(schedule.getByRole("button",{name:"Сохранить расписание",exact:true})).toBeDisabled();
 await schedule.getByRole("button",{name:"Дополнительно: одна ловушка",exact:true}).click();
 await schedule.getByRole("button",{name:"Дополнительные настройки",exact:true}).click();
 await schedule.getByLabel("Стадия (необязательно)",{exact:true}).fill("keep-schedule-phase");
 const originalType=await schedule.getByRole("combobox",{name:"Тип события",exact:true}).inputValue();
 expect(originalType).toBe("bear:batch");
 await expect(schedule.getByRole("heading",{name:"Добавить событие",exact:true})).toBeVisible();
 await expect(schedule.getByRole("button",{name:"Скрыть дополнительные настройки",exact:true})).toBeVisible();
 await expect(schedule.getByText("Каждые 47,5 часа · 30 минут",{exact:true})).toBeVisible();
 await expect(schedule.getByText("47,5 часа — время восстановления, а не выбранное альянсом расписание.",{exact:true})).toBeVisible();
 await page.screenshot({path:testInfo.outputPath("ru-schedule-viewport.png"),animations:"disabled"});
 if(testInfo.project.name.startsWith("mobile"))await page.getByRole("button",{name:"Открыть меню",exact:true}).click();
 await language.selectOption("en");
 await expect(page.getByRole("heading",{name:"Event Calendar",exact:true})).toBeVisible();
 await expect(page.locator("html")).toHaveAttribute("lang","en");
 if(testInfo.project.name.startsWith("mobile"))await page.getByRole("button",{name:"Close navigation",exact:true}).first().click();
 await expect(schedule.getByLabel("Phase (optional)",{exact:true})).toHaveValue("keep-schedule-phase");
 await expect(schedule.getByRole("combobox",{name:"Event type",exact:true})).toHaveValue(originalType);
 await expect(schedule.getByRole("button",{name:"Hide advanced settings",exact:true})).toBeVisible();
 // Restore the original input before closing. Do not write a calendar record.
 await schedule.getByLabel("Phase (optional)",{exact:true}).fill("");
 const discard=(dialog:Dialog)=>{void (dialog.type()==="confirm"?dialog.accept():dialog.dismiss())};
 page.on("dialog",discard);
 try{await schedule.getByRole("button",{name:"Close editor",exact:true}).click()}finally{page.off("dialog",discard)}
 await expect(schedule).toHaveCount(0);
 if(testInfo.project.name.startsWith("mobile"))await page.getByRole("button",{name:"Open navigation",exact:true}).click();
 // Exercise a live filter outside the login screen, preserving the entered value.
 await page.getByRole("navigation",{name:"Primary navigation"}).getByRole("button",{name:"Rankings",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Rankings",exact:true})).toBeVisible();
 await page.getByPlaceholder("Nickname or ID",{exact:true}).fill("keep-ranking-filter");
 if(testInfo.project.name.startsWith("mobile"))await page.getByRole("button",{name:"Open navigation",exact:true}).click();
 await language.selectOption("ru");
 await expect(page.locator("html")).toHaveAttribute("lang","ru");
 await expect(page.getByRole("heading",{name:"Рейтинги",exact:true})).toBeVisible();
 await expect(page.locator(".rankings-filter-panel input")).toHaveValue("keep-ranking-filter");
 if(testInfo.project.name.startsWith("mobile"))await page.getByRole("button",{name:"Закрыть меню",exact:true}).first().click();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 await expect(page.locator(".sidebar--open")).toHaveCount(0);
 await page.screenshot({path:testInfo.outputPath("ru-rankings-viewport.png"),animations:"disabled"});
 if(testInfo.project.name.startsWith("mobile"))await page.getByRole("button",{name:"Открыть меню",exact:true}).click();
 await language.selectOption("en");
 await expect(page.getByRole("heading",{name:"Rankings",exact:true})).toBeVisible();
 await expect(page.getByPlaceholder("Nickname or ID",{exact:true})).toHaveValue("keep-ranking-filter");
});


test("member welcome and staff login stay separate with Discord hidden",async({page})=>{
  await page.route("**/api/v1/auth/csrf",route=>route.fulfill({json:{
    csrf_token:"test-csrf",authenticated:false,role:null,discord_enabled:true,group_password_enabled:true,
  }}));
  await page.goto("/login");
  await expect(page.getByRole("heading",{name:"Welcome to VZN",exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:"Sign in with Discord"})).toHaveCount(0);
  await expect(page.locator("form input")).toHaveCount(1);
  const adminLink=page.getByRole("link",{name:"Administrator sign-in",exact:true});
  await expect(adminLink).toHaveAttribute("href","/login?mode=admin");
  await page.getByLabel("Password",{exact:true}).fill("discard-this-member-password");
  await adminLink.click();
  await expect(page.getByRole("heading",{name:"Administrator sign-in",exact:true})).toBeVisible();
  await expect(page.getByLabel("Username (personal account)",{exact:true})).toHaveAttribute("required","");
  await expect(page.getByLabel("Password",{exact:true})).toHaveValue("");
  await page.getByRole("link",{name:"Back to member sign-in",exact:true}).click();
  await expect(page.locator("form input")).toHaveCount(1);
  await expect(page.getByRole("link",{name:"Sign in with Discord"})).toHaveCount(0);

  await page.unroute("**/api/v1/auth/csrf");
  await page.route("**/api/v1/auth/csrf",route=>route.fulfill({json:{
    csrf_token:"test-csrf",authenticated:false,role:null,group_password_enabled:true,member_group_name_required:true,
  }}));
  await page.reload();
  await expect(page.getByLabel("Group name",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Password",{exact:true})).toBeVisible();
});
