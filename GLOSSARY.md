# King of Tokyo (digital table)

A private digital table for the standard-base King of Tokyo rulebook. v1 is 2–4 Monsters and Tokyo City only. Operators gather in a Room; the server owns every Game.

## Language

**Room**:
The party around zero or one Game: Operators, Host, join id, Monster claims, Ready. Survives the crown so the same Operators can start another Game.
_Avoid_: lobby (a phase of the Room, not the thing), session, table, match

**Host**:
The Operator with lobby power on a Room: start a Game once every Operator is Ready, and kick an Operator. v1 has no abort or transfer; the role passes clockwise when the Host Abandons. Never Smash, Yield, or roll for another Seat.
_Avoid_: owner, admin, server, authority (the server is authority; the Host is a permission)

**Kick**:
The Host removing another Operator in the lobby. The Seat is freed and the token is revoked for that Room. With no accounts, a fresh token can still rejoin.
_Avoid_: ban, remove, eject

**Game**:
A single match under the standard-base rulebook, first to 20 Victory Points or last Monster standing. v1 is 2–4 Monsters with Tokyo City only; v2 is 2–6 Monsters and adds Tokyo Bay at 5–6. Born when the Host starts; dies at the crown. Does not know about sockets or Host.
_Avoid_: session, round (a round is a cycle of turns), match (unless we later need it for a series of Games)

**Turn**:
One Monster's dice roll, Resolve Dice, buying Power cards, then end-of-turn effects, in that order. Turns pass clockwise from the first Seat.
_Avoid_: round (a cycle of all Seats), phase (a step of a Turn)

**Resolve Dice**:
The step after the final dice roll: the roller commits the six dice once and every face is applied in one batch. All Smash faces form one Attack, and the Yield decision comes after it.
_Avoid_: resolution, damage step, per-face order

**Operator**:
The human at one browser, identified by a token the server mints for that Room. One Operator occupies one Seat. Only that Operator may send Commands for that Seat. A refresh keeps the same Operator while the token lives.
_Avoid_: user, player, client

**Command**:
The only way an Operator changes a Room or a Game. Illegal Commands leave state unchanged.
_Avoid_: action, click, request, move

**Snapshot**:
What the server pushes after a Command: public Game (never the deck), Room membership, and that Operator’s Seat/Host flags. The browser does not apply dice locally and then reconcile.
_Avoid_: sync, state, view model

**Seat**:
A Monster’s place in turn order (clockwise). Fire Breathing and Opportunist later mean left/right of a Seat, not of a screen. First Seat in v1 is random, not an official smash-off.
_Avoid_: slot, player number

**Monster**:
The in-Game competitor: figure, board, Life Points, Victory Points, Energy, and Power cards. Identity and art come from a Content pack; the engine only knows a Monster id.
_Avoid_: character, player (a person sitting at the table is not the Monster)

**Duel**:
A Game with exactly two Monsters. Entering Tokyo grants 1 Energy instead of 1 Victory Point; starting a turn in Tokyo grants 1 Energy instead of 2 Victory Points.
_Avoid_: 2-player variant (that is the rulebook’s heading, not our term)

**Place**:
Where a Monster stands: Outside, City, or Bay. v1 never occupies Bay; v2 uses it only while 5–6 Monsters remain. City and Bay are both “in Tokyo”.
_Avoid_: location, zone, tile, inTokyo (boolean)

**Tokyo**:
City, plus Bay while a v2 Game has 5–6 Monsters. In v1, Tokyo means City. A Monster enters only through an Attack: an empty Tokyo, a Yield, or a target eliminated by that Attack. Entry is the last action of Resolve Dice, after every other effect. Power-card damage never puts a Monster in Tokyo.
_Avoid_: board, map, city (as a name for the whole Game)

**Life Points**:
A Monster’s remaining health. Setup is 10; at 0 the Monster is Eliminated. Hearts cannot raise this above the Monster’s maximum (10 unless a Power card says otherwise) and do nothing while the Monster is in Tokyo — only a Power card heals there.
_Avoid_: HP, health, hearts (hearts are a die face that may grant Life Points)

**Eliminated**:
A Monster at 0 Life Points, out of the Game; it takes no further Turns and its Keep cards go to the discard pile. If it held Tokyo, Tokyo is empty.
_Avoid_: dead, knocked out, out (unqualified)

**Victory Points**:
A Monster’s score. Setup is 0. Numbered dice score only as sets of three or more: a triple of 1, 2, or 3 is worth that many points (three 3s are 3, not 9), and each extra matching die adds 1. Reaching 20 at end of turn wins, unless that Monster is also at 0 Life Points that turn (eliminated, not winner).
_Avoid_: VP, stars, points (unqualified)

**Energy**:
Currency a Monster holds and spends to buy Power cards.
_Avoid_: money, flashes, cubes, resources

**Smash**:
The claw die face. Each Smash is 1 Wound to every Monster on the other side of the Tokyo boundary: a roller in Tokyo Wounds every Monster Outside; a roller Outside Wounds every Monster in Tokyo. City and Bay never Wound each other.
_Avoid_: attack, claw, damage (unqualified)

**Attack**:
All Smash faces of one Resolve Dice, applied together as one batch of Wounds, then one Yield decision per Monster in Tokyo. Only an Attack can move a Monster into Tokyo.
_Avoid_: hit, strike, damage (unqualified)

**Wound**:
Loss of Life Points caused by Smash during Resolve Dice. Only a Wound can trigger Yield. Life Points lost to a Power card are not a Wound.
_Avoid_: damage, hit

**Yield**:
The decision, after a Wound from an Attack while in Tokyo, to leave Tokyo or stay. Yield still suffers the Wound; the attacker immediately takes the vacated place.
_Avoid_: flee, retreat, leave (unqualified)

**Power card**:
A card bought with Energy. Keep cards stay in front of the Monster; Discard cards resolve and go to the discard pile. Engine id plus Content-pack text.
_Avoid_: upgrade, item, shop card

**Shop**:
The three face-up Power cards available to buy. Buying one replaces it from the deck immediately, if the deck has a card.
_Avoid_: market, store, river

**Sweep**:
Paying 2 Energy to discard all three Shop cards and reveal three new ones. Purchases and Sweeps may be repeated in any order during a Turn's buying step.
_Avoid_: reroll, refresh, redraw

**Deck**:
The face-down stack the Shop draws from. v1 uses only the supported subset and never reshuffles; when it empties, the Shop shrinks.
_Avoid_: draw pile, library, market (the market is the Shop)

**Discard pile**:
Resolved Discard cards and the Keep cards of Eliminated Monsters. v1 never shuffles it back into the Deck.
_Avoid_: graveyard, trash

**Content pack**:
Display names, art, and card text. The engine never stores IELLO (or future original) names as rules.
_Avoid_: skin, theme, localization (localization is language; a Content pack is identity)

**Prompt**:
A decision the Game needs before it can continue, addressed to a Seat. Yield is a Prompt for a Seat that may not be the current turn. Unanswered Yield after the clock defaults to stay in Tokyo.
_Avoid_: dialog, modal, interrupt (unqualified)

**Ready**:
An Operator’s signal that their Seat (Monster pick included) is fixed and a Game may start. The Host may start only when every Operator in the Room is Ready and there are 2–4 of them.
_Avoid_: confirm, lock in, start (start is the Host’s Command after Ready)

**Abandon**:
An Operator whose connection is gone past grace. The Operator leaves the Room and its Monster, if any, is Eliminated. Not a Wound; Tokyo Yield defaults and Life-to-0 from dice are separate.
_Avoid_: disconnect, kick, resign, ragequit
