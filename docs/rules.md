# How Rotawerk reads the rules

The law leaves room in some places. This page says what Rotawerk does there, so that you can judge its findings. The texts used are the Labour Act (ArG, as of 1 September 2023), ordinance 1 (ArGV 1, as of 1 April 2024), ordinance 2 (ArGV 2, as of 1 July 2023), the SECO overview of working and rest times, and the L-GAV brochure (2nd edition, 2021). Check for newer versions.

| Level | Meaning |
| --- | --- |
| error | Against the rule. The planner never does this. |
| warning | Allowed only under a condition that Rotawerk can't see, or a problem with the plan. |
| note | Something to remember. |

- **Breaks** are taken to be in the middle of the shift. They don't count as work.
- **Weekly hours** run from Monday 00:00 to Sunday 24:00. A shift across that border is split. More hours than the maximum are overtime (Überzeit), which the law allows only in exceptional cases, so they are an error in a plan.
- **Short rest.** Between 8 and 11 hours is a warning if it is the first one in the calendar week and the average is at least 11 hours over that week and the one before, or that week and the one after. Whole free days are left out of the average, which is the strict reading. People under 18 always need 12 hours.
- **Days in a row** are the days on which a shift starts.
- **Sunday** is Saturday 23:00 to Sunday 23:00. A Saturday night shift is therefore Sunday work. Public holidays you enter count the same, but not for "one free Sunday in two weeks".
- **Replacement rest day.** More than 5 hours of work on a Sunday or holiday need one free day that isn't a Sunday or holiday, within seven days before or after, free from 06:00 to 20:00 and with 35 hours of rest in one piece. Each Sunday needs its own. The law also says it may not fall on a day that is normally free. Rotawerk can't know that. If those days are not planned yet, it gives a note.
- **Free half-day.** In a week with six or seven working days, one of the working days from Monday to Saturday should leave 06:00 to 14:00 or 12:00 to 20:00 free. If Sunday is worked, the free weekday is its replacement and doesn't count. Half-days can be combined over four weeks if the person agrees, so this is a warning.
- **Night work** is work outside day and evening work, which is 06:00 to 23:00 unless you move it.
- **Edges of the period.** Rotawerk looks 14 days back and ahead. If nothing is entered there, it assumes nothing was worked. A problem that reaches across the border is shown in both periods, on the nearest day.

## Special rules of ordinance 2

They apply when the type of business is set to hospital (Art. 15), home (Art. 16), Spitex (Art. 17), restaurant and hotel (Art. 23), bakery (Art. 27), kiosk or petrol station shop on a motorway (Art. 26) or flower shop (Art. 29). Art. 16 covers only staff who look after the residents, and Art. 17 only staff who give care. Give the kitchen or the office a roster of its own. People under 18 keep the normal rules for rest, runs of days, Sundays, holidays and half-days.

- **Seven days in a row (Art. 7 par. 2)** are fine if none has more than 9 hours of work, apart from long nights in hospitals and homes, and 83 hours are free right after the last shift. The weekly maximum may then be met on average with the week before or after. A light week can even out both of its neighbours. Those 83 hours include the half-day, so none is asked for in the weeks of that run. Runs of up to 11 days (par. 1) are only for theatres and similar businesses.
- **Nine hours of rest (Art. 9)** are fine as often as needed if the average is at least 12 hours over the week and the one before, or the week and the one after. A rest covered by this doesn't use up the one rest of 8 hours per week that the Labour Act allows.
- **Days over 14 hours (Art. 5)** may span up to 17 hours in hospitals. The rest before the shifts of that calendar week must then be 12 hours on average. Days that are free from 0 to 24 h are left out, as everywhere. Before and after such a shift, 8 hours of rest are enough, more than once a week too.
- **Nights over 9 hours of work or 10 hours of span (Art. 10 par. 2)** may span 12 hours in hospitals and homes. Rotawerk can't see whether there is a place to lie down or how much of the night is on-call presence, so this is a warning. The law allows up to 10 hours that are mostly presence, or up to 8 hours of actual work if all 12 hours count as work. It is an error if fewer than 12 hours of rest follow.
- **Free Sundays (Art. 12).** When one free Sunday in two weeks is turned off, hospitals, homes, bakeries and motorway shops need 47 free hours in one piece, which is 36 hours after 11 hours of daily rest. They must begin in the calendar week of the worked Sunday or in the next one. Rotawerk also warns if the file shows that 12 free Sundays per calendar year, or 26 in kiosks and 4 in restaurants, can't be reached any more. The 4 are only allowed with a five-day week on average over the year, which Rotawerk doesn't check. It only knows the Sundays in the file, and the planner doesn't look at the whole year. Staff in restaurants who care for family members need 12 (Art. 23 par. 2). Rotawerk doesn't know who they are.
- **Kiosks** on public streets and squares also need one free Sunday in every quarter of the year (Art. 12 par. 1). Rotawerk doesn't check that.
- **Start of Sunday (Art. 11).** Restaurants, hotels and bakery production can move it to between 20:00 and 02:00. Holidays move with it.
- **Holidays (Art. 13).** If a restaurant or bakery gives no replacement day in the weeks around a holiday, this is a note and not an error, because there is time until the end of the calendar year. Free days count for the Sundays first.
- **Half-day (Art. 14).** In restaurants, 06:00 to 12:00 or 14:30 to 20:30 is enough. The hours that this saves must be given within six months. Homes may combine half-days over 8 weeks and restaurants with a strong season over 12. Rotawerk still gives the warning.

## Public holidays by canton

Only 1 August and up to eight days per canton count as Sundays (ArG Art. 20a). The lists were read on 1 January 2027, and [holidays.ts](../packages/rotawerk/src/holidays.ts) names the source for each. Keep in mind:

- **Bern, Geneva and Schaffhausen:** the law lists these holidays, but we found no source that says word for word that they count as Sundays.
- **Valais:** the law says that eight cantonal days count as Sundays and leaves the list to a regulation that we couldn't find. We use the eight legal holidays that the canton's standard contract for household staff names.
- **Zug, Graubünden and Thurgau** were read in versions of the law from 2007 to 2011.
- **Solothurn** also has the afternoon of 1 May. Half days can't be entered.
- **Vaud** was read in an undated table of the city of Lausanne. The cantonal lists in the SECO overview are marked September 2015.
- Le Landeron in Neuchâtel has more holidays than the rest of its canton.
