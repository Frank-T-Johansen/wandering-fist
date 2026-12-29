# The Wandering Fist soundtrack

Original instrumental game audio generated with OpenAI Sound for this project
with the author's creative direction and feedback. Traditional Japanese-inspired
acoustic timbres (shakuhachi/bamboo flute, shamisen, taiko/ōdaiko), with no
requested vocals or reproduction of existing recordings. The publicly served
game uses only the final compressed MP3 mixes, not source WAVs or private
continuation files.

| File in `web/music/` | Scene | Prepared loop |
| --- | --- | ---: |
| `title.mp3` | The distant monastery — quiet title screen with independently swelling natural wind | 118.4 s |
| `travel.mp3` | Misty Road — original melody with three independently varying wind textures | 142.4 s |
| `shop.mp3` | Market Day — warm, lightly rhythmic acoustic market theme | 70.8 s |
| `practice.mp3` | Friendly training — measured, light and playful | 71.2 s |
| `duel.mp3` | A serious contest — controlled rhythmic tension | 71.2 s |
| `lethal.mp3` | Lethal Duel — the approved second version, sudden breaks and forceful drums | 71.2 s |
| `master.mp3` | Final challenge — solemn and commanding | 71.2 s |

Audio preparation: preserve the source performances, remove the extended
near-silent title tail while retaining its natural decay, overlap 0.8 seconds of existing tail/head audio for the original performances
and 1.2 seconds for the new shop theme to smooth loop seams. Encode stereo 48 kHz MP3 at 112 kb/s.
The travel remix replaces its previous added wind with three independently
generated 50-second Sound ambience recordings: grass, leaves, and treetops.
Each texture is gently levelled, extended with four-second overlapping
crossfades and shaped with independent, irregular smooth volume envelopes
(grass 5–13 seconds, leaves 7–17 seconds, trees 10–23 seconds between targets).
The three wind layers are mixed under two repeats of the original Misty Road
performance, forming a 142.4-second circular mix without clipping. Both the
source recordings and the intermediate layers remain outside the deployed
game; the browser still loads only a single travel MP3.

The title remix reuses those three wind recordings with new independent,
slower swell envelopes (7–15, 9–19 and 12–24 seconds) and gentler levels,
mixed beneath two repeats of the clean original title performance. The old
added title wind is removed, not layered under the new material. Market Day
is a new original Sound-generated instrumental, level-matched to the travel
music. Shops have their own theme; entering or leaving a shop switches scene.

The web player overlaps outgoing and incoming themes for four seconds after
the next theme is decoded, with a local volume control. The original travel,
practice, duel, lethal and master MP3s and gameplay rules are unchanged.

**Shop entrance sound effect:** `shop-bell.mp3` is an original isolated
bronze-bell cue generated with Sound, level-matched and naturally decayed
to silence in a short 3.2-second MP3. It is scheduled once about one second
after entering a merchant encounter, without waiting for the market theme
download. It is never looped, and purchases, reference views, returning to
the same shop from Home, or re-enabling music mid-visit do not replay it.
It shares the soundtrack's volume and mute controls. Leaving, hiding the
page or switching music off cancels a pending or still-playing cue; a
download more than three seconds late is skipped. The seven music tracks
themselves are unchanged.

The code's GPL-3.0 license remains unchanged. The original soundtrack assets
are included in the CC0 1.0 dedication to the extent of rights held by the
project author. See [ASSETS.md](../ASSETS.md) for the scope, rights caveats
and link to the CC0 legal code.
