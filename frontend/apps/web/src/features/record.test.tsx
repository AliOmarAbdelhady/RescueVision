// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FileText } from "lucide-react";
import { afterEach, expect, test, vi } from "vitest";
import { Heading } from "./common";
import { RecordRow } from "./record";

afterEach(cleanup);

test("the whole row is one button that says what it opens and its state", async () => {
  const toggle = vi.fn();
  const row = (expanded: boolean) => <RecordRow icon={FileText} label="Report A" meta="Published" expanded={expanded} toggle={toggle}>details</RecordRow>;
  const view = render(row(false));
  const button = view.getByRole("button", { name: "Report A", expanded: false });
  expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Published");
  expect(view.queryByText("details")).toBeNull();
  await userEvent.click(view.getByText("Published"));
  expect(toggle).toHaveBeenCalledOnce();
  view.rerender(row(true));
  expect(view.getByRole("button", { name: "Report A", expanded: true })).toBeTruthy();
  expect(view.getByText("details")).toBeTruthy();
});

test("a row that opens another view does not claim to unfold", () => {
  const view = render(<RecordRow icon={FileText} label="CASE-1" toggle={() => undefined} />);
  expect(view.getByRole("button", { name: "CASE-1" }).hasAttribute("aria-expanded")).toBe(false);
});

test("a section title keeps its actions beside it", () => {
  const view = render(<Heading title="Members"><button type="button">Add</button></Heading>);
  expect(view.getByRole("heading", { name: "Members" }).parentElement).toBe(view.getByRole("button", { name: "Add" }).parentElement);
});
