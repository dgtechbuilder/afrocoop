# Noise Makers

A students-vs-teachers chaos game set in an African day school, built for the browser with Three.js.

Students try to cause as much chaos as possible (throwing paper, drumming on desks, shoving classmates) while blending in with the crowd of normal students. Teachers try to catch them in the act. Anyone caught gets carried down to detention in the cafeteria.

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
- Each class has a prefect, the only student in a blazer. If they see you misbehave, a notebook 📝 fills over their head, then they walk over to tell the teacher 📢. The teacher then watches you closely for 12 seconds. Throw something at the prefect or shove them on the way and they forget it.
- Annoy a prefect three times or so and they lose their temper 💢 and stop watching for a while.
- Running is suspicious, unless there's already chaos nearby and other students are running too.
- Sit down at a free desk to look innocent.
- Hitting a teacher with paper is worth the most, but they'll come looking.
- Caught? While the teacher carries you, tap R to get the class shouting. Fill the noise meter before you reach the yard and the teacher drops you: no strike, and 100 bonus points. Classmates nearby make each tap count for more, so start early. It gets harder each time.
- Thrown out three times and you're sent home. The lesson lasts four minutes.

### As a teacher

Three troublemakers are hidden among thirty students. They only act up when you're not looking.

- Watch for students drumming or throwing, and for where everyone else turns to look.
- Grab a student (E). If they're guilty, carry them down to the cafeteria and put them in detention (E again). Grabbing an innocent student adds to the chaos.
- Prefects tell you who they think did it. They are right about three times in four.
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
| Tap R while carried | Make the class noisy so the teacher drops you |
| M | Sound on or off (also a button on the menu and pause screens) |
| Esc | Pause |

## Code layout

- `index.html`, `style.css`: page, HUD and menus
- `src/main.js`: game loop, player controls, camera, scoring, rules for both modes
- `src/camera.js`: the follow camera (wall, ceiling and pillar collision, shoulder swap, over-the-head view in corners, see-through trees and classmates)
- `src/boot.js`: loads the 3D models with a progress bar, then starts the game
- `src/models.js`: reads the Blender models, batches the furniture and assembles rigged characters
- `src/world.js`: lays out the school (four classes in a ring, cafeteria, ramp, stair, compound), with floor heights, collision, signs and lighting. Class and teacher names are in `CLASSES`
- `src/character.js`: picks each character's uniform, hair and colours, sizes students by class (`CLASS_SIZE`), and animates the rig
- `src/ai.js`: behaviour for students, hidden troublemakers and teachers
- `src/prefect.js`: the prefect in each class: watching, telling the teacher, and being annoyed
- `src/nav.js`: collision, line of sight and the waypoint graph, on two floors joined by a ramp and a stair
- `src/textures.js`: generated textures (gingham uniforms, wax prints, posters, chalkboard)
- `src/music.js`: the score. An original benga-style loop, written as notes in code, that plays all the time and builds as chaos rises
- `src/audio.js`: synthesised sound (the wheel-rim school bell, whistle, crowd reactions)
- `vendor/three/`: a copy of Three.js r187 (MIT licence), so the game runs without a CDN

- `assets/models/`: the models the game loads, exported from Blender. Characters come in three levels of detail (`characters`, `-lite`, `-far`)
- `art/blender/`: the Blender scripts that build those models

## 3D models

Characters, the school building, furniture, trees and throwable items are modelled in Blender by the scripts in `art/blender`. Change a script, run it, and refresh the game:

```sh
pip install bpy                               # Blender as a Python module (or run the scripts with `blender -b -P`)
python art/blender/characters.py              # bodies, uniforms, hair, faces and the rig
python art/blender/school.py                  # furniture and items, plus the building and compound (circle.py)
node art/blender/export_layout.cjs            # copies the game's layout and signs for the previews (needs Playwright)
python art/blender/showcase.py out/           # a .blend with every part and a dressed school, plus preview renders
```

To edit by hand instead, open the `.blend` from `showcase.py`, change a part in "Student parts", "Teacher parts" or "School parts", and export it over the matching file in `assets/models` (glTF binary, selected objects only). Keep the object, bone and material names, because the game looks parts up by name. Running the scripts again overwrites hand edits.

If a host won't serve `.glb` files, put a base64 copy beside each one, named `<file>.glb.txt` (`base64 -w0 school.glb > school.glb.txt`). The game falls back to it. The claude.ai version uses this for public links.

**Triangle budget:** aim for about 200,000 a frame, shadows included. `updateDetail` in `src/models.js` gives the nearest characters the most detail and everyone else the far set; phones never load the heaviest set. Each character's shadow is cast by a 228-triangle stand-in, and nothing inside the classrooms casts one, because the roof keeps the sun out. If you add parts, check `renderer.info.render.triangles`.

Colours, gingham, wax prints, posters and the chalkboard are still set in code, so one model covers many different students. Sound is generated in code too.

## Game controllers

Connect a controller and press any button: Xbox, PlayStation, Nintendo Switch, 8BitDo and other USB pads, and clip-on phone
controllers all work, with the right button names on screen. Select (or F2) lists the controls and sets up a controller whose
buttons come out mixed up. Keyboard and touch still work, and the game pauses if a controller drops out. `src/pad.js` reads the controllers.
