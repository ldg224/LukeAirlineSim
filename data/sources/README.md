# Where the data comes from
| File | Source | State |
|---|---|---|
| airports.json | OurAirports (public domain), airports with scheduled service in the 36 countries and territories in region.json. Time zones from tz-lookup by position. About 90 city names were rewritten by hand to the names travellers use, such as Bali (Denpasar) and Kuala Lumpur, because OurAirports gives the town the airport stands in | 674 airports; 56 have no runway length recorded and say so on screen |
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
| routes.json | BITRE (Australia's transport statistics bureau), Domestic Aviation Activity 2025-26, tables 1, 2 and 4, year to 30 Jun 2026. Both directions together. Flights include freight flights | Published. 62 routes |
| flown-today.json | Route tables on the Wikipedia pages of 158 Australian airports, matched by Wikidata's airport codes, 26 Dec 2026. Mount Gambier's two routes are from the text of its page. Passengers on them are worked out from what airport-traffic.json leaves after routes.json | Routes second hand, passengers estimated |
| airport-traffic.json | The same report, tables 5 and 7. Domestic passengers only. "Thursday Island" in the report is Horn Island (HID) | Published for 58 airports. The mining mark and all figures for unlisted airports and other countries are estimates. 14,000 is roughly what the bureau's total leaves for each unlisted regional airport. otherCountriesBySize is for the airports missing from airport-traffic-world.json: the lower quarter of the known medium and small ones, and 300,000 for large ones, which are nearly all Pacific islands |
| airport-traffic-world.json, bitre and aot | BITRE, International Airline Activity and airport figures (Australia); Airports of Thailand, Annual Report 2025 (Bangkok's two, Phuket, Chiang Mai, Chiang Rai, Hat Yai) | Published, read directly. Whether the Thai report's year is calendar or October to September is not confirmed |
| airport-traffic-world.json, akl, changi, mahb, injourney, guam, brunei-minister | Auckland Airport, Jun 2026; Changi, Kuala Lumpur and Jakarta operators; Guam airport authority's 2025 report; Brunei minister's statement | Published. Auckland read directly, the rest mostly quoted by a search service |
| airport-traffic-world.json, wiki- | Wikipedia airport pages and country tables, which quote the aviation authorities. Indonesia is 2024 | Second hand. 33 figures are from before 2023 |
| airport-traffic-world.json, fiji | Fiji Airports, Annual Report 2024: published totals, shared between airports by the passenger charges each one collected | Worked out. Nadi and Suva are close; tiny islands are rough |
| airport-traffic-world.json, press-kh, iata-laos | Cambodia's published total of 6,988,259 for three airports, with 1.47 million for Siem Reap from an unofficial site; Laos from a national total | Worked out, or an estimate for Laos |
| routes-overseas.json | BITRE, International Airline Activity, June 2026, tables 2 and 5; Airports of Thailand, Annual Report 2025, passengers by city | Nine Australian and all 55 Thai routes published. The other Australian ones are the published month times 13.46, marked as estimates |
| overseas-flown-today.json, international-airports.json | The same two reports, and the route tables on Wikipedia airport pages. Indonesia's official list: Transport Ministry decree KM 37 of 2025, on the State Secretariat's site | Indonesia's list and the two reports are published, the rest second hand. Charter-only airports are left out |
| rights-estimates.json | Fitted to the 45 numbered limits to and from Australia in rights.json | Estimate |
| curfews.json | Department of Infrastructure, airport curfews (Sydney, Adelaide, Gold Coast, Essendon); Wellington Airport's curfew page; Wikipedia, Night flying restrictions (Queenstown) | Published, except Queenstown: unconfirmed |
| charges.json, airTrafficControl, enRoute and airports | Airservices Australia, Statutory Charging Determination, from 1 Aug 2025, read from pictures of the pages. Includes GST. Ballina and Western Sydney are interim rates from 9 Jul 2026 | Published. May be out of date: a rise from 1 Jul 2026 was under review. $16.36 for unlisted airports is an estimate |
| charges.json, passengers | Melbourne Airport price letter, 15 Apr 2026, for July 2026 to June 2027, before GST | Published for Melbourne, used elsewhere as an estimate |
| charges.json, departureCharge | Australian Frequent Flyer and Australian Aviation, on the 2026-27 budget | $70 is current. $80 from 1 Jan 2027 is proposed, not confirmed as law. Reports differ on whether children pay from 11 or 12 |
| aircraft-running.json, fuel | Wikipedia, Fuel economy in aircraft, trips of 930 to 1,220 km | Published by a secondary source |
| aircraft-running.json, weight, fire category | Saab weight: C&L Aerospace Saab 340B fact sheet. The rest from general knowledge | Estimates, except the Saab's weight |
| demand.json | Fitted to routes.json and airport-traffic.json, leaving out the four mining towns and Orange | Estimate |
| appeal.json, bookings.json | Game design | Estimates |
| fares.json | One check figure: Productivity Commission, Determinants of Regional Airfares, interim report, Nov 2026, figure 1.5 ($392 return) | Estimates |
| service.json, prices | What Qantas, Jetstar, Virgin Australia, Rex and Air New Zealand showed passengers in 2026, collected 26 Dec 2026 and seen through a search service or second hand unless said: first bags $30 to $80 bought ahead, choosing a seat $7 to $25, snacks $5 to $8, soft drinks $4 to $5, beer, wine and spirits $8 to $15, hot meals $8 to $16, Wi-Fi $19.95 a flight (ours is $10). Rex's and Air New Zealand's pages were opened and read | Prices published. Ours are rounded near them |
| service.json, costs and worth | The cost of each item, how many people buy it, what it is worth to them, the scores, the five styles and the length bands. Checked against airlines' accounts: Singapore Airlines and Scoot spent S$18 a passenger on meals in the year to March 2026, United about US$11 in 2025 | Estimates and game design |
| fares.json, freight | $8 a passenger. Freight was 5.5% of Qantas Group's income in the year to June 2026, freighters included (ASX report, 27 Aug 2026) | Estimate |
| fares.json, base and perKm | Raised when service profiles came in, because bags, seats and food now earn less than the flat extras they replaced | Estimate |
| travellers.json | How many of each airport's passengers fly for work. From general knowledge of each city: government and mining towns high, holiday places low | Estimates |
| aircraft-running.json, meals, screens, wifi | Room for two meals for every seat on the two jets and one on the propeller aircraft. Screens and Wi-Fi are typical of the type | Estimates |
| lateness.json | Target and cancellations: BITRE, Domestic Airline On-Time Performance 2025-26 (77.8% left on time, 2.2% cancelled). The delay shares are tuned to it | Target published, shares estimated |
| flight-costs.json, fuelPerKg | IATA's 2027 forecast of US$162 a barrel, reported by The Astana Times, Dec 2026, at the Reserve Bank's US$0.6519 on 24 Dec 2026 and 0.8 kg a litre | Worked out from a forecast |
| flight-costs.json, the rest | Game design | Estimates |
| economy.json, costTimes | Game design. The share of each real cost the game charges, so sensible flying earns plenty | Deliberately kinder than real life |
| airports.json, Orange (OAG) | OurAirports (public domain), worked out the same way as airports.json. OurAirports says Orange has no scheduled service, which is why it was missed. BITRE counts 99,800 Sydney passengers last year | Published |
| rights.json, home AU | Department of Infrastructure, Register of Available Capacity, 17 Dec 2026. The public copy says it is not the authoritative one. New Caledonia, and unlimited flights from other cities to Jakarta and Bali, checked against the International Air Services Commission's Annual Report 2025-26, pages 19 to 21. The 7 flights on "Route 2" are French Polynesia according to the Commission's 2001-02 report | Published |
| rights.json, other homes to AU | Department of Infrastructure, Growth Potential for Foreign Airlines, April 2024. Read from pictures of the pages | Published, but two years old. A May 2026 edition exists and its site refuses automated reading. `newerUnconfirmed` holds figures a search service quoted from it |
| rights.json, maliat | New Zealand foreign ministry treaty page; US Department of Transportation page, Mar 2026 | Published |
| rights.json, piasa | United Nations Treaty Collection, registration 44629 | Published |
| rights.json, asean | ASEAN's legal instruments page and its July 2025 ratification table, as quoted by a search service. The site refuses automated reading | To be checked by a person. Limits on which Indonesian cities count are not confirmed |
| rights.json, sg-pw, sg-fm, sg-ki | Singapore's Ministry of Transport and aviation authority; PortCalls for Kiribati | Published. Quoted by a search service: the official sites refuse automated reading |
| rights.json, nz-my, nz-ws | New Zealand government, International air transport policy; Samoa's Ministry of Works list of agreements | Published. Malaysia is from an old policy page, quoted by a search service |
| rights.json, PG and PH | PortCalls, on the June 2018 agreement: 1,500 seats a week to Manila, 3,000 to the rest. Flights now from timetable sites | Limit published in 2018, what is left is worked out |
| rights.json, ID and SG to TL | Asia Foundation, Timor-Leste civil aviation report, 2024: 14 flights granted to Bali; Singapore "likely" 7 | What is left is worked out. The report elsewhere suggests 21 or 28 for Indonesia |
| rights.json, us- entries | US State Department, Open Skies Partners, as quoted by a search service. The site refuses automated reading | To be checked by a person |
| turnaround.json, jobs and rates | Airbus manuals for the A320 and A321 (May 2017), A330 (April 2013) and A350 (December 2012, preliminary), section 5; Boeing manuals D6-58325-6 (737), D6-58333 Rev O (787) and D6-86073 Rev G (777X, preliminary), section 5 | Published, charts read from the pages |
| turnaround.json, airline figures | ryanair.com; Australian Aviation, 15 May 2015 (Qantas); Skies, November 2015 (Air Canada); EUROCONTROL Standard Inputs 10.0.2, table 18.1 | Published |
| turnaround.json, ATR, Saab, Jetstar, overnight work | Forum posts and a cleaning article, as quoted by a search service | Second hand |
| demand.json notFlownTodayTimes | How much a guess is cut down for a route nobody flies. 0.1 makes the guesses add up to what the published Australian airport totals leave after the published routes: 11.3 million passengers a year. Used overseas too, where there is no such check. Since flown-today.json was added it only applies to routes nobody flies | Worked out |
| rivals.json | Invented airline names and how the real airlines' flights are shared between them | Game design |
| demand.json rivals, daysAYear, assumedFlownAbove, forecastSwing, roadCountries | Usual times and speeds of other airlines, when an unlisted route outside Australia counts as flown, and how wide the forecast is | Game estimates |
| flying.json fill | When Fill the Week starts and stops, and 20 spare minutes after each landing, which is what the lateness figures are tuned for | Game design |
| aircraft-running.json passengerDoors, holdDoors, businessSeats | One passenger door in use until gates are built. Business seats match leases.json | Estimates |
| fares.json lowestPercent, highestPercent; chance.json | The fare slider's ends, and the fixed numbers that make luck repeatable | Game design |

## Known gaps in the route data
- Airports with no figure, given a size band: most of the small Pacific islands, including Apia, Honiara, Nuku'alofa, Port Vila, Rarotonga, Tarawa, Dili, Majuro and Palau.
- Only 43 of the 306 airports have overseas passengers separate from domestic. Singapore, Thailand, Auckland, Wellington, Christchurch, Nadi and Australia do. Bali, Jakarta, Kuala Lumpur and Manila have only a total.
- Bali: 23.9 million in 2024. The aviation directorate's own page shows 14.2 million for 2025, which doesn't fit and isn't explained. It may be part of the year or part of the traffic.
- Not confirmed in force: New Zealand-ASEAN (signed Oct 2025), New Zealand-Solomon Islands (2024), United States-Cambodia (Jun 2026). See `signedNotStarted` in rights.json. Each would become "no limit".
- Melbourne's routes add up to 9,400 more passengers (0.04%) than its airport total. Avalon is the likely reason, not confirmed.
- Whether "Sydney" includes Western Sydney in older register entries. The data follows the wording: Western Sydney counts only where it is named (Fiji, Indonesia, Vietnam).
- These sites refused automated reading: New Zealand's Ministry of Transport, ASEAN, the US State Department, Singapore's aviation authority and Transport Ministry, the Pacific Islands treaty library.
