# The server owns Game state

Clients send commands; the server runs the rules engine and broadcasts the new Game. Dice and Yield are never resolved in the browser. Closing a tab does not destroy the engine. Who created the Room is not Game authority — that role is still unspecified.
