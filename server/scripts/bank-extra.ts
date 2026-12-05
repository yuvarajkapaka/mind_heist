/**
 * Procedural sources for the bigger bank:
 *  - Odd One Out from curated categories (each with hand-picked "trap" odd ones) + number patterns.
 *  - Letter riddles ("My first is in X but not in Y…") from a themed word list.
 * Deterministic for a given rng, so `bank:generate` output is reproducible.
 */
import type { Rng } from '../src/util/random';
import { pick, shuffle } from '../src/util/random';
import { normalizeAnswer } from '../src/puzzles/types';
import { checkOdd, type OddPuzzle } from '../src/puzzles/odd';
import { checkRiddle, type RiddlePuzzle } from '../src/puzzles/riddle';

/* ------------------------------ Odd One Out ------------------------------ */

interface Category {
  titles: string[];
  pattern: string;
  hint: string;
  members: string[];
  /** [odd one, why it doesn't fit] */
  traps: [string, string][];
}

const isA = (what: string) => (w: string) => [w, `${w} is ${what}.`] as [string, string];

const CATEGORIES: Category[] = [
  {
    titles: ['Fur Coats', 'Warm Blood', 'Mammal Muster'],
    pattern: 'All are mammals',
    hint: 'Think about how these animals feed their young.',
    members: ['Dog', 'Horse', 'Lion', 'Tiger', 'Elephant', 'Giraffe', 'Zebra', 'Bear', 'Wolf', 'Fox', 'Rabbit', 'Mouse', 'Gorilla', 'Kangaroo', 'Koala', 'Camel', 'Whale', 'Dolphin', 'Bat', 'Hippo', 'Rhino', 'Panda', 'Otter', 'Beaver', 'Hedgehog'],
    traps: [['Shark', 'A shark is a fish.'], ['Penguin', 'A penguin is a bird.'], ['Crocodile', 'A crocodile is a reptile.'], ['Frog', 'A frog is an amphibian.'], ['Ostrich', 'An ostrich is a bird.'], ['Octopus', 'An octopus is a mollusc.']],
  },
  {
    titles: ['Birdwatch', 'Feather Fair', 'Flock Together'],
    pattern: 'All are birds',
    hint: 'Feathers and beaks.',
    members: ['Eagle', 'Owl', 'Parrot', 'Penguin', 'Ostrich', 'Sparrow', 'Flamingo', 'Pelican', 'Crow', 'Swan', 'Hawk', 'Pigeon', 'Robin', 'Peacock', 'Duck', 'Goose', 'Falcon', 'Vulture', 'Toucan', 'Hummingbird', 'Woodpecker', 'Seagull', 'Kingfisher', 'Kiwi', 'Emu'],
    traps: [['Bat', 'A bat flies, but it is a mammal.'], ['Butterfly', 'A butterfly is an insect.'], ['Pterodactyl', 'A pterodactyl was a flying reptile, not a bird.'], ['Flying fish', 'A flying fish is a fish.'], ['Dragonfly', 'A dragonfly is an insect.'], ['Flying squirrel', 'A flying squirrel is a mammal.']],
  },
  {
    titles: ['Something Fishy', 'Catch of the Day', 'Deep Water'],
    pattern: 'All are fish',
    hint: 'Gills and fins — the real thing.',
    members: ['Salmon', 'Tuna', 'Cod', 'Trout', 'Shark', 'Goldfish', 'Carp', 'Herring', 'Sardine', 'Mackerel', 'Swordfish', 'Clownfish', 'Catfish', 'Pike', 'Eel', 'Stingray', 'Piranha', 'Haddock', 'Anchovy', 'Seahorse'],
    traps: [['Whale', 'A whale is a mammal.'], ['Dolphin', 'A dolphin is a mammal.'], ['Seal', 'A seal is a mammal.'], ['Octopus', 'An octopus is a mollusc.'], ['Jellyfish', 'Despite the name, a jellyfish is not a fish.'], ['Starfish', 'Despite the name, a starfish is not a fish.'], ['Crab', 'A crab is a crustacean.']],
  },
  {
    titles: ['Cold Blood', 'Scale Model', 'Reptile House'],
    pattern: 'All are reptiles',
    hint: 'Scales and cold blood.',
    members: ['Snake', 'Lizard', 'Crocodile', 'Alligator', 'Turtle', 'Tortoise', 'Iguana', 'Gecko', 'Chameleon', 'Cobra', 'Python', 'Rattlesnake', 'Komodo dragon', 'Viper', 'Anaconda'],
    traps: [['Frog', 'A frog is an amphibian.'], ['Salamander', 'A salamander is an amphibian.'], ['Newt', 'A newt is an amphibian.'], ['Toad', 'A toad is an amphibian.'], ['Eel', 'An eel is a fish.']],
  },
  {
    titles: ['Six Legs', 'Bug Hunt', 'Creepy Crawlies'],
    pattern: 'All are insects',
    hint: 'Count the legs: six.',
    members: ['Ant', 'Bee', 'Beetle', 'Butterfly', 'Wasp', 'Fly', 'Moth', 'Grasshopper', 'Ladybird', 'Mosquito', 'Dragonfly', 'Cricket', 'Termite', 'Flea', 'Cockroach', 'Firefly', 'Hornet'],
    traps: [['Spider', 'A spider has eight legs — it is an arachnid.'], ['Scorpion', 'A scorpion is an arachnid.'], ['Tick', 'A tick is an arachnid.'], ['Centipede', 'A centipede has far more than six legs.'], ['Woodlouse', 'A woodlouse is a crustacean.'], ['Snail', 'A snail is a mollusc.']],
  },
  {
    titles: ['Fruit Stand', 'Orchard Raid', 'Fruit Salad'],
    pattern: 'All are fruits',
    hint: 'Think about what grows from a flower and holds seeds.',
    members: ['Apple', 'Banana', 'Cherry', 'Grape', 'Mango', 'Peach', 'Pear', 'Plum', 'Kiwi fruit', 'Lemon', 'Orange', 'Pineapple', 'Strawberry', 'Watermelon', 'Apricot', 'Fig', 'Papaya', 'Lime', 'Raspberry', 'Blueberry', 'Coconut', 'Pomegranate'],
    traps: ['Carrot', 'Potato', 'Onion', 'Broccoli', 'Lettuce', 'Cabbage'].map(isA('a vegetable')),
  },
  {
    titles: ['Veg Patch', 'Root Cellar', 'Greengrocer'],
    pattern: 'All are vegetables',
    hint: 'Think about your dinner plate.',
    members: ['Carrot', 'Potato', 'Onion', 'Broccoli', 'Spinach', 'Cabbage', 'Lettuce', 'Leek', 'Celery', 'Radish', 'Cauliflower', 'Garlic', 'Turnip', 'Asparagus', 'Beetroot', 'Kale', 'Parsnip'],
    traps: ['Apple', 'Grape', 'Banana', 'Cherry', 'Peach', 'Strawberry'].map(isA('a fruit')),
  },
  {
    titles: ['Spice Rack', 'Flavour Vault', 'Herb Garden'],
    pattern: 'All are herbs or spices',
    hint: 'Think about what you sprinkle for flavour.',
    members: ['Cinnamon', 'Pepper', 'Paprika', 'Cumin', 'Nutmeg', 'Turmeric', 'Ginger', 'Saffron', 'Cloves', 'Cardamom', 'Vanilla', 'Basil', 'Oregano', 'Thyme', 'Rosemary', 'Mint', 'Parsley', 'Sage', 'Dill'],
    traps: [['Flour', 'Flour is a baking staple, not a herb or spice.'], ['Rice', 'Rice is a grain.'], ['Yeast', 'Yeast is a fungus used in baking.'], ['Butter', 'Butter is a dairy product.'], ['Oats', 'Oats are a grain.']],
  },
  {
    titles: ['Grand Tour', 'Eurotrip', 'Interrail'],
    pattern: 'All are countries in Europe',
    hint: 'Think about continents.',
    members: ['France', 'Spain', 'Italy', 'Norway', 'Poland', 'Greece', 'Ireland', 'Portugal', 'Sweden', 'Austria', 'Belgium', 'Germany', 'Finland', 'Denmark', 'Hungary', 'Croatia', 'Romania', 'Netherlands', 'Switzerland', 'Iceland'],
    traps: [['Peru', 'Peru is in South America.'], ['Canada', 'Canada is in North America.'], ['Japan', 'Japan is in Asia.'], ['Brazil', 'Brazil is in South America.'], ['Vietnam', 'Vietnam is in Asia.'], ['Morocco', 'Morocco is in Africa.']],
  },
  {
    titles: ['Safari Route', 'African Odyssey'],
    pattern: 'All are countries in Africa',
    hint: 'Think about continents.',
    members: ['Kenya', 'Egypt', 'Nigeria', 'Ghana', 'Morocco', 'Ethiopia', 'Uganda', 'Senegal', 'Zambia', 'Angola', 'Tunisia', 'Algeria', 'Mali', 'Somalia', 'Sudan', 'Rwanda', 'Namibia', 'Botswana', 'Cameroon', 'Tanzania'],
    traps: [['Nepal', 'Nepal is in Asia.'], ['Peru', 'Peru is in South America.'], ['Jamaica', 'Jamaica is in the Caribbean.'], ['Yemen', 'Yemen is in Asia.'], ['Portugal', 'Portugal is in Europe.'], ['Haiti', 'Haiti is in the Caribbean.']],
  },
  {
    titles: ['Silk Road', 'Eastern Express'],
    pattern: 'All are countries in Asia',
    hint: 'Think about continents.',
    members: ['Japan', 'China', 'India', 'Nepal', 'Thailand', 'Vietnam', 'Mongolia', 'Laos', 'Cambodia', 'Malaysia', 'Indonesia', 'Pakistan', 'Bangladesh', 'Philippines', 'Bhutan', 'Sri Lanka', 'Myanmar', 'Singapore', 'Uzbekistan'],
    traps: [['Kenya', 'Kenya is in Africa.'], ['Mexico', 'Mexico is in North America.'], ['Peru', 'Peru is in South America.'], ['Austria', 'Austria is in Europe.'], ['Morocco', 'Morocco is in Africa.']],
  },
  {
    titles: ['Andes Run', 'Southern Cross'],
    pattern: 'All are countries in South America',
    hint: 'Think about continents.',
    members: ['Brazil', 'Argentina', 'Chile', 'Peru', 'Colombia', 'Venezuela', 'Ecuador', 'Bolivia', 'Paraguay', 'Uruguay', 'Guyana', 'Suriname'],
    traps: [['Mexico', 'Mexico is in North America.'], ['Cuba', 'Cuba is in the Caribbean.'], ['Spain', 'Spain is in Europe.'], ['Panama', 'Panama is in Central America.'], ['Portugal', 'Portugal is in Europe.']],
  },
  {
    titles: ['World Tour', 'Capital Gains', 'Seat of Power'],
    pattern: 'All are national capital cities',
    hint: 'Think about where governments sit.',
    members: ['Paris', 'Tokyo', 'Cairo', 'Ottawa', 'Canberra', 'Madrid', 'Lima', 'Nairobi', 'Oslo', 'Rome', 'Berlin', 'London', 'Moscow', 'Beijing', 'Athens', 'Dublin', 'Lisbon', 'Vienna', 'Seoul', 'Bangkok', 'Ankara', 'Wellington', 'Bern'],
    traps: [['Sydney', "Sydney isn't Australia's capital — Canberra is."], ['Toronto', "Toronto isn't Canada's capital — Ottawa is."], ['Istanbul', "Istanbul isn't Turkey's capital — Ankara is."], ['Rio de Janeiro', "Rio isn't Brazil's capital — Brasília is."], ['Auckland', "Auckland isn't New Zealand's capital — Wellington is."], ['New York', "New York isn't the US capital — Washington, D.C. is."], ['Zurich', "Zurich isn't Switzerland's capital — Bern is."], ['Barcelona', "Barcelona isn't Spain's capital — Madrid is."]],
  },
  {
    titles: ['The Band', 'String Section'],
    pattern: 'All are string instruments',
    hint: 'Think about how each instrument makes its sound.',
    members: ['Violin', 'Viola', 'Cello', 'Guitar', 'Harp', 'Banjo', 'Ukulele', 'Mandolin', 'Sitar', 'Double bass', 'Lute', 'Bass guitar', 'Zither'],
    traps: [['Trumpet', 'A trumpet is brass — you blow it.'], ['Drum', 'A drum is percussion.'], ['Flute', 'A flute is a wind instrument.'], ['Clarinet', 'A clarinet is a wind instrument.'], ['Xylophone', 'A xylophone has bars, not strings.'], ['Saxophone', 'A saxophone is a wind instrument.']],
  },
  {
    titles: ['Wind Section', 'Brass Band'],
    pattern: 'All are instruments you blow into',
    hint: 'Think about wind and brass.',
    members: ['Flute', 'Trumpet', 'Clarinet', 'Oboe', 'Saxophone', 'Trombone', 'Tuba', 'Bassoon', 'Piccolo', 'Recorder', 'Harmonica', 'French horn', 'Bagpipes', 'Cornet'],
    traps: [['Violin', 'A violin is played with a bow.'], ['Piano', 'A piano has hammers and strings.'], ['Drum', 'A drum is hit, not blown.'], ['Harp', 'A harp is plucked.'], ['Cello', 'A cello is played with a bow.'], ['Xylophone', 'A xylophone is struck.']],
  },
  {
    titles: ['Drum Roll', 'Rhythm Section'],
    pattern: 'All are percussion instruments',
    hint: 'Hit it, shake it, strike it.',
    members: ['Drum', 'Cymbal', 'Xylophone', 'Tambourine', 'Triangle', 'Gong', 'Bongo', 'Marimba', 'Maracas', 'Castanets', 'Timpani', 'Snare drum', 'Glockenspiel', 'Cowbell'],
    traps: [['Flute', 'A flute is a wind instrument.'], ['Violin', 'A violin is a string instrument.'], ['Trumpet', 'A trumpet is brass.'], ['Harp', 'A harp is a string instrument.'], ['Clarinet', 'A clarinet is a wind instrument.']],
  },
  {
    titles: ['Ball Games', 'Match Day'],
    pattern: 'All are sports played with a ball',
    hint: "Think about what's being hit, kicked or thrown.",
    members: ['Football', 'Tennis', 'Golf', 'Cricket', 'Baseball', 'Rugby', 'Volleyball', 'Basketball', 'Netball', 'Bowling', 'Squash', 'Handball', 'Water polo', 'Table tennis', 'Softball', 'Dodgeball'],
    traps: [['Swimming', "Swimming doesn't use a ball."], ['Ice hockey', 'Ice hockey uses a puck.'], ['Badminton', 'Badminton uses a shuttlecock.'], ['Archery', 'Archery uses arrows.'], ['Fencing', 'Fencing uses swords.'], ['Curling', 'Curling uses stones.']],
  },
  {
    titles: ['Vault Inventory', 'Periodic Heist', 'Metal Detector'],
    pattern: 'All are pure metallic elements',
    hint: 'Think about the periodic table.',
    members: ['Iron', 'Copper', 'Gold', 'Silver', 'Zinc', 'Tin', 'Nickel', 'Lead', 'Platinum', 'Aluminium', 'Cobalt', 'Titanium', 'Tungsten', 'Chromium', 'Magnesium', 'Uranium', 'Lithium', 'Mercury'],
    traps: [['Bronze', 'Bronze is an alloy of copper and tin.'], ['Brass', 'Brass is an alloy of copper and zinc.'], ['Steel', 'Steel is an alloy of iron and carbon.'], ['Pewter', 'Pewter is an alloy, mostly tin.']],
  },
  {
    titles: ['Jewel Case', 'Crown Jewels', 'Gem Heist'],
    pattern: 'All are gemstones',
    hint: "Think about what ends up in a jeweller's window.",
    members: ['Ruby', 'Emerald', 'Sapphire', 'Diamond', 'Topaz', 'Opal', 'Amethyst', 'Garnet', 'Jade', 'Turquoise', 'Onyx', 'Aquamarine', 'Peridot', 'Tanzanite', 'Citrine'],
    traps: ['Granite', 'Marble', 'Slate', 'Limestone', 'Sandstone', 'Chalk'].map((w) => [w, `${w} is a common rock, not a gemstone.`] as [string, string]),
  },
  {
    titles: ['Up a Tree', 'Into the Woods'],
    pattern: 'All are trees',
    hint: 'Bark, trunk and branches.',
    members: ['Oak', 'Maple', 'Pine', 'Birch', 'Willow', 'Elm', 'Cedar', 'Ash', 'Beech', 'Redwood', 'Palm', 'Spruce', 'Fir', 'Sycamore', 'Chestnut', 'Yew', 'Poplar', 'Cypress', 'Baobab'],
    traps: [['Tulip', 'A tulip is a flower.'], ['Daisy', 'A daisy is a flower.'], ['Sunflower', 'A sunflower is a flower, not a tree.'], ['Fern', 'A fern is a plant, not a tree.'], ['Moss', 'Moss is a tiny plant.'], ['Mushroom', 'A mushroom is a fungus.']],
  },
  {
    titles: ['Flower Show', 'Bouquet'],
    pattern: 'All are flowers',
    hint: 'Petals.',
    members: ['Rose', 'Tulip', 'Daisy', 'Lily', 'Orchid', 'Sunflower', 'Daffodil', 'Lavender', 'Poppy', 'Violet', 'Iris', 'Lotus', 'Carnation', 'Marigold', 'Dahlia', 'Peony', 'Jasmine'],
    traps: [['Oak', 'An oak is a tree.'], ['Fern', 'Ferns never flower.'], ['Moss', 'Moss has no flowers.'], ['Pine', 'A pine is a tree with cones, not flowers.'], ['Mushroom', 'A mushroom is a fungus.']],
  },
  {
    titles: ['Bone Yard', 'Skeleton Key'],
    pattern: 'All are bones in the human body',
    hint: 'Think about anatomy class.',
    members: ['Femur', 'Skull', 'Rib', 'Tibia', 'Fibula', 'Humerus', 'Radius', 'Ulna', 'Pelvis', 'Sternum', 'Patella', 'Clavicle', 'Scapula', 'Vertebra', 'Jawbone', 'Coccyx'],
    traps: [['Liver', 'The liver is an organ.'], ['Kidney', 'A kidney is an organ.'], ['Heart', 'The heart is an organ.'], ['Lung', 'A lung is an organ.'], ['Biceps', 'The biceps is a muscle.'], ['Tendon', 'A tendon joins muscle to bone.']],
  },
  {
    titles: ['Inside Job', 'Organ Donor'],
    pattern: 'All are organs in the human body',
    hint: 'Think about what does a job inside you.',
    members: ['Heart', 'Liver', 'Kidney', 'Lung', 'Brain', 'Stomach', 'Pancreas', 'Spleen', 'Bladder', 'Intestine', 'Skin', 'Gallbladder', 'Thyroid'],
    traps: ['Femur', 'Skull', 'Rib', 'Tibia', 'Patella'].map(isA('a bone')),
  },
  {
    titles: ['Wheels Up', 'Getaway Cars', 'Traffic Jam'],
    pattern: 'All are vehicles with wheels',
    hint: 'Think about what rolls.',
    members: ['Car', 'Bus', 'Bicycle', 'Truck', 'Train', 'Tram', 'Scooter', 'Motorbike', 'Van', 'Taxi', 'Skateboard', 'Tractor', 'Ambulance', 'Limousine', 'Jeep', 'Unicycle', 'Go-kart'],
    traps: [['Canoe', 'A canoe floats — no wheels.'], ['Yacht', 'A yacht sails — no wheels.'], ['Sled', 'A sled slides on runners.'], ['Submarine', 'A submarine has no wheels.'], ['Hovercraft', 'A hovercraft floats on air.']],
  },
  {
    titles: ['Harbour Master', 'All at Sea'],
    pattern: 'All are boats or ships',
    hint: 'Think about what floats.',
    members: ['Canoe', 'Kayak', 'Yacht', 'Ferry', 'Submarine', 'Raft', 'Gondola', 'Sailboat', 'Speedboat', 'Tugboat', 'Galleon', 'Catamaran', 'Barge', 'Rowboat', 'Dinghy', 'Cruise ship'],
    traps: [['Bus', 'A bus drives on roads.'], ['Helicopter', 'A helicopter flies.'], ['Tram', 'A tram runs on rails.'], ['Bicycle', 'A bicycle rides on land.'], ['Glider', 'A glider flies.']],
  },
  {
    titles: ['Air Traffic', 'Flight Deck'],
    pattern: 'All are aircraft',
    hint: 'Think about what flies.',
    members: ['Helicopter', 'Jet', 'Glider', 'Airship', 'Blimp', 'Biplane', 'Seaplane', 'Hot-air balloon', 'Drone', 'Airliner', 'Zeppelin', 'Hang glider', 'Fighter jet'],
    traps: [['Submarine', 'A submarine goes underwater.'], ['Tram', 'A tram runs on rails.'], ['Canoe', 'A canoe floats.'], ['Train', 'A train runs on rails.'], ['Tractor', 'A tractor drives on fields.']],
  },
  {
    titles: ['Hat Trick', 'Hat Stand'],
    pattern: 'All are worn on the head',
    hint: 'Look up.',
    members: ['Beret', 'Beanie', 'Cap', 'Fedora', 'Bowler', 'Top hat', 'Sombrero', 'Helmet', 'Turban', 'Crown', 'Tiara', 'Bonnet', 'Stetson', 'Balaclava'],
    traps: [['Boot', 'A boot goes on your foot.'], ['Sandal', 'A sandal goes on your foot.'], ['Glove', 'A glove goes on your hand.'], ['Scarf', 'A scarf goes round your neck.'], ['Mitten', 'A mitten goes on your hand.'], ['Sock', 'A sock goes on your foot.']],
  },
  {
    titles: ['Footwear', 'Shoe Shop'],
    pattern: 'All are worn on the feet',
    hint: 'Look down.',
    members: ['Boot', 'Sandal', 'Slipper', 'Sneaker', 'Loafer', 'Clog', 'Flip-flop', 'Moccasin', 'Stiletto', 'Wellington', 'Brogue', 'Espadrille', 'Trainer'],
    traps: [['Beret', 'A beret is a hat.'], ['Glove', 'A glove goes on your hand.'], ['Scarf', 'A scarf goes round your neck.'], ['Fedora', 'A fedora is a hat.'], ['Mitten', 'A mitten goes on your hand.']],
  },
  {
    titles: ['Kitchen Drawer', "Chef's Kit"],
    pattern: 'All are kitchen utensils or appliances',
    hint: "Think about what you'd find in a kitchen.",
    members: ['Fork', 'Spoon', 'Knife', 'Ladle', 'Whisk', 'Spatula', 'Tongs', 'Peeler', 'Grater', 'Colander', 'Rolling pin', 'Saucepan', 'Frying pan', 'Kettle', 'Toaster', 'Blender', 'Corkscrew'],
    traps: ['Hammer', 'Wrench', 'Chisel', 'Screwdriver', 'Pliers'].map((w) => [w, `A ${w.toLowerCase()} belongs in the toolbox.`] as [string, string]),
  },
  {
    titles: ['Toolbox', 'Safecracker Kit'],
    pattern: 'All are workshop tools',
    hint: 'Think about a workshop.',
    members: ['Hammer', 'Screwdriver', 'Wrench', 'Saw', 'Drill', 'Pliers', 'Chisel', 'Spirit level', 'Sander', 'Clamp', 'Mallet', 'Crowbar', 'Tape measure', 'Vice', 'Spanner'],
    traps: ['Whisk', 'Ladle', 'Teapot', 'Colander', 'Spatula'].map((w) => [w, `A ${w.toLowerCase()} belongs in the kitchen.`] as [string, string]),
  },
  {
    titles: ['Weather Report', 'Forecast'],
    pattern: 'All are kinds of weather',
    hint: 'Look out of the window.',
    members: ['Rain', 'Snow', 'Hail', 'Fog', 'Sleet', 'Drizzle', 'Thunder', 'Sunshine', 'Wind', 'Mist', 'Storm', 'Blizzard', 'Hurricane', 'Tornado', 'Frost', 'Monsoon', 'Heatwave'],
    traps: [['Earthquake', 'An earthquake is geological, not weather.'], ['Volcano', 'A volcano is geological, not weather.'], ['Tsunami', 'A tsunami is caused by undersea earthquakes, not weather.'], ['Landslide', 'A landslide is geological, not weather.']],
  },
  {
    titles: ['Measure Twice', 'Long Distance'],
    pattern: 'All are units of length or distance',
    hint: 'Think about rulers and road signs.',
    members: ['Metre', 'Kilometre', 'Centimetre', 'Millimetre', 'Inch', 'Foot', 'Yard', 'Mile', 'League', 'Furlong', 'Light-year', 'Nautical mile', 'Fathom'],
    traps: [['Kilogram', 'A kilogram measures mass.'], ['Litre', 'A litre measures volume.'], ['Second', 'A second measures time.'], ['Gallon', 'A gallon measures volume.'], ['Ounce', 'An ounce measures weight.'], ['Acre', 'An acre measures area.']],
  },
  {
    titles: ['Time Units', 'Countdown'],
    pattern: 'All are units of time',
    hint: 'Think about clocks and calendars.',
    members: ['Second', 'Minute', 'Hour', 'Day', 'Week', 'Month', 'Year', 'Decade', 'Century', 'Millennium', 'Fortnight', 'Millisecond'],
    traps: [['Metre', 'A metre measures length.'], ['Gram', 'A gram measures mass.'], ['Litre', 'A litre measures volume.'], ['Mile', 'A mile measures distance.'], ['Acre', 'An acre measures area.']],
  },
  {
    titles: ['Paper Chase', 'Money Laundering', 'Currency Exchange'],
    pattern: 'All are currencies',
    hint: "Think about what you'd pay with abroad.",
    members: ['Dollar', 'Euro', 'Pound', 'Yen', 'Rupee', 'Peso', 'Franc', 'Yuan', 'Rand', 'Won', 'Krona', 'Real', 'Rouble', 'Lira', 'Dinar', 'Baht', 'Shekel', 'Dirham', 'Zloty'],
    traps: [['Kilo', 'A kilo is a unit of weight.'], ['Metre', 'A metre is a unit of length.'], ['Carat', 'A carat measures gemstones.'], ['Acre', 'An acre measures land.'], ['Tonne', 'A tonne is a unit of weight.']],
  },
  {
    titles: ['Board Room', 'Game Night'],
    pattern: 'All are board games',
    hint: 'Think about what comes in a box with a board.',
    members: ['Chess', 'Checkers', 'Monopoly', 'Scrabble', 'Risk', 'Clue', 'Backgammon', 'Go', 'Othello', 'Catan', 'Ludo', 'Snakes and Ladders', 'Mancala'],
    traps: [['Poker', 'Poker is played with cards.'], ['Solitaire', 'Solitaire is a card game.'], ['Charades', 'Charades is a miming game.'], ['Tag', 'Tag is a running game.'], ['Hide and seek', 'Hide and seek needs no board.']],
  },
  {
    titles: ['Car Park', 'Getaway Garage'],
    pattern: 'All are car makers',
    hint: "Think about what's parked on your street.",
    members: ['Toyota', 'Ford', 'BMW', 'Honda', 'Audi', 'Tesla', 'Volvo', 'Nissan', 'Kia', 'Ferrari', 'Porsche', 'Mazda', 'Hyundai', 'Fiat', 'Lamborghini', 'Subaru', 'Chevrolet', 'Renault', 'Peugeot'],
    traps: [['Nike', 'Nike makes sportswear.'], ['Adidas', 'Adidas makes sportswear.'], ['Samsung', 'Samsung makes phones and electronics.'], ['Rolex', 'Rolex makes watches.'], ['Lego', 'Lego makes toy bricks.'], ['Nintendo', 'Nintendo makes video games.']],
  },
  {
    titles: ['Dog Show', 'Guard Dogs'],
    pattern: 'All are dog breeds',
    hint: 'Woof.',
    members: ['Poodle', 'Beagle', 'Labrador', 'Bulldog', 'Dalmatian', 'Chihuahua', 'Husky', 'Boxer', 'Pug', 'Corgi', 'Greyhound', 'Dachshund', 'Rottweiler', 'Collie', 'Terrier', 'Spaniel', 'Great Dane'],
    traps: ['Siamese', 'Persian', 'Maine Coon', 'Sphynx', 'Bengal'].map((w) => [w, `${w} is a cat breed.`] as [string, string]),
  },
  {
    titles: ['Monster Mash', 'Here Be Dragons', 'Legends'],
    pattern: 'All are mythical creatures',
    hint: 'Think about legends — none of them are real.',
    members: ['Dragon', 'Unicorn', 'Phoenix', 'Griffin', 'Centaur', 'Mermaid', 'Minotaur', 'Pegasus', 'Kraken', 'Yeti', 'Hydra', 'Cyclops', 'Sphinx', 'Werewolf', 'Basilisk', 'Gorgon'],
    traps: ['Rhino', 'Platypus', 'Narwhal', 'Axolotl', 'Okapi', 'Seahorse'].map((w) => [w, `${w} sounds made up, but it is a real animal.`] as [string, string]),
  },
  {
    titles: ['Orbit', 'Space Race'],
    pattern: 'All orbit the Sun directly (planets and dwarf planets)',
    hint: 'Think about what orbits the Sun.',
    members: ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'Ceres', 'Eris', 'Haumea', 'Makemake'],
    traps: [['Moon', 'The Moon orbits Earth.'], ['Sun', 'The Sun is the star they all orbit.'], ['Titan', 'Titan is a moon of Saturn.'], ['Europa', 'Europa is a moon of Jupiter.'], ['Ganymede', 'Ganymede is a moon of Jupiter.'], ['Phobos', 'Phobos is a moon of Mars.']],
  },
  {
    titles: ['Babel', 'Lost in Translation'],
    pattern: 'All are spoken languages',
    hint: 'Think about what people speak.',
    members: ['English', 'Spanish', 'French', 'German', 'Italian', 'Mandarin', 'Hindi', 'Arabic', 'Japanese', 'Russian', 'Portuguese', 'Korean', 'Swahili', 'Dutch', 'Greek', 'Turkish', 'Polish', 'Bengali'],
    traps: ['Python', 'JavaScript', 'HTML', 'SQL'].map((w) => [w, `${w} is a computer language — nobody speaks it.`] as [string, string]),
  },
  {
    titles: ['Dance Floor', 'Ballroom Blitz'],
    pattern: 'All are dances',
    hint: 'Strictly speaking…',
    members: ['Waltz', 'Tango', 'Salsa', 'Ballet', 'Foxtrot', 'Samba', 'Flamenco', 'Rumba', 'Polka', 'Cha-cha', 'Tap', 'Breakdance', 'Jive', 'Mambo', 'Quickstep', 'Bolero'],
    traps: [['Sonnet', 'A sonnet is a poem.'], ['Haiku', 'A haiku is a poem.'], ['Sudoku', 'Sudoku is a number puzzle.'], ['Karate', 'Karate is a martial art.'], ['Origami', 'Origami is paper folding.']],
  },
  {
    titles: ['Mirror Words', 'Backwards Bandits'],
    pattern: 'All read the same backwards (palindromes)',
    hint: 'Try reading each word in reverse.',
    members: ['Level', 'Radar', 'Civic', 'Kayak', 'Rotor', 'Refer', 'Madam', 'Noon', 'Stats', 'Tenet', 'Racecar', 'Deed', 'Peep', 'Solos', 'Sagas', 'Minim', 'Anna', 'Hannah', 'Otto', 'Pop'],
    traps: ['Robot', 'Lever', 'Rider', 'Civil', 'Moon', 'Kayaks'].map((w) => [w, `${w} backwards is "${[...w.toLowerCase()].reverse().join('')}".`] as [string, string]),
  },
  {
    titles: ['Double Trouble', 'Seeing Double'],
    pattern: 'All contain a double letter',
    hint: 'Look for twins side by side.',
    members: ['Apple', 'Balloon', 'Coffee', 'Dinner', 'Kitten', 'Letter', 'Mirror', 'Pepper', 'Rabbit', 'Summer', 'Yellow', 'Bubble', 'Puzzle', 'Hammer', 'Pillow', 'Carrot', 'Cookie', 'Tunnel', 'Butter', 'Ladder', 'Bottle'],
    traps: ['Garden', 'Table', 'Pencil', 'Window', 'Orange', 'Planet', 'Camera'].map((w) => [w, `${w} has no double letter.`] as [string, string]),
  },
];

/* number patterns: build members/traps from a predicate */
interface NumCat {
  titles: string[];
  pattern: string;
  hint: string;
  members: number[];
  traps: [number, string][];
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const isPrime = (n: number) => n > 1 && range(2, Math.floor(Math.sqrt(n))).every((d) => n % d);
const factor = (n: number) => {
  const d = range(2, n - 1).find((x) => n % x === 0)!;
  return `${n} = ${d} × ${n / d}`;
};
const digitSum = (n: number) => [...String(n)].reduce((s, c) => s + Number(c), 0);
const FIB = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987];
const WORD_NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

function numberCats(): NumCat[] {
  const out: NumCat[] = [
    {
      titles: ['Prime Suspects', 'Indivisible'],
      pattern: 'All are prime numbers',
      hint: 'Think about numbers that only divide by 1 and themselves.',
      members: range(2, 97).filter(isPrime),
      traps: [21, 27, 33, 39, 49, 51, 57, 63, 69, 77, 81, 87, 91, 93].map((n) => [n, `${factor(n)}, so it isn't prime.`]),
    },
    {
      titles: ['Perfect Squares', 'Square Deal'],
      pattern: 'All are perfect squares',
      hint: 'Think about multiplying a number by itself.',
      members: range(1, 15).map((n) => n * n),
      traps: [8, 18, 24, 35, 48, 50, 63, 80, 99, 120, 150, 200].map((n) => [n, `${n} isn't a whole number squared.`]),
    },
    {
      titles: ['Cube Root', 'Dice Stack'],
      pattern: 'All are perfect cubes',
      hint: 'Think about multiplying a number by itself twice.',
      members: range(1, 12).map((n) => n * n * n),
      traps: [9, 16, 81, 100, 144, 200, 500, 900].map((n) => [n, `${n} isn't a whole number cubed.`]),
    },
    {
      titles: ['Golden Spiral', "Fibonacci's Ledger"],
      pattern: 'All are Fibonacci numbers (each is the sum of the two before)',
      hint: 'Add the two before to get the next.',
      members: FIB,
      traps: [4, 7, 10, 20, 40, 50, 100, 150, 300].map((n) => [n, `${n} isn't in the Fibonacci sequence.`]),
    },
    {
      titles: ['Doubling Up', 'Binary Bank'],
      pattern: 'All are powers of 2',
      hint: 'Keep doubling from 1.',
      members: range(0, 12).map((n) => 2 ** n),
      traps: [6, 12, 24, 48, 96, 100, 500, 1000].map((n) => [n, `${n} isn't a power of 2.`]),
    },
    {
      titles: ['Even Steven', 'Fair Split'],
      pattern: 'All are even numbers',
      hint: 'Think about dividing by 2.',
      members: range(1, 100).map((n) => n * 2),
      traps: range(1, 100).map((n) => n * 2 - 1).filter((n) => n > 10).map((n) => [n, `${n} is odd.`]),
    },
    {
      titles: ['Odd Squad', 'Odd Jobs'],
      pattern: 'All are odd numbers',
      hint: 'Think about dividing by 2.',
      members: range(1, 100).map((n) => n * 2 - 1),
      traps: range(6, 100).map((n) => n * 2).map((n) => [n, `${n} is even.`]),
    },
    {
      titles: ['Perfect Ten', 'Digit Dash'],
      pattern: 'All have digits that add up to 10',
      hint: 'Add up the digits of each number.',
      members: range(10, 400).filter((n) => digitSum(n) === 10),
      traps: [29, 47, 65, 83, 38, 56, 74, 92, 119, 137].map((n) => [n, `${[...String(n)].join(' + ')} = ${digitSum(n)}, not 10.`]),
    },
  ];
  for (const k of [3, 4, 6, 7, 8, 9, 11, 12]) {
    const members = range(2, 20).map((n) => n * k);
    const traps = range(2, 20)
      .flatMap((n) => [n * k + 1, n * k - 1, n * k + 2])
      .filter((n) => n % k && n > 10)
      .map((n) => [n, `${n} ÷ ${k} isn't a whole number.`] as [number, string]);
    out.push({
      titles: [k === 7 ? 'Lucky Sevens' : `Times ${WORD_NUM[k][0].toUpperCase()}${WORD_NUM[k].slice(1)}`, `The ${WORD_NUM[k]} Times Table`],
      pattern: `All are multiples of ${k}`,
      hint: `Think about the ${k} times table.`,
      members,
      traps,
    });
  }
  return out;
}

export function generateOdd(rng: Rng, target: number, existing: OddPuzzle[]): OddPuzzle[] {
  const cats: Category[] = [
    ...CATEGORIES,
    ...numberCats().map((c) => ({ ...c, members: c.members.map(String), traps: c.traps.map(([n, w]) => [String(n), w] as [string, string]) })),
  ];
  for (const c of cats) {
    const m = new Set(c.members.map(normalizeAnswer));
    if (m.size !== c.members.length) throw new Error(`${c.pattern}: duplicate member`);
    if (c.members.length < 11) throw new Error(`${c.pattern}: needs 11+ members`);
    for (const [t] of c.traps) if (m.has(normalizeAnswer(t))) throw new Error(`${c.pattern}: trap ${t} is a member`);
  }
  const seen = new Set(existing.map((p) => [...p.items, '|', p.odd].map(normalizeAnswer).sort().join(',')));
  const out: OddPuzzle[] = [];
  for (let i = 0; out.length < target; i++) {
    const c = cats[i % cats.length];
    const items = shuffle(rng, c.members).slice(0, 11);
    const [odd, why] = pick(rng, c.traps);
    const key = [...items, '|', odd].map(normalizeAnswer).sort().join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const p: OddPuzzle = {
      id: `odd-gen-${String(out.length + 1).padStart(4, '0')}`,
      title: pick(rng, c.titles),
      pattern: c.pattern,
      hint: c.hint,
      items,
      odd,
      why,
    };
    const err = checkOdd(p);
    if (err) throw new Error(err);
    out.push(p);
  }
  return out;
}

/* ------------------------------ Letter riddles ------------------------------ */

const WORDS: Record<string, string> = {
  "It's an animal.":
    'bear wolf lion tiger zebra horse camel mouse sheep goat deer otter panda koala eagle raven robin swan duck goose shark whale seal crab squid snake gecko frog toad moth wasp hornet beetle spider rabbit monkey donkey turkey parrot falcon salmon trout lizard badger ferret beaver jaguar puma lynx hyena bison llama moose walrus pigeon kitten puppy hamster gerbil lobster octopus',
  "It's something you can eat.":
    'bread pizza pasta apple lemon mango grape peach melon cherry carrot onion garlic potato tomato cheese butter honey sugar pepper bacon steak sushi taco waffle donut cookie cake toast soup salad olive rice noodle muffin candy pear plum kiwi lime bean corn pickle burger cereal yogurt',
  "It's an everyday object.":
    'chair table clock lamp mirror pillow candle bottle basket hammer ladder bucket wallet pencil eraser button zipper magnet anchor helmet jacket glove scarf boots kettle spoon fork knife plate towel blanket brush comb phone radio camera laptop window door stairs fence',
  "It's a place or part of nature.":
    'bridge castle tower garden island planet comet cloud storm river ocean forest desert valley canyon beach jungle tree flower rose tulip daisy lily cactus maple cedar stone sand wind rain snow frost moon star volcano meadow lagoon swamp glacier cave',
  "It's something from a heist.":
    'vault safe money cash jewel alarm laser guard thief crook loot heist mask escape police prison ransom secret code cipher decoy alibi rope drill gold silver ruby pearl crown sword shield arrow tunnel van getaway',
  "It's a sport or game.":
    'chess poker tennis golf rugby soccer hockey boxing karate judo darts bingo puzzle dice cards skiing rowing surfing diving cricket',
  "It's to do with music.":
    'piano drum flute guitar violin banjo cello harp tuba opera choir tempo rhythm song tune band album lyric',
  "It's a job.":
    'pilot nurse chef judge baker farmer doctor artist singer sailor tailor waiter clown poet actor dancer barber miner pirate spy',
};

const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const RIDDLE_TITLES = ['Letter by Letter', 'Ransom Note', 'Spelled Out', 'Coded Message', 'Cipher Wheel', 'Scrambled Signal', 'Dead Drop', 'Cut-out Letters', 'The Codebook', 'Secret Spelling', 'Missing Letters', 'Word Lock'];

const mask = (w: string) => [...w].reduce((m, c) => m | (1 << (c.charCodeAt(0) - 97)), 0);

export function generateLetterRiddles(rng: Rng, existing: RiddlePuzzle[], extraPool: string[]): RiddlePuzzle[] {
  const used = new Set(existing.flatMap((p) => p.answers.map(normalizeAnswer)));
  const answers: { word: string; hint: string }[] = [];
  const seenWord = new Set<string>();
  for (const [hint, list] of Object.entries(WORDS))
    for (const word of list.split(/\s+/)) {
      if (word.length < 4 || word.length > 6 || used.has(word) || seenWord.has(word) || word === 'banana') continue;
      seenWord.add(word);
      answers.push({ word, hint });
    }

  // Clue-word pool: everything we know, 4–7 plain letters.
  const pool = [...new Set([...Object.values(WORDS).flatMap((l) => l.split(/\s+/)), ...extraPool.map((w) => w.toLowerCase())])].filter((w) =>
    /^[a-z]{4,7}$/.test(w),
  );
  const masks = pool.map(mask);
  // pairs[letter] = [A, B] where A has the letter and A's letters minus B's letters is exactly that letter.
  const pairs: [number, number][][] = Array.from({ length: 26 }, () => []);
  for (let a = 0; a < pool.length; a++)
    for (let b = 0; b < pool.length; b++) {
      if (a === b) continue;
      const diff = masks[a] & ~masks[b];
      if (diff && !(diff & (diff - 1))) pairs[31 - Math.clz32(diff)].push([a, b]);
    }

  const out: RiddlePuzzle[] = [];
  for (const { word, hint } of shuffle(rng, answers)) {
    const lines: string[] = [];
    const usedClue = new Set<string>([word]);
    for (let i = 0; i < word.length; i++) {
      const opts = pairs[word.charCodeAt(i) - 97].filter(([a, b]) => !usedClue.has(pool[a]) && !usedClue.has(pool[b]));
      if (!opts.length) break;
      const [a, b] = pick(rng, opts);
      usedClue.add(pool[a]);
      usedClue.add(pool[b]);
      lines.push(`My ${ORD[i]} is in "${pool[a].toUpperCase()}" but not in "${pool[b].toUpperCase()}".`);
    }
    if (lines.length !== word.length) continue;
    const p: RiddlePuzzle = {
      id: `riddle-gen-${String(out.length + 1).padStart(4, '0')}`,
      title: pick(rng, RIDDLE_TITLES),
      lines,
      answers: [word],
      hint,
    };
    const err = checkRiddle(p);
    if (err) throw new Error(err);
    out.push(p);
  }
  return out;
}

/** Words the odd-one-out categories know, reused as clue words for letter riddles. */
export const CATEGORY_WORDS = CATEGORIES.flatMap((c) => [...c.members, ...c.traps.map(([t]) => t)]);
