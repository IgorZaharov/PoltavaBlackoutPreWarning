# Reply to the guideline 5.6 rejection of 1.0.0 (37)

App Review rejected «Світло в Полтаві» 1.0.0 (37) under guideline 5.6, Developer Code of Conduct: "the app
contains features that appear to have been intentionally hidden during the review process". This file
holds the two texts for the owner. The review notes are in `APP_REVIEW_NOTES.md`.

## What to do

1. Merge `feat/ios-review-5.6` and tag a new iOS build (`ios-v1.0.0-5`). CI uploads it to TestFlight.
2. Install the build from TestFlight. Delete the app first, so that the first launch shows the demo.
3. On the version page, select the new build.
4. Replace all screenshots with the CI artifacts `ios-appstore-6.9` and `ios-appstore-6.5` of the same commit.
5. Paste the new English block of `APP_REVIEW_NOTES.md` into App Review Information → Notes.
6. In App Review → Messages, reply to the rejection with text 1 below.
7. Submit the version for review again.
8. If App Review rejects again under 5.6, send text 2 to the App Review Board.

## Text 1: reply in the Resolution Center

```
Hello,

Thank you for the review. Nothing in the app is hidden, and we changed the build so that every feature is visible in the build you review, in any country.

Why the app looked different during review
The app reads the public outage schedule of JSC "Poltavaoblenergo" (www.poe.pl.ua). That website refuses connections from outside Ukraine. This is the power company's restriction. The app does not check the user's country, region or IP address. From the United States the app could only show "POE site unreachable", while our screenshots and recording, made in Ukraine, showed the real schedule. We understand that this looked like hidden content.

What we changed in the new build
1. On the first launch, in any country, the main page shows a demo of all features with made-up data, labelled "ДЕМО"/"DEMO": the countdown, today's and tomorrow's timeline, an emergency outage at an address, and repairs and damage nearby. About > Help > "Show the demo" opens it again at any time.
2. The step-by-step tips start only when the user asks for them (About > Help).
3. The App Store build ignores all launch arguments. There are no hidden menus and no remote feature switches. The app has no server of its own.
4. The screenshots are plain captures of this build, without captions or edits.

Why this app is useful
Other outage apps for this region show only the queue schedule. This app adds two features that people ask for:
- Emergency outages for one house. The app asks the power company about the saved address and shows an emergency outage with its start and estimated restore time, and it notifies the user when it starts, when the estimate changes and when the power comes back.
- Search by workplace. The power company's schedule names hundreds of companies and institutions. A user finds the queue of their workplace by the company name, and gets warnings for the place where they work.

The review notes describe how to test each feature, also without the website. We are happy to answer questions or to join a call.

Best regards,
Igor Zakharov
```

## Text 2: appeal to the App Review Board (only if 5.6 is repeated)

Send it at https://developer.apple.com/contact/app-store/?topic=appeal. Choose the app and the rejected
version. Paste the text below.

```
We appeal the guideline 5.6 rejection of "Світло в Полтаві".

The app is a free, open-source utility for people in the Poltava region of Ukraine, which has daily rolling blackouts. It shows the public outage schedule of the regional power company and warns users before the power goes off. The source code is public: https://github.com/IgorZaharov/PoltavaBlackoutPreWarning

No feature is hidden. The app contains no code that checks the user's country, region or IP address, no remote feature switches, no hidden menus, and no server of its own. The App Store build ignores launch arguments. The difference that review saw comes from the power company's website, www.poe.pl.ua, which refuses connections from outside Ukraine.

To make every feature visible to review, the app shows a labelled demo with made-up data on the first launch, in every country. It can be opened again at any time from About > Help. The screenshots are plain captures of the reviewed build.

The app adds features that no other outage app for this region has: emergency outages for one house, with notifications about their start, a changed restore estimate and their end, and a search that finds the outage queue of a workplace by the company's name.

We ask the Board to review the build with the demo and to approve it. We will answer any question and can join a call.
```

## Notes for the owner

- Text 1 and text 2 name the features that make the app different, as you asked: emergency outages for one house, and the search by workplace. They do not name other apps.
- The sign-off uses "Igor Zakharov", the name of the git account. Change it if you sign with another name.
- App Review answers in the same thread. A second 5.6 rejection after this build is unlikely, because the reviewer can now open every screen. If it happens, ask which feature they could not reach before you appeal.
