# Aftertone for iPhone

This is source for a standalone iOS 17+ app. The Windows build does not produce an IPA. GitHub Actions uses a hosted Mac to compile the native app, then SideStore signs the IPA on your iPhone. The hosted Mac is needed only for a build. No music runs through your PC or GitHub.

## Build from Windows

1. Extract Aftertone-iPhone-source.zip into a new folder. Open that folder in Windows Terminal. It should contain package.json, ios, public, src, tests and .github. Keep the hidden .github directory.
2. On GitHub create an empty repository called Aftertone-iPhone without a README. Builds on GitHub's Macs are free without a limit while the repository is public; in a private one they use up the account's Actions minutes. Never commit credentials, signing files, music or personal data.
3. In PowerShell, replace YOURNAME with your GitHub username and run these commands inside the extracted folder.

```powershell
git init -b main
git add .github ios src public tests package.json package-lock.json index.html vite.config.js IPHONE.md
git commit -m "Build Aftertone for iPhone"
git remote add origin https://github.com/YOURNAME/Aftertone-iPhone.git
git push -u origin main
```

Sign in to GitHub when prompted. If Git asks for a name and email, set git config user.name and git config user.email in this repository and repeat the commit. No Apple ID, certificate or phone key belongs in GitHub.

4. In the repository choose **Actions → Build Aftertone for iPhone → Run workflow → main → Run workflow**. Select the run. After it turns green download **Aftertone-iPhone** under Artifacts. Extract the ZIP and save **Aftertone.ipa** to iCloud Drive or another location visible in Files on your phone. You can also download the artifact in Safari while signed in to GitHub. If a step goes red, open that step for the first error. No IPA exists until the build succeeds.

## Install on your iPhone

1. Follow [SideStore prerequisites](https://docs.sidestore.io/docs/installation/prerequisites) and [installation](https://docs.sidestore.io/docs/installation/install.html) for your version of iOS. Use Wi-Fi. Install LocalDevVPN on iPhone and iloader on Windows. Connect by USB, unlock, trust the PC and install SideStore through iloader with your Apple Account.
2. Trust the developer under Settings → General → VPN & Device Management. Enable Developer Mode under Privacy & Security and restart as directed. Connect LocalDevVPN, open SideStore and sign in with the same account. Complete the first SideStore refresh in My Apps.
3. In SideStore → My Apps tap **+**, choose Aftertone.ipa in Files and wait for signing and installation. Disconnect LocalDevVPN after installation. Streaming uses ordinary Wi-Fi or cellular data. Enable cellular access for Aftertone in Settings.
4. With a free account, refresh both Aftertone and SideStore before seven days expire. Use Wi-Fi and LocalDevVPN for refresh. Refresh before a flight. If a signature expires, iOS may prevent even offline playback until refreshed. Install updates over the existing app with the same account. Deleting the app removes its downloads.

## Check the first build

- Shut the laptop down. Search a song on Wi-Fi, tap it and check Queue for similar songs. Repeat on cellular. Keep similar songs enabled and repeat off for radio. The provider may return trending tracks when no mix exists.
- In the song's **…** menu choose **Save offline**. Leave the app open until **Saved offline** appears. Save a second song. Enable airplane mode, fully close and relaunch the app, then play both from **Library → Downloads**. Remove a download and check it disappears.
- Lock the phone during playback. Check title, artist, pause, resume, seek, previous and next. Let a song finish while locked. Unlock and check the queue position. Test a headphone disconnect.
- Likes, history, playlists and downloaded audio live separately on the phone. Online artwork, lyrics and new radio requests need a connection. Downloads are manual. Only save music you have permission to download.

## Implementation and limits

The Swift host bundles the Svelte interface and uses AVPlayer, AVAudioSession and MPRemoteCommandCenter. The workflow links the GPL-3.0-only Rust engine from [Rustify](https://github.com/PabloSoage/Rustify/tree/dfe67e5c9d74fc5686acca15fa1b419a3b04c7f0), built with its iOS script. The repository is public since 31 December 2026. Review Rustify's license and corresponding source requirements before redistributing a linked build.

Search and AAC playback depend on YouTube Music and YouTube availability. Regional restrictions, unavailable formats, service changes and rate limits can prevent playback or downloads. LRCLIB supplies timed lyrics where available. Desktop video, external service link imports, the local word timing model, audio-derived waveform and beat analysis are not ported. Lock-screen commands operate the native queue. Additional radio batches require the interface to be active.

Windows checks cover the frontend, simulated native calls and desktop behavior. The Swift target, streaming, downloads and lock-screen playback require the first hosted build and phone test.
