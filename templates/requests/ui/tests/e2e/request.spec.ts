import { expect, type Page, test } from "@playwright/test";

const fitsTheScreen = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

const goesBackToTheTop = async (page: Page, isMobile: boolean) => {
  const title = page.getByRole("heading", { level: 1 });
  const toTop = page.getByRole("button", { name: "Back to the top" });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  if (!isMobile) {
    await expect(toTop).toBeHidden();
    return;
  }
  await expect(title).not.toBeInViewport();
  await toTop.click();
  await expect(title).toBeInViewport();
  await expect(toTop).toBeHidden();
};

const signIn = async (page: Page, login: string, password: string) => {
  await page.goto("/");
  await page.getByLabel("User name").fill(login);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "What should change in MS?" })).toBeVisible();
};

const inviteUser = async (page: Page, name: string) => {
  await signIn(page, "demo", "demo-password");
  await page.getByRole("link", { name: "Users" }).click();
  await page.getByLabel("Name of the person to invite").fill(name);
  await page.getByRole("button", { name: "Create an invitation" }).click();
  const link = await page.locator("code").textContent();
  await fitsTheScreen(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  return link ?? "";
};

test("an invited user takes a request from the first sentence to approval", async ({ page, isMobile }) => {
  const login = `grace${Date.now()}`;
  await page.goto(await inviteUser(page, "Grace Miller"));
  await expect(page.getByRole("heading", { name: "Welcome, Grace Miller" })).toBeVisible();
  await page.getByLabel("User name").fill(login);
  await page.getByLabel("Password").fill("a-long-password");
  await page.getByRole("button", { name: "Create my account" }).click();

  await expect(page.getByRole("link", { name: "Metrics" })).toHaveCount(0);
  await page.getByLabel("Your request").fill("Keep cancelled orders out of the order list");
  await page.getByRole("button", { name: "Start the request" }).click();

  await expect(page.getByText("You can already see only the cancelled orders")).toBeVisible();
  await fitsTheScreen(page);
  await page.getByRole("button", { name: "No, keep them out of the list" }).click();
  await page.getByRole("button", { name: "I don't know, you decide" }).click();

  await expect(page.getByRole("heading", { name: "What we lose" })).toBeVisible();
  await fitsTheScreen(page);
  await page.getByRole("button", { name: "Approve the summary" }).click();
  await expect(page.getByText("Looking at the Orders screen.")).toBeVisible();
  await expect(page.getByText("Reading what exists")).toBeVisible();
  await expect(page.getByText("OrdersPage.tsx")).toHaveCount(0);
  await fitsTheScreen(page);

  await expect(page.getByRole("img", { name: "The Orders screen with the new box", exact: true })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Compare before and after" })).toBeVisible();
  await fitsTheScreen(page);
  await goesBackToTheTop(page, isMobile);
  await page.getByText("Build steps").click();
  await expect(page.getByText("Reading what exists")).toBeVisible();
  await page.getByRole("button", { name: "Ask for a change" }).click();
  await page.getByLabel("Your message").fill("Put the box on the right");
  await page.reload();
  await expect(page.getByLabel("Your message")).toHaveValue("Put the box on the right");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Your change is being made.")).toBeVisible();
  await page.getByRole("button", { name: "Enlarge or mark a place" }).click();
  const viewer = page.getByRole("dialog");
  await viewer.getByRole("button", { name: "Mark a place" }).click();
  await viewer.getByRole("img").click({ position: { x: 40, y: 40 } });
  await viewer.getByLabel("Your wish for the marked place").fill("Shorten the title");
  await viewer.getByRole("button", { name: "Mark and send" }).click();
  await expect(page.getByText(/The place I marked.*Shorten the title/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Enlarge: Added photo" })).toBeVisible();
  await page.getByRole("button", { name: "Approve the result" }).click();
  await expect(page.getByText("goes live by itself")).toBeVisible();

  await page.getByRole("link", { name: "All requests" }).click();
  await expect(page.getByRole("link", { name: /Hide cancelled orders from the list at first/ })).toContainText("In the final check");
});

test("a request can be closed, and only after a second tap", async ({ page }) => {
  await signIn(page, "demo", "demo-password");
  await page.getByLabel("Your request").fill("A request opened by mistake");
  await page.getByRole("button", { name: "Start the request" }).click();
  await page.getByRole("button", { name: "Close the request" }).click();
  await page.getByRole("button", { name: "Yes, close it" }).click();
  await expect(page.getByText("Closed")).toBeVisible();
  await expect(page.getByLabel("Your message")).toHaveCount(0);
});

test("a photo travels with the first message", async ({ page }) => {
  await signIn(page, "demo", "demo-password");
  await page.getByLabel("Your request").fill("This screen is confusing");
  await page.getByLabel("Choose files").setInputFiles("public/icon-192.png");
  await expect(page.getByRole("list", { name: "Added files" }).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Start the request" }).click();
  await page.getByRole("button", { name: "Enlarge: Added photo" }).click();
  await expect(page.getByRole("dialog").getByRole("img")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a file travels with the first message and can be downloaded", async ({ page }) => {
  await signIn(page, "demo", "demo-password");
  await page.getByLabel("Your request").fill("Let us add this list");
  await page.getByLabel("Choose files").setInputFiles({ name: "Price list.html", mimeType: "text/html", buffer: Buffer.from("<h1>Price</h1>") });
  await expect(page.getByRole("list", { name: "Added files" })).toContainText("Price list.html");
  await page.getByRole("button", { name: "Start the request" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Price list.html" }).click();
  expect((await download).suggestedFilename()).toBe("Price list.html");
});

test("the news and the notice choices open for everyone", async ({ page }) => {
  await signIn(page, "demo", "demo-password");
  await page.getByRole("link", { name: "News" }).click();
  await expect(page.getByRole("heading", { name: "News" })).toBeVisible();
  await fitsTheScreen(page);
  await page.getByRole("link", { name: "Notifications" }).click();
  const choice = page.getByRole("switch", { name: "When we have a question for you" });
  await choice.uncheck();
  await page.reload();
  await expect(choice).not.toBeChecked();
  await choice.check();
  await fitsTheScreen(page);
});

test("the admin sees the metrics", async ({ page }) => {
  await signIn(page, "demo", "demo-password");
  await page.getByRole("link", { name: "Metrics" }).click();
  await expect(page.getByText("of $180.00")).toBeVisible();
  await fitsTheScreen(page);
});

test("requests move into folders and the archive", async ({ page, isMobile }) => {
  const mark = Date.now();
  const title = `A request to move ${mark}`;
  const folder = `Orders ${mark}`;
  await signIn(page, "demo", "demo-password");
  await page.getByLabel("Your request").fill(title);
  await page.getByRole("button", { name: "Start the request" }).click();
  await page.getByRole("link", { name: "All requests" }).click();
  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("Name of the folder").fill(folder);
  await page.getByRole("button", { name: "Create" }).click();

  const shelves = page.getByRole("navigation", { name: "Folders" });
  const row = page.getByRole("link", { name: title });
  const moveTo = async (shelf: string, choice: string) => {
    if (isMobile) {
      await page.getByRole("button", { name: `Move: ${title}` }).click();
      await page.getByRole("listitem").filter({ has: row }).getByRole("button", { name: choice, exact: true }).click();
    } else {
      await row.dragTo(shelves.getByRole("link", { name: shelf }));
    }
  };

  await moveTo(folder, folder);
  await expect(shelves.getByRole("link", { name: folder })).toContainText("1");
  await shelves.getByRole("link", { name: folder }).click();
  await expect(row).toBeVisible();
  await fitsTheScreen(page);

  await moveTo("Archive", "Archive it");
  await expect(page.getByText("This folder is empty.")).toBeVisible();
  await shelves.getByRole("link", { name: "Archive" }).click();
  await row.click();
  await page.getByRole("button", { name: "Take out of the archive" }).click();
  await page.goBack();
  await expect(page.getByText("No requests in the archive.")).toBeVisible();

  await shelves.getByRole("link", { name: folder }).click();
  await expect(row).toBeVisible();
  await page.getByRole("button", { name: "Delete the folder" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(shelves.getByRole("link", { name: folder })).toHaveCount(0);
  await expect(row).toBeVisible();
});
