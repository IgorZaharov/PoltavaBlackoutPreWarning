import XCTest
@testable import ZTPreBlackout

/// The demo of the main screen (App Review, guideline 5.6; ios/App/DemoSchedule.swift): it must show what a
/// reviewer abroad cannot load, at any time of day, and count down like a real schedule.
final class DemoScheduleTests: XCTestCase {

    private func snapshot(_ now: LocalDateTime, anchor: LocalDateTime? = nil) -> OutageSnapshot {
        DemoSchedule.snapshot(now: now, anchor: anchor ?? DemoSchedule.anchor(now), nowMs: 0)
    }

    /// Every half-hour of a day, including the minutes before midnight.
    private var times: [LocalDateTime] {
        let day = LocalDate(year: 2026, month: 12, day: 1)!
        return (0..<48).map { LocalDateTime(date: day, hour: $0 / 2, minute: $0 % 2 == 0 ? 7 : 59) }
    }

    func testEveryTimeShowsAnActiveEmergencyAndPowerOff() {
        for now in times {
            let s = snapshot(now)
            XCTAssertEqual(s.featuredEmergency()?.statusAt(now), .ACTIVE, "\(now)")
            let status = s.scheduleStatus()
            XCTAssertFalse(status.isUnclear, "\(now)")
            XCTAssertTrue(status.isBlackoutNow, "\(now)")
            XCTAssertNotEqual(status.countdownText, "--:--:--", "\(now)")
        }
    }

    func testTodayAndTomorrowHaveOutagesOnTheDrum() {
        for now in times {
            let s = snapshot(now)
            XCTAssertTrue(s.tomorrowPublished)
            XCTAssertFalse(s.dayView(now.date).rows.isEmpty, "\(now)")
            let tomorrow = s.slotsFor(now.date.plusDays(1))
            XCTAssertEqual(tomorrow.count, 48)
            XCTAssertTrue(tomorrow.contains { $0.isPlanned }, "\(now)")
            XCTAssertTrue(tomorrow.contains { $0.isSwitching }, "\(now)")
        }
    }

    func testNearbyCardHasTheAddressEmergencyAndARepair() {
        let nearby = snapshot(times[20]).nearby
        XCTAssertEqual(nearby?.items.count, 2)
        XCTAssertEqual(nearby?.items.first?.kind, .EMERGENCY)
        XCTAssertEqual(nearby?.items.first?.match, .CONFIRMED)
        XCTAssertTrue(nearby?.items.contains { $0.kind == .REPAIR } ?? false)
    }

    /// The times count from the moment the demo was opened, so the countdown runs down.
    func testCountdownRunsDownWithAFixedAnchor() {
        let opened = times[20]
        let anchor = DemoSchedule.anchor(opened)
        let first = snapshot(opened, anchor: anchor).status().countdownSeconds
        let later = snapshot(opened.plusMinutes(10), anchor: anchor).status().countdownSeconds
        XCTAssertNotNil(first)
        XCTAssertEqual(first.map { $0 - 600 }, later)
    }

}
