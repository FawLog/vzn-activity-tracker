const { firefox } = require('playwright');
(async () => {
  const b = await firefox.launch({headless:true});
  try {
    const p = await b.newPage({locale:'en-US',timezoneId:'UTC'});
    const response = await p.goto('https://whiteoutstats.com/state/4284',{waitUntil:'domcontentloaded',timeout:20000});
    if (!response?.ok() || !p.url().startsWith('https://whiteoutstats.com/state/4284')) { const u = new URL(p.url()); throw Error(`Public state page did not load: HTTP ${response?.status() ?? 'no response'}; final URL ${u.origin}${u.pathname}; title ${JSON.stringify((await p.title()).slice(0, 100))}`); }
    await p.getByRole('heading',{name:'State 4284', exact:true}).waitFor({timeout:10000});
    await p.getByRole('button',{name:'Events',exact:true}).click({timeout:10000});
    const live = p.getByText('Live Events', {exact:true}).filter({visible:true});
    if (await live.count() === 1) await live.click({timeout:5000});
    const rows = p.locator('.kd-event-row:visible');
    await rows.first().waitFor({timeout:15000}).catch(async e=>{console.error(JSON.stringify({allRows:await p.locator('.kd-event-row').count(), visibleRows:await rows.count(), buttons:(await p.getByRole('button').allTextContents()).map(s=>s.trim()).filter(s=>/events|calend|live|upcom/i.test(s)).slice(0,20)}));throw e;});
    const foundry = await rows.filter({has:p.getByText('Foundry Battle',{exact:true})}).evaluateAll(els=>els.map(el=>({
      name:el.querySelector('.kd-event-name')?.textContent?.trim(),
      when:el.querySelector('.kd-event-when')?.textContent?.trim(),
    })));
    const dates=await p.getByText(/^State calendar · /).filter({visible:true}).first().textContent({timeout:5000});
    const calendar_date=dates.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    if(!calendar_date || foundry.some(row=>!row.name||!row.when)) throw Error('Incomplete Foundry snapshot');
    console.log(JSON.stringify({state_id:4284,calendar_date,foundry,visible_rows:await rows.count()}));
  } finally { await b.close(); }
})().catch(err=>{console.error(err.message);process.exitCode=1;});
