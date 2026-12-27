import { releaseName } from "@domain/release/Release";

test("updates over the air are part of the name once there is one", () => {
  expect(releaseName({ version: "1.2.0", updates: 0 })).toBe("1.2.0");
  expect(releaseName({ version: "1.2.0", updates: 3 })).toBe("1.2.0 (update 3)");
});
