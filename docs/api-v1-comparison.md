# Legacy /api vs v1: comparison (2026-11-28)

`node scripts/compare-apis.mjs` diffs upcoming departures at 20 stations (from
now, and from midnight tomorrow) and direct trips for 8 common pairs, by trip
id and scheduled minute.

| Check | Result |
|---|---|
| Departures from now, 20 stations | all match |
| Direct trips, 8 pairs | all match |
| Departures from midnight tomorrow, 20 stations | 9 match; 11 differ, all explained below |

## Differences

1. **Trains past midnight (11 stations).** From midnight, v1 includes the
   previous service day's late trains (e.g. BNSF BN2039 at Route 59, 01:39,
   service date 2026-11-28). The legacy API only looks at the queried date's
   service, so these trains never appear. v1 is correct.
2. **Realtime status contradicts the prediction (legacy).** The legacy API
   reports `status: "on_time"`, `delay_seconds: 0` while `predicted_time` is up
   to 15 minutes after the schedule.
3. **Realtime applied to the wrong day (legacy).** For `?date=tomorrow`, the
   legacy API attaches today's predictions to tomorrow's trains (predicted
   about 24 hours before scheduled). v1 matches updates by `start_date`.
4. **Timestamps carry stray milliseconds (legacy)**, e.g. `20:33:00.551Z`,
   from `setHours` on the current time.

No unexplained differences; nothing blocks cutover.
