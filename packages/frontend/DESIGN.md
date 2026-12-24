# The map is the page

Chicago Rail's website is a live map of Metra and the L with everything else floating over it. It is a tracker first: what's coming, and where it is, before any form. The look is flat: solid surfaces, one rounded panel, pill controls, and color only where it means something.

## Principles

- **The answer is the first thing seen.** Usually that's a wait ("4 min") or a time: semibold, at the right, a step larger than what's around it (30px on the next train, 22px on the rest), never a billboard. Forms shrink to a line once they've been answered.
- **Flat.** No blur, translucency, gradients, glows or drop shadows to show depth. Surfaces are told apart by their fill and a hairline; the hierarchy comes from size, weight and space.
- **Line color is an accent, never a fill.** It says which train: a thin bar down the side of a row, a short upright bar beside a line's name, a small bar for each line at a station in a search with their names in plain text after, the progress of a train that has left, the stop diagram. No tiles or headings in it; big blocks of it shout, above all in the dark. Only a train marker is filled, on the map and on the stop diagram.
- **Motion explains a change.** Something moved, arrived, or was touched. Nothing loops except the live dot.

## Layout

- The map fills the window. From 700 px wide, and on a phone on its side (`beside:`), a panel (400 px, 340 below 900) floats 10 px from the left edge; the button beside it tucks it away, and asking for something new brings it back. On an upright phone the panel is a sheet with three heights: the start page opens at the middle, an answer opens nearly full.
- The wordmark sits over the map on a solid pill, so lines never run through it. It goes when a short screen's sheet would cover it. The theme and Hide map share one vertical pill at the top right; zoom is another at the bottom right, except on touch screens, which pinch.
- Hide map gives the same panel as a plain page, and the browser remembers it. The planner must work without the map: it loads separately, and a browser that can't draw it still gets everything else.
- Camera framing leaves out what the panel or sheet covers.

## Logo

A plain, heavy C with round ends, like a line on the map: the color of the text on the page, white on black as an icon. Nothing goes in it or on it.

## Panel

- Start: a search bar (stations, trains and lines), Live trains, Plan a trip, and alerts, quietly. On a phone that's the search bar and then one plain line each (Plan a trip, Live trains with how many, alerts), no cards, forms or carousels: the map above already shows the trains. Hide Live trains when nothing is running.
- A running train in a list: a bar in its line's color, where it's going and when it gets in, then its number and next stop in gray. No progress bar, struck-out time or "On time": only a late train says so, in amber, by how late it gets in.
- The live list is a screen in the same panel, over the same map. Deeper screens come in from the right, and Back from the left.
- Plan a trip: From and To, the service day, Find trains. Default to today in Chicago. Show results as soon as both ends are set. The branching lines are decorative and draw once.
- Once answered, the question is one line under Back, the full width of what follows ("Clark/Lake → Anywhere"), each part a button that changes it, with a slim day control under it.
- Station: how fresh it is, line filters, then the trains. Its name is in the question above, so it isn't said again. The big figure is the wait within an hour and the clock time after that; how it's running sits under the destination, when it isn't on time. The next train gets a larger gray tile.
- L station: one gray card per line, headed by its name beside a short bar in its color, with each destination and its wait, "then 11, 19 min" below. A green dot marks a wait counted from where the train really is; without one it's the timetable's. A destination with nothing within the hour is left out while another train goes the same way sooner: it's a rare train turning short of the end.
- Alerts about whole lines are one quiet line with how many, above "Next train" and never between it and the train. They open in place.
- Lists show every train; nothing hides behind "Show more". A round dot only ever means live.
- What couldn't be fetched says so where it would have been, in plain words on a gray tile with Try again (`LoadError`): never a status code, never red.
- The URL says what's on screen, and Back is the browser's own history (`useSteps`): it goes to the screen the rider was on, past any search that got its answer. Picking a date or line, swapping a trip, or going from one train to another on the map takes the screen's place instead of adding one.
- A search opens in place: its box stands where the start's was, beside Back, and only the results come in. Before anything is typed: recent stations, a way to ask for the nearest ones (which then come first; where the rider is never leaves the browser), then all by name. By touch no result looks picked until something is typed.
- Trips: the next train a rider can actually catch is the one filled card. Canceled trains are quiet rows above it, later ones compact rows. Trains that have already left are one quiet line at the top with how many, which opens to slim progress rows. Any row opens its train. Rows say "Train 1251", or "MD-N 2101" where more than one line makes the trip. The card is a larger row, not a layout of its own: "5:29 → 5:35 PM", the line and number in gray, and the wait. Only a train off its schedule says so; the time shown is already the live one, so nothing is struck out.
- A run's progress bar never shows how late it is: the status and the crossed-out time do.
- Train: the train, where it's going, when it leaves and gets in, then the next stop and the wait. No progress bar: the stops below show where it is. A slim version stays while scrolling. Below it the stops are a line diagram, with the train between the stops it's between. A stop has one time, when the train will really be there.

- While something loads, what stands in for it is exactly as tall, and whatever the last screen already said (which train, where to) shows at once.
- Line filters are one row to swipe by touch, and wrap only where there's a mouse.

## Surfaces, type and color

- `floating-panel` and `glass` (small pills on the map) are solid, with a hairline edge. Cards inside the panel are plain tiles with no border.
- Inter throughout, semibold and tight for headings, tabular figures for times.
- Neutrals for everything except line colors and how a train is running (green, amber, red). Text on a line color is black or white, whichever contrasts more (`inkOn`).
- Light and dark are equals, following the system until someone chooses.

## Map

- Flat land, lakes and faint roads. Town names wait until the map is closer than the whole network.
- Metra publishes its track as straight hops, so lines are smoothed: sweeping curves for the whole network, true to the track up close (`smooth`).
- A train rides its track to each new report over 14 seconds, never past the last one, ignoring small wobbles. Far from its line it's drawn where it was reported. It jumps when how it got there isn't clear.
- Camera moves take under a second, on a gentler curve than `--ease-move`, which is abrupt for a whole screen, and give way to the rider's hand. An open train gets a solid ring that closes in once.
- Trains are the front of a train on a tile of their line's color, always upright, with a small gap around them. Arrows were tried and read as part of the line; pointing at a train says where it's going. The L's are the same size, under Metra's, and come in with its lines. With the whole network on a phone they're small plain tiles, so the lines show.
- Lines are flat: no glow, and in the dark slightly muted (`mapColor`). The outer ends of lines are named in plain text; only a station being asked about, or under the pointer, gets a pill, and it replaces the plain name. Dots are small but caught from 16px away (24px by touch), and names are clickable too (`nearest`). Names sit beside the track, never on it (`labels`). Everything on the map is set in Inter, like the page. Trains carry no label: pointing at one says its number, where it's going and how it's running.
- The lines being asked about keep their color; the others, with their stations and trains, fall back.

## Motion

- Use the tokens in `index.css` (`--ease-out`, `--ease-move`, `--ease-spring`, `--t-press`, `--t-quick`, `--t-move`), not new curves.
- Anything tapped is `pressable`. Countdowns and times that change are a `Ticker`. Lists use `useFlip`: rows arrive one after another, and glide when they come, go or reorder. One thing at a time, though: rows that are there as their screen slides in come with it.
- Animate only `transform`, `translate`, `scale` and `opacity`.

Keep transitions to about a third of a second (a train gliding on the map takes longer), and never fade results that are already on screen. Respect reduced motion and show the final state immediately.

## Acceptance checks

Exercise both station orders, a future date, keyboard selection, browser history, empty live data, and hiding the map and the panel, on desktop and phone, in light and dark. Shared trip links must show the requested stations and day.

## The L

- Drawn under Metra and thinner, in CTA's colors. It fades in as the map nears the city; with all of Metra on screen it would only be scraps around downtown.
- Lines that share track run side by side, never stacked: five of them on the Wabash side of the Loop.
- A station's board is one row per line and destination, counting down ("4 min, then 11, 19 min"). Rows keep their order as trains go by.
- With a Train Tracker key its trains are live: drawn on the map, and followed when open. Say when one is coming, never how late it is, because which trip it's making is worked out. Without live data it says "Scheduled" and no train is drawn.
