"use strict";

function validateVisible(state, expectedDay, ...reads) {
  if (!Number.isInteger(state) || state < 1 || state > 99999 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(expectedDay) || reads.length < 2) {
    throw new Error("Missing state, date, or confirmation");
  }
  const normalized = reads.map(({date, events}) => {
    if (date !== "State calendar · "+expectedDay || !Array.isArray(events) ||
        events.length < 1 || events.length > 250 ||
        events.some(r=>typeof r.name !== "string" || !r.name.trim() ||
          typeof r.when !== "string" || !r.when.trim())) {
      throw new Error("Partial or stale public calendar");
    }
    return JSON.stringify(events);
  });
  if (!normalized.every(rows=>rows===normalized[0])) throw new Error("Public calendar changed during collection");
  const events = JSON.parse(normalized[0]);
  return {state_id:state,calendar_date:expectedDay,event_count:events.length,events};
}

module.exports={validateVisible};
