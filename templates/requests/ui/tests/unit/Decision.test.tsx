import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Decision } from "../../src/parts/Decision";

afterEach(cleanup);

const show = (startsOpen: boolean, onApprove = vi.fn()) =>
  render(
    <Decision approve="Approve the summary" busy={false} note={null} startsOpen={startsOpen} onApprove={onApprove}>
      <p>The text box</p>
    </Decision>,
  );

it("offers approval and correction together", () => {
  const onApprove = vi.fn();
  show(false, onApprove);
  expect(screen.queryByText("The text box")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Ask for a change" }));
  expect(screen.getByText("The text box")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Back to the approval" }));
  fireEvent.click(screen.getByRole("button", { name: "Approve the summary" }));
  expect(onApprove).toHaveBeenCalledOnce();
});

it("opens with the correction that was left half written", () => {
  show(true);
  expect(screen.getByText("The text box")).toBeTruthy();
});
