const assert = require("node:assert/strict");
const test = require("node:test");
const {validateVisible} = require("./validate-visible.cjs");
const day = "2026-12-12";
const good = {date:"State calendar · "+day,events:[{name:"Foundry Battle",when:"7 Dec 00:00 – 13 Dec 24:00"}]};

test("uses a matching, complete current state calendar",()=>{
  assert.deepEqual(validateVisible(4284,day,good,good,{...good}),{
    state_id:4284,calendar_date:day,event_count:1,events:good.events,
  });
});
test("rejects a stale date, unstable rows, and empty or malformed sections",()=>{
  assert.throws(()=>validateVisible(4284,"2026-12-13",good,good,good));
  assert.throws(()=>validateVisible(4284,day,good,good,{...good,events:[]}));
  const bad={...good,events:[{name:"Foundry Battle",when:null}]};
  assert.throws(()=>validateVisible(4284,day,bad,bad,bad));
});
