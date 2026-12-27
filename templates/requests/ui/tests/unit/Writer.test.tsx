import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../src/api";
import type { Said } from "../../src/model";
import { Writer } from "../../src/parts/Writer";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const show = (onSend: (said: Said) => Promise<boolean>) =>
  render(<Writer label="Your message" placeholder="" button="Send" busy={false} rows={1} draft="grace/1" onSend={onSend} />);

it("clears the text once it is sent", async () => {
  const onSend = vi.fn().mockResolvedValue(true);
  show(onSend);
  await userEvent.type(screen.getByLabelText("Your message"), "Hello");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(onSend).toHaveBeenCalledWith({ text: "Hello", pictures: [], documents: [] });
  expect(screen.getByLabelText<HTMLTextAreaElement>("Your message").value).toBe("");
});

it("keeps the text when sending fails", async () => {
  show(vi.fn().mockResolvedValue(false));
  await userEvent.type(screen.getByLabelText("Your message"), "Hello{Control>}{Enter}{/Control}");
  expect(screen.getByLabelText<HTMLTextAreaElement>("Your message").value).toBe("Hello");
});

it("brings the text back after the page was left", () => {
  const first = render(<Writer label="Message" placeholder="" button="Send" busy={false} rows={1} draft="grace/1" onSend={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Half written" } });
  first.unmount();
  render(<Writer label="Message" placeholder="" button="Send" busy={false} rows={1} draft="grace/1" onSend={vi.fn()} />);
  expect(screen.getByLabelText<HTMLTextAreaElement>("Message").value).toBe("Half written");
});

it("sends a file with its name next to the text", async () => {
  vi.spyOn(api, "addFile").mockResolvedValue({ id: "f1" });
  const onSend = vi.fn().mockResolvedValue(true);
  show(onSend);
  await userEvent.upload(screen.getByLabelText("Choose files"), new File(["# Price"], "prices.md"));
  await userEvent.type(screen.getByLabelText("Your message"), "Look");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(onSend).toHaveBeenCalledWith({ text: "Look", pictures: [], documents: [{ id: "f1", name: "prices.md" }] });
  expect(screen.queryByText("prices.md")).toBeNull();
});

it("says why a dropped file is refused", async () => {
  vi.spyOn(api, "addFile").mockRejectedValue(new Error("This PDF is locked. Add a copy without a password."));
  show(vi.fn());
  const files = [new File(["x"], "list.pdf")];
  fireEvent.drop(screen.getByLabelText("Your message"), { dataTransfer: { files, types: ["Files"] } });
  expect(await screen.findByText("This PDF is locked. Add a copy without a password.")).toBeTruthy();
  expect(screen.queryByText("list.pdf")).toBeNull();
});
