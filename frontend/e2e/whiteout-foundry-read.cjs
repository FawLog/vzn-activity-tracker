const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({headless:true, chromiumSandbox:true, ...(process.env.WHITEOUT_PROBE_USE_SYSTEM_CHROME === '1' ? { channel: 'chrome' } : {})});
  try {
    const p = await b.newPage({locale:'en-US',timezoneId:'UTC'});
    const response = await p.goto('https://whiteoutstats.com/state/4284',{waitUntil:'domcontentloaded',timeout:20000});
    if (!response?.ok() || !p.url().startsWith('https://whiteoutstats.com/state/4284')) { const u = new URL(p.url()); throw Error(`Public state page did not load: HTTP ${response?.status() ?? 'no response'}; final URL ${u.origin}${u.pathname}; title ${JSON.stringify((await p.title()).slice(0, 100))}`); }
    await p.getByRole('heading',{name:'State 4284', exact:true}).waitFor({timeout:10000});
    await p.getByRole('button',{name:'Events',exact:true}).click({timeout:10000});
    const rows = p.locator('.kd-event-row');
    await rows.first().waitFor({timeout:12000});
    const foundry = await rows.filter({has:p.getByText('Foundry Battle',{exact:true})}).evaluateAll(els=>els.map(el=>({
      name:el.querySelector('.kd-event-name')?.textContent?.trim(),
      when:el.querySelector('.kd-event-when')?.textContent?.trim(),
    })));
    const dates=await p.getByText(/^State calendar · /).textContent({timeout:5000});
    console.log(JSON.stringify({state_id:4284,calendar_date:dates.match(/\d{4}-\d{2}-\d{2}/)?.[0],foundry,visible_rows:await rows.count()}));
    if(!foundry.length)process.exitCode=2;
  } finally { await b.close(); }
})().catch(err=>{console.error(err.message);process.exitCode=1;});
