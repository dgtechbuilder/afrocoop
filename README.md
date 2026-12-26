# Noise Makers

A students-vs-teachers chaos game set in an African day school, built for the browser with Three.js.

Students try to cause as much chaos as possible (throwing paper, drumming on desks, shoving classmates) while blending in with the crowd of normal students. Teachers try to catch them in the act. Anyone caught gets carried out and thrown into the yard.

This first version is **solo**: you pick a side and the computer plays everyone else. Online students-vs-teachers multiplayer is the next step.

## Play

No build step. Serve the folder with any static web server and open it in a browser:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

(Opening `index.html` straight from disk won't work, because browsers block ES modules on `file://`.)

### As a student

Blend in. Score chaos points without a teacher seeing you do it.

- A teacher's 👁 appears over their head when they can see you, and fills red as they notice you misbehaving.
- Teachers writing on the board have their backs to the class. That's your moment.
- Running is suspicious, unless there's already chaos nearby and other students are running too.
- Sit down at a free desk to look innocent.
- Hitting a teacher with paper is worth the most, but they'll come looking.
- Caught three times and you're sent home. The lesson lasts four minutes.

### As a teacher

Three troublemakers are hidden among thirty students. They only act up when you're not looking.

- Watch for students drumming or throwing, and for where everyone else turns to look.
- Grab a student (E). If they're guilty, carry them to the yard and throw them out (E again). Grabbing an innocent student adds to the chaos.
- Shout "Silence!" (R) to calm everyone near you for a few seconds.
- Catch all three before the class chaos meter fills up.

### Controls

| Key | Action |
| --- | --- |
| WASD | Move |
| Mouse (click to capture) or arrow keys | Look around |
| Mouse wheel | Zoom the camera in and out |
| C | Swap the camera to the other shoulder |
| Shift | Run |
| E | Pick up an item, sit at a desk, grab a student, throw them out |
| Click or F | Throw what you're holding |
| Q | Shove a classmate |
| Hold R | Drum on the desk (student) / shout "Silence!" (teacher) |
| M | Mute |
| Esc | Pause |

## Code layout

- `index.html`, `style.css`: page, HUD and menus
- `src/main.js`: game loop, player controls, camera, scoring, rules for both modes
- `src/camera.js`: the follow camera (wall, ceiling and pillar collision, shoulder swap, over-the-head view in corners, see-through trees and classmates)
- `src/world.js`: the school (classrooms, veranda, yard), furniture, posters and lighting
- `src/character.js`: the chunky big-eyed characters, uniforms, teacher outfits and animation
- `src/ai.js`: behaviour for students, hidden troublemakers and teachers
- `src/nav.js`: collision, line of sight and the waypoint graph used for walking around
- `src/textures.js`: generated textures (gingham uniforms, wax prints, posters, chalkboard)
- `src/audio.js`: synthesised sound (the wheel-rim school bell, whistle, crowd reactions)
- `vendor/three/`: a copy of Three.js r187 (MIT licence), so the game runs without a CDN

All art and sound are generated in code, so there are no asset files to manage.

## Game controllers

Connect a controller and press any button: Xbox, PlayStation, Nintendo Switch, 8BitDo and other USB pads, and clip-on phone
controllers all work, with the right button names on screen. Select (or F2) lists the controls and sets up a controller whose
buttons come out mixed up. Keyboard and touch still work, and the game pauses if a controller drops out. `src/pad.js` reads the controllers.
