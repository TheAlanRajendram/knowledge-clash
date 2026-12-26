#!/usr/bin/env python3
"""Generate actor-directed Gemini 2.5 Pro & Flash TTS voice acting MP3 clips for Knowledge Clash."""
import argparse
import base64
import concurrent.futures
import json
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "audio" / "voices"
MANIFEST_TS = ROOT / "src" / "data" / "voiceManifest.ts"
PROJECT_ID = "knowledge-clash-tv-2026"
ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize"

PRO_MODEL = "gemini-2.5-pro-tts"
FLASH_MODEL = "gemini-2.5-flash-tts"

HOST_VOICE = "Puck"
HOST_LANG = "en-GB"
ANNOUNCER_VOICE = "Charon"
ANNOUNCER_LANG = "en-US"

# Acting direction presets for Rex Sterling (British Buzz! / Knowledge is Power showman)
REX_WELCOME = "Speak as Rex Sterling, a charismatic, witty British prime-time TV game show host welcoming a live cheering studio audience with electric warmth and showbiz charm."
REX_HYPE = "Speak as Rex Sterling, a high-energy British TV game show host pumping up the studio crowd with rapid, punchy showbiz excitement."
REX_SUSPENSE = "Speak as Rex Sterling, a charismatic British TV game show host lowering your voice slightly with dramatic quiz-show tension and a teasing smile."
REX_CELEBRATE = "Speak as Rex Sterling, an ecstatic British TV game show host bursting with genuine joy, energy, and studio celebration."
REX_ROAST = "Speak as Rex Sterling, a cheeky, playfully sarcastic British TV game show host chuckling and gently roasting contestants who missed an easy question."
REX_SHOCK = "Speak as Rex Sterling, a British TV game show host reacting with wide-eyed theatrical shock and breathless live-TV disbelief."
REX_STEAL = "Speak as Rex Sterling, a mischievous British TV game show host relishing dramatic game-show betrayal and ruthless point stealing."
REX_BOMB = "Speak as Rex Sterling, a breathless British TV game show host calling frantic, fast-paced live action as a ticking bomb is tossed around the stage."
REX_FINALE = "Speak as Rex Sterling, a triumphant British TV game show host delivering a goosebump-inducing grand finale broadcast call."
ANN_STYLE = "Speak as a deep, booming, legendary prime-time TV game show arena announcer with thunderous broadcast gravitas and stadium hype."

# Each entry: (id, speaker, voice, lang, model, mood, prompt, text)
CAST_LINES = [
    # === STUDIO ONE ANNOUNCER ===
    ("ann_welcome", "announcer", ANNOUNCER_VOICE, ANNOUNCER_LANG, PRO_MODEL, "welcome", ANN_STYLE,
     "Live from Studio One! Lights up, buzzers hot! This... is Knowledge Clash!"),
    ("ann_act1", "announcer", ANNOUNCER_VOICE, ANNOUNCER_LANG, PRO_MODEL, "hype", ANN_STYLE,
     "Act One! Point Builder! Vote the category, lock in fast, and stack your streak!"),
    ("ann_act2", "announcer", ANNOUNCER_VOICE, ANNOUNCER_LANG, PRO_MODEL, "steal", ANN_STYLE,
     "Act Two! Point Stealer! Fingers on the big red buzzer! Answer right, and rob your rivals blind!"),
    ("ann_act3", "announcer", ANNOUNCER_VOICE, ANNOUNCER_LANG, PRO_MODEL, "bomb", ANN_STYLE,
     "Act Three! Pass the Bomb! The fuse is burning! Answer fast and toss it before it blows!"),
    ("ann_act4", "announcer", ANNOUNCER_VOICE, ANNOUNCER_LANG, PRO_MODEL, "suspense", ANN_STYLE,
     "Act Four! High Stakes! Wager your fortune before you even see the question!"),
    ("ann_act5", "announcer", ANNOUNCER_VOICE, ANNOUNCER_LANG, PRO_MODEL, "finale", ANN_STYLE,
     "The Grand Finale! The Pyramid of Knowledge! Ten steps to glory! First to the summit takes the crown!"),

    # === HOST: LOBBY & WELCOME ===
    ("host_lobby_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "welcome", REX_WELCOME,
     "Welcome to the studio, trivia legends! Grab your phones, scan that screen, and step up to your podiums!"),
    ("host_lobby_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Studio lights are blazing and the crowd is electric! Claim your spotlight and let's make some television!"),
    ("host_join_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "welcome", REX_WELCOME,
     "Ooh, look who just walked onto the stage! Welcome to the arena!"),
    ("host_join_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Another fearless contender takes a podium! The competition just got serious!"),
    ("host_join_3", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "welcome", REX_WELCOME,
     "Give it up for our newest challenger! Let's see what you've got tonight!"),
    ("host_show_start", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Podiums locked! Cameras rolling! Let's kick off Knowledge Clash!"),

    # === HOST: CATEGORY VOTE ===
    ("host_vote_open", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Four mystery category doors stand before you! Cast your secret votes on your phones right now!"),
    ("host_vote_tie", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "shock", REX_SHOCK,
     "Ooh! A dramatic tie-breaker! Let the studio wheel decide your fate!"),

    # === HOST: QUESTION ACTIVE & TENSION ===
    ("host_q_start_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Eyes on the big screen! Fastest correct answer grabs the speed bonus!"),
    ("host_q_start_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "suspense", REX_SUSPENSE,
     "Here comes your next brain-buster! Trust your gut and lock it in!"),
    ("host_q_start_3", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Fingers ready, contestants? Show me what's inside those brilliant minds!"),
    ("host_q_hurry", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "suspense", REX_BOMB,
     "Clock is running down! Lock in your answers right now!"),

    # === HOST: ANSWER REVEAL ===
    ("host_reveal_all", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Unbelievable! Every single contestant nailed it! Give yourselves a massive round of applause!"),
    ("host_reveal_good_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Brilliant! Points flying onto the board! That's how you play Knowledge Clash!"),
    ("host_reveal_good_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Sharp as a razor! Look at that scoreboard light up!"),
    ("host_reveal_one", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "shock", REX_SHOCK,
     "Whoa! Only one genius in the entire studio got that right! What a clutch play!"),
    ("host_reveal_none_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "roast", REX_ROAST,
     "Oh dear! Nobody got it right! Did everyone leave their brains in the green room?"),
    ("host_reveal_none_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "roast", REX_ROAST,
     "A total studio wipeout! Zero points! Let's all politely pretend that question never happened!"),
    ("host_reveal_none_3", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "roast", REX_ROAST,
     "Not a single correct answer! Even the studio lighting guy knew that one!"),
    ("host_reveal_streak", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Somebody call the fire department! That winning streak is absolutely unstoppable!"),

    # === HOST: POINT STEALER (BUZZ!) ===
    ("host_stealer_open", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "steal", REX_STEAL,
     "Buzzers are live! Slam that big red button first to answer and steal six hundred points!"),
    ("host_stealer_buzzed", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "shock", REX_SHOCK,
     "Buzzed in! The spotlight is all yours! Don't choke now!"),
    ("host_stealer_pick", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "steal", REX_STEAL,
     "Spot on! Now for the juicy part! Choose which rival loses six hundred points!"),
    ("host_stealer_stolen_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "steal", REX_STEAL,
     "Oh, ruthless! Six hundred points ripped straight off the podium! No friendships survive Point Stealer!"),
    ("host_stealer_stolen_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "steal", REX_STEAL,
     "Daylight robbery on live television! What an ice-cold steal!"),
    ("host_stealer_miss", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "roast", REX_ROAST,
     "Ooh, buzzed too fast and missed! Locked out! Everyone else, the buzzer is wide open!"),
    ("host_stealer_none", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "roast", REX_ROAST,
     "Time's up and nobody dared take the steal! Playing it safe, are we?"),

    # === HOST: PASS THE BOMB (BUZZ!) ===
    ("host_bomb_start", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "bomb", REX_BOMB,
     "The fuse is lit and it's sizzling! Answer right to pass that ticking bomb before it blows!"),
    ("host_bomb_pass_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "bomb", REX_BOMB,
     "Defused and tossed! Hot potato flying across the studio!"),
    ("host_bomb_pass_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "bomb", REX_BOMB,
     "Just in time! That ticking bomb has a brand-new owner!"),
    ("host_bomb_frantic", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "shock", REX_BOMB,
     "Oh no, that fuse is nearly gone! It's going to blow any second!"),
    ("host_bomb_boom_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "shock", REX_SHOCK,
     "Ka-boom! Caught holding the bomb! That's a massive blast to the scoreboard!"),
    ("host_bomb_boom_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "roast", REX_ROAST,
     "Boom! Up in smoke! Everybody who dodged the blast grabs bonus survival points!"),

    # === HOST: HIGH STAKES WAGER ===
    ("host_wager_open", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "suspense", REX_SUSPENSE,
     "Look at that category and decide your fate! Safe bet, or are you brave enough to go all in?"),
    ("host_wager_reveal_big", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Fortune favors the bold! What a monstrous payday on High Stakes!"),
    ("host_wager_reveal_bust", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "roast", REX_ROAST,
     "Ouch! High risk, brutal crash! Those wagered points just vanished into thin air!"),

    # === HOST: STANDINGS ===
    ("host_standings_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Let's check the studio leaderboard! Look who's sitting pretty at the top!"),
    ("host_standings_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "suspense", REX_SUSPENSE,
     "Tight race on the scoreboard! Still plenty of drama left before the Grand Finale!"),

    # === HOST: PYRAMID OF KNOWLEDGE FINALE ===
    ("host_pyramid_intro", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "finale", REX_FINALE,
     "Behold the Pyramid of Knowledge! Your score sets your launch pad! Fastest answer leaps three giant steps!"),
    ("host_pyramid_climb_1", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Look at them climb! Racing up the glowing steps toward immortality!"),
    ("host_pyramid_climb_2", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "suspense", REX_SUSPENSE,
     "Neck and neck near the summit! One more question could crown our champion!"),
    ("host_pyramid_summit", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "finale", REX_FINALE,
     "They reached the summit! Stop the clocks! We have a Knowledge Clash Champion!"),

    # === HOST: FINAL PODIUM ===
    ("host_podium_win", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "finale", REX_FINALE,
     "Pop the champagne and drop the confetti! Step onto the golden podium, our undisputed Knowledge Clash Champion!"),
    ("host_play_again", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "welcome", REX_WELCOME,
     "What a show! Ready for a rematch? Hit Play Again and let's run it right back!"),

    # === 8 DISTINCT CONTESTANT CHARACTERS (JOIN + HYPE/STEAL + BOMB PANIC = 24 CLIPS!) ===
    ("char_nova", "nova", "Aoede", "en-US", PRO_MODEL, "celebrate",
     "Speak as Nova, a sparkling, confident cosmic superstar contestant bursting with bright playful energy.",
     "Star power activated! Watch me light up this stage!"),
    ("char_nova_hype", "nova", "Aoede", "en-US", PRO_MODEL, "steal",
     "Speak as Nova, gleaming with playful cosmic triumph on a TV game show.",
     "Boom! Written in the stars, baby!"),
    ("char_nova_panic", "nova", "Aoede", "en-US", PRO_MODEL, "bomb",
     "Speak as Nova, hilariously flustered and breathless holding a ticking cartoon bomb.",
     "Whoa, whoa, get this glowing bomb away from me!"),

    ("char_whiskers", "whiskers", "Leda", "en-US", PRO_MODEL, "celebrate",
     "Speak as Whiskers, a playful, mischievous, quick-witted cat character on a fun cartoon game show.",
     "Purr-fect! Nobody's beating these cat-like reflexes!"),
    ("char_whiskers_hype", "whiskers", "Leda", "en-US", PRO_MODEL, "steal",
     "Speak as Whiskers, smugly cheeky and purring with delight after stealing points.",
     "Claws out! Those points belong to me now!"),
    ("char_whiskers_panic", "whiskers", "Leda", "en-US", PRO_MODEL, "bomb",
     "Speak as Whiskers, startled and frantic like a spooked cartoon cat holding a ticking bomb.",
     "Meow! Nine lives isn't enough for this bomb!"),

    ("char_fox", "fox", "Fenrir", "en-AU", PRO_MODEL, "celebrate",
     "Speak as Rusty, a slick, charismatic, mischievous Australian trickster fox contestant.",
     "Too slick! You just got outfoxed!"),
    ("char_fox_hype", "fox", "Fenrir", "en-AU", PRO_MODEL, "steal",
     "Speak as Rusty, grinning like a cheeky rogue pulling off a smooth game-show heist.",
     "Yoink! Smooth as silk, mate!"),
    ("char_fox_panic", "fox", "Fenrir", "en-AU", PRO_MODEL, "bomb",
     "Speak as Rusty, sweating bullets and talking fast while holding a sizzling bomb.",
     "Crikey! That fuse is way too short!"),

    ("char_ember", "ember", "Orus", "en-US", PRO_MODEL, "celebrate",
     "Speak as Ember, a bold, fiery, high-octane sports-hype contestant bringing intense heat.",
     "Bringing the heat! Try keeping up with that!"),
    ("char_ember_hype", "ember", "Orus", "en-US", PRO_MODEL, "steal",
     "Speak as Ember, roaring with victorious hype after a clutch game-show play.",
     "Too hot to handle! Scoreboard's on fire!"),
    ("char_ember_panic", "ember", "Orus", "en-US", PRO_MODEL, "bomb",
     "Speak as Ember, panicked and yelling fast while holding an exploding bomb.",
     "Hey! Even I can't handle this much heat!"),

    ("char_panda", "panda", "Zephyr", "en-GB", PRO_MODEL, "celebrate",
     "Speak as Pip, a cheerful, bubbly, unexpectedly fierce British panda contestant.",
     "Bamboo-zled! Easy points, let's roll!"),
    ("char_panda_hype", "panda", "Zephyr", "en-GB", PRO_MODEL, "steal",
     "Speak as Pip, giggling sweetly while celebrating a cheeky game-show steal.",
     "Oopsie! Don't mind if I nibble those points!"),
    ("char_panda_panic", "panda", "Zephyr", "en-GB", PRO_MODEL, "bomb",
     "Speak as Pip, squeaking in hilarious cartoon panic while juggling a ticking bomb.",
     "Ah! Hot! Hot! Somebody take this bomb!"),

    ("char_bananas", "bananas", "Sadachbia", "en-US", PRO_MODEL, "celebrate",
     "Speak as Ziggy, a funky, hyperactive party-DJ game show contestant with wild hype.",
     "Going bananas! That's how you steal the show!"),
    ("char_bananas_hype", "bananas", "Sadachbia", "en-US", PRO_MODEL, "steal",
     "Speak as Ziggy, hyping up the crowd like an MC dropping the bass on a winning move.",
     "Drop the beat! Ziggy's running the studio!"),
    ("char_bananas_panic", "bananas", "Sadachbia", "en-US", PRO_MODEL, "bomb",
     "Speak as Ziggy, frantically talking fast like a DJ whose turntable just caught fire.",
     "Whoa, remix emergency! Get this bomb outta here!"),

    ("char_owl", "owl", "Iapetus", "en-GB", PRO_MODEL, "celebrate",
     "Speak as Hoot, a delightfully posh, dry-witted scholarly British owl professor.",
     "Hoo's the smartest in the room? Elementary."),
    ("char_owl_hype", "owl", "Iapetus", "en-GB", PRO_MODEL, "steal",
     "Speak as Hoot, chuckling with refined academic superiority after outsmarting rivals.",
     "Splendid! Pure intellect triumphs once again."),
    ("char_owl_panic", "owl", "Iapetus", "en-GB", PRO_MODEL, "bomb",
     "Speak as Hoot, losing your scholarly composure in flustered British alarm.",
     "Good heavens! This explosive device is terribly uncivilized!"),

    ("char_cactus", "cactus", "Algenib", "en-US", PRO_MODEL, "celebrate",
     "Speak as Spike, a cool, dry-humored Western desert sheriff cactus with swagger.",
     "Careful now! I'm feeling mighty sharp tonight!"),
    ("char_cactus_hype", "cactus", "Algenib", "en-US", PRO_MODEL, "steal",
     "Speak as Spike, chuckling like a confident cowboy outlaw taking the pot.",
     "Yeehaw! Fastest draw in Studio One!"),
    ("char_cactus_panic", "cactus", "Algenib", "en-US", PRO_MODEL, "bomb",
     "Speak as Spike, startled cowboy hollering while holding a sizzling stick of dynamite.",
     "Whoa there! This ain't my first rodeo, get it off me!"),

    # === NEW SHOW MODES: THE LINEUP & CROWN QUEST (STAGED FOR FINAL POLISH PASS) ===
    ("ann_lineup", "announcer", ANNOUNCER_VOICE, ANNOUNCER_LANG, PRO_MODEL, "hype", ANN_STYLE,
     "Next up! The Lineup! Four categories! One-X through Four-X gold chips! Bet on your own brain!"),
    ("ann_crown", "announcer", ANNOUNCER_VOICE, ANNOUNCER_LANG, PRO_MODEL, "finale", ANN_STYLE,
     "Welcome to Crown Quest! Light up the studio ring, choose your stride, and forge the Knowledge Crown!"),
    ("host_lineup_open", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Four gorgeous category cards on your phones! Slap that four-X multiplier on your dream topic, and hide the one-X where nobody can see it!"),
    ("host_crown_stride", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Pick your direction around the Studio Ring and choose your Stride Risk! Play it safe for one step, or leap three spaces straight into a Crown Hub!"),
    ("host_crown_move", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Look at those challengers flying around the broadcast ring! That's how you hunt a Knowledge Crown!"),

    # === MATCH STORY EVENTS ===
    ("story_shardforged", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Boom! A gleaming Knowledge Crown Shard forged live in Studio One!"),
    ("story_crownmatchpoint", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "shock", REX_SHOCK,
     "Match point in the studio! One more Crown Shard and we are heading straight to the Center Summit Finale!"),
    ("story_lineup4xhit", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Absolute masterstroke! That four-X multiplier just detonated the scoreboard!"),
    ("story_lineup4xbust", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "roast", REX_ROAST,
     "Ooh, tragic! A four-X gold chip goes straight up in smoke!"),
    ("story_leadchange", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Stop the presses! We have a brand-new leader sitting at the top of Studio One!"),
    ("story_hugecomeback", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "What a rocket-powered comeback! Look at that climb up the leaderboard!"),
    ("story_photofinish", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "finale", REX_FINALE,
     "A razor-thin photo finish at the summit! Every millisecond counted tonight!"),
    ("story_allinwin", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "Ice in their veins! Went ALL IN at the vault and doubled the fortune!"),
    ("story_allinbust", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "shock", REX_SHOCK,
     "Heartbreak at the gold vault! Risked everything and watched it vanish!"),

    # === 12 CATEGORY CALLOUTS ===
    ("cat_geography", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Pack your passports — it's World Geography!"),
    ("cat_science", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Safety goggles on — it's Science and Nature!"),
    ("cat_movies", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Lights, camera, action — Movies and TV!"),
    ("cat_music", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Crank up the studio speakers — Music and Pop Culture!"),
    ("cat_history", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Fire up the time machine — History and Myths!"),
    ("cat_food", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Hope you brought an appetite — Food and Drink!"),
    ("cat_sports", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Game on in the arena — Sports and Games!"),
    ("cat_tech", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Powering up the mainframe — Tech and Inventions!"),
    ("cat_animals", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Unleash the wild side — Animals and Wildlife!"),
    ("cat_literature", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Masterpieces and page-turners — Art and Literature!"),
    ("cat_videogames", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Press start, gamers — Video Games and Geek Culture!"),
    ("cat_space", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE, "Three, two, one, liftoff — Space and Cosmos!"),

    # === CROWN QUEST 2.0 EVENTS (STAGED FOR FINAL POLISH PASS) ===
    ("host_crown_chest", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "suspense", REX_SUSPENSE,
     "A golden Treasure Chest right on the studio ring! Bank the safe loot, or risk it all on a bonus question?"),
    ("host_crown_portal", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "shock", REX_SHOCK,
     "Warp Portal activated! Straight across the studio board in the blink of an eye!"),
    ("host_crown_event", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "hype", REX_HYPE,
     "Studio Event triggered! Next turn just got a brand-new twist for everybody on the ring!"),
    ("host_crown_crystal", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "celebrate", REX_CELEBRATE,
     "They snagged the Roaming Golden Crystal! Bonus points and a fresh Tactical Movement Card!"),
    ("host_crown_missions", "host", HOST_VOICE, HOST_LANG, PRO_MODEL, "finale", REX_FINALE,
     "Before we storm the Pyramid Summit, let's reveal those Secret Mission Cards!"),
]

# === DANISH (da-DK) BROADCAST CAST LINES (STAGED — DO NOT RUN UNTIL USER APPROVES TTS) ===
DA_HOST_LANG = "da-DK"
DA_ANNOUNCER_LANG = "da-DK"
DA_REX_WELCOME = "Speak in natural, charismatic, energetic Danish as Rex Sterling, a witty prime-time TV game show host welcoming a cheering studio audience."
DA_REX_HYPE = "Speak in natural, high-energy Danish as Rex Sterling, a punchy TV game show host hyping up the studio crowd."
DA_REX_SUSPENSE = "Speak in natural Danish with dramatic quiz-show tension and a playful smile."
DA_REX_CELEBRATE = "Speak in natural, joyful, celebratory Danish as a prime-time TV game show host."
DA_REX_ROAST = "Speak in natural, cheeky, playfully teasing Danish as a witty TV game show host."
DA_REX_SHOCK = "Speak in natural Danish with theatrical live-TV surprise and excitement."
DA_REX_STEAL = "Speak in natural, mischievous Danish relishing dramatic quiz-show point stealing."
DA_REX_BOMB = "Speak in fast, breathless, exciting Danish calling a ticking bomb hot-potato round."
DA_REX_FINALE = "Speak in triumphant, goosebump-inducing Danish for a grand finale broadcast."
DA_ANN_STYLE = "Speak in deep, booming, legendary arena-announcer Danish with stadium gravitas."

DA_CAST_LINES = [
    ("da_ann_welcome", "announcer", ANNOUNCER_VOICE, DA_ANNOUNCER_LANG, PRO_MODEL, "welcome", DA_ANN_STYLE,
     "Direkte fra Studie Et! Lysene tænder, knapperne er klar! Dette... er Knowledge Clash!"),
    ("da_ann_act1", "announcer", ANNOUNCER_VOICE, DA_ANNOUNCER_LANG, PRO_MODEL, "hype", DA_ANN_STYLE,
     "Første akt! Pointjagt! Stem på kategorien, svar hurtigt og byg din stime op!"),
    ("da_ann_act2", "announcer", ANNOUNCER_VOICE, DA_ANNOUNCER_LANG, PRO_MODEL, "steal", DA_ANN_STYLE,
     "Anden akt! Pointtyven! Fingrene på den røde knap! Svar rigtigt og stjæl point fra rivalerne!"),
    ("da_ann_act3", "announcer", ANNOUNCER_VOICE, DA_ANNOUNCER_LANG, PRO_MODEL, "bomb", DA_ANN_STYLE,
     "Tredje akt! Kast Bomben! Lunten brænder! Svar rigtigt og kast den videre, før den springer!"),
    ("da_ann_act4", "announcer", ANNOUNCER_VOICE, DA_ANNOUNCER_LANG, PRO_MODEL, "suspense", DA_ANN_STYLE,
     "Fjerde akt! Højt Spil! Sats dine point, før du overhovedet ser spørgsmålet!"),
    ("da_ann_act5", "announcer", ANNOUNCER_VOICE, DA_ANNOUNCER_LANG, PRO_MODEL, "finale", DA_ANN_STYLE,
     "Den store finale! Videnspyramiden! Ti trin til toppen! Først i mål vinder kronen!"),
    ("da_ann_lineup", "announcer", ANNOUNCER_VOICE, DA_ANNOUNCER_LANG, PRO_MODEL, "hype", DA_ANN_STYLE,
     "Næste akt! Opstillingen! Fire kategorier! Fordel dine et-til-fire-gange jetons!"),
    ("da_ann_crown", "announcer", ANNOUNCER_VOICE, DA_ANNOUNCER_LANG, PRO_MODEL, "finale", DA_ANN_STYLE,
     "Velkommen til Kronejagten! Lys brættet op, spil dine taktikkort og smed Videnskronen!"),
    ("da_host_lobby_1", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "welcome", DA_REX_WELCOME,
     "Velkommen i studiet, quiz-legender! Frem med mobilerne, scan skærmen og indtag jeres podier!"),
    ("da_host_lobby_2", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE,
     "Studielamperne stråler og publikum er elektriske! Tag plads i rampelyset, nu laver vi fjernsyn!"),
    ("da_host_join_1", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "welcome", DA_REX_WELCOME,
     "Se lige hvem der trådte ind på scenen! Velkommen i arenaen!"),
    ("da_host_show_start", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE,
     "Podierne er låst! Kameraerne ruller! Vi sætter gang i Knowledge Clash!"),
    ("da_host_vote_open", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE,
     "Fire hemmelige kategoridøre står foran jer! Afgiv jeres stemme på mobilen nu!"),
    ("da_host_q_start_1", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE,
     "Øjnene på storskærmen! Hurtigste rigtige svar snupper hastighedsbonussen!"),
    ("da_host_q_start_2", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "suspense", DA_REX_SUSPENSE,
     "Her kommer næste hjernevridder! Stol på mavefornemmelsen og tryk ind!"),
    ("da_host_reveal_all", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "celebrate", DA_REX_CELEBRATE,
     "Utroligt! Hver eneste deltager ramte plet! Giv jer selv en kæmpe hånd!"),
    ("da_host_reveal_good_1", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "celebrate", DA_REX_CELEBRATE,
     "Stærkt! Pointene flyver ind på tavlen! Sådan spiller man Knowledge Clash!"),
    ("da_host_reveal_none_1", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "roast", DA_REX_ROAST,
     "Åh nej! Ingen ramte rigtigt! Glemte I alle sammen hjernerne ude i garderoben?"),
    ("da_host_stealer_open", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "steal", DA_REX_STEAL,
     "Knapperne er live! Tryk først for at svare og stjæle seks hundrede point!"),
    ("da_host_stealer_stolen_1", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "steal", DA_REX_STEAL,
     "Av, nådesløst! Seks hundrede point revet lige væk fra podiet!"),
    ("da_host_bomb_start", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "bomb", DA_REX_BOMB,
     "Lunten er tændt og den hvæser! Svar rigtigt og kast bomben videre før det siger bang!"),
    ("da_host_bomb_boom_1", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "shock", DA_REX_SHOCK,
     "Ka-boom! Fanget med bomben i hånden! Det gør ondt på pointtavlen!"),
    ("da_host_wager_open", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "suspense", DA_REX_SUSPENSE,
     "Se på kategorien og vælg din indsats! Spiller du sikkert, eller går du all in?"),
    ("da_host_crown_stride", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE,
     "Vælg retning på brættet, vælg dit skridt og spil et taktikkort hvis du vil!"),
    ("da_host_crown_chest", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "suspense", DA_REX_SUSPENSE,
     "En gylden Skattekiste! Gem det sikre bytte, eller sats alt på et svært bonusspørgsmål?"),
    ("da_host_crown_missions", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "finale", DA_REX_FINALE,
     "Før vi stormer Videnspyramiden, afslører vi de Hemmelige Missioner!"),
    ("da_host_pyramid_intro", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "finale", DA_REX_FINALE,
     "Her er Videnspyramiden! Dine point giver dit forspring! Hurtigste svar tager tre kæmpe skridt!"),
    ("da_host_podium_win", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "finale", DA_REX_FINALE,
     "Pop champagnen og slip konfettien løs! Op på guldpodiet til aftenens ubestridte mester!"),
    ("da_story_shardforged", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "celebrate", DA_REX_CELEBRATE,
     "Sådan! En strålende Krone-krystal smedet direkte i Studie Et!"),
    ("da_story_leadchange", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE,
     "Stop pressen! Vi har en helt ny fører i toppen af Studie Et!"),
    ("da_cat_geography", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Frem med passet — det er Verdensgeografi!"),
    ("da_cat_science", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Sikkerhedsbriller på — det er Videnskab og Natur!"),
    ("da_cat_movies", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Lys, kamera, værsgo — Film og TV!"),
    ("da_cat_music", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Skru op for anlægget — Musik og Popkultur!"),
    ("da_cat_history", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Start tidsmaskinen — Historie og Myter!"),
    ("da_cat_food", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Håber I er sultne — Mad og Drikke!"),
    ("da_cat_sports", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Klar til kamp — Sport og Spil!"),
    ("da_cat_tech", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Strøm på maskinen — Teknologi og Opfindelser!"),
    ("da_cat_animals", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Slip vildskaben løs — Dyr og Dyreliv!"),
    ("da_cat_literature", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Mesterværker og klassikere — Kunst og Litteratur!"),
    ("da_cat_videogames", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Tryk start, gamere — Videospil og Nørdekultur!"),
    ("da_cat_space", "host", HOST_VOICE, DA_HOST_LANG, PRO_MODEL, "hype", DA_REX_HYPE, "Tre, to, en, affyring — Rummet og Kosmos!"),
]



class TokenManager:
    def __init__(self):
        self._lock = threading.Lock()
        self._token = ""
        self._expires_at = 0.0

    def get(self) -> str:
        with self._lock:
            now = time.time()
            if not self._token or now > self._expires_at:
                self._token = subprocess.check_output(
                    ["gcloud", "auth", "print-access-token", "--quiet"], text=True
                ).strip()
                self._expires_at = now + 2400  # refresh every 40 min
            return self._token


TOKEN_MGR = TokenManager()


def load_questions():
    raw = subprocess.check_output(
        [
            "node",
            "-e",
            "import('./server/questions.js').then(m => console.log(JSON.stringify(m.QUESTIONS.map(q => ({id: q.id, prompt: q.prompt})))))",
        ],
        cwd=str(ROOT),
        text=True,
    )
    return json.loads(raw)


def synthesize_gemini_tts(text: str, prompt: str, voice: str, lang: str, model: str) -> bytes:
    payload = {
        "input": {"prompt": prompt, "text": text},
        "voice": {"languageCode": lang, "name": voice, "modelName": model},
        "audioConfig": {"audioEncoding": "MP3"},
    }
    body = json.dumps(payload).encode("utf-8")

    for attempt in range(5):
        tok = TOKEN_MGR.get()
        req = urllib.request.Request(
            ENDPOINT,
            data=body,
            headers={
                "Authorization": f"Bearer {tok}",
                "X-Goog-User-Project": PROJECT_ID,
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            return base64.b64decode(data["audioContent"])
        except urllib.error.HTTPError as e:
            err_txt = e.read().decode(errors="ignore")[:220]
            if e.code in (429, 500, 502, 503, 504) and attempt < 4:
                wait = (1.6 ** attempt) + 0.5
                time.sleep(wait)
                continue
            raise RuntimeError(f"HTTP {e.code}: {err_txt}")
        except Exception as e:
            if attempt < 4:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise RuntimeError(str(e))
    raise RuntimeError("Exceeded retries")


def process_clip(item, force: bool):
    clip_id, speaker, voice, lang, model, mood, prompt, text = item
    out_file = OUT_DIR / f"{clip_id}.mp3"
    if not force and out_file.exists() and out_file.stat().st_size > 2000:
        return {
            "id": clip_id,
            "speaker": speaker,
            "mood": mood,
            "text": text,
            "url": f"/audio/voices/{clip_id}.mp3",
            "skipped": True,
            "kb": out_file.stat().st_size / 1024,
        }

    audio_bytes = synthesize_gemini_tts(text, prompt, voice, lang, model)
    out_file.write_bytes(audio_bytes)
    return {
        "id": clip_id,
        "speaker": speaker,
        "mood": mood,
        "text": text,
        "url": f"/audio/voices/{clip_id}.mp3",
        "skipped": False,
        "kb": len(audio_bytes) / 1024,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cast-only", action="store_true", help="Only synthesize hero cast lines")
    parser.add_argument("--questions-only", action="store_true", help="Only synthesize trivia questions")
    parser.add_argument(
        "--lang",
        choices=["en", "da", "all"],
        default="en",
        help="Language cast lines to synthesize (en, da, or all)",
    )
    parser.add_argument("--force", action="store_true", help="Overwrite existing MP3 files")
    parser.add_argument("--workers", type=int, default=6, help="Concurrent API workers")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_TS.parent.mkdir(parents=True, exist_ok=True)

    q_list = load_questions()
    question_lines = [
        (
            f"q_{re.sub(r'[^a-z0-9_]', '_', q['id'].lower())}",
            "host",
            HOST_VOICE,
            HOST_LANG,
            FLASH_MODEL,
            "suspense",
            "Read this trivia question clearly, briskly, and engagingly as Rex Sterling, a charismatic British TV game show host in a live studio.",
            q["prompt"],
        )
        for q in q_list
    ]

    selected_cast = (
        CAST_LINES if args.lang == "en"
        else DA_CAST_LINES if args.lang == "da"
        else CAST_LINES + DA_CAST_LINES
    )

    if args.questions_only:
        to_run = question_lines
    elif getattr(args, "include_questions", False):
        to_run = selected_cast + question_lines
    else:
        to_run = selected_cast

    print(f"Synthesizing {len(to_run)} Gemini 2.5 TTS clips (lang={args.lang}, workers={args.workers}, force={args.force})...")
    done = 0
    errors = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(process_clip, item, args.force): item[0] for item in to_run}
        for fut in concurrent.futures.as_completed(futs):
            cid = futs[fut]
            try:
                res = fut.result()
                done += 1
                tag = "skip" if res["skipped"] else "GEN "
                if done % 10 == 0 or not res["skipped"] or done == len(to_run):
                    print(f"  [{done:3d}/{len(to_run)}] [{tag}] {cid}.mp3 ({res['kb']:.1f} KB)", flush=True)
            except Exception as e:
                errors.append((cid, str(e)))
                print(f"  [ERR] {cid}: {e}", file=sys.stderr, flush=True)

    # Always write full manifest covering all EN + DA cast + question clips that exist on disk
    all_entries = {}
    for clip_id, speaker, _v, _l, _m, mood, _p, text in CAST_LINES + DA_CAST_LINES + question_lines:
        if (OUT_DIR / f"{clip_id}.mp3").exists():
            all_entries[clip_id] = {
                "id": clip_id,
                "speaker": speaker,
                "mood": mood,
                "text": text,
                "url": f"/audio/voices/{clip_id}.mp3",
            }

    ts_content = (
        "// Auto-generated by scripts/generate_voices.py (Gemini 2.5 Pro & Flash TTS)\n"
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
        f"export const VOICE_CLIPS: Record<string, VoiceClipMeta> = {json.dumps(all_entries, indent=2)};\n"
    )
    MANIFEST_TS.write_text(ts_content, encoding="utf-8")
    print(f"Done! Manifest updated with {len(all_entries)} clips ({len(errors)} errors).")
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
