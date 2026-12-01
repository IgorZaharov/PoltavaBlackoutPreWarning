import XCTest
@testable import ZTPreBlackout

/// Tour steps (spec/ONBOARDING.md); the cases of OnboardingTourTest.kt and tests/onboarding.test.ts, except that
/// iOS has no ABOUT step and ends when Settings is left after RENAME (owner, 2026-12-01).
final class OnboardingTourTests: XCTestCase {

    private let base = TourInput(active: true, lookupOpen: false, resultShown: false, page: .schedule,
                                 hasAddress: false, reachedRename: false, renameDone: false)

    private func at(_ change: (inout TourInput) -> Void) -> TourStep {
        var i = base
        change(&i)
        return OnboardingTour.step(i)
    }

    func testNotStartedShowsNothing() {
        XCTAssertEqual(at { $0.active = false; $0.lookupOpen = true }, TourStep.none)
    }

    func testLookupWithoutResultIsPick() {
        XCTAssertEqual(at { $0.lookupOpen = true; $0.page = .settings }, .pick)
    }

    func testLookupWithResultIsApply() {
        XCTAssertEqual(at { $0.lookupOpen = true; $0.resultShown = true; $0.page = .settings }, .apply)
    }

    func testAnotherDialogOnTopWaits() {
        XCTAssertEqual(at { $0.lookupOpen = true; $0.covered = true }, TourStep.none)
    }

    func testSettingsWithAddressIsRenameThenAlerts() {
        XCTAssertEqual(at { $0.page = .settings; $0.hasAddress = true }, .rename)
        XCTAssertEqual(at { $0.page = .settings; $0.hasAddress = true; $0.reachedRename = true; $0.renameDone = true }, .alerts)
    }

    func testSettingsWithoutAddressShowsNothing() {
        XCTAssertEqual(at { $0.page = .settings }, TourStep.none)
    }

    /// iOS has no ABOUT step (owner, 2026-12-01): the main screen shows no tip, also after RENAME.
    func testMainScreenShowsNothing() {
        XCTAssertEqual(at { $0.hasAddress = true }, TourStep.none)
        XCTAssertEqual(at { $0.hasAddress = true; $0.reachedRename = true }, TourStep.none)
    }

    /// iOS: leaving Settings after RENAME finishes the tour.
    func testLeavingSettingsAfterRenameFinishes() {
        XCTAssertTrue(OnboardingTour.finishedBy(.schedule, reachedRename: true))
        XCTAssertTrue(OnboardingTour.finishedBy(.about, reachedRename: true))
        XCTAssertFalse(OnboardingTour.finishedBy(.settings, reachedRename: true))
        XCTAssertFalse(OnboardingTour.finishedBy(.about, reachedRename: false))
    }

    func testOutsideTapGoesToTheNextTip() {
        XCTAssertEqual(OnboardingTour.outsideTap(.pick), .nothing)
        XCTAssertEqual(OnboardingTour.outsideTap(.apply), .nothing)
        XCTAssertEqual(OnboardingTour.outsideTap(.rename), .renameDone)
        XCTAssertEqual(OnboardingTour.outsideTap(.alerts), .finish)
        XCTAssertEqual(OnboardingTour.outsideTap(.none), .nothing)
    }
}
