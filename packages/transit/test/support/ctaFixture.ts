/**
 * A few of the L's trains, shaped the way CTA publishes them: calls at platforms
 * under stations, destinations given call by call, and one trip that runs to the
 * Loop and back. Station ids are CTA's own. Runs every day of 2026.
 */
import type * as Gtfs from "../../src/Gtfs.ts"

const platforms = (id: number, name: string, lat: number, lon: number, a: number, b: number) => [
  `${id},${name},${lat},${lon},1,,1`,
  `${a},${name},${lat},${lon},0,${id},1`,
  `${b},${name},${lat},${lon},0,${id},1`
]

export const ctaFiles: Gtfs.GtfsFiles = {
  "agency.txt": "agency_name,agency_url,agency_timezone\nChicago Transit Authority,http://transitchicago.com,America/Chicago\n",
  "routes.txt": [
    "route_id,route_long_name,route_type,route_url,route_color,route_text_color",
    "Red,Red Line,1,,C60C30,FFFFFF",
    "Brn,Brown Line,1,,62361B,FFFFFF"
  ].join("\n"),
  "stops.txt": [
    "stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station,wheelchair_boarding",
    ...platforms(41290, "Kimball", 41.967901, -87.713065, 30249, 30250),
    ...platforms(41320, "Belmont (Red/Brown/Purple)", 41.939751, -87.65338, 30255, 30256),
    ...platforms(40730, "Washington/Wells", 41.882695, -87.63378, 30141, 30142),
    ...platforms(40900, "Howard", 42.019063, -87.672892, 30173, 30174),
    ...platforms(40450, "95th/Dan Ryan", 41.722377, -87.624342, 30088, 30089)
  ].join("\n"),
  "calendar.txt": [
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date",
    "1,1,1,1,1,1,1,1,20260101,20261231"
  ].join("\n"),
  "trips.txt": ["route_id,service_id,trip_id,direction_id", "Brn,1,9001,1", "Red,1,9002,0", "Red,1,9003,1"].join("\n"),
  "stop_times.txt": [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence,stop_headsign,pickup_type",
    // To the Loop and back: Belmont twice, for a different place each time
    "9001,17:00:00,17:00:00,30249,1,Loop,0",
    "9001,17:10:00,17:10:00,30255,2,Loop,0",
    "9001,17:25:00,17:25:00,30141,3,Kimball,0",
    "9001,17:40:00,17:40:00,30256,4,Kimball,0",
    "9001,17:52:00,17:52:00,30250,5,,1",
    "9002,17:00:00,17:00:00,30173,1,95th/Dan Ryan,0",
    "9002,17:15:00,17:15:00,30256,2,95th/Dan Ryan,0",
    "9002,17:55:00,17:55:00,30088,3,95th/Dan Ryan,0",
    "9003,16:50:00,16:50:00,30089,1,Howard,0",
    "9003,17:30:00,17:30:00,30255,2,Howard,0",
    "9003,17:45:00,17:45:00,30174,3,Howard,0"
  ].join("\n")
}
