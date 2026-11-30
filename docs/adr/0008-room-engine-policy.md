# Room, engine, and policy are separate

The server holds a Room (party, Host, Ready), a pure Game engine (commands in, Prompts out), and policy clocks (Yield default Stay; Abandon). Clients send Commands and wait for Snapshots. Host is a Room permission, not dice authority. Rematch is a new Game in the same Room.
