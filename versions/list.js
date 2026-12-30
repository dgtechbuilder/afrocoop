// The game versions players can choose from, newest first. This is the only place to edit the list.
// - path: folder of a frozen copy made by tools/snapshot-version.sh, or "" for the game at the root of this repo.
// - id: remembered in the player's browser, so keep it the same. The root game is always "latest".
// - image: a 16:9 picture in versions/images.
window.GAME_VERSIONS = [
  {
    id: "latest", path: "", name: "Mini Games", tag: "Newest", image: "latest.jpg",
    text: "The round school, plus paper basketball, Desk Band, Desk Dance, snitching prefects and full-class riots.",
  },
  {
    id: "round-school", path: "versions/round-school/", name: "Round School", image: "round-school.jpg",
    text: "Four classes upstairs, a ramp, and detention in the cafeteria. No mini games.",
  },
  {
    id: "original", path: "versions/original/", name: "Original School", image: "original.jpg",
    text: "The first school: two classrooms, a veranda and a yard to be thrown out into.",
  },
];
