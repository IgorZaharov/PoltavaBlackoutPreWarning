import Foundation

/// The demo of the main screen (App Review, guideline 5.6; docs/ios/APP_REVIEW_NOTES.md). Shown while no
/// queue or address is saved, and on demand from Help. POE answers only from Ukraine, so without the demo a
/// reviewer abroad sees an empty app.
///
/// Everything here is made up and lives in memory only: the demo never writes a store, never plans a
/// notification and never reaches a widget. The main screen labels it «ДЕМО» on every card that shows it.
///
/// The times are relative to `anchor`, the moment the demo was opened, rounded down to the half-hour, so
/// the countdown runs like a real one: an emergency outage at the demo address started 40 minutes before
/// and is expected to end in two hours, the planned blocks of queue 3.1 come later today and tomorrow.
enum DemoSchedule {
    static let queue = "3.1"
    static let address = "Полтава, вул. Демонстраційна, 1"

    /// The half-hour that contains `now`.
    static func anchor(_ now: LocalDateTime) -> LocalDateTime {
        LocalDateTime(date: now.date, hour: now.hour, minute: now.minute < 30 ? 0 : 30)
    }

    private static func status(_ now: LocalDateTime, _ start: LocalDateTime, _ end: LocalDateTime) -> PoeMapper.NearbyStatus {
        now.isBefore(start) ? .UPCOMING : now.isBefore(end) ? .ACTIVE : .FINISHED
    }

    static func snapshot(now: LocalDateTime, anchor: LocalDateTime, nowMs: Int64) -> OutageSnapshot {
        let a = anchor
        let tomorrow = a.date.plusDays(1)
        // planned blocks of queue 3.1: one that is over, one later today (it may run past midnight), two tomorrow
        let planned: [(LocalDateTime, LocalDateTime)] = [
            (a.minusHours(7), a.minusHours(4)),
            (a.plusHours(4), a.plusHours(7)),
            (LocalDateTime(date: tomorrow, hour: 9, minute: 0), LocalDateTime(date: tomorrow, hour: 12, minute: 0)),
            (LocalDateTime(date: tomorrow, hour: 18, minute: 0), LocalDateTime(date: tomorrow, hour: 21, minute: 0))
        ]
        var outages = planned.enumerated().map { i, p in
            Outage(id: "demo-planned-\(i)", kind: .PLANNED, start: p.0, end: p.1)
        }
        outages.append(Outage(id: "demo-emergency", kind: .EMERGENCY, start: a.minusMinutes(40), end: a.plusHours(2), endIsEstimate: true))
        // POE's switching half-hour after each planned block (spec/OUTAGE_ENGINE.md 3.5)
        let switching = planned.map { SwitchWindow(start: $0.1, end: $0.1.plusMinutes(30)) }
        let nearby = NearbySnapshot(
            items: [
                PoeMapper.NearbyOutage(
                    id: "demo-nearby-emergency", kind: .EMERGENCY, start: a.minusMinutes(40), end: a.plusHours(2),
                    reason: "Пошкодження кабельної лінії 0,4 кВ", status: status(now, a.minusMinutes(40), a.plusHours(2)),
                    streets: [PoeMapper.NearbyStreet(name: "вул. Демонстраційна", houses: ["1", "3", "5", "7"], mine: true)],
                    match: .CONFIRMED
                ),
                PoeMapper.NearbyOutage(
                    id: "demo-nearby-repair", kind: .REPAIR, start: a.plusHours(1), end: a.plusHours(5),
                    reason: "Планові ремонтні роботи", status: status(now, a.plusHours(1), a.plusHours(5)),
                    streets: [PoeMapper.NearbyStreet(name: "вул. Прикладна", houses: ["10", "12", "14"], mine: false)],
                    match: .NONE
                )
            ],
            fetchedMs: nowMs,
            complete: true
        )
        return OutageSnapshot(
            now: now,
            queue: queue,
            outages: outages,
            plannedKnown: true,
            tomorrowPublished: true,
            site: SiteSnapshot(state: .AVAILABLE_WITH_TABLE, checkedAtMs: nowMs, lastSuccessMs: nowMs, notice: nil),
            poweron: PowerOnSnapshot(ok: true, checkedAtMs: nowMs, lastOkMs: nowMs),
            hasAddress: true,
            switching: switching,
            measures: "ГПВ 00:00–24:00",
            gavMessage: nil,
            nearby: nearby
        )
    }
}
