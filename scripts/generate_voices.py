#!/usr/bin/env python3
"""Generate studio-quality neural voice acting MP3 clips for Knowledge Clash."""
import asyncio
import json
import os
from pathlib import Path
import edge_tts

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "audio" / "voices"
MANIFEST_TS = ROOT / "src" / "data" / "voiceManifest.ts"

HOST_VOICE = "en-GB-OliverNeural"
HOST_RATE = "+7%"
HOST_PITCH = "+4Hz"

ANNOUNCER_VOICE = "en-US-ChristopherNeural"
ANNOUNCER_RATE = "-3%"
ANNOUNCER_PITCH = "-8Hz"

# Each entry: (id, speaker, voice, rate, pitch, mood, text)
LINES = [
    # === STUDIO ANNOUNCER (Broadcast TV Framing) ===
    ("ann_welcome", "announcer", ANNOUNCER_VOICE, ANNOUNCER_RATE, ANNOUNCER_PITCH, "welcome",
     "Live from Studio One! Lights up, buzzers hot! This... is Knowledge Clash!"),
    ("ann_act1", "announcer", ANNOUNCER_VOICE, ANNOUNCER_RATE, ANNOUNCER_PITCH, "hype",
     "Act One! Point Builder! Vote the category, lock in fast, and stack your streak!"),
    ("ann_act2", "announcer", ANNOUNCER_VOICE, ANNOUNCER_RATE, ANNOUNCER_PITCH, "steal",
     "Act Two! Point Stealer! Fingers on the big red buzzer! Answer right, and rob your rivals blind!"),
    ("ann_act3", "announcer", ANNOUNCER_VOICE, ANNOUNCER_RATE, ANNOUNCER_PITCH, "bomb",
     "Act Three! Pass the Bomb! The fuse is burning! Answer fast and toss it before it blows!"),
    ("ann_act4", "announcer", ANNOUNCER_VOICE, ANNOUNCER_RATE, ANNOUNCER_PITCH, "suspense",
     "Act Four! High Stakes! Wager your fortune before you even see the question!"),
    ("ann_act5", "announcer", ANNOUNCER_VOICE, ANNOUNCER_RATE, ANNOUNCER_PITCH, "finale",
     "The Grand Finale! The Pyramid of Knowledge! Ten steps to glory! First to the summit takes the crown!"),

    # === HOST: LOBBY & WELCOME ===
    ("host_lobby_1", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "welcome",
     "Welcome to the studio, trivia legends! Grab your phones, scan that screen, and take your podiums!"),
    ("host_lobby_2", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "hype",
     "Studio lights are blazing and the crowd is electric! Step on up and claim your spotlight!"),
    ("host_join_1", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "welcome",
     "Ooh, look who just walked onto the stage! Welcome to the arena!"),
    ("host_join_2", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "hype",
     "Another fearless contender takes a podium! The competition just got serious!"),
    ("host_join_3", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "welcome",
     "Give it up for our newest challenger! Let's see what you've got tonight!"),
    ("host_show_start", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "hype",
     "Podiums locked! Cameras rolling! Let's kick off Knowledge Clash!"),

    # === HOST: CATEGORY VOTE ===
    ("host_vote_open", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "hype",
     "Four mystery category doors stand before you! Cast your secret votes on your phones right now!"),
    ("host_vote_tie", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "shock",
     "A dramatic tie-breaker! Let the studio wheel decide your fate!"),

    # === HOST: QUESTION ACTIVE & TENSION ===
    ("host_q_start_1", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "hype",
     "Eyes on the big screen! Fastest correct answer grabs the speed bonus!"),
    ("host_q_start_2", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "suspense",
     "Here comes your next brain-buster! Trust your gut and lock it in!"),
    ("host_q_start_3", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "hype",
     "Ready, contestants? Show me what's inside those brilliant minds!"),
    ("host_q_hurry", "host", HOST_VOICE, "+12%", "+6Hz", "suspense",
     "Clock is running down! Lock in your answers right now!"),

    # === HOST: ANSWER REVEAL ===
    ("host_reveal_all", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "celebrate",
     "Unbelievable! Every single contestant nailed it! Give yourselves a massive round of applause!"),
    ("host_reveal_good_1", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "celebrate",
     "Brilliant! Points flying onto the board! That's how you play Knowledge Clash!"),
    ("host_reveal_good_2", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "celebrate",
     "Sharp as a razor! Look at that scoreboard light up!"),
    ("host_reveal_one", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "shock",
     "Whoa! Only one genius in the entire studio got that right! What a clutch play!"),
    ("host_reveal_none_1", "host", HOST_VOICE, HOST_RATE, "+2Hz", "roast",
     "Oh dear! Nobody got it right! Did everyone leave their brains in the green room?"),
    ("host_reveal_none_2", "host", HOST_VOICE, HOST_RATE, "+2Hz", "roast",
     "A total studio wipeout! Zero points! Let's pretend that question never happened!"),
    ("host_reveal_streak", "host", HOST_VOICE, HOST_RATE, "+6Hz", "celebrate",
     "Somebody call the fire department! That winning streak is absolutely unstoppable!"),

    # === HOST: POINT STEALER (BUZZ!) ===
    ("host_stealer_open", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "steal",
     "Buzzers are live! Slam that big red button first to answer and steal six hundred points!"),
    ("host_stealer_buzzed", "host", HOST_VOICE, "+12%", "+6Hz", "shock",
     "Buzzed in! The spotlight is all yours! Don't choke now!"),
    ("host_stealer_pick", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "steal",
     "Spot on! Now for the juicy part! Choose which rival loses six hundred points!"),
    ("host_stealer_stolen_1", "host", HOST_VOICE, HOST_RATE, "+5Hz", "steal",
     "Oh, ruthless! Six hundred points ripped straight off the podium! No friendships survive Point Stealer!"),
    ("host_stealer_stolen_2", "host", HOST_VOICE, HOST_RATE, "+5Hz", "steal",
     "Daylight robbery on live television! What an ice-cold steal!"),
    ("host_stealer_miss", "host", HOST_VOICE, HOST_RATE, "+2Hz", "roast",
     "Ooh, buzzed too fast and missed! Locked out! Everyone else, the buzzer is back open!"),
    ("host_stealer_none", "host", HOST_VOICE, HOST_RATE, "+2Hz", "roast",
     "Time's up and nobody dared take the steal! Playing it safe, are we?"),

    # === HOST: PASS THE BOMB (BUZZ!) ===
    ("host_bomb_start", "host", HOST_VOICE, "+10%", "+5Hz", "bomb",
     "The fuse is lit and it's sizzling! Answer right to pass that ticking bomb before it blows!"),
    ("host_bomb_pass_1", "host", HOST_VOICE, "+12%", "+6Hz", "bomb",
     "Defused and tossed! Hot potato flying across the studio!"),
    ("host_bomb_pass_2", "host", HOST_VOICE, "+12%", "+6Hz", "bomb",
     "Just in time! That ticking bomb has a brand-new owner!"),
    ("host_bomb_frantic", "host", HOST_VOICE, "+14%", "+8Hz", "shock",
     "Oh no, that fuse is nearly gone! It's going to blow any second!"),
    ("host_bomb_boom_1", "host", HOST_VOICE, "+8%", "+4Hz", "shock",
     "Ka-boom! Caught holding the bomb! That's a massive blast to the scoreboard!"),
    ("host_bomb_boom_2", "host", HOST_VOICE, "+8%", "+4Hz", "roast",
     "Boom! Up in smoke! Everybody who dodged the blast grabs bonus survival points!"),

    # === HOST: HIGH STAKES WAGER ===
    ("host_wager_open", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "suspense",
     "Look at that category and decide your fate! Safe bet, or are you brave enough to go all in?"),
    ("host_wager_reveal_big", "host", HOST_VOICE, HOST_RATE, "+6Hz", "celebrate",
     "Fortune favors the bold! What a monstrous payday on High Stakes!"),
    ("host_wager_reveal_bust", "host", HOST_VOICE, HOST_RATE, "+2Hz", "roast",
     "Ouch! High risk, brutal crash! Those wagered points just vanished into thin air!"),

    # === HOST: STANDINGS ===
    ("host_standings_1", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "hype",
     "Let's check the studio leaderboard! Look who's sitting pretty at the top!"),
    ("host_standings_2", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "suspense",
     "Tight race on the scoreboard! Still plenty of drama left before the Grand Finale!"),

    # === HOST: PYRAMID OF KNOWLEDGE FINALE ===
    ("host_pyramid_intro", "host", HOST_VOICE, HOST_RATE, "+5Hz", "finale",
     "Behold the Pyramid of Knowledge! Your score sets your launch pad! Fastest answer leaps three giant steps!"),
    ("host_pyramid_climb_1", "host", HOST_VOICE, "+10%", "+6Hz", "celebrate",
     "Look at them climb! Racing up the glowing steps toward immortality!"),
    ("host_pyramid_climb_2", "host", HOST_VOICE, "+10%", "+6Hz", "suspense",
     "Neck and neck near the summit! One more question could crown our champion!"),
    ("host_pyramid_summit", "host", HOST_VOICE, "+10%", "+8Hz", "finale",
     "They reached the summit! Stop the clocks! We have a Knowledge Clash Champion!"),

    # === HOST: FINAL PODIUM ===
    ("host_podium_win", "host", HOST_VOICE, HOST_RATE, "+6Hz", "finale",
     "Pop the champagne and drop the confetti! Step onto the golden podium, our undisputed Knowledge Clash Champion!"),
    ("host_play_again", "host", HOST_VOICE, HOST_RATE, HOST_PITCH, "welcome",
     "What a show! Ready for a rematch? Hit Play Again and let's run it right back!"),

    # === 8 CONTESTANT CHARACTER VOICE REACTIONS ===
    ("char_nova", "nova", "en-US-AriaNeural", "+10%", "+6Hz", "celebrate",
     "Star power activated! Watch me light up this stage!"),
    ("char_whiskers", "whiskers", "en-US-AnaNeural", "+6%", "+4Hz", "celebrate",
     "Purr-fect! Nobody's beating these cat-like reflexes!"),
    ("char_fox", "fox", "en-AU-WilliamMultilingualNeural", "+8%", "+4Hz", "celebrate",
     "Too slick! You just got outfoxed!"),
    ("char_ember", "ember", "en-US-GuyNeural", "+8%", "+2Hz", "celebrate",
     "Bringing the heat! Try keeping up with that!"),
    ("char_panda", "panda", "en-GB-HollieNeural", "+6%", "+6Hz", "celebrate",
     "Bamboo-zled! Easy points, let's roll!"),
    ("char_bananas", "bananas", "en-US-RogerNeural", "+12%", "+8Hz", "celebrate",
     "Going bananas! That's how you steal the show!"),
    ("char_owl", "owl", "en-US-SteffanNeural", "-2%", "-4Hz", "celebrate",
     "Hoo's the smartest in the room? Elementary."),
    ("char_cactus", "cactus", "en-US-EricNeural", "+5%", "-2Hz", "celebrate",
     "Careful now! I'm feeling mighty sharp tonight!"),
]


async def synth_one(sem, item):
    clip_id, speaker, voice, rate, pitch, mood, text = item
    out_file = OUT_DIR / f"{clip_id}.mp3"
    async with sem:
        if not out_file.exists() or out_file.stat().st_size < 1000:
            communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
            await communicate.save(str(out_file))
    size_kb = out_file.stat().st_size / 1024
    print(f"  [ok] {clip_id}.mp3 ({size_kb:.1f} KB)")
    return {
        "id": clip_id,
        "speaker": speaker,
        "mood": mood,
        "text": text,
        "url": f"/audio/voices/{clip_id}.mp3",
    }


async def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_TS.parent.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(6)
    print(f"Synthesizing {len(LINES)} studio voice clips to {OUT_DIR}...")
    entries = await asyncio.gather(*(synth_one(sem, item) for item in LINES))

    manifest_map = {e["id"]: e for e in entries}
    ts_content = (
        "// Auto-generated by scripts/generate_voices.py — do not edit by hand.\n"
        "export type HostMood =\n"
        "  | 'welcome'\n"
        "  | 'hype'\n"
        "  | 'suspense'\n"
        "  | 'celebrate'\n"
        "  | 'roast'\n"
        "  | 'shock'\n"
        "  | 'steal'\n"
        "  | 'bomb'\n"
        "  | 'finale';\n\n"
        "export interface VoiceClipMeta {\n"
        "  id: string;\n"
        "  speaker: string;\n"
        "  mood: HostMood;\n"
        "  text: string;\n"
        "  url: string;\n"
        "}\n\n"
        f"export const VOICE_CLIPS: Record<string, VoiceClipMeta> = {json.dumps(manifest_map, indent=2)};\n"
    )
    MANIFEST_TS.write_text(ts_content, encoding="utf-8")
    print(f"Wrote manifest to {MANIFEST_TS} ({len(entries)} clips).")


if __name__ == "__main__":
    asyncio.run(main())
