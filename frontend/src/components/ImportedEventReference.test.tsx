import {render, within} from "@testing-library/react";
import {describe, expect, it} from "vitest";
import {ImportedEventReference} from "./ImportedEventReference";
import {EventIcon} from "./EventIcon";

describe("Imported state event reference",()=>{
  it("shows catalog descriptions and data without suggesting a second schedule",()=>{
    const {container}=render(<ImportedEventReference eventType="game:frostfire-mine"/>);
    expect(within(container).getByRole("region",{name:"Event description"}).textContent?.length).toBeGreaterThan(30);
    expect(within(container).getByText("Tasks and rewards")).toBeInTheDocument();
    expect(within(container).queryByText(/Not a confirmed state schedule/)).not.toBeInTheDocument();
  });

  it.each([
    ["winter_siege","shield","https://www.centurygames.com/whiteout-survival-wos-update/"],
    ["fortress_stronghold","castle","https://centurygames.helpshift.com/hc/en/64-whiteout-survival/faq/6527-fortress-battles/"],
  ])("has official guidance and a distinct decorative symbol for %s", (type, icon, link) => {
    const {container}=render(<><ImportedEventReference eventType={type}/><EventIcon eventType={type}/></>);
    expect(within(container).getByRole("region",{name:"Event description"})).toBeInTheDocument();
    expect(within(container).getByRole("link")).toHaveAttribute("href",link);
    expect(container.querySelector(".event-icon .lucide-"+icon)).not.toBeNull();
    expect(within(container).queryByText("Tasks and rewards")).not.toBeInTheDocument();
  });

  it("does not invent information about an unknown event",()=>{
    const {container}=render(<ImportedEventReference eventType="whiteout:unrecognised-test"/>);
    expect(container).toBeEmptyDOMElement();
  });
});
