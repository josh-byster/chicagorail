# The map is the page

Chicago Rail's website is a live map of Metra and the L with everything else floating over it. The look takes after FlightDeck's flight map: a near-black ground, one rounded panel, pill controls, and color only where it means something.

## Layout

- The map fills the window. On large screens a 400 px panel floats 10 px from the left edge; the button beside it tucks it away, and asking for something new brings it back. On phones the panel is a sheet with three heights: the start page opens at the middle, an answer opens nearly full.
- The wordmark sits over the map. Saved, the theme and Hide map share one vertical pill at the top right; zoom is another at the bottom right.
- Hide map gives the same panel as a plain page, and the browser remembers it. The planner must work without the map: it loads separately, and a browser that can't draw it still gets everything else.
- Camera framing leaves out what the panel or sheet covers.

## Panel

- Start: Find a station (also trains and lines) and Plan a trip as cards of equal weight, each with a title and a bright button, Metra's alerts folded into one row (how many trains they change is said outside, in amber), then Live trains as a row of cards. Hide Live trains when nothing is running.
- Plan a trip: From and To, the service day, Find trains. Default to today in Chicago. Show results as soon as both ends are set. The branching lines are decorative and draw once.
- Station: its name large, line filters, then one row per train: line tile, destination, time, and how it's running under the time.
- L station: where each line goes and how long until its next trains. A green dot marks a wait counted from where the train really is; without one it's the timetable's.
- Train: a quiet wash of the line's color sits behind the train's number and its two ends. Then the journey bar, the next stop and how it's running, and every stop.

## Surfaces, type and color

- `floating-panel` is nearly solid, so text never competes with the map. `glass` blurs, and is only for small pills on the map. Cards inside the panel are plain tiles with no border.
- Inter throughout, semibold and tight for headings, tabular figures for times.
- Neutrals for everything except line colors, the red star, and how a train is running (green, amber, red). Text on a line color is black or white, whichever contrasts more (`inkOn`).
- Light and dark are equals, following the system until someone chooses.

## Map

- Flat land, lakes and faint roads. Town names wait until the map is closer than the whole network.
- Metra publishes its track as straight hops, so lines are smoothed: sweeping curves for the whole network, true to the track up close (`smooth`).
- Trains are the front of a train on a tile of their line's color, the same as in the lists, always upright, with a small gap around them. Arrows were tried and read as part of the line; pointing at a train says where it's going. The L's are smaller, under Metra's, and come in with its lines.
- Lines are flat: no glow, and in the dark slightly muted (`mapColor`). The outer ends of lines are named in plain text; only a station being asked about, or under the pointer, gets a pill, and it replaces the plain name. Dots are small but caught from 16px away (24px by touch), and names are clickable too (`nearest`). Names sit beside the track, never on it (`labels`). Everything on the map is set in Inter, like the page. Trains carry no label: pointing at one says its number, where it's going and how it's running.
- The lines being asked about keep their color; the others, with their stations and trains, fall back.

## Motion

Keep transitions under a third of a second, and never fade results that are already on screen. Respect reduced motion and show the final state immediately.

## Acceptance checks

Exercise both station orders, a future date, keyboard selection, browser history, empty live data, saved trips, and hiding the map and the panel, on desktop and phone, in light and dark. Shared trip links must show the requested stations and day.

## The L

- Drawn under Metra and thinner, in CTA's colors. It fades in as the map nears the city; with all of Metra on screen it would only be scraps around downtown.
- Lines that share track run side by side, never stacked: five of them on the Wabash side of the Loop.
- A station's board is one row per line and destination, counting down ("4 min, then 11, 19 min"). Rows keep their order as trains go by.
- Everything about it says "Scheduled". No trains are drawn on the map and none are said to be at a stop, because nothing tells us where they are.
