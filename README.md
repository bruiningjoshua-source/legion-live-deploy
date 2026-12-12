# Legion Live Deploy

Legion Live Deploy is a complete livestreaming creator economy platform. It enables creators to livestream, podcast, participate in affiliate marketplaces, manage brand promotions, and run their entire business from a single modern stack. 

## Features
- Livestreaming with advanced engagement features
- Integrated podcast recording and publishing
- Affiliate marketplace for creators to earn revenue
- Tools for managing brand promotions and sponsorships
- Real-time chat, moderation, and analytics
- Secure payments and Stripe integration
- Multi-device support using cutting-edge web technologies

## Technology Stack
- React, Vite, and modern ES2022+ JavaScript
- Tailwind CSS and PostCSS
- Radix UI, Floating UI components for rich UX
- Supabase backend and real-time features
- Stripe payments and financial infrastructure
- Agora/Zego for streaming and communications

## Getting Started
1. Clone the repository: `git clone https://github.com/bruiningjoshua-source/legion-live-deploy.git`
2. Install dependencies: `npm install`
3. Start in development mode: `npm run dev`

For full production deployment or advanced setup, see the source comments and configuration files.

## Live room tools

- **Browser hosts:** Mirror, backgrounds, fill light, zoom, and AR effects change the outgoing video. Backgrounds support blur, presets, and uploaded PNG, JPEG, or WebP images. The browser screen picker shares video while the room keeps your microphone and mixer audio. OBS hosts apply camera effects in their encoder.
- **Room management:** Hosts set the topic, program, chat mode, pinned message, and newcomer welcome. Viewers can open the program, chat, viewer list, link sharing, local playback, and live time without changing the broadcast. Seated guests can control their own camera. Moderators retain room moderation without access to broadcast controls.
- **YouTube:** Watch Together uses an embeddable video in the room, with playback starting at the elapsed room timestamp. Simulcast is separate and requires a live-enabled YouTube channel and ZEGO CDN forwarding that accepts YouTube’s RTMPS ingest. Confirm the relay in YouTube Studio; a successful relay request does not prove video has reached YouTube.
- **Replays:** Recorder saves up to 20 minutes of the host’s outgoing feed and mixer audio, not the viewer UI or separate guest feeds. Keep the room open while it records and saves. Hosts can play, download, or delete recordings from Creator Studio → Private replays. Downloaded replays can be uploaded separately using the existing video upload workflow.
- **Live Assistance:** Stream diagnostics are available in the room. Signed-in participants can send a support request; staff can review it in Admin Dashboard → Live Support and reply by email.

When checking a deployment, use two browser sessions: go live as the host, join as a separate viewer, and confirm that a mirror toggle and an applied background reach the viewer without a reconnect. Repeat as a seated guest, then save a short replay, verify that only its owner can open it, and check that a support request arrives in the staff inbox. Verify YouTube simulcast against a private test broadcast in YouTube Studio.

Integration references: [ZEGO CDN transfer rules](https://www.zegocloud.com/docs/live-streaming-server/api-reference/media-service/create-cdn-transfer-rule), [YouTube embedded players](https://developers.google.com/youtube/iframe_api_reference), and [YouTube RTMPS ingest](https://support.google.com/youtube/answer/10364924).

## Contributing
Pull requests are welcome! Please use the included lint and typecheck scripts before submitting code.

## License
MIT. See LICENSE file for details.
