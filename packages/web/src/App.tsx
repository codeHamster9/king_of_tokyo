import { useEffect, useMemo, useSyncExternalStore } from "react";
import { type CreateRoomResult, createRoom as postRoom } from "./api";
import { navigate, usePathname } from "./navigation";
import { parsePath, resolveRedirect, screenFor } from "./router";
import { Connecting, closedRoomCopy, EdgeNotice, joinErrorCopy } from "./screens/Edge";
import { Landing } from "./screens/Landing";
import { Lobby } from "./screens/Lobby";
import { Result } from "./screens/Result";
import { Table } from "./screens/Table";
import { connectRoomSocket } from "./socket";
import { type CommandBody, createRoomStore, type RoomStore } from "./store";

export interface AppProps {
  /** Tests inject a store; the browser gets the socket-backed one. */
  store?: RoomStore;
  createRoom?: () => Promise<CreateRoomResult>;
}

/**
 * One socket and one Snapshot for the whole client. The path selects a screen,
 * the Snapshot decides whether that path is legal, and every illegal path is a
 * `replace` redirect.
 */
export function App({ store: injected, createRoom = postRoom }: AppProps = {}) {
  const store = useMemo(() => injected ?? createRoomStore(connectRoomSocket), [injected]);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const path = usePathname();
  const route = parsePath(path);
  const code = route.kind === "room" ? route.code : null;

  useEffect(() => {
    if (code === null) {
      store.disconnect();
    } else {
      store.connect(code);
    }
  }, [store, code]);

  const snapshot =
    state.snapshot !== null && code !== null && state.snapshot.room.code === code
      ? state.snapshot
      : null;

  const redirect =
    snapshot !== null && route.kind === "room" ? resolveRedirect(route, snapshot.room) : null;

  useEffect(() => {
    if (redirect !== null && state.closeReason === null) {
      navigate(redirect, { replace: true });
    }
  }, [redirect, state.closeReason]);

  if (route.kind === "unknown") {
    return <EdgeNotice title="Page not found" message="There is nothing at this address." />;
  }

  if (route.kind === "landing") {
    return (
      <Landing
        createRoom={createRoom}
        onJoin={(joinCode) => navigate(`/r/${joinCode}`)}
        error={state.closeReason === null ? null : joinErrorCopy(state.closeReason)}
      />
    );
  }

  if (snapshot === null) {
    if (state.closeReason !== null) {
      return (
        <Landing
          createRoom={createRoom}
          onJoin={(joinCode) => navigate(`/r/${joinCode}`)}
          error={joinErrorCopy(state.closeReason)}
        />
      );
    }
    return <Connecting />;
  }

  if (state.closeReason !== null) {
    return <EdgeNotice {...closedRoomCopy(state.closeReason)} />;
  }

  if (redirect !== null) {
    return <Connecting />;
  }

  const screen = screenFor(route, snapshot.room);
  if (screen === null) {
    return <Connecting />;
  }

  const stale = state.connection !== "open";
  const disabled = stale || state.pending;
  const onCommand = (command: CommandBody): void => {
    store.send(command);
  };

  return (
    <div className={stale ? "is-stale" : undefined}>
      {screen === "lobby" && (
        <Lobby snapshot={snapshot} disabled={disabled} onCommand={onCommand} />
      )}
      {screen === "table" && (
        <Table snapshot={snapshot} disabled={disabled} connected={!stale} onCommand={onCommand} />
      )}
      {screen === "result" && <Result snapshot={snapshot} />}
      {stale && (
        <div className="overlay" role="status">
          <span className="spinner" aria-hidden="true" />
          {state.connection === "closed" ? "Reconnecting…" : "Connecting…"}
        </div>
      )}
    </div>
  );
}
