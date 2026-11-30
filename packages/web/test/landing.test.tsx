// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateRoomResult } from "../src/api";
import { Landing } from "../src/screens/Landing";

afterEach(cleanup);
beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("Landing", () => {
  it("creates a Room and goes to its lobby", async () => {
    const create = vi.fn(async (): Promise<CreateRoomResult> => ({ ok: true, code: "XYZ789" }));
    render(<Landing createRoom={create} onJoin={vi.fn()} />);

    expect(screen.getByRole("heading", { name: /king of tokyo/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create Room" }));

    await waitFor(() => expect(window.location.pathname).toBe("/r/XYZ789/lobby"));
  });

  it("shows a create failure without navigating", async () => {
    const create = vi.fn(
      async (): Promise<CreateRoomResult> => ({
        ok: false,
        message: "The server is at capacity. Try again later.",
      }),
    );
    render(<Landing createRoom={create} onJoin={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Create Room" }));

    const status = await screen.findByRole("status");
    expect(status.textContent).toBe("The server is at capacity. Try again later.");
    expect(window.location.pathname).toBe("/");
  });

  it("joins by a 6-character code, uppercasing it", () => {
    const onJoin = vi.fn();
    render(<Landing createRoom={vi.fn()} onJoin={onJoin} />);

    fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "abc123" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(onJoin).toHaveBeenCalledWith("ABC123");
  });

  it("normalizes Crockford I/L to 1 and O to 0 before joining", () => {
    const onJoin = vi.fn();
    render(<Landing createRoom={vi.fn()} onJoin={onJoin} />);

    fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "abci0o" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(onJoin).toHaveBeenCalledWith("ABC100");
  });

  it("rejects a malformed code without asking the server", () => {
    const onJoin = vi.fn();
    render(<Landing createRoom={vi.fn()} onJoin={onJoin} />);

    fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(screen.getByText("Enter a 6-character room code.")).toBeTruthy();
    expect(onJoin).not.toHaveBeenCalled();
  });

  it("shows a join error from a rejected handshake on the join screen", () => {
    render(<Landing createRoom={vi.fn()} onJoin={vi.fn()} error="Room not found" />);
    expect(screen.getByText("Room not found")).toBeTruthy();
  });
});
