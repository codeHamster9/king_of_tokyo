// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";

describe("App", () => {
  it("renders the table heading", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: /king of tokyo/i })).toBeTruthy();
  });
});
