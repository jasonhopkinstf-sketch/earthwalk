// What is new: the release notes, in plain words for the people who play, newest first. A game asks
// for the ones since the version its player last saw (`GET /v1/news?since=0.2.42`) and shows them on
// arriving, so nobody has to find out by accident what has changed.
//
// A release adds an entry at the top for its version: test/news.test.ts fails when the version in
// package.json has no entry. `in` marks a thing that only one of the two games has so far; the other
// game says so beside it.

export interface NewsItem { text: string; in?: "browser" | "windows" }
export interface NewsEntry { version: string; date: string; title: string; items: NewsItem[] }

export const NEWS: NewsEntry[] = [
  {
    version: "0.2.58", date: "2026-12-05", title: "Friends on the maps, and rooms you can see",
    items: [
      { text: "Whatever you say hello to is now a friend: a light-blue heart on the little map (M) and the world map (N), where you last talked to it." },
      { text: "A friend who asked you a favour is named on the map. When it is off the little map, an arrow at the edge points the way back." },
      { text: "Click a friend's heart on the world map (N) to take a taxi there, fly there or go at once." },
      { text: "Change room... lists the rooms with people in them, and rooms you have been in, as buttons to click. /rooms says them in the chat." },
      { text: "When you arrive, the chat tells you which other rooms have people in them." },
      { text: "The start page shows the rooms with people in them, to click.", in: "browser" },
      { text: "A long taxi or car drive in the Auckland region now drives even when the free map servers are busy. Before, it could jump you there instead." },
      { text: "On the maps, the green mark for other players is now called Another player." },
    ],
  },
  {
    version: "0.2.57", date: "2026-12-05", title: "Long drives, at your speed, with a camera at the roadside",
    items: [
      { text: "A taxi, or your own car, now drives you up to 150 km: right across Auckland, or from Titirangi out to Leigh. It plans the way along the main roads." },
      { text: "A drive goes at each road's own speed: about 50 in town and 100 on the motorway, slower through the bends. It passes slower cars." },
      { text: "While it drives, 1 is a step slower and 2 a step faster, from a crawl up to really fast. The menu has Drive slower and Drive faster." },
      { text: "V has a new view while you ride: from the roadside. A camera ahead watches your car come by, then moves on to the next spot." },
      { text: "When a newer version is out, a card says so: what is in it, and a button to download it. The menu has Get the newest version.", in: "windows" },
    ],
  },
  {
    version: "0.2.56", date: "2026-12-05", title: "First steps, and walking while you type",
    items: [
      { text: "Somebody new gets six things to try, one at a time: look round, walk, fly, ride, chat, the menu. Backspace skips one. The menu has them under The basics." },
      { text: "Start a line of chat while walking and you keep walking. In the chat box the arrows are yours: up goes, down stops, left and right turn. W, A, S, D take over." },
      { text: "E gets you onto a car, a taxi or an animal from a low hover beside it. Higher up, it tells you to come down first." },
      { text: "Somebody new arrives beside whoever invited them. Alone, they start on the Westhaven shore in Auckland, looking at the Harbour Bridge." },
    ],
  },
  {
    version: "0.2.55", date: "2026-12-03", title: "A calmer walk, and your animal by its picture",
    items: [
      { text: "Characters walk and run more calmly: about two steps a second at a walk, softer arm swings, a little bounce, and a lean as they set off." },
      { text: "Farm and wild animals take calmer steps too, the small ones most of all." },
      { text: "A My animal button shows the six animals as pictures. Click one, or press its number, and you are that animal. Nothing to type." },
      { text: "The first time you start the game it asks which animal you would like to be. You will see it once after this update too.", in: "windows" },
    ],
  },
  {
    version: "0.2.54", date: "2026-12-02", title: "Join with one link, and cars on the bridges",
    items: [
      { text: "New here? One link shows how to join: make a login with Google, play in a browser, or get the Windows game. \"Invite somebody\" copies it." },
      { text: "Taxis, and a taxi or your car when it drives you somewhere, go round parked cars and wait for other cars, as the rest do." },
      { text: "Cars cross the Harbour Bridge and run along motorways, tunnels and main roads, all going the right way." },
      { text: "Cars in a line follow the one in front. They no longer stop and start for a car behind them." },
      { text: "On the little map, doors are coloured by the kind of building, and a station has a bigger mark with an S." },
      { text: "A page says what EarthWalk keeps about you and how to have it removed. The join page links to it." },
      { text: "Each place gets its new cars the first time somebody goes there. In a browser, a place you visited today keeps its old cars until tomorrow." },
    ],
  },
  {
    version: "0.2.53", date: "2026-11-27", title: "Cars keep out of each other",
    items: [
      { text: "Cars driving round no longer go through the cars parked at the kerb. They pull out round them and back into their lane." },
      { text: "Cars give way to each other. Where there is room for only one, a car waits in a gap and lets the other through." },
      { text: "A car finishes its trip at an empty stretch of kerb, not inside another car. Narrow streets have parked cars along one side only." },
      { text: "Each place gets its new car trips the first time somebody goes there after today, so the first visit takes a moment." },
    ],
  },
  {
    version: "0.2.52", date: "2026-11-24", title: "The world map",
    items: [
      { text: "Press N for a map of the whole world. Drag it to look round, and turn the wheel to come closer or stand back." },
      { text: "Click anywhere on the map and it tells you the place and how far off it is." },
      { text: "Then call a taxi: it comes to you, you hop on with E, and it drives you there. Or fly there, or go there at once." },
      { text: "The Colours button on the map switches between brighter colours and the plain map. N or Esc puts the map away." },
    ],
  },
  {
    version: "0.2.51", date: "2026-11-24", title: "The right Queen Street",
    items: [
      { text: "Asking for a street by name takes you to the street called that. \"Queen Street\" from Devonport went to a nearer road that had the name long ago." },
      { text: "A numbered address takes you to the house itself, where the map knows it." },
      { text: "Windows game: the train that carries on down the line is in this version. An early 0.2.50 did not have it." },
    ],
  },
  {
    version: "0.2.50", date: "2026-11-24", title: "Fly low, ride the train on, go to an address",
    items: [
      { text: "Being flown to a place over the rooftops, the flight is yours to trim: hold C to come down, as low as the hedges, and Space to go up." },
      { text: "On the same flight, 1 is a step slower and 2 a step faster, from a stroll to twice the usual speed. Your next flight sets off the same way." },
      { text: "A street address is somewhere to go like any other. Say it to a car or a taxi, ask the guide, or type it into \"Go to a place\"." },
      { text: "\"Take me to the closest beach\" finds the beach nearest to you." },
      { text: "Stay on a train and it carries on down the line, past where it used to turn back, as far as the track goes. E hops off when you like." },
      { text: "Railway lines look like railway now: a bed of stones, wooden sleepers and two steel rails." },
    ],
  },
  {
    version: "0.2.49", date: "2026-11-24", title: "Real sky, real places, and a page for new people",
    items: [
      { text: "New here? A page shows what EarthWalk is and all there is to explore and do. It is on the first screen and in the Tab menu." },
      { text: "The real sun, moon and weather of wherever you stand, with lamps in the windows at night. The Tab menu can keep it a fine day." },
      { text: "A progress bar: it fills as you explore, eat well and finish tasks. A full bar is a new level. You may already be a level or two up." },
      { text: "Churches, mosques, temples, schools, hospitals, factories, warehouses and petrol stations open. Walk in and talk to who is there." },
      { text: "More of the real world: buildings the map lacked, truer heights, real ground cover and tree heights. A first visit takes a moment." },
      { text: "Cars keep to their side of the road and drive up to ten kilometres. New: vans, pickups, police cars, fire engines, turning wheels." },
      { text: "\"Suggest something\" in the Tab menu sends us your idea. \"Invite somebody\" copies a link that brings a friend into your room." },
      { text: "Windows game: upload a picture of a real floor plan for your house (H). Left alone, your animal now fidgets and talks to itself." },
    ],
  },
  {
    version: "0.2.48", date: "2026-11-23", title: "The Windows game catches up",
    items: [
      { text: "Windows game: shops, cafés, offices, malls, flats and hotels open. Walk in and through, and talk to the animals who work there." },
      { text: "Windows game: ask the guide (Q) in plain words. Its answer has buttons that take you there." },
      { text: "Windows game: after \"Go to\" you can choose to be flown there, and watch the world go by on the way." },
      { text: "Windows game: tag, hide and seek, and the round-up. They are in the Tab menu; R joins a game a friend has set up." },
      { text: "Windows game: a house built from a floor plan can be walked in, up the stairs and all." },
      { text: "Windows game: a warm light indoors and in tunnels, and a real ball and hoop when your companion does its tricks." },
      { text: "The animals at work in a shop or an office no longer ask you to carry them somewhere." },
      { text: "The world keeps arriving while a big city is being built: the server no longer runs short of memory." },
    ],
  },
  {
    version: "0.2.47", date: "2026-11-23", title: "Bridges, tunnels, and doors that open",
    items: [
      { text: "Bridges are bridges and tunnels are tunnels: walk, drive and ride over and through them. Trains run under the city now." },
      { text: "\"Go to\" finds the place nearest you: the beach down the road, not one across the world. In a car or on an animal, it drives you there." },
      { text: "C calls your car, and X calls a taxi." },
      { text: "\"Take me to...\" works again. A ride told where to go used to say hello and stay where it was." },
      { text: "Shops, cafés, offices, malls, flats and hotels open: walk in and through, and talk to the animals who work there." },
      { text: "Ask the guide (Q) in plain words: where am I, what is near, how do I get to the beach? Its answer has buttons that take you there." },
      { text: "After \"Go to\" you can choose to be flown there, and watch the world go by on the way." },
    ],
  },
  {
    version: "0.2.46", date: "2026-11-23", title: "The two games catch each other up",
    items: [
      { text: "Windows game: five hearts and a lunch box (B), with food from animals and fruit trees, and from the real shops and cafés you stand beside." },
      { text: "Windows game: a house of your own (H), with your name over the door, furniture to choose, a kitchen, and a garden of young animals." },
      { text: "Windows game: teach your companion tricks (K), set up an agility course, and feed the hungry animals that show what they would like." },
      { text: "Browser game: press Tab for everything you can do, with a row of buttons along the bottom (Z hides it)." },
      { text: "Browser game: talking has a speech bubble of its own (T), and a little map sits in the top right corner (M)." },
      { text: "Browser game: the flat cartoon look. Switch it in the Tab menu." },
      { text: "A prize on show in your house can be put down where you stand, turned, or sent back to a wall. There are five new things to buy." },
      { text: "Upload a picture of a real floor plan and your house is built from it inside, with stairs you can walk up.", in: "browser" },
    ],
  },
  {
    version: "0.2.45", date: "2026-11-23", title: "Easier to find your way about",
    items: [
      { text: "Press Tab to see everything you can do, and click it. Nothing needs a typed command any more." },
      { text: "A row of buttons along the bottom for the things you do most. Z hides it." },
      { text: "Talk to an animal, a car or a tree with T: it answers in a speech bubble of its own, with things to say that you can click." },
      { text: "A little map in the top right corner shows your friends, doors that open, stations, cars and the way you are going. M makes it bigger." },
      { text: "A taxi, or your own car, really drives you where you asked. A taxi waits for you on the street: look for the T on the map." },
      { text: "Taxis tell you a story on the way, about somebody they once drove." },
      { text: "While you ride or are carried, V looks down from above, then from high up over the rooftops." },
      { text: "This card: what is new since you were last here. It is in the Tab menu too." },
    ],
  },
  {
    version: "0.2.44", date: "2026-11-23", title: "A house of your own, food, and games with animals",
    items: [
      { text: "Make a house your own: your name over the door, your choice of furniture, your prizes on show." },
      { text: "Five hearts and a lunch box. Animals, trees and real shops give food; a good mix fills your hearts." },
      { text: "Cook in your own kitchen, and give food to a friend." },
      { text: "Teach your companion tricks, feed hungry wild animals, raise a chick, a lamb, a piglet or a calf in your garden, and run an agility course." },
      { text: "While riding or being carried, V looks down from above." },
    ],
  },
  {
    version: "0.2.43", date: "2026-11-23", title: "A steadier world",
    items: [
      { text: "Big cities build without the server running out of breath." },
    ],
  },
  {
    version: "0.2.42", date: "2026-11-23", title: "Real places look like themselves",
    items: [
      { text: "Cars that look like cars: a saloon, a van and a taxi, each in its own paint." },
      { text: "Famous places stand in their real shapes where the map has them: the Sky Tower, the Eiffel Tower." },
      { text: "Buildings take their real colours, roofs and heights where somebody has mapped them." },
      { text: "Shops, churches, schools and hospitals look like what they are, with their names on a board." },
      { text: "Indoors, the camera stays under the ceiling.", in: "windows" },
    ],
  },
  {
    version: "0.2.41", date: "2026-11-22", title: "A flat cartoon look",
    items: [
      { text: "A second look for the whole world: flat bright colour and bold black lines. Switch it in the Tab menu." },
      { text: "Esc twice leaves the game, and where you were is remembered.", in: "windows" },
    ],
  },
];

/** Compares two versions like "0.2.45": below zero when `a` is the older. Anything that is not a number counts as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split("."), pb = b.split(".");
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (Number.parseInt(pa[i] ?? "0", 10) || 0) - (Number.parseInt(pb[i] ?? "0", 10) || 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * The notes newer than `since`, newest first and at most `most` of them; with no `since` (somebody
 * asking to read them, or new here) the newest `most`. `latest` is the newest version there are notes for.
 */
export function newsSince(since: string | null, most = 3, all: NewsEntry[] = NEWS): { latest: string; news: NewsEntry[] } {
  const known = since !== null && /^\d+(\.\d+){0,3}$/.test(since);
  const news = (known ? all.filter((entry) => compareVersions(entry.version, since!) > 0) : all).slice(0, most);
  return { latest: all[0]?.version ?? "", news };
}
