# Library people

The finished people of the Detailed look: 39 scanned adults, each with its own walking, waiting, talking and sitting.

- `files/people.bin` holds everybody for the street and the map: four body sizes, all motions and one picture. It loads after the first picture of a city.
- `files/<person>.bin` holds one near body. It loads when that person comes close, nearest first, and only a few are held.
- `pack.ts` reads a file. `choice.ts` picks the person, clothes colours and things for an id; it only reads traits the simulation already gives, and changes a skin by 1.6 times at most.
- `cast.ts` keeps who is whom. Who comes near enough to be told apart beside their double (6 m) takes the next best person, and keeps it.
- `figure.ts` turns a walker, a waiting person or a rider into a pose. `crowd.ts` draws everybody, one draw call per body size.
- `split.ts` takes the figures out of a frame. A named agent wears the library in the street, on a ride, on a bike or scooter and in the open floors for what it has a motion for; at the wheel and with a character of their own they keep their figure. Riders have the hands on the grips and the feet on the pedals, and whoever sits at a desk with a keyboard types. Their sex follows their profile, else their name (`core/given-names.ts`). `crown.ts` tells where their name stands.
- `child.ts` makes the children who walk with their families in the crowd out of seven of the adults when the file is in: smaller, with a larger head and a rounder face, in the same clothes and motions. Nothing is loaded for them. Children at rest, on seats and in rooms keep their figure.
- `frame.ts` holds what a frame hands over; it imports nothing that draws.
- `romans.ts` holds the Romans of the Colosseum (`files/romans.bin`, `files/roman-<body>-<n>.bin`): the dress of each rank on bodies with several heads, each in twelve colours of hair and skin. The building hands its house over through `guest` in `gate.ts`. `house-crowd.ts` draws that house: the nearest 420 as single figures of `crowd.ts`, everybody else in four draws. Who is less than three pixels tall has a dozen triangles of the smallest body (`far-body.ts`), picked so that cover, colour and raised arms stay. All bodies follow one state, so nobody changes what they do when their body does. The streets of Rome wear them too: `dress` picks one by the outfit of the period, always the same for an id; children, players and gladiators keep their figure. Who sits wears the same clothes as they fell over the lap: a second place for each corner, in the near file as `seat` and in the far file behind the standing sizes (`laySeats` in `pack.ts`).
- `puppet.ts` poses a body in the code instead of from its motion: hands round a bar, feet on a board, the head to a place. It reads the joints of each body from `files/roman-joints.bin`. `live.ts` writes such poses behind the motions in the same texture, so near, middle and far bodies all show them. A figure asks for it with `pose`, and for arms with `bears`: a helmet, a shield and a spear, or a trumpet (`files/roman-arms-<n>.bin`). Only the crews of the ships use it (`engines/street/three/colosseum-crew-poses.ts`), at most 210 at once.
- Once the card has the shapes and the pictures, the page lets go of its copies. After a graphics reset, and for a crowd made later, the shapes are read from the file again and the pictures opened again; until then everybody is drawn as before the file came (`graphics-reset.test.ts`).
- `gate.ts` says in which cities and looks they are worn. Until the file is in, all people stay as they were.

Fixed numbers, whatever the size of the city, each with a test: 14 near bodies out of 8 files, 48 full, 600 light, 24,000 people in all, and 80 MB on the graphics card for all of it (`crowd.ts`, `near.ts`). Who has a larger body keeps it 12 percent past the line, so nobody flips. Everybody shares their body and pictures; a person is one row of numbers.

`near-shader.ts` widens hair of single strands across the view and folds the cloth. `rows.ts` holds the rows of one draw call.

A person writes 2 as alpha: the last pass (`detailed-post-shaders.ts`) then keeps their dark hair, shoes and cloth dark in open shade. Hair takes the one hue of its picture, packed in the fourth bytes of the colours, so hair made lighter shows no coloured specks.

Every shader here carries both lines of `eye-depth.ts`. Files stay under 400 lines.
