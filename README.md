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
- At least half of every class are troublemakers too. They throw paper, drum and shove when no teacher is looking, which is good cover.
- Teachers writing on the board have their backs to the class. That's your moment: if a teacher's head is turned away, you can throw, shove or drum. Turning round after you let go is too late to catch you.
- A teacher has to look at you for about half a second before anything counts, so there is time to stop when the 👁 appears. Suspicion fades quickly once they look away.
- One noise won't bother a teacher. Keep drumming and after about five seconds they turn round, and if you still don't stop they come over.
- Each class has a prefect, the only student in a blazer. If they see you misbehave, a notebook 📝 fills over their head, then they walk over to tell the teacher 📢. The teacher then watches you closely for 12 seconds. Throw something at the prefect or shove them on the way and they forget it.
- Annoy a prefect three times or so and they lose their temper 💢 and stop watching for a while.
- Points are **loose** until you sit still at a desk for a moment, which **banks** them. Banking ends your combo. Get thrown out and loose points are gone, and only banked points count at the bell. The AI players follow the same rule.
- Running is suspicious, unless there's already chaos nearby and other students are running too.
- Sit down at a free desk to look innocent.
- Hold throw to aim. The dotted line shows where the paper will land: green for the dustbin, orange for a teacher, yellow for a classmate. Empty hands at a desk? The same button tears out a page first. A raised arm slowly makes a watching teacher suspicious.
- If a teacher is watching you as you let go, you're caught on the spot.
- Hitting a teacher is worth the most. If they didn't see who threw it they get angrier (three levels): they watch further and wider, notice faster and run faster. If they did see, you're carried out and shouting won't save you.
- Caught? While the teacher carries you, tap R to get the class shouting. Fill the noise meter before you reach the yard and the teacher drops you: no strike, and 100 bonus points. Classmates nearby make each tap count for more, so start early. It gets harder each time.
- Before a teacher grabs you, their arms go out. Shove (Q) as the prompt turns green and you duck under them: no strike, and 80 points. Shove too early and they have you. The moment gets shorter each time, and there is no ducking if you were seen throwing at a teacher.
- Thrown out three times and you're sent home. The lesson lasts four minutes.

#### Mini games

- **Paper basketball**: throw paper into the dustbin in the corner near the teacher. Long shots, shots off the paper backboard and several in a row score more.
- **Desk Band** (sitting down): tap when a dot reaches the ring. It follows the beat of the music. Every four hits in a row bring in another classmate, and a big band makes it hard to tell who is making the noise. Rests are free while a teacher is looking.
- **Desk Dance** (standing at a desk): points pile up faster the longer you dance, but you only keep them if you hop down before a teacher catches you.
- All of it fills the **rowdy class** meter. Past about a third, classmates start throwing paper themselves. When it is full there is a 12 second riot: a paper war, double points, and teachers too busy to notice much.

### As a teacher

At least half of every class are troublemakers, and never fewer than three. They only act up when you're not looking.

- Watch for students drumming or throwing, and for where everyone else turns to look.
- Grab a student (E). A grab only counts within 12 seconds of them doing something, so catch them in the act. Then carry them down to the cafeteria and put them in detention (E again). Grabbing someone without proof adds to the chaos.
- Prefects tell you who they think did it. They are right about three times in four.
- Shout "Silence!" (R) to calm everyone near you for a few seconds.
- Catch six before the class chaos meter fills up.

### Controls

| Key | Action |
| --- | --- |
| WASD | Move |
| Mouse (click to capture) or arrow keys | Look around |
| Mouse wheel | Zoom the camera in and out |
| C | Swap the camera to the other shoulder |
| Shift | Run |
| E | Pick up an item, sit at a desk, grab a student, throw them out |
| Hold click or F | Aim; let go to throw (Q cancels). With empty hands at a desk, tear out some paper |
| G | Start or stop a mini game: Desk Band when sitting, Desk Dance at a desk |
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
- `src/minigames.js`: paper basketball with its aiming guide, Desk Band, Desk Dance and the rowdy class meter
- `src/prefect.js`: the prefect in each class: watching, telling the teacher, and being annoyed
- `src/nav.js`: collision, line of sight and the waypoint graph, on two floors joined by a ramp and a stair
- `src/textures.js`: generated textures (gingham uniforms, wax prints, posters, chalkboard)
- `src/music.js`: the score. An original benga-style loop, written as notes in code, that plays all the time and builds as chaos rises
- `src/audio.js`: synthesised sound (the wheel-rim school bell, whistle, crowd reactions)
- `versions/`: the game versions players can choose from, plus the settings screen (see below)
- `vendor/three/`: a copy of Three.js r187 (MIT licence), so the game runs without a CDN

- `assets/models/`: the models the game loads, exported from Blender. Characters come in three levels of detail (`characters`, `-lite`, `-far`)
- `art/blender/`: the Blender scripts that build those models

## Game versions

On a first visit players choose a game version, then a side. After that the game opens the version they chose last, and they can switch in Settings, from the menu or the pause screen.

- `versions/list.js` is the list: names, descriptions and pictures. Edit it to add, rename, reorder or remove a version.
- The game at the root of the repo is always the version with the id `latest`.
- Older versions are frozen copies in `versions/<id>/`, so later changes to the game never reach them. Make or refresh one with `tools/snapshot-version.sh <id> <git ref>`, for example `tools/snapshot-version.sh round-school origin/main`, then add its picture to `versions/images`.
- `versions/picker.js` and `versions/picker.css` draw the choice and the settings screen. Every version shares them.

## 3D models

Characters, the school building, furniture, trees and throwable items are modelled in Blender by the scripts in `art/blender`. Change a script, run it, and refresh the game:

```sh
pip install bpy                               # Blender as a Python module (or run the scripts with `blender -b -P`)
python art/blender/characters.py              # bodies, uniforms, hair, faces and the rig
python art/blender/school.py                  # furniture and items, plus the building and compound (circle.py)
node art/blender/export_layout.cjs            # copies the game's layout and signs for the previews (needs Playwright)
python art/blender/minigames.py               # the dustbin and paper backboard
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
