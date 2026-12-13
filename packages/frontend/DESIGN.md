# Transit Classic

Chicago Rail’s web planner starts with a ticket. A rider can choose either station first or check one departure board without loading a map.

## Ticket

- Put the Chicago star and wordmark at the left of the header. Keep Map, Saved and the theme switch at the right. On narrow screens, retain accessible names for the icon buttons.
- Use one centered ticket up to 488 px wide. A solid top rule, five branching lines, a dashed perforation and two cutouts give the ticket its shape. The illustration is decorative and carries no service information.
- Stack From and To above the perforation. Show the service day and Find trains below it. Default to today in Chicago. Find trains starts with the origin. The second picker offers direct connections for that service day. Show results as soon as both ends are set.
- Put Station lookup and Live trains underneath. Lookup searches stations, train numbers and lines. Hide Live trains when nothing is running. Recent stations appear in the picker and saved journeys live in Saved.

## Results and map

Keep both fields editable and enable swap when both are filled. A single station from lookup opens its departure board. Both results views offer date selection. Opening or closing the map preserves the URL. Desktop places the planner beside the map. Phones use a height-adjustable sheet.

## Type, color and motion

Use Inter for controls and a small monospaced schedule label. Keep surfaces neutral, with strong contrast in both themes. Use the Chicago red star for the brand and actual line colors for service information.

Draw the lines once on ticket entry. Give the Find trains arrow a small hover movement. Move station names between fields when switching direction. Keep the view transition under a third of a second. Respect reduced motion and show the final state immediately.

## Acceptance checks

Exercise both station orders, a future date, keyboard selection, browser history, empty live data, saved trips and map toggling on desktop and phone. The initial page should have no map canvas. Shared trip links must show the requested stations and day without a map.
