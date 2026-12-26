# Where the data comes from
| File | Source | State |
|---|---|---|
| airports.json | OurAirports (public domain), airports with scheduled service in the 36 countries and territories in region.json. Time zones from tz-lookup by position. 22 untidy city names were rewritten by hand to the names travellers use, such as Bali (Denpasar) | 673 airports; 56 have no runway length recorded and say so on screen |
| map/outline.json | Natural Earth 1:50m land, country borders and Australian states (public domain), cut to our map and put in its projection | Published |
| satellite image | Sentinel-2 cloudless 2016 by EOX, CC BY 4.0 | Web Mercator, edges in config/settings.json |
| aircraft.json | Body and cabin length and width, wingspan: Airbus A320 family page. The neo shares the older A320's body | Fields named in "estimate" are not yet confirmed from Airbus |
| aircraft.json runwayM | Set to 1,700 m for a normal regional trip, because A320s are flown to Hamilton Island (1,704 m in our data) and Queenstown (1,891 m). A full, long flight needs more; that comes with the flying rules | Estimate |
| cabin.json | Game estimates: seat prices, comfort scores, facility sizes | Estimates |
| cabin.json seatsPerCrew | EASA ORO.CC.100 uses 1 per 50 seats. The Australian rule (CASR 121.635) still has to be read by a person: CASA's site refuses automated reading | Estimate |
| economy.json, flying.json | Game estimates, apart from the row below | Estimates |
| flying.json lateAfterMinutes | 15 minutes, the measure Australia's Bureau of Infrastructure and Transport Research Economics (BITRE) uses for on-time performance. Entered from general knowledge; the site refuses automated reading | To be checked |
| bills.json, checklist.json, intro.json, leases.json rentEveryDays | Game wording and rules | Game design |
| assets/logo.svg, figures.json, icon.svg | The wordmark, numerals and tab icon, drawn for this game | Our own |
| assets/fonts | Outfit and Onest, latin letters only, from Google Fonts. SIL Open Font License, in OFL.txt. Letters they lack fall back to the computer's own font | Published |
| astronomy.json | US Naval Observatory, Approximate Solar Coordinates | Published |
| leases.json | Listings are invented for the game. Seats, range, speed and runway are close to the makers' published figures but were entered from general knowledge and not yet checked. Rent, hours and landings are game estimates | Estimates |
| registrations.json | Nationality marks each country uses on its aircraft, entered from general knowledge. Real marks after the prefix differ by country; the game uses three letters everywhere | To be checked |
| photos | Wikimedia Commons. Each photo's page, photographer and licence are in photos.json | Published |
