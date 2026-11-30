# Host starts and kicks in the lobby

The Host’s powers are `startGame`, legal when every Operator in the Room is Ready and there are 2–4, and `kick(seat)`, legal only in the lobby and only against another Operator. A kick removes the Operator, frees the Seat, and revokes its token for that Room; with no accounts a fresh token can still rejoin, so kick is for unblocking the table, not moderation. v1 has no abort or transfer. The Host always holds a Seat and has no powers during a Game. If the Host Abandons, the role passes clockwise to the next Operator in the Room.
