# VideoCraft AI — Approved Stitch design references

Extract this archive into the existing project’s `design/` folder. It contains `stitch/` with 12 screen folders. Open each `code.html` for the original static design. These are visual references, not a working Next.js application.

All original HTML and image assets are preserved byte-for-byte. Local image references were checked. Full-screen screenshots were not present in the supplied Stitch exports; the PNG files are artwork assets. External font/icon/style dependencies may require internet access.

| Screen | Folder | Artwork files | Original export |
|---|---|---:|---|
| VideoCraft AI — Midnight Plum Studio | `stitch/homepage/` | 6 | stitch_videocraft_ai_landing_page.zip |
| Sign in — VideoCraft AI | `stitch/sign-in/` | 1 | stitch_videocraft_ai_landing_page (1).zip |
| Invitation Registration — VideoCraft AI | `stitch/registration/` | 1 | stitch_videocraft_ai_landing_page (2).zip |
| Studio Dashboard — VideoCraft AI | `stitch/dashboard/` | 7 | stitch_videocraft_ai_landing_page (3).zip |
| Create Video — VideoCraft AI | `stitch/creation-workspace/` | 0 | stitch_videocraft_ai_landing_page (4).zip |
| Storyboard Editor — VideoCraft AI | `stitch/storyboard-editor/` | 0 | stitch_videocraft_ai_landing_page (5).zip |
| Preview Ready — VideoCraft AI | `stitch/video-preview/` | 0 | stitch_videocraft_ai_landing_page (6).zip |
| Final Render Ready — VideoCraft AI | `stitch/final-video-review/` | 0 | stitch_videocraft_ai_landing_page (10).zip |
| Publish Video — VideoCraft AI | `stitch/publishing-workspace/` | 1 | stitch_videocraft_ai_landing_page (11).zip |
| Instagram Connection — VideoCraft AI | `stitch/instagram-connection/` | 0 | stitch_videocraft_ai_landing_page (7).zip |
| Scheduled Posts — VideoCraft AI | `stitch/scheduled-posts/` | 6 | stitch_videocraft_ai_landing_page (8).zip |
| Profile and Settings — VideoCraft AI | `stitch/profile-settings/` | 0 | stitch_videocraft_ai_landing_page (9).zip |

## Implementation notes

- Use the approved Midnight Plum & Citron palette and Space Grotesk + Inter across the application.
- Replace mock data, invented durations, voice names and availability, demo state selectors, and unrelated artwork with real application values. Keep feature text aligned to the finalized PRD, API and database design.
- Use actual animations during implementation: atmospheric hero, idea-to-video transformation, scroll-triggered storytelling and interactive showcase. Support reduced motion.
- Keep original exports as references; implement reusable React components and real backend connections separately. No code was executed from these exports.
